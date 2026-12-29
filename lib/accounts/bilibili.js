// Bilibili account adapter for the S3 spike.
// Login state is read only through the public nav API called from the page origin
// (credentials:'include' lets the browser attach its own session; we never read it)
// plus DOM header signals. Works are fetched from the public dynamic feed.
import { TopicBarError } from '../domain/errors.js';
import { sleep } from '../browser/process-utils.js';

const notLoggedIn = (sourceId, message, details) => new TopicBarError('NOT_LOGGED_IN', message, details)

export const id = 'bilibili';
export const label = 'B站';
export const homeUrl = 'https://www.bilibili.com/';
export const loginUrl = 'https://passport.bilibili.com/login';

const NAV_API = 'https://api.bilibili.com/x/web-interface/nav';
const FEED_API = 'https://api.bilibili.com/x/polymer/web-dynamic/v1/feed/space';

const TYPE_MAP = {
  DYNAMIC_TYPE_AV: 'video',
  DYNAMIC_TYPE_DRAW: 'image_text',
  DYNAMIC_TYPE_WORD: 'text',
  DYNAMIC_TYPE_ARTICLE: 'article',
  DYNAMIC_TYPE_FORWARD: 'repost',
};

function toHttps(u) {
  if (!u) return null;
  if (u.startsWith('//')) return `https:${u}`;
  if (u.startsWith('http://')) return `https://${u.slice(7)}`;
  return u;
}

