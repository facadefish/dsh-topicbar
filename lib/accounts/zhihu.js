// Zhihu account adapter for the S3 spike (the "DOM-simple" second platform).
// Logged-out is decisive without any login: www.zhihu.com redirects to /signin,
// the signin form is present, and /api/v4/me answers 401 AuthenticationInvalidRequest.
// Logged-in works sync is implemented as a best-effort API call and is NOT verified
// live (no human login was performed); see REPORT.md.
import { TopicBarError } from '../domain/errors.js';

const notLoggedIn = (sourceId, message, details) => new TopicBarError('NOT_LOGGED_IN', message, details)

export const id = 'zhihu';
export const label = '知乎';
export const homeUrl = 'https://www.zhihu.com/';
export const loginUrl = 'https://www.zhihu.com/signin?next=%2F';

const ME_EXPR = `(async () => {
  try {
    const r = await fetch('/api/v4/me', { credentials: 'include', headers: { accept: 'application/json' } });
    let j = null;
    try { j = await r.json(); } catch {}
    return {
      ok: true,
      httpStatus: r.status,
      hasId: !!(j && j.id),
      id: j && j.id != null ? String(j.id) : null,
      urlToken: (j && j.url_token) || null,
      name: (j && j.name) || null,
      errorName: (j && j.error && j.error.name) || null,
      errorCode: (j && j.error && j.error.code) || null,
      keys: j ? Object.keys(j).slice(0, 10) : [],
    };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
})()`;

const DOM_EXPR = `(() => {
  const path = location.pathname || '';
  const inputs = Array.from(document.querySelectorAll('form input, input')).slice(0, 30);
  const hasUsername = inputs.some((i) => i.name === 'username' || i.name === 'digits' || /手机号|验证码/.test(i.placeholder || ''));
  const buttons = Array.from(document.querySelectorAll('button')).slice(0, 30).map((b) => (b.innerText || '').trim());
  const hasLoginButton = buttons.some((t) => /^(登录\\/注册|登录|注册)$/.test(t));
  const hasSigninForm = !!document.querySelector('form') && hasUsername;
  const hasUserAvatar = !!document.querySelector('.AppHeader-userInfo, .AppHeader-profile, .AppHeader-userInfo img, .AppHeader-userLink');
  return {
    url: location.href,
    title: document.title,
    onSigninUrl: /\\/signin\\b/.test(path),
    hasSigninForm,
    hasLoginButton,
    hasUserAvatar,
    buttonSample: buttons.slice(0, 6),
  };
})()`;

/**
 * Detect zhihu login state on an already-open page (navigates to home).
 * @param {import('../cdp.mjs').PageSession} page
 */
export async function status(page) {
  const started = Date.now();
  const nav = await page.goto(homeUrl, { timeoutMs: 40000 });
  await page.waitForFunction(`document.readyState === 'complete'`, { timeoutMs: 6000, intervalMs: 150 }).catch(() => {});
  const api = await page.evaluate(ME_EXPR, { timeoutMs: 15000 });
  let dom = null;
  let domError = null;
  try {
    dom = await page.evaluate(DOM_EXPR, { timeoutMs: 8000 });
  } catch (err) {
    domError = String(err?.message || err);
  }
  const finalUrl = (await page.currentUrl()) || nav.url;
  const apiOk = api && api.ok === true;
  const apiSaysLoggedIn = apiOk && api.httpStatus === 200 && api.hasId === true;
  const apiSaysLoggedOut = apiOk && (api.httpStatus === 401 || api.errorName === 'AuthenticationInvalidRequest');
  const domSignin = !!(dom && (dom.onSigninUrl || dom.hasSigninForm));
  const domAvatar = !!(dom && dom.hasUserAvatar);

  let state = 'unknown';
  let reason = '';
  let confidence = 'low';
  if (apiSaysLoggedIn) {
    state = 'logged_in';
    confidence = domAvatar ? 'high' : 'medium';
    reason = `GET /api/v4/me → HTTP 200 且返回账号 id${domAvatar ? ' + 头像可见' : ''}`;
  } else if (apiSaysLoggedOut) {
    state = 'logged_out';
    confidence = domSignin ? 'high' : 'medium';
    reason = `GET /api/v4/me → HTTP ${api.httpStatus}${api.errorName ? ` (${api.errorName})` : ''}${domSignin ? ' + 跳转/呈现登录页' : ''}`;
  } else if (apiOk && domSignin) {
    state = 'logged_out';
    confidence = 'low';
    reason = `GET /api/v4/me 返回无法判定（HTTP ${api.httpStatus}），但页面为登录页（${dom.onSigninUrl ? 'URL /signin' : '登录表单可见'}）`;
  } else if (!apiOk) {
    reason = `GET /api/v4/me 请求失败（${api?.error || 'unknown'}）`;
  } else {
    reason = `GET /api/v4/me 返回无法判定的结果（HTTP ${api.httpStatus}）`;
  }

  const account = apiSaysLoggedIn ? { id: api.id, urlToken: api.urlToken, name: api.name } : null;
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
        ? { httpStatus: api.httpStatus, hasId: api.hasId, errorName: api.errorName, errorCode: api.errorCode, keys: api.keys }
        : { ok: false, error: api?.error || 'no result' },
      dom: dom
        ? { onSigninUrl: dom.onSigninUrl, hasSigninForm: dom.hasSigninForm, hasLoginButton: dom.hasLoginButton, hasUserAvatar: dom.hasUserAvatar, title: dom.title, buttonSample: dom.buttonSample }
        : { error: domError },
    },
    checks: { apiSaysLoggedIn, apiSaysLoggedOut, domSignin, domAvatar },
  };
}

