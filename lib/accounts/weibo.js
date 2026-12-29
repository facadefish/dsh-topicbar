// 微博账号适配器：登录态检测、资料读取、最近作品（登录态页面内 API）。
// 只通过浏览器页面自身会话发请求，不读取 Cookie/Storage。
import { TopicBarError } from '../domain/errors.js'
import {
  cleanText, loginDescriptor, makeMeta, normalizeWorkList, notLoggedIn, pageOf,
  parseCount, parseFailure, validateLimit,
} from './common.js'

export const id = 'weibo'
export const label = '微博'
export const homeUrl = 'https://weibo.com/'
export const loginUrl = 'https://passport.weibo.com/sso/signin'

export const meta = makeMeta(id, { name: label, homeUrl, loginUrl })

const STATUS_EXPR = `(async () => {
  const out = { url: location.href };
  try {
    const cfg = window.$CONFIG || {};
    out.uid = cfg.uid ? String(cfg.uid) : (cfg.user && cfg.user.id ? String(cfg.user.id) : null);
  } catch (e) { out.uid = null; }
  const body = String(document.body && document.body.innerText || '').slice(0, 6000);
  out.loginUrl = /passport\\.weibo\\.com|login\\.sina\\.com\\.cn|\\/login\\.php/i.test(out.url);
  out.loginWord = /(登录|立即登录|扫码登录)/.test(body);
  out.avatar = !!document.querySelector('.woo-avatar-main, .avator, img[src*="tvax"]');
  out.profileLink = (() => {
    const a = document.querySelector('a[href*="/u/"], a[href*="weibo.com/"]');
    return a ? a.getAttribute('href') : null;
  })();
  out.api = null;
  if (out.uid) {
    try {
      const r = await fetch('https://weibo.com/ajax/profile/info?uid=' + encodeURIComponent(out.uid), {
        credentials: 'include', headers: { accept: 'application/json' }
      });
      let j = null;
      try { j = await r.json(); } catch {}
      const u = j && j.data && j.data.user;
      out.api = {
        ok: r.status === 200 && !!u,
        httpStatus: r.status,
        uid: u ? String(u.idstr || u.id || '') : null,
        screenName: u ? (u.screen_name || null) : null,
        avatar: u ? (u.avatar_hd || u.profile_image_url || null) : null,
        followers: u ? u.followers_count : null,
        following: u ? u.friends_count : null,
        posts: u ? u.statuses_count : null,
        description: u ? (u.description || null) : null,
        verified: u ? !!u.verified : false,
      };
    } catch (e) { out.api = { ok: false, error: String(e && e.message || e) }; }
  }
  return out;
})()`

const PROFILE_EXPR = (uid) => `(async () => {
  const out = { api: null, dom: null };
  const u = ${JSON.stringify(uid || null)};
  try {
    const r = await fetch('https://weibo.com/ajax/profile/info' + (u ? '?uid=' + encodeURIComponent(u) : ''), {
      credentials: 'include', headers: { accept: 'application/json' }
    });
    let j = null;
    try { j = await r.json(); } catch {}
    const d = j && j.data && j.data.user;
    if (d) {
      out.api = {
        httpStatus: r.status,
        id: d.idstr || (d.id != null ? String(d.id) : null),
        screenName: d.screen_name || null,
        avatar: d.avatar_hd || d.profile_image_url || null,
        description: d.description || null,
        followers: d.followers_count,
        following: d.friends_count,
        posts: d.statuses_count,
        verified: !!d.verified,
        profileUrl: d.profile_url || null,
      };
    } else {
      out.api = { httpStatus: r.status, error: 'empty profile payload' };
    }
  } catch (e) { out.api = { error: String(e && e.message || e) }; }
  try {
    const txt = (sel) => { const el = document.querySelector(sel); return el ? (el.innerText || '').trim() : null; };
    const img = document.querySelector('.ProfileHeaderInfo .woo-avatar-main img, .ProfileHeaderInfo img, .woo-avatar-main img');
    out.dom = {
      name: txt('.ProfileHeaderName, [class*="ProfileHeaderName"]'),
      description: txt('[class*="ProfileHeaderInfo"] [class*="desc"], .ProfileHeaderInfo .description'),
      avatar: img ? img.getAttribute('src') : null,
      profileUrl: location.href,
      text: String(document.body && document.body.innerText || '').slice(0, 2000),
    };
  } catch (e) { out.dom = { error: String(e && e.message || e) }; }
  return out;
})()`

