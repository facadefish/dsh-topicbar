// Local session marker (our own file inside the platform profile dir).
// It stores no site credentials: only "this profile has completed a login before",
// so a later logged_out status can be reported as `expired` instead of fresh `logged_out`.
// The marker lives inside `.profiles/<platform>/`, so logout (delete profile dir) removes it.
import fs from 'node:fs';
import path from 'node:path';

export const MARKER_FILENAME = '.topicbar-session.json';

export function markerPath(profileDir) {
  return path.join(profileDir, MARKER_FILENAME);
}

/** @returns {{sawLogin: boolean, lastLoginAt: string|null}|null} */
export function readMarker(profileDir) {
  try {
    const j = JSON.parse(fs.readFileSync(markerPath(profileDir), 'utf8'));
    if (j && j.sawLogin === true) return { sawLogin: true, lastLoginAt: j.lastLoginAt || null };
  } catch {
    // missing or unreadable marker == never logged in
  }
  return null;
}

export function writeMarker(profileDir, { platform }) {
  fs.mkdirSync(profileDir, { recursive: true });
  const data = { version: 1, platform, sawLogin: true, lastLoginAt: new Date().toISOString() };
  fs.writeFileSync(markerPath(profileDir), JSON.stringify(data, null, 2));
  return data;
}

export function clearMarker(profileDir) {
  fs.rmSync(markerPath(profileDir), { force: true });
}

/**
 * Pure state refinement: a logged_out observation on a profile that logged in before
 * means the site session expired. logged_in / unknown are returned unchanged.
 * @param {{state: string, reason: string}} result
 * @param {{sawLogin: boolean, lastLoginAt: string|null}|null} marker
 */
export function applySessionMarker(result, marker) {
  if (result.state === 'logged_out' && marker && marker.sawLogin === true) {
    return {
      ...result,
      state: 'expired',
      reason: `本地会话标记显示该 profile 曾登录（${marker.lastLoginAt || '时间未知'}），当前站点为未登录态：${result.reason}`,
      marker: { sawLogin: true, lastLoginAt: marker.lastLoginAt || null },
    };
  }
  return {
    ...result,
    marker: marker ? { sawLogin: true, lastLoginAt: marker.lastLoginAt || null } : null,
  };
}