const ARTICLES_EXPR = (urlToken, limit, offset = 0) => `(async () => {
  const url = 'https://www.zhihu.com/api/v4/members/' + encodeURIComponent(${JSON.stringify(String(urlToken))})
    + '/articles?limit=' + ${Number(limit) || 20}
    + '&offset=' + ${Number(offset) || 0}
    + '&include=data[*].title,excerpt,created,updated,voteup_count,comment_count';
  try {
    const r = await fetch(url, { credentials: 'include', headers: { accept: 'application/json' } });
    let j = null;
    try { j = await r.json(); } catch {}
    const data = (j && Array.isArray(j.data)) ? j.data : [];
    return {
      ok: true,
      httpStatus: r.status,
      errorName: (j && j.error && (j.error.name || j.error.message)) || null,
      paging: (j && j.paging) || null,
      items: data.slice(0, ${Number(limit) || 20}).map((a) => ({
        id: a.id != null ? String(a.id) : null,
        title: a.title || null,
        excerpt: a.excerpt || null,
        created: a.created || null,
        updated: a.updated || null,
        voteup_count: typeof a.voteup_count === 'number' ? a.voteup_count : null,
        comment_count: typeof a.comment_count === 'number' ? a.comment_count : null,
        authorName: a.author && a.author.name ? a.author.name : null,
        urlToken: (a.author && a.author.url_token) || null,
      })),
    };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
})()`;

const PROFILE_EXPR = (urlToken) => `(async () => {
  const include = 'follower_count,following_count,articles_count,answer_count,question_count,voteup_count,thanked_count,description,is_org';
  const url = '/api/v4/members/' + encodeURIComponent(${JSON.stringify(String(urlToken))}) + '?include=' + encodeURIComponent(include);
  try {
    const r = await fetch(url, { credentials: 'include', headers: { accept: 'application/json' } });
    let j = null;
    try { j = await r.json(); } catch {}
    return {
      ok: true,
      httpStatus: r.status,
      errorName: (j && j.error && (j.error.name || j.error.message)) || null,
      data: j || {},
    };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
})()`;

/** 读取当前登录账号完整资料（/api/v4/members/<url_token>?include=...）。 */
export async function profile(page, { precomputedStatus = null } = {}) {
  const st = precomputedStatus || (await status(page));
  if (st.state !== 'logged_in') {
    throw notLoggedIn(id, '知乎资料同步需要登录态', { state: st.state, reason: st.reason });
  }
  const urlToken = st.account?.urlToken;
  if (!urlToken) throw new TopicBarError('ACCOUNT_ID_MISSING', '知乎登录态已确认但 /api/v4/me 未返回 url_token，无法读取资料', { sourceId: id });
  const res = await page.evaluate(PROFILE_EXPR(urlToken), { timeoutMs: 20000 });
  if (!res || !res.ok) {
    throw new TopicBarError('NETWORK_ERROR', `知乎资料接口请求失败：${res?.error || 'unknown'}`, { sourceId: id });
  }
  if (res.httpStatus !== 200) {
    throw new TopicBarError('PLATFORM_API_ERROR', `知乎资料接口返回 HTTP ${res.httpStatus}${res.errorName ? ` (${res.errorName})` : ''}`, {
      sourceId: id,
      details: { httpStatus: res.httpStatus, errorName: res.errorName },
    });
  }
  const d = res.data || {};
  const n = (v) => {
    const num = Number(v);
    return v !== null && v !== undefined && v !== '' && Number.isFinite(num) ? num : null;
  };
  const articles = n(d.articles_count);
  const answers = n(d.answer_count);
  const worksCount = (articles !== null || answers !== null) ? (articles ?? 0) + (answers ?? 0) : null;
  return {
    platform: id,
    nativeId: String(d.id ?? st.account?.id ?? ''),
    handle: String(d.url_token ?? urlToken),
    displayName: String(d.name ?? st.account?.name ?? '').trim().slice(0, 100) || null,
    avatarUrl: d.avatar_url ?? null,
    bio: String(d.headline ?? d.description ?? '').replace(/\s+/g, ' ').trim().slice(0, 500) || null,
    profileUrl: `https://www.zhihu.com/people/${d.url_token ?? urlToken}`,
    followers: n(d.follower_count),
    following: n(d.following_count),
    worksCount,
    verified: Boolean(d.is_org || d.org_verify_status || d.is_verified),
    fetchedAt: new Date().toISOString(),
    raw: d,
  };
}

