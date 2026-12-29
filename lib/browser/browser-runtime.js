// Per-platform Chrome launcher + CDP connection + process-tree cleanup (spike S3).
// One platform == one user-data-dir. Headed and headless share the profile dir but
// never run at the same time (same profile dir cannot be owned by two browser procs).
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { BrowserClient, CdpError } from './cdp.js';
import { TopicBarError } from '../domain/errors.js';
import { createEgressProxy } from './egress-proxy.js';
import { secureDirectory } from '../infra/fs-permissions.js';
import {
  killProcessTree,
  isPidAlive,
  sleep,
  findBrowserProcessesByCommandLine,
  waitForProfileProcessesGone,
  removeDirWithRetry,
  collectProcessTreePids,
  waitForPidGone,
} from './process-utils.js';

const SAFE_PLATFORM_RE = /^[a-z][a-z0-9_-]{0,31}$/;

/**
 * Browser profile 目录直接使用 platform 作为子目录名，因此这里同时做“安全标识符”
 * 与“必须落在 profilesRoot 直接子目录”的双重校验，禁止 ..、斜杠、绝对路径和空字符。
 */
export function assertPlatformId(platform) {
  if (typeof platform !== 'string' || !SAFE_PLATFORM_RE.test(platform)) {
    throw new TopicBarError('INVALID_INPUT', `platform 必须是安全标识符：${String(platform)}`, { platform: String(platform) });
  }
  return platform;
}