const WORKS_EXPR = (uid, pageNo = 1) => `(async () => {
  try {
    const r = await fetch('https://weibo.com/ajax/statuses/mymblog?uid=' + encodeURIComponent(${JSON.stringify(String(uid))}) + '&page=${Number(pageNo)}&feature=0', {
      credentials: 'include', headers: { accept: 'application/json' }
    });
    let j = null;
    try { j = await r.json(); } catch {}
    const list = j && j.data && Array.isArray(j.data.list) ? j.data.list : [];
    return {
      ok: r.status === 200,
      httpStatus: r.status,
      total: list.length,
      items: list.map((m) => ({
        id: m.idstr || (m.id != null ? String(m.id) : null),
        text: m.text_raw || m.text || '',
        created_at: m.created_at || null,
        attitudes_count: m.attitudes_count,
        comments_count: m.comments_count,
        reposts_count: m.reposts_count,
        authorName: m.user && m.user.screen_name ? m.user.screen_name : null,
        authorAvatar: m.user && (m.user.avatar_hd || m.user.profile_image_url) || null,
      })).filter((m) => m.id),
    };
  } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
})()`

async function waitReady(page) {
  if (typeof page.waitForFunction === 'function') {
    await page.waitForFunction('document.readyState === "complete"', { timeoutMs: 6000, intervalMs: 150 }).catch(() => {})
  }
}

async function status(ctx) {
  const page = pageOf(ctx)
  const started = Date.now()
  const nav = await page.goto(homeUrl, { timeoutMs: 40000 }).catch((e) => ({ url: '', error: String(e?.message ?? e) }))
  await waitReady(page)
  const signal = await page.evaluate(STATUS_EXPR, { timeoutMs: 15000 })
  const apiOk = signal?.api?.ok === true
  let state = 'unknown'
  let reason = '微博页面信号不足'
  let confidence = 'low'
  if (apiOk) {
    state = 'logged_in'
    confidence = signal.avatar ? 'high' : 'medium'
    reason = '页面内 profile/info 返回账号资料'
  } else if (signal?.loginUrl || signal?.loginWord) {
    state = 'logged_out'
    confidence = signal.loginUrl ? 'high' : 'medium'
    reason = signal.loginUrl ? '跳转到登录页' : '页面出现登录入口'
  } else if (signal?.uid) {
    state = 'logged_in'
    confidence = 'low'
    reason = '页面 $CONFIG 存在 uid，但资料接口未确认'
  }
  const account = state === 'logged_in'
    ? {
        uid: signal?.api?.uid ?? signal?.uid ?? null,
        screenName: signal?.api?.screenName ?? null,
        avatar: signal?.api?.avatar ?? null,
        followers: signal?.api?.followers ?? null,
        following: signal?.api?.following ?? null,
        posts: signal?.api?.posts ?? null,
      }
    : null
  return {
    platform: id,
    state,
    reason,
    confidence,
    checkedAt: new Date().toISOString(),
    durationMs: Date.now() - started,
    url: nav?.url || signal?.url || homeUrl,
    account,
    signals: { url: signal?.url, uid: signal?.uid ?? null, loginUrl: !!signal?.loginUrl, loginWord: !!signal?.loginWord, avatar: !!signal?.avatar, api: signal?.api ?? null },
    checks: { apiOk, loginUrl: !!signal?.loginUrl, loginWord: !!signal?.loginWord, avatar: !!signal?.avatar },
  }
}

