// Windows-friendly process helpers: spawn+collect, taskkill process tree,
// list Chrome/Edge processes touching a given profile dir (via PowerShell CIM).
import { spawn } from 'node:child_process';

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Run a short command, capture stdout/stderr, never throws. */
export function runCommand(cmd, args, { timeoutMs = 20000, cwd, env } = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(cmd, args, {
        cwd,
        env,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      resolve({ ok: false, code: null, signal: null, stdout: '', stderr: String(err?.message || err), spawnError: true });
      return;
    }
    let stdout = '';
    let stderr = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      try {
        child.kill('SIGKILL');
      } catch {}
    }, timeoutMs);
    child.stdout.on('data', (d) => {
      stdout += d.toString('utf8');
      if (stdout.length > 200_000) stdout = stdout.slice(-200_000);
    });
    child.stderr.on('data', (d) => {
      stderr += d.toString('utf8');
      if (stderr.length > 200_000) stderr = stderr.slice(-200_000);
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      if (settled) return;
      settled = true;
      resolve({ ok: false, code: null, signal: null, stdout, stderr: stderr + String(err?.message || err), spawnError: true });
    });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (settled) return;
      settled = true;
      resolve({ ok: code === 0, code, signal, stdout, stderr, spawnError: false });
    });
  });
}

/** Is a PID currently alive? (process.kill(pid, 0) is supported on Windows by libuv.) */
export function isPidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err && err.code === 'EPERM';
  }
}

/**
 * Kill a process and its whole tree.
 * Windows: taskkill /PID <pid> /T /F (works even when child tree spans renderers/GPU).
 * POSIX: kill the process group first (if detached) then the pid.
 */
export async function killProcessTree(pid, { timeoutMs = 15000 } = {}) {
  pid = Number(pid);
  const aliveBefore = isPidAlive(pid);
  if (process.platform === 'win32') {
    const r = await runCommand('taskkill', ['/PID', String(pid), '/T', '/F'], { timeoutMs });
    return {
      method: 'taskkill /PID <pid> /T /F',
      pid,
      aliveBefore,
      ok: r.code === 0,
      code: r.code,
      signal: r.signal,
      // taskkill output is in the console code page (often GBK); exit code is authoritative.
      stdout: r.stdout.replace(/\uFFFD/g, '').trim().slice(0, 300),
      stderr: r.stderr.replace(/\uFFFD/g, '').trim().slice(0, 300),
    };
  }
  let groupKilled = false;
  try {
    process.kill(-pid, 'SIGKILL');
    groupKilled = true;
  } catch {}
  try {
    process.kill(pid, 'SIGKILL');
  } catch {}
  return { method: 'kill(-pid, SIGKILL); kill(pid, SIGKILL)', pid, aliveBefore, ok: true, groupKilled };
}

export async function waitForPidGone(pid, { timeoutMs = 8000, intervalMs = 100 } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!isPidAlive(pid)) return { gone: true, waitedMs: timeoutMs - (deadline - Date.now()) };
    await sleep(intervalMs);
  }
  return { gone: !isPidAlive(pid), waitedMs: timeoutMs };
}