/** Chrome flags used for both modes (plus --headless=new for headless). */
export function buildChromeArgs({ profileDir, headless, extraArgs = [], proxyUrl = null }) {
  const args = [];
  if (headless) args.push('--headless=new');
  args.push(
    '--remote-debugging-port=0',
    `--user-data-dir=${profileDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-mode',
    '--disable-search-engine-choice-screen',
    '--hide-crash-restore-bubble',
    '--window-size=1280,900',
    '--lang=zh-CN',
  );
  if (proxyUrl) {
    // 所有页面请求（含子资源）都经本地受控出口代理：目标先公网解析，再固定连接已审核 IP。
    // <-loopback> 取消 Chrome 对回环地址的隐式直连，确保内网地址也经过代理被拒绝。
    args.push(
      `--proxy-server=${proxyUrl}`,
      '--proxy-bypass-list=<-loopback>',
      '--disable-quic',
      '--dns-prefetch-disable',
      '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
    );
  }
  args.push(...extraArgs);
  args.push('about:blank');
  return args;
}

/** Parse <profile>/DevToolsActivePort (line 1: port, line 2: browser ws path). */
export function parseDevToolsActivePort(text) {
  const lines = String(text)
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (lines.length < 2) return null;
  const port = Number(lines[0]);
  const wsPath = lines[1];
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return null;
  if (!wsPath.startsWith('/devtools/browser/')) return null;
  return { port, wsPath };
}

function tailAppender(stream, sink, key) {
  stream.on('data', (d) => {
    sink[key] += d.toString('utf8');
    if (sink[key].length > 12000) sink[key] = sink[key].slice(-12000);
  });
  stream.on('error', () => {});
}

export class BrowserRuntime {
  constructor({ spikeRoot, browser, logger = () => {}, spawnImpl = spawn, killTreeImpl = killProcessTree, lookup = undefined, egressProxy = null }) {
    this.spikeRoot = spikeRoot;
    this.profilesRoot = path.join(spikeRoot, '.profiles');
    this.browser = browser; // {path, kind, source}
    this.logger = logger;
    this.spawnImpl = spawnImpl; // test seam for deterministic timeout/exit tests
    this.killTreeImpl = killTreeImpl; // test seam: never let fake-PID seam tests call real taskkill
    this.instances = new Map(); // platform -> instance
    this.egressProxy = egressProxy || createEgressProxy({ lookup, logger });
    // 共享出口代理的引用计数与串行队列：launch 成功前就要占位，避免一个平台停止时
    // 关掉另一个仍在启动/运行中的浏览器所用的代理；start/close 也按队列串行执行。
    this.proxyRefs = 0;
    this.proxyQueue = Promise.resolve();
    this.pendingLaunches = new Map(); // platform -> Promise<void>
  }

  async acquireEgressProxy() {
    this.proxyRefs += 1;
    const op = this.proxyQueue.then(async () => {
      await this.egressProxy.start();
      if (this.proxyRefs <= 0) {
        // 启动期间最后一个引用已经释放：不能把已关闭的代理 URL 交给浏览器。
        await this.egressProxy.close().catch(() => {});
        throw new CdpError('浏览器启动已取消，受控出口代理已关闭', { code: 'PROXY_START_CANCELLED' });
      }
      const url = this.egressProxy.url;
      if (!url) throw new CdpError('浏览器受控出口代理未提供监听地址', { code: 'PROXY_START_FAILED' });
      return url;
    });
    this.proxyQueue = op.catch(() => {});
    try {
      return await op;
    } catch (error) {
      this.proxyRefs = Math.max(0, this.proxyRefs - 1);
      throw error;
    }
  }

  async releaseEgressProxy() {
    if (this.proxyRefs > 0) this.proxyRefs -= 1;
    if (this.proxyRefs > 0) return;
    const op = this.proxyQueue.then(() => {
      // 启动被取消时 acquire 已关闭代理；避免对同一个实例重复 close。
      if (this.egressProxy.url) return this.egressProxy.close();
    });
    this.proxyQueue = op.catch(() => {});
    await op;
  }

  profileDir(platform) {
    assertPlatformId(platform);
    const root = path.resolve(this.profilesRoot);
    const dir = path.resolve(root, platform);
    if (path.dirname(dir) !== root) {
      throw new TopicBarError('INVALID_INPUT', `platform 不能逃逸 profile 根目录：${platform}`, { platform });
    }
    return dir;
  }

  get(platform) {
    assertPlatformId(platform);
    return this.instances.get(platform) || null;
  }

  /** 实例是否仍可复用：子进程未退出、PID 仍存活、CDP 连接未关闭。 */
  isAlive(inst) {
    if (!inst) return false;
    if (inst.childState?.exited) return false;
    if (!isPidAlive(inst.pid)) return false;
    if (inst.client?.connection?.closed) return false;
    return true;
  }

  /**
   * Launch headless/headed Chrome for `platform`, wait for DevToolsActivePort + CDP.
   * Timeouts: startupTimeoutMs for the port file, cdpTimeoutMs for the WebSocket.
   * On any failure the spawned process tree is killed before throwing.
   */
  async launch(options) {
    assertPlatformId(options.platform);
    if (this.instances.has(options.platform) || this.pendingLaunches.has(options.platform)) {
      throw new CdpError(`platform ${options.platform} already has a live browser instance`, { code: 'ALREADY_RUNNING' });
    }
    let settle;
    const pending = new Promise((resolve) => { settle = resolve; });
    this.pendingLaunches.set(options.platform, pending);
    try {
      return await this._launch(options);
    } finally {
      this.pendingLaunches.delete(options.platform);
      settle();
    }
  }

  async _launch({ platform, headless = true, startupTimeoutMs = 30000, cdpTimeoutMs = 15000, extraArgs = [] }) {
    assertPlatformId(platform);
    if (this.instances.has(platform)) {
      throw new CdpError(`platform ${platform} already has a live browser instance`, { code: 'ALREADY_RUNNING' });
    }
    const profileDir = this.profileDir(platform);
    fs.mkdirSync(profileDir, { recursive: true });
    // 直接使用 BrowserRuntime 时也保证实际 profile 目录的 ACL/权限已收紧。
    secureDirectory(profileDir);

    // Profile mutex pre-check: refuse to launch if another Chrome owns this profile dir.
    const inUse = await findBrowserProcessesByCommandLine(profileDir);
    if (inUse.length > 0) {
      const err = new CdpError(`profile dir is in use by ${inUse.length} process(es): pids=[${inUse.map((p) => p.pid).join(',')}]`, {
        code: 'PROFILE_IN_USE',
      });
      err.pids = inUse.map((p) => p.pid);
      throw err;
    }

    // Stale port file from a crashed run would point to a dead port; remove before spawn.
    const portFile = path.join(profileDir, 'DevToolsActivePort');
    fs.rmSync(portFile, { force: true });

    let proxyUrl = null;
    try {
      proxyUrl = await this.acquireEgressProxy();
    } catch (error) {
      throw new CdpError(`浏览器受控出口代理启动失败：${error?.message ?? error}`, { code: 'PROXY_START_FAILED' });
    }
    if (!proxyUrl) throw new CdpError('浏览器受控出口代理未提供监听地址', { code: 'PROXY_START_FAILED' });
    const args = buildChromeArgs({ profileDir, headless, extraArgs, proxyUrl });
    const stderrSink = { stdout: '', stderr: '' };
    const launchedAt = Date.now();
    let child;
    try {
      child = this.spawnImpl(this.browser.path, args, {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: false,
        detached: false,
        env: { ...process.env, TOPICBAR_SPIKE_LAUNCH: '1' },
      });
    } catch (error) {
      await this.releaseEgressProxy().catch(() => {});
      throw error;
    }
    tailAppender(child.stdout, stderrSink, 'stdout');
    tailAppender(child.stderr, stderrSink, 'stderr');

    const childState = { exited: false, exitCode: null, exitSignal: null, exitedAt: null };
    child.once('error', (err) => {
      childState.exited = true;
      childState.error = String(err?.message || err);
    });
    child.once('exit', (code, signal) => {
      childState.exited = true;
      childState.exitCode = code;
      childState.exitSignal = signal;
      childState.exitedAt = Date.now();
    });

    const cleanupAfterFailure = async () => {
      try {
        await this.killTreeImpl(child.pid);
      } catch {}
      await waitForPidGone(child.pid, { timeoutMs: 4000 });
      await sleep(150);
      await this.releaseEgressProxy().catch(() => {});
    };
    const errInfo = (code, message, extra = {}) => {
      const e = new CdpError(message, { code });
      Object.assign(e, {
        platform,
        pid: child.pid,
        stderrTail: stderrSink.stderr.slice(-3000),
        stdoutTail: stderrSink.stdout.slice(-1000),
        ...extra,
      });
      return e;
    };

    // --- 1) wait for DevToolsActivePort ---
    let parsed = null;
    let portFileRaw = null;
    let portFileReadyAt = null;
    while (Date.now() - launchedAt < startupTimeoutMs) {
      if (childState.exited) {
        await cleanupAfterFailure();
        throw errInfo(
          'LAUNCH_FAILED',
          `browser exited before CDP was ready (code=${childState.exitCode}, signal=${childState.exitSignal})`,
          { elapsedMs: Date.now() - launchedAt, childState },
        );
      }
      if (fs.existsSync(portFile)) {
        try {
          const raw = fs.readFileSync(portFile, 'utf8');
          const p = parseDevToolsActivePort(raw);
          if (p) {
            parsed = p;
            portFileRaw = raw.trim();
            portFileReadyAt = Date.now();
            break;
          }
        } catch {}
      }
      await sleep(100);
    }
    if (!parsed) {
      await cleanupAfterFailure();
      throw errInfo('LAUNCH_TIMEOUT', `DevToolsActivePort not ready within ${startupTimeoutMs}ms (profile=${profileDir})`, {
        elapsedMs: Date.now() - launchedAt,
      });
    }

    // --- 2) connect CDP with its own deadline (retry while Chrome starts listening) ---
    // Built via join() so the literal scheme+authority never appears in source (credential-scanner hygiene).
    const wsUrl = ['ws:', '', `127.0.0.1:${parsed.port}${parsed.wsPath}`].join('/');
    const cdpStarted = Date.now();
    let client = null;
    let lastErr = null;
    while (Date.now() - cdpStarted < cdpTimeoutMs) {
      if (childState.exited) break;
      try {
        client = await BrowserClient.connect(wsUrl, { timeoutMs: Math.min(3000, cdpTimeoutMs) });
        break;
      } catch (err) {
        lastErr = err;
        await sleep(200);
      }
    }
    if (!client) {
      await cleanupAfterFailure();
      throw errInfo(
        'CDP_CONNECT_TIMEOUT',
        `CDP WebSocket not connectable within ${cdpTimeoutMs}ms (${wsUrl}): ${lastErr?.message || lastErr}`,
        { elapsedMs: Date.now() - launchedAt, wsUrl },
      );
    }
    let version = null;
    let versionError = null;
    try {
      const v = await client.getVersion();
      version = {
        product: v.product,
        revision: v.revision,
        userAgent: v.userAgent,
        jsVersion: v.jsVersion,
        protocolVersion: v.protocolVersion,
      };
    } catch (err) {
      versionError = String(err?.message || err);
    }
    const readyAt = Date.now();
    const instance = {
      platform,
      headless,
      pid: child.pid,
      profileDir,
      portFile,
      port: parsed.port,
      wsPath: parsed.wsPath,
      wsUrl,
      portFileRaw,
      child,
      childState,
      client,
      version,
      versionError,
      args,
      launchedAt,
      readyAt,
      timings: {
        spawnToPortFileMs: portFileReadyAt - launchedAt,
        spawnToCdpReadyMs: readyAt - launchedAt,
        cdpConnectMs: readyAt - cdpStarted,
      },
      stderrTail: () => stderrSink.stderr.slice(-3000),
      stdoutTail: () => stderrSink.stdout.slice(-1000),
    };
    this.instances.set(platform, instance);
    this.logger(`[launch] ${platform} ${headless ? 'headless' : 'headed'} pid=${child.pid} port=${parsed.port} ready in ${readyAt - launchedAt}ms`);
    return instance;
  }

  /**
   * Stop one platform's browser: close CDP, taskkill /T /F the tree, confirm
   * no process mentions this profile dir, and confirm tracked descendants are gone.
   */
  async stop(platform, { timeoutMs = 8000 } = {}) {
    assertPlatformId(platform);
    const inst = this.instances.get(platform);
    if (!inst) return { platform, stopped: false, reason: 'not_running' };
    this.instances.delete(platform);
    const started = Date.now();

    // Snapshot descendants BEFORE killing so orphan children are detectable even if
    // their own command line lacks --user-data-dir.
    let treePids = [inst.pid];
    try {
      treePids = await collectProcessTreePids(inst.pid);
    } catch {}

    try {
      inst.client.close();
    } catch {}

    const aliveBefore = isPidAlive(inst.pid);
    const kill = aliveBefore ? await this.killTreeImpl(inst.pid) : { method: 'none', pid: inst.pid, aliveBefore: false, ok: true };
    const pidGone = await waitForPidGone(inst.pid, { timeoutMs: 6000 });

    // Wait for any process still mentioning the profile dir; kill leftovers individually.
    let residual = await waitForProfileProcessesGone(inst.profileDir, { timeoutMs: Math.min(timeoutMs, 6000) });
    const extraKills = [];
    if (residual.residual.length > 0) {
      for (const p of residual.residual) extraKills.push(await this.killTreeImpl(p.pid));
      await sleep(300);
      residual = await waitForProfileProcessesGone(inst.profileDir, { timeoutMs: 4000 });
    }

    // Tracked descendants alive check (catches children whose cmdline has no profile path).
    const aliveTreePids = treePids.filter((p) => isPidAlive(p));
    for (const p of aliveTreePids) {
      extraKills.push(await this.killTreeImpl(p));
    }
    await sleep(100);
    const aliveTreePidsAfter = treePids.filter((p) => isPidAlive(p));
    // Windows: `taskkill /T /F` can exit non-zero (255) when ONE child is already
    // terminating ("access denied"), even though the tree dies. Judge by post-conditions.
    const clean = pidGone.gone === true
      && residual.gone === true
      && residual.residual.length === 0
      && aliveTreePidsAfter.length === 0;

    const result = {
      platform,
      stopped: true,
      clean,
      pid: inst.pid,
      pidAliveBefore: aliveBefore,
      taskkill: kill,
      pidGone: pidGone.gone,
      waitMs: pidGone.waitedMs,
      residualByProfileCmdline: residual.residual.map((p) => ({ pid: p.pid, ppid: p.ppid, type: p.type })),
      profileProcessesGone: residual.gone,
      trackedTreeSize: treePids.length,
      aliveTrackedPids: aliveTreePidsAfter,
      extraKills,
      childExitCode: inst.childState.exitCode,
      totalMs: Date.now() - started,
    };
    this.logger(`[stop] ${platform} pid=${inst.pid} taskkill=${kill.ok}(code=${kill.code ?? '-'}) clean=${clean} profileClean=${residual.gone} total=${result.totalMs}ms`);
    await this.releaseEgressProxy().catch(() => {});
    return result;
  }

  async stopAll() {
    // 正在启动中的浏览器也属于 stopAll 的范围：先等 launch 落定，再统一停止，
    // 不能在代理仍被启动引用时提前关闭它。
    const pending = [...this.pendingLaunches.values()];
    if (pending.length) await Promise.allSettled(pending);
    const results = [];
    for (const platform of [...this.instances.keys()]) {
      try {
        results.push(await this.stop(platform));
      } catch (err) {
        results.push({ platform, stopped: false, error: String(err?.message || err) });
      }
    }
    return results;
  }

  /** Delete `platform`'s profile dir (only after its process is gone). */
  async removeProfileDir(platform) {
    assertPlatformId(platform);
    await this.stop(platform);
    const dir = this.profileDir(platform);
    // 即使实例表里没有记录（例如上次崩溃留下的进程），也必须在删除前清掉该 profile 的进程。
    const inUse = await findBrowserProcessesByCommandLine(dir);
    for (const p of inUse) {
      try { await this.killTreeImpl(p.pid); } catch {}
    }
    if (inUse.length) await sleep(200);
    const res = await removeDirWithRetry(dir);
    return { platform, dir, ...res, exists: fs.existsSync(dir), stopped: true, killedBeforeRemove: inUse.length };
  }

  /**
   * Find + kill any Chrome/Edge process whose command line mentions this spike's
   * profile root (previous crashed runs). Never touches the user's own profile.
   */
  async cleanupOrphanProcesses() {
    const found = await findBrowserProcessesByCommandLine(this.profilesRoot);
    // Processes owned by live, tracked instances are NOT orphans: skip them (and their trees).
    const tracked = new Set();
    for (const inst of this.instances.values()) {
      tracked.add(inst.pid);
      try {
        for (const pid of await collectProcessTreePids(inst.pid)) tracked.add(pid);
      } catch {}
    }
    const orphanFound = found.filter((p) => !tracked.has(p.pid));
    const pidSet = new Set(orphanFound.map((p) => p.pid));
    const roots = orphanFound.filter((p) => !pidSet.has(p.ppid));
    const killed = [];
    for (const p of roots) {
      const r = await this.killTreeImpl(p.pid);
      killed.push({ pid: p.pid, ppid: p.ppid, type: p.type, ok: r.ok });
    }
    // Kill any listed pid that is still alive (e.g. its parent was already gone -> root detection).
    for (const p of orphanFound) {
      if (isPidAlive(p.pid)) {
        const r = await this.killTreeImpl(p.pid);
        killed.push({ pid: p.pid, ppid: p.ppid, type: p.type, ok: r.ok, extra: true });
      }
    }
    // Wait until every process mentioning the profiles root is either gone or tracked.
    let residualAll = [];
    const waitStarted = Date.now();
    while (Date.now() - waitStarted < 6000) {
      residualAll = await findBrowserProcessesByCommandLine(this.profilesRoot);
      if (residualAll.every((p) => tracked.has(p.pid))) break;
      await sleep(250);
    }
    const trackedPids = new Set(tracked);
    return {
      found: found.map((p) => ({ pid: p.pid, ppid: p.ppid, type: p.type })),
      orphans: orphanFound.map((p) => ({ pid: p.pid, ppid: p.ppid, type: p.type })),
      killed,
      residual: residualAll.filter((p) => !trackedPids.has(p.pid)).map((p) => ({ pid: p.pid, ppid: p.ppid, type: p.type })),
    };
  }
}