async function profile(ctx) {
  const page = pageOf(ctx)
  const st = await status(ctx)
  if (st.state !== 'logged_in') throw notLoggedIn(id, '微博资料同步需要登录态', { state: st.state, reason: st.reason })
  const uid = st.account?.uid
  if (!uid) throw parseFailure(id, '微博登录态已确认但未找到 uid，无法读取资料')
  const res = await page.evaluate(PROFILE_EXPR(uid), { timeoutMs: 15000 })
  const api = res?.api
  const dom = res?.dom
  if (!api || api.error) {
    if (dom?.name) {
      return {
        platform: id, nativeId: uid, handle: uid, displayName: cleanText(dom.name, 100),
        avatarUrl: dom.avatar || null, bio: cleanText(dom.description, 500) || null,
        profileUrl: dom.profileUrl || `https://weibo.com/u/${uid}`,
        followers: null, following: null, worksCount: null, verified: false,
        fetchedAt: new Date().toISOString(), raw: res,
      }
    }
    throw parseFailure(id, '微博资料接口返回为空或失败', { error: api?.error ?? null })
  }
  return {
    platform: id,
    nativeId: String(api.id || uid),
    handle: String(api.id || uid),
    displayName: cleanText(api.screenName || dom?.name || '', 100) || null,
    avatarUrl: api.avatar || dom?.avatar || null,
    bio: cleanText(api.description, 500) || null,
    profileUrl: api.profileUrl || `https://weibo.com/u/${api.id || uid}`,
    followers: parseCount(api.followers),
    following: parseCount(api.following),
    worksCount: parseCount(api.posts),
    verified: !!api.verified,
    fetchedAt: new Date().toISOString(),
    raw: res,
  }
}

async function works(ctx, options = {}) {
  const page = pageOf(ctx)
  const limit = validateLimit(options.limit, 20)
  const st = options.precomputedStatus || (await status(ctx))
  if (st.state !== 'logged_in') throw notLoggedIn(id, '微博作品同步需要登录态', { state: st.state, reason: st.reason })
  const uid = st.account?.uid
  if (!uid) throw parseFailure(id, '微博登录态已确认但未找到 uid，无法读取作品')
  // 微博 mymblog 接口每页通常约 10 条；要保证“最近 20 条”必须真实翻页。
  // 逐页请求直到达到 limit、无新增 ID 或页数上限；第二页之后的失败保留已取到的数据，
  // 首页失败才抛出 PARSE_ERROR，避免把接口错误误报成空列表。
  const collected = []
  const seen = new Set()
  let pageNo = 1
  while (collected.length < limit && pageNo <= 20) {
    const res = await page.evaluate(WORKS_EXPR(uid, pageNo), { timeoutMs: 20000 })
    if (!res?.ok) {
      if (pageNo === 1) {
        throw parseFailure(id, '微博作品接口返回为空或失败', { error: res?.error ?? null, httpStatus: res?.httpStatus ?? null })
      }
      break
    }
    const items = Array.isArray(res.items) ? res.items : []
    if (items.length === 0) break
    let added = 0
    for (const m of items) {
      if (!m?.id) continue
      const key = String(m.id)
      if (seen.has(key)) continue
      seen.add(key)
      collected.push(m)
      added += 1
      if (collected.length >= limit) break
    }
    if (added === 0) break
    pageNo += 1
  }
  const rawItems = collected.map((m) => ({
    nativeId: m.id,
    kind: 'post',
    url: `https://weibo.com/${uid}/${m.id}`,
    title: cleanText(m.text, 120) || `微博 ${m.id}`,
    summary: cleanText(m.text, 500),
    authorName: m.authorName || st.account?.screenName || null,
    authorAvatar: m.authorAvatar || st.account?.avatar || null,
    authorId: uid,
    publishedAt: m.created_at,
    stats: { likes: m.attitudes_count, comments: m.comments_count, shares: m.reposts_count },
    raw: m,
  }))
  return normalizeWorkList(id, rawItems, { limit, fetchedAt: new Date().toISOString() })
}

async function login() {
  return loginDescriptor(id, loginUrl)
}

export default { id, label, homeUrl, loginUrl, meta, login, status, profile, works }