function clean(s, max) {
  return String(s || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

const NAV_EXPR = `(async () => {
  try {
    const r = await fetch(${JSON.stringify(NAV_API)}, { credentials: 'include', headers: { accept: 'application/json' } });
    let j = null;
    try { j = await r.json(); } catch {}
    const d = (j && j.data) || {};
    return {
      ok: true,
      httpStatus: r.status,
      code: j ? j.code : null,
      message: j ? j.message : null,
      isLogin: !!(j && j.data && j.data.isLogin === true),
      hasMid: !!(d.mid && Number(d.mid) > 0),
      mid: d.mid ? String(d.mid) : null,
      uname: d.uname || null,
      level: d.level_info ? d.level_info.current_level : null,
    };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
})()`;

const DOM_EXPR = `(() => {
  const sel = ['.header-login-entry', '.bili-header .header-login-entry'];
  let loginEntry = null;
  let loginEntrySelector = null;
  for (const s of sel) { const el = document.querySelector(s); if (el) { loginEntry = el; loginEntrySelector = s; break; } }
  const loginText = (loginEntry && loginEntry.innerText ? loginEntry.innerText.trim().slice(0, 20) : null);
  let loginLinkVisible = false;
  if (!loginEntry) {
    const nodes = Array.from(document.querySelectorAll('a, button, div, span')).slice(0, 500);
    loginLinkVisible = nodes.some((el) => el.children.length === 0 && /^(登录|立即登录)$/.test((el.innerText || '').trim()));
  }
  const avatar = document.querySelector('.header-avatar-wrap, .bili-avatar, .header-entry-mini .bili-avatar');
  return {
    loginEntrySelector,
    loginEntryText: loginText,
    loginLinkVisible,
    avatarVisible: !!avatar,
    title: document.title,
    url: location.href,
  };
})()`;

/**
 * Detect bilibili login state on an already-open page (navigates to the home page).
 * @param {import('../cdp.mjs').PageSession} page
 */
export async function status(page) {
  const started = Date.now();
  const nav = await page.goto(homeUrl, { timeoutMs: 40000 });
  // Let the header render; do not fail the whole check if it is slow.
  await page.waitForFunction(`document.readyState === 'complete'`, { timeoutMs: 6000, intervalMs: 150 }).catch(() => {});
  const api = await page.evaluate(NAV_EXPR, { timeoutMs: 15000 });
  let dom = null;
  let domError = null;
  try {
    dom = await page.evaluate(DOM_EXPR, { timeoutMs: 8000 });
  } catch (err) {
    domError = String(err?.message || err);
  }
  const finalUrl = (await page.currentUrl()) || nav.url;
  const domLoginEntry = !!(dom && (dom.loginEntrySelector || dom.loginLinkVisible));
  const domAvatar = !!(dom && dom.avatarVisible);

  let state = 'unknown';
  let reason = '';
  let confidence = 'low';
  const apiOk = api && api.ok === true;
  const apiSaysLoggedOut = apiOk && api.httpStatus === 200 && (api.isLogin === false || api.code === -101);
  const apiSaysLoggedIn = apiOk && api.httpStatus === 200 && api.isLogin === true;

  if (apiSaysLoggedIn) {
    state = 'logged_in';
    confidence = domAvatar || domLoginEntry === false ? 'high' : 'medium';
    reason = `nav API code=${api.code} isLogin=true${domAvatar ? ' + 头像可见' : ''}`;
  } else if (apiSaysLoggedOut) {
    state = 'logged_out';
    confidence = domLoginEntry ? 'high' : 'medium';
    reason = `nav API code=${api.code} message=${api.message || ''}${domLoginEntry ? ' + 头部登录入口可见' : ''}`;
  } else if (!apiOk) {
    if (domLoginEntry) {
      state = 'logged_out';
      confidence = 'low';
      reason = `nav API 请求失败（${api?.error || 'unknown'}），仅 DOM 登录入口可见`;
    } else {
      reason = `nav API 请求失败（${api?.error || 'unknown'}），DOM 也无登录入口`;
    }
  } else {
    reason = `nav API 返回无法判定的结果（http=${api.httpStatus} code=${api.code} message=${api.message || ''}）`;
  }

  const account = apiSaysLoggedIn ? { mid: api.mid, uname: api.uname, level: api.level } : null;
  return {
    platform: id,
    state,
    reason,
    confidence,
    checkedAt: new Date().toISOString(),
    durationMs: Date.now() - started,
    url: finalUrl,
    account,
    signals: {
      api: apiOk
        ? { httpStatus: api.httpStatus, code: api.code, message: api.message, isLogin: api.isLogin, hasMid: api.hasMid, level: api.level }
        : { ok: false, error: api?.error || 'no result' },
      dom: dom ? { loginEntrySelector: dom.loginEntrySelector, loginEntryText: dom.loginEntryText, loginLinkVisible: dom.loginLinkVisible, avatarVisible: dom.avatarVisible, title: dom.title } : { error: domError },
    },
    checks: { apiSaysLoggedIn, apiSaysLoggedOut, domLoginEntry, domAvatar },
  };
}

/**
 * Normalize one raw dynamic-feed item (trimmed in-page) into a ContentItem-like record.
 * @param {object} raw
 * @param {string} fetchedAt ISO timestamp
 */
export function normalizeDynamicItem(raw, fetchedAt) {
  const archive = raw.archive || null;
  const opus = raw.opus || null;
  const stat = raw.stat || {};
  const num = (v) => (v === null || v === undefined || Number.isNaN(Number(v)) ? 0 : Number(v));
  const title = clean(archive?.title || opus?.title || opus?.summary || raw.descText || `动态 ${raw.id_str}`, 200);
  const summary = clean(archive?.desc || opus?.summary || raw.descText || '', 500);
  // Video/article items carry a jump_url; opus/text/draw items may not, so fall back to
  // the public dynamic detail page (t.bilibili.com/<id>).
  const url = toHttps(archive?.jump_url || opus?.jump_url || raw.basicJumpUrl) || `https://t.bilibili.com/${raw.id_str}`;
  const pubTs = raw.author?.pub_ts ? Number(raw.author.pub_ts) : null;
  const missing = ['like', 'comment', 'forward', 'coin', 'favorite'].filter((k) => stat[k] === null || stat[k] === undefined);
  return {
    platform: id,
    nativeId: String(raw.id_str),
    type: TYPE_MAP[raw.type] || 'other',
    rawType: raw.type,
    title,
    summary,
    url,
    author: { name: raw.author?.name || null, mid: raw.author?.mid || null },
    publishedAt: pubTs ? new Date(pubTs * 1000).toISOString() : null,
    stats: {
      like: num(stat.like),
      comment: num(stat.comment),
      forward: num(stat.forward),
      coin: num(stat.coin),
      favorite: num(stat.favorite),
    },
    statsMissing: missing,
    fetchedAt,
  };
}

const FEED_EXPR = (mid, limit, offset = '') => `(async () => {
  const url = ${JSON.stringify(FEED_API)} + '?host_mid=' + encodeURIComponent(${JSON.stringify(String(mid))}) + '&features=itemOpusStyle&offset=' + encodeURIComponent(${JSON.stringify(String(offset ?? ''))});
  try {
    const r = await fetch(url, { credentials: 'include', headers: { accept: 'application/json' } });
    let j = null;
    try { j = await r.json(); } catch {}
    const items = (j && j.data && j.data.items) || [];
    const trimmed = items.slice(0, ${Number(limit) || 20}).map((it) => {
      const m = it.modules || {};
      const dyn = m.module_dynamic || {};
      const major = dyn.major || {};
      const st = m.module_stat || {};
      const au = m.module_author || {};
      const count = (o) => (o && typeof o.count === 'number' ? o.count : null);
      return {
        id_str: it.id_str,
        type: it.type,
        author: { name: au.name || null, mid: au.mid != null ? String(au.mid) : null, pub_ts: au.pub_ts || null },
        descText: (dyn.desc && dyn.desc.text) || null,
        archive: major.archive ? { title: major.archive.title || null, desc: major.archive.desc || null, bvid: major.archive.bvid || null, jump_url: major.archive.jump_url || null, duration_text: major.archive.duration_text || null } : null,
        opus: major.opus ? { title: major.opus.title || null, summary: major.opus.summary ? major.opus.summary.text : null, jump_url: major.opus.jump_url || null } : null,
        basicJumpUrl: (it.basic && it.basic.jump_url) || null,
        stat: { like: count(st.like), comment: count(st.comment), forward: count(st.forward), coin: count(st.coin), favorite: count(st.favorite) },
      };
    });
    return {
      ok: true,
      httpStatus: r.status,
      code: j ? j.code : null,
      message: j ? j.message : null,
      total: (j && j.data && typeof j.data.total === 'number') ? j.data.total : items.length,
      hasMore: !!(j && j.data && j.data.has_more),
      offset: (j && j.data && j.data.offset) || null,
      items: trimmed,
    };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
})()`;

const PROFILE_EXPR = (mid) => `(async () => {
  const id = encodeURIComponent(${JSON.stringify(String(mid))});
  try {
    const [cardRes, relRes, feedRes] = await Promise.all([
      fetch('https://api.bilibili.com/x/web-interface/card?mid=' + id, { credentials: 'include', headers: { accept: 'application/json' } }),
      fetch('https://api.bilibili.com/x/relation/stat?vmid=' + id, { credentials: 'include', headers: { accept: 'application/json' } }),
      fetch('https://api.bilibili.com/x/polymer/web-dynamic/v1/feed/space?host_mid=' + id + '&features=itemOpusStyle', { credentials: 'include', headers: { accept: 'application/json' } }).catch(() => null),
    ]);
    let cardJson = null; let relJson = null; let feedJson = null;
    try { cardJson = await cardRes.json(); } catch {}
    try { relJson = await relRes.json(); } catch {}
    try { feedJson = feedRes ? await feedRes.json() : null; } catch {}
    return {
      ok: true,
      httpStatus: cardRes.status,
      code: cardJson ? cardJson.code : null,
      message: cardJson ? cardJson.message : null,
      card: (cardJson && cardJson.data && cardJson.data.card) || {},
      relation: (relJson && relJson.data) || {},
      feedTotal: (feedJson && feedJson.data && typeof feedJson.data.total === 'number') ? feedJson.data.total : null,
    };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
})()`;

/** 读取当前登录账号完整资料（公开 card + relation 接口；字段缺失时保留 null 而不伪造）。 */
export async function profile(page, { mid = null, precomputedStatus = null } = {}) {
  let st = precomputedStatus;
  let resolvedMid = mid ? String(mid) : null;
  if (!resolvedMid) {
    st = st || (await status(page));
    if (st.state !== 'logged_in') {
      throw notLoggedIn(id, 'B站资料同步需要登录态；公开资料请传入 mid', { state: st.state, reason: st.reason });
    }
    resolvedMid = st.account?.mid;
  }
  const midValue = resolvedMid;
  if (!midValue) throw new TopicBarError('ACCOUNT_ID_MISSING', '未提供 B站 mid，无法读取公开资料', { sourceId: id });
  const res = await page.evaluate(PROFILE_EXPR(midValue), { timeoutMs: 20000 });
  if (!res || !res.ok) {
    throw new TopicBarError('NETWORK_ERROR', `B站资料接口请求失败：${res?.error || 'unknown'}`, { sourceId: id });
  }
  if (res.httpStatus !== 200 || res.code !== 0) {
    throw new TopicBarError('PLATFORM_API_ERROR', `B站资料接口返回 http=${res.httpStatus} code=${res.code} message=${res.message || ''}`, {
      sourceId: id,
      details: { httpStatus: res.httpStatus, code: res.code, message: res.message, mid: midValue },
    });
  }
  const card = res.card || {};
  const rel = res.relation || {};
  const n = (v) => {
    const num = Number(v);
    return v !== null && v !== undefined && v !== '' && Number.isFinite(num) ? num : null;
  };
  const feedTotal = n(res.feedTotal);
  const verified = Boolean(
    (card.Official && Number(card.Official.role) > 0)
    || (card.official_verify && (card.official_verify.type === 1 || card.official_verify.desc)),
  );
  return {
    platform: id,
    nativeId: String(midValue),
    handle: String(midValue),
    displayName: clean(card.name ?? st?.account?.uname, 100) || null,
    avatarUrl: toHttps(card.face) || null,
    bio: clean(card.sign, 500) || null,
    profileUrl: `https://space.bilibili.com/${midValue}`,
    followers: n(card.fans ?? rel.follower),
    following: n(card.attention ?? rel.following),
    worksCount: feedTotal,
    verified,
    fetchedAt: new Date().toISOString(),
    raw: { card, relation: rel, feedTotal: res.feedTotal ?? null },
  };
}

/**
 * Minimal works list.
 * - explicit `mid` -> public dynamic feed (works while logged out)
 * - no `mid` -> requires logged_in; uses the account's own mid from status()
 * @param {import('../cdp.mjs').PageSession} page
 * @param {{mid?: string|number, limit?: number, precomputedStatus?: object}} [opts]
 */
export async function works(page, { mid = null, limit = 20, precomputedStatus = null } = {}) {
  const fetchedAt = new Date().toISOString();
  let resolvedMid = mid ? String(mid) : null;
  let source = 'public-feed';
  if (!resolvedMid) {
    const st = precomputedStatus || (await status(page));
    if (st.state !== 'logged_in') {
      throw notLoggedIn(id, 'B站作品同步（当前账号）需要登录态：未登录时请传入公开 mid 或先登录', {
        state: st.state,
        reason: st.reason,
      });
    }
    resolvedMid = st.account?.mid || null;
    if (!resolvedMid) {
      throw new TopicBarError('ACCOUNT_ID_MISSING', 'B站登录态已确认但 nav API 未返回 mid，无法定位作品列表', { sourceId: id });
    }
    source = 'logged-in-feed';
  }
  // The feed fetch must run on the bilibili origin (relative same-site + credentials).
  const cur = await page.currentUrl();
  if (!cur || !/^https:\/\/(www\.)?bilibili\.com\//.test(cur)) {
    await page.goto(homeUrl, { timeoutMs: 40000 });
  }
  // 翻页直到达到 limit、无更多数据或服务端不再返回新 offset。
  // Fresh profiles are briefly held by B站 risk control after the first home-page visit:
  // the feed answers -352 or code 0 with zero items until the anti-bot cookies settle
  // (measured ~5-8s). Poll with a bounded deadline; the final code-0 empty answer is
  // accepted as a genuinely empty feed.
  const max = Number.isFinite(Number(limit)) && Number(limit) > 0 ? Math.min(Math.floor(Number(limit)), 100) : 20;
  const items = [];
  const seen = new Set();
  let offset = '';
  let hasMore = false;
  let totalOnPage = 0;
  let attempts = 0;
  let lastOffset = null;
  while (items.length < max && attempts < 8) {
    attempts++;
    const deadline = Date.now() + (attempts === 1 ? 16000 : 8000);
    let res = null;
    let pageAttempts = 0;
    while (pageAttempts < 14) {
      pageAttempts++;
      res = await page.evaluate(FEED_EXPR(resolvedMid, max - items.length, offset), { timeoutMs: 20000 });
      if (!res || !res.ok) break;
      const transient = attempts === 1 && (res.code === -352 || (res.httpStatus === 200 && res.code === 0 && (res.items || []).length === 0));
      if (!transient) break;
      if (Date.now() + 1200 >= deadline) break;
      await sleep(1200);
    }
    if (!res || !res.ok) {
      throw new TopicBarError('NETWORK_ERROR', `B站动态接口请求失败：${res?.error || 'unknown'}`, { sourceId: id, details: { mid: resolvedMid } });
    }
    if (res.httpStatus !== 200 || res.code !== 0) {
      const code = res.httpStatus === 412 || res.code === -412 || res.code === -352 ? 'RATE_LIMITED_OR_RISK' : 'PLATFORM_API_ERROR';
      throw new TopicBarError(code, `B站动态接口返回 http=${res.httpStatus} code=${res.code} message=${res.message || ''}`, {
        sourceId: id,
        details: { httpStatus: res.httpStatus, code: res.code, message: res.message, mid: resolvedMid },
      });
    }
    const pageItems = (res.items || []).map((raw) => normalizeDynamicItem(raw, fetchedAt));
    for (const item of pageItems) {
      if (seen.has(item.nativeId)) continue;
      seen.add(item.nativeId);
      items.push(item);
      if (items.length >= max) break;
    }
    totalOnPage = res.total;
    hasMore = !!res.hasMore;
    lastOffset = res.offset ?? null;
    if (!hasMore || !res.offset || res.offset === offset || pageItems.length === 0) break;
    offset = res.offset;
  }
  return {
    platform: id,
    mid: resolvedMid,
    source,
    count: items.length,
    totalOnPage,
    hasMore,
    offset: lastOffset,
    attempts,
    fetchedAt,
    items,
  };
}

export default { id, label, homeUrl, loginUrl, status, profile, works, normalizeDynamicItem };