export function normalizeArticle(raw, fetchedAt, authorFallback = {}) {
  const num = (v) => (typeof v === 'number' && !Number.isNaN(v) ? v : 0);
  const missing = [];
  if (raw.voteup_count === null || raw.voteup_count === undefined) missing.push('like');
  if (raw.comment_count === null || raw.comment_count === undefined) missing.push('comment');
  missing.push('forward', 'coin', 'favorite');
  return {
    platform: id,
    nativeId: String(raw.id),
    type: 'article',
    rawType: 'article',
    title: String(raw.title || '').replace(/\s+/g, ' ').trim().slice(0, 200),
    summary: String(raw.excerpt || '').replace(/\s+/g, ' ').trim().slice(0, 500),
    url: `https://zhuanlan.zhihu.com/p/${raw.id}`,
    author: { name: raw.authorName || authorFallback.name || null, urlToken: raw.urlToken || authorFallback.urlToken || null },
    publishedAt: raw.created ? new Date(Number(raw.created) * 1000).toISOString() : null,
    stats: {
      like: num(raw.voteup_count),
      comment: num(raw.comment_count),
      forward: 0,
      coin: 0,
      favorite: 0,
    },
    statsMissing: missing,
    fetchedAt,
  };
}

/**
 * Minimal works list for zhihu: requires logged_in; logged_out throws NOT_LOGGED_IN.
 * Best-effort logged-in path: members/<url_token>/articles API. NOT verified live.
 * @param {import('../cdp.mjs').PageSession} page
 * @param {{limit?: number, precomputedStatus?: object}} [opts]
 */
export async function works(page, { limit = 20, precomputedStatus = null } = {}) {
  const fetchedAt = new Date().toISOString();
  const st = precomputedStatus || (await status(page));
  if (st.state !== 'logged_in') {
    throw notLoggedIn(id, '知乎作品同步需要登录态：当前为未登录（登录页 + /api/v4/me 401）', {
      state: st.state,
      reason: st.reason,
    });
  }
  const urlToken = st.account?.urlToken;
  if (!urlToken) {
    throw new TopicBarError('ACCOUNT_ID_MISSING', '知乎登录态已确认但 /api/v4/me 未返回 url_token，无法拉取作品', { sourceId: id });
  }
  const max = Number.isFinite(Number(limit)) && Number(limit) > 0 ? Math.min(Math.floor(Number(limit)), 100) : 20;
  const items = [];
  const seen = new Set();
  let offset = 0;
  let hasMore = false;
  let pages = 0;
  while (items.length < max && pages < 8) {
    pages++;
    const res = await page.evaluate(ARTICLES_EXPR(urlToken, max - items.length, offset), { timeoutMs: 20000 });
    if (!res || !res.ok) {
      throw new TopicBarError('NETWORK_ERROR', `知乎作品接口请求失败：${res?.error || 'unknown'}`, { sourceId: id });
    }
    if (res.httpStatus !== 200) {
      throw new TopicBarError('PLATFORM_API_ERROR', `知乎作品接口返回 HTTP ${res.httpStatus}${res.errorName ? ` (${res.errorName})` : ''}；登录态下的作品抓取尚未实测，可能需要页面 DOM 抓取兜底`, {
        sourceId: id,
        details: { httpStatus: res.httpStatus, errorName: res.errorName },
      });
    }
    const pageRaw = (res.items || []).filter((r) => r.id);
    for (const raw of pageRaw) {
      const item = normalizeArticle(raw, fetchedAt, { urlToken });
      if (seen.has(item.nativeId)) continue;
      seen.add(item.nativeId);
      items.push(item);
      if (items.length >= max) break;
    }
    hasMore = !!(res.paging && res.paging.is_end === false);
    if (!hasMore || pageRaw.length === 0) break;
    offset += pageRaw.length;
  }
  return {
    platform: id,
    urlToken,
    source: 'api-v4-members-articles',
    unverified: true,
    count: items.length,
    hasMore,
    fetchedAt,
    items,
  };
}

export default { id, label, homeUrl, loginUrl, status, profile, works, normalizeArticle };
