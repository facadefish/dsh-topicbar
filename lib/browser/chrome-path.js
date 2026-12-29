// Resolve a system Chromium-family browser executable (Chrome / Edge).
// Order: TOPICBAR_BROWSER env override -> well-known fixed paths -> PATH.
import fs from 'node:fs';
import path from 'node:path';

function isFile(p) {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

function push(list, p, kind, source) {
  if (p) list.push({ path: path.normalize(p), kind, source });
}

/** Candidate list in priority order. Pure function, useful for tests/reports. */
export function browserCandidates({ platform = process.platform, env = process.env } = {}) {
  const list = [];
  if (env.TOPICBAR_BROWSER) push(list, env.TOPICBAR_BROWSER, 'custom', 'env:TOPICBAR_BROWSER');

  if (platform === 'win32') {
    const pf = env.ProgramFiles || 'C:\\Program Files';
    const pf86 = env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    const local = env.LOCALAPPDATA || '';
    push(list, path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'), 'chrome', 'fixed');
    push(list, path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'), 'chrome', 'fixed');
    push(list, local && path.join(local, 'Google', 'Chrome', 'Application', 'chrome.exe'), 'chrome', 'fixed');
    push(list, path.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'), 'msedge', 'fixed');
    push(list, path.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'), 'msedge', 'fixed');
    push(list, local && path.join(local, 'Microsoft', 'Edge', 'Application', 'msedge.exe'), 'msedge', 'fixed');
  } else if (platform === 'darwin') {
    push(list, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'chrome', 'fixed');
    push(list, '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', 'msedge', 'fixed');
    push(list, '/Applications/Chromium.app/Contents/MacOS/Chromium', 'chromium', 'fixed');
  } else {
    push(list, '/usr/bin/google-chrome', 'chrome', 'fixed');
    push(list, '/usr/bin/google-chrome-stable', 'chrome', 'fixed');
    push(list, '/usr/bin/chromium', 'chromium', 'fixed');
    push(list, '/usr/bin/chromium-browser', 'chromium', 'fixed');
    push(list, '/usr/bin/microsoft-edge', 'msedge', 'fixed');
  }
  return list;
}

function pathCandidates({ platform, env }) {
  const list = [];
  const names =
    platform === 'win32'
      ? ['chrome.exe', 'msedge.exe']
      : platform === 'darwin'
        ? ['google-chrome', 'chromium', 'microsoft-edge']
        : ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'chrome'];
  const pathVar = env.PATH || env.Path || '';
  for (const dir of pathVar.split(path.delimiter)) {
    if (!dir) continue;
    for (const name of names) {
      push(list, path.join(dir, name), name.includes('edge') ? 'msedge' : 'chrome', 'PATH');
    }
  }
  return list;
}

/**
 * Find the first existing browser executable.
 * @returns {{path:string, kind:string, source:string, checked:number}|null}
 */
export function findBrowserExecutable({ platform = process.platform, env = process.env } = {}) {
  const fixed = browserCandidates({ platform, env });
  let checked = 0;
  for (const c of fixed) {
    checked++;
    if (isFile(c.path)) return { ...c, checked };
  }
  for (const c of pathCandidates({ platform, env })) {
    checked++;
    if (isFile(c.path)) return { ...c, checked };
  }
  return null;
}