function psQuote(s) {
  return "'" + String(s).replace(/'/g, "''") + "'";
}

/**
 * 判断命令行是否真的引用了某个 profile 路径（按路径边界匹配）。
 * 避免 `.../x` 误命中 `.../xiaohongshu` 这类前缀碰撞；profile 根目录仍可命中其子目录。
 */
export function commandLineMentionsPath(cmdline, needle) {
  if (!cmdline || !needle) return false
  const win = process.platform === 'win32'
  const norm = win ? String(cmdline).replace(/\//g, '\\').toLowerCase() : String(cmdline)
  const target = win
    ? String(needle).replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase()
    : String(needle).replace(/\/+$/, '')
  if (!target) return false
  let from = 0
  while (from <= norm.length) {
    const idx = norm.indexOf(target, from)
    if (idx < 0) return false
    const next = norm[idx + target.length] ?? ''
    if (next === '' || next === '\\' || next === '/' || next === '"' || next === "'" || /\s/.test(next)) return true
    from = idx + 1
  }
  return false
}

/**
 * List chrome.exe / msedge.exe processes whose command line contains `needle`
 * (a profile dir or the profile root). Uses CIM because wmic is gone on Win11.
 * Never touches processes that do not mention the needle.
 * @returns {Promise<Array<{pid:number, ppid:number, name:string, type:string, cmdline:string}>>}
 */
export async function findBrowserProcessesByCommandLine(needle, { timeoutMs = 25000 } = {}) {
  if (process.platform !== 'win32') {
    // Portable fallback: pgrep -f
    const r = await runCommand('pgrep', ['-af', needle], { timeoutMs });
    const out = [];
    for (const line of r.stdout.split('\n')) {
      const m = line.match(/^(\d+)\s+(.*)$/);
      if (m && commandLineMentionsPath(m[2], needle)) out.push({ pid: Number(m[1]), ppid: 0, name: 'browser', type: 'unknown', cmdline: m[2] });
    }
    return out;
  }
  const needleWin = String(needle).replace(/\//g, '\\').replace(/\\+$/, '');
  const ps = [
    "$ErrorActionPreference = 'SilentlyContinue'",
    `$needle = ${psQuote(needleWin)}.ToLowerInvariant()`,
    "$procs = Get-CimInstance Win32_Process -Filter \"Name = 'chrome.exe' OR Name = 'msedge.exe'\"",
    '$out = @()',
    'foreach ($p in $procs) {',
    '  $cl = [string]$p.CommandLine',
    '  if (-not $cl) { continue }',
    '  $norm = $cl.Replace("/", "\\").ToLowerInvariant()',
    '  if (-not $norm.Contains($needle)) { continue }',
    '  $type = "browser"',
    '  if ($cl -match "--type=([^ ]+)") { $type = $Matches[1] }',
    '  $out += [pscustomobject]@{ pid = [int]$p.ProcessId; ppid = [int]$p.ParentProcessId; name = [string]$p.Name; type = [string]$type; cmdline = $cl }',
    '}',
    "if ($out.Count -eq 0) { '[]' } else { $out | ConvertTo-Json -Compress }",
  ].join('\n');
  const r = await runCommand('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], { timeoutMs });
  if (r.code !== 0 && !r.stdout.trim()) {
    throw new Error(`powershell process query failed (code ${r.code}): ${r.stderr.slice(0, 300)}`);
  }
  const text = r.stdout.trim();
  if (!text) return [];
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`cannot parse process query output: ${text.slice(0, 200)}`);
  }
  const arr = Array.isArray(parsed) ? parsed : [parsed];
  return arr
    .map((p) => ({
      pid: Number(p.pid),
      ppid: Number(p.ppid),
      name: String(p.name || ''),
      type: String(p.type || 'browser'),
      cmdline: String(p.cmdline || ''),
    }))
    .filter((p) => commandLineMentionsPath(p.cmdline, needleWin))
}

/** All chrome.exe / msedge.exe rows (pid/ppid/name) from CIM, for tree computation. */
export async function listBrowserProcessTable({ timeoutMs = 25000 } = {}) {
  if (process.platform !== 'win32') return [];
  const ps = [
    "$ErrorActionPreference = 'SilentlyContinue'",
    "$procs = Get-CimInstance Win32_Process -Filter \"Name = 'chrome.exe' OR Name = 'msedge.exe'\"",
    '$out = @()',
    'foreach ($p in $procs) { $out += [pscustomobject]@{ pid = [int]$p.ProcessId; ppid = [int]$p.ParentProcessId; name = [string]$p.Name } }',
    "if ($out.Count -eq 0) { '[]' } else { $out | ConvertTo-Json -Compress }",
  ].join('\n');
  const r = await runCommand('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], { timeoutMs });
  const text = r.stdout.trim();
  if (!text) return [];
  try {
    const parsed = JSON.parse(text);
    return (Array.isArray(parsed) ? parsed : [parsed]).map((p) => ({ pid: Number(p.pid), ppid: Number(p.ppid), name: String(p.name || '') }));
  } catch {
    return [];
  }
}

/** All descendants (and the root itself) of `rootPid` within the browser process table. */
export async function collectProcessTreePids(rootPid) {
  const table = await listBrowserProcessTable();
  const byPpid = new Map();
  for (const p of table) {
    if (!byPpid.has(p.ppid)) byPpid.set(p.ppid, []);
    byPpid.get(p.ppid).push(p.pid);
  }
  const out = new Set([Number(rootPid)]);
  const queue = [Number(rootPid)];
  while (queue.length) {
    const cur = queue.shift();
    for (const child of byPpid.get(cur) || []) {
      if (!out.has(child)) {
        out.add(child);
        queue.push(child);
      }
    }
  }
  return [...out];
}

/** Fast count of all chrome.exe / msedge.exe PIDs in the process table (informational). */
export async function listBrowserPids() {
  if (process.platform !== 'win32') {
    const r = await runCommand('pgrep', ['-f', 'chrome|chromium|msedge'], { timeoutMs: 10000 });
    return r.stdout.split('\n').map((s) => Number(s.trim())).filter(Boolean);
  }
  const pids = [];
  for (const image of ['chrome.exe', 'msedge.exe']) {
    const r = await runCommand('tasklist', ['/FI', `IMAGENAME eq ${image}`, '/FO', 'CSV', '/NH'], { timeoutMs: 15000 });
    for (const line of r.stdout.split(/\r?\n/)) {
      const m = line.match(/^"([^"]+)","(\d+)"/);
      if (m && m[1].toLowerCase() === image) pids.push(Number(m[2]));
    }
  }
  return pids;
}

/**
 * Recursively remove a directory on Windows, retrying while Chrome releases file handles.
 * @returns {{removed:boolean, attempts:number, lastError:string|null}}
 */
export async function removeDirWithRetry(dir, { retries = 30, delayMs = 250 } = {}) {
  const fs = await import('node:fs');
  let lastError = null;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 2, retryDelay: 100 });
    } catch (err) {
      lastError = `${err.code || 'ERR'}: ${err.message}`;
    }
    if (!fs.existsSync(dir)) {
      return { removed: true, attempts: attempt, lastError: null };
    }
    await sleep(delayMs);
  }
  return { removed: !fs.existsSync(dir), attempts: retries, lastError };
}

/** Wait until the profile dir has no Chrome/Edge process mentioning it. */
export async function waitForProfileProcessesGone(needle, { timeoutMs = 10000, intervalMs = 300 } = {}) {
  const started = Date.now();
  let last = [];
  while (Date.now() - started < timeoutMs) {
    last = await findBrowserProcessesByCommandLine(needle);
    if (last.length === 0) return { gone: true, waitedMs: Date.now() - started, residual: [] };
    await sleep(intervalMs);
  }
  last = await findBrowserProcessesByCommandLine(needle);
  return { gone: last.length === 0, waitedMs: Date.now() - started, residual: last };
}
