// 抖音账号适配器：登录态、资料与最近作品（_ROUTER_DATA + 作品页 DOM 兜底）。
// 只读取页面自身渲染的数据与公开 DOM，不接触 Cookie/Storage。
import {
  cleanText, loginDescriptor, makeMeta, normalizeWorkList, notLoggedIn, pageOf,
  parseCount, parseFailure, validateLimit,
} from './common.js'

export const id = 'douyin'
export const label = '抖音'
export const homeUrl = 'https://www.douyin.com/'
export const loginUrl = 'https://www.douyin.com/user/self'

export const meta = makeMeta(id, { name: label, homeUrl, loginUrl })

// 只从 loaderData 的 userInfo 位置取“当前登录用户”，避免把推荐流里的作者当成本人。
const FIND_USER = `(() => {
  const root = window._ROUTER_DATA || {};
  const loader = root.loaderData || {};
  const candidates = [];
  for (const k of Object.keys(loader)) {
    const v = loader[k];
    if (!v || typeof v !== 'object') continue;
    candidates.push(v.rootData && v.rootData.userInfo, v.userInfo, v.user && v.user.userInfo,
      v.data && v.data.userInfo, v.rootData && v.rootData.user);
  }
  for (const u of candidates) {
    if (u && typeof u === 'object' && (u.uid || u.userId || u.id)) return u;
  }
  return null;
})()`

const STATUS_EXPR = `(() => {
  const out = { url: location.href };
  out.title = document.title || '';
  let u = null;
  try { u = ${FIND_USER}; } catch (e) {}
  out.uid = u ? String(u.uid || u.userId || u.id || '') : null;
  out.nickname = u ? (u.nickname || u.nickName || u.name || null) : null;
  out.avatarUrl = u ? (u.avatarLarger || u.avatarMedium || u.avatarThumb || u.avatar || null) : null;
  out.uniqueId = u ? (u.uniqueId || u.unique_id || u.shortId || null) : null;
  out.secUid = u ? (u.secUid || u.sec_uid || null) : null;
  out.signature = u ? (u.signature || u.desc || null) : null;
  out.followerCount = u ? (u.followerCount ?? u.follower_count ?? null) : null;
  out.followingCount = u ? (u.followingCount ?? u.following_count ?? null) : null;
  out.awemeCount = u ? (u.awemeCount ?? u.aweme_count ?? null) : null;
  out.loginUrl = /\\/(login|passport|signin)/i.test(out.url);
  const body = String(document.body && document.body.innerText || '').slice(0, 5000);
  out.douyinId = (body.match(/抖音号[:：]\\s*([\\w.-]+)/) || [])[1] || null;
  out.profileTitle = /的抖音\\s*-\\s*抖音/.test(out.title);
  out.titleNickname = (out.title.match(/^(.*?)的抖音\\s*-\\s*抖音/) || [])[1] || null;
  out.loginWord = /(扫码登录|验证码登录|手机号登录|立即登录|登录后|登录\\/注册)/.test(body);
  out.avatar = !!out.avatarUrl || !!document.querySelector('[data-e2e="user-avatar"], .avatar, [class*="avatar"] img');
  out.loginButton = Array.from(document.querySelectorAll('button, a, div, span')).slice(0, 600)
    .some((el) => el.children.length === 0 && /^(登录|立即登录)$/.test((el.innerText || '').trim()));
  const scroller = document.scrollingElement || document.documentElement;
  out.hasMore = !!(scroller && scroller.scrollHeight > window.innerHeight + 200);
  return out;
})()`

const PROFILE_EXPR = `(() => {
  const u = ${FIND_USER} || {};
  return {
    uid: u.uid || u.userId || u.id || null,
    nickname: u.nickname || u.nickName || u.name || null,
    avatarUrl: u.avatarLarger || u.avatarMedium || u.avatarThumb || u.avatar || null,
    uniqueId: u.uniqueId || u.unique_id || u.shortId || null,
    secUid: u.secUid || u.sec_uid || null,
    signature: u.signature || u.desc || null,
    followerCount: u.followerCount ?? u.follower_count ?? null,
    followingCount: u.followingCount ?? u.following_count ?? null,
    awemeCount: u.awemeCount ?? u.aweme_count ?? null,
  };
})()`

const WORKS_EXPR = `(() => {
  const out = { stateItems: [], domItems: [] };
  const seen = new Set();
  const root = window._ROUTER_DATA || {};
  const walk = (x, depth) => {
    if (!x || depth > 9 || out.stateItems.length >= 80) return;
    if (Array.isArray(x)) { for (const v of x) walk(v, depth + 1); return; }
    if (typeof x !== 'object') return;
    const aid = x.aweme_id || x.awemeId || x.aweme_id_str;
    const desc = x.desc || x.title || x.caption || '';
    if (aid && desc) {
      const key = String(aid);
      if (!seen.has(key)) {
        seen.add(key);
        const stats = x.statistics || x.stats || {};
        const author = x.author || {};
        const video = x.video || {};
        out.stateItems.push({
          id: key,
          desc,
          url: x.share_url || x.shareUrl || ('https://www.douyin.com/video/' + key),
          likes: stats.digg_count ?? stats.diggCount ?? stats.like_count ?? null,
          comments: stats.comment_count ?? stats.commentCount ?? null,
          shares: stats.share_count ?? stats.shareCount ?? null,
          views: stats.play_count ?? stats.playCount ?? null,
          coverUrl: video.cover && (video.cover.url_list && video.cover.url_list[0]) || null,
          authorName: author.nickname || null,
          publishedAt: x.create_time || x.createTime || null,
        });
      }
    }
    for (const k of Object.keys(x)) {
      if (k === '__proto__') continue;
      const v = x[k];
      if (v && typeof v === 'object') walk(v, depth + 1);
    }
  };
  try { walk(root, 0); } catch (e) {}
  try {
    const cards = Array.from(document.querySelectorAll('li[data-e2e="scroll-list-item"], [data-e2e="user-post-item"], .video-card'))
      .slice(0, 80);
    for (const el of cards) {
      const a = el.querySelector('a[href*="/video/"]');
      if (!a) continue;
      const m = String(a.getAttribute('href') || '').match(/\\/video\\/(\\d+)/);
      if (!m) continue;
      const id = m[1];
      if (seen.has(id)) continue;
      seen.add(id);
      const title = (el.querySelector('[data-e2e="video-desc"], .video-desc, [class*="desc"]')?.innerText
        || el.querySelector('img[alt]')?.getAttribute('alt') || '').trim();
      const likeText = (el.querySelector('[data-e2e="video-like-count"], [class*="like"]')?.innerText || '').trim();
      const timeEl = el.querySelector('time, [class*="time"]');
      out.domItems.push({
        id,
        desc: title,
        url: new URL(a.getAttribute('href'), location.origin).href,
        likes: likeText || null,
        publishedAt: timeEl ? (timeEl.getAttribute('datetime') || (timeEl.innerText || '').trim()) : null,
      });
    }
  } catch (e) {}
  return out;
})()`

async function waitReady(page) {
  if (typeof page.waitForFunction === 'function') {
    await page.waitForFunction('document.readyState === "complete"', { timeoutMs: 6000, intervalMs: 150 }).catch(() => {})
  }
}

async function status(ctx) {
  const page = pageOf(ctx)
  const started = Date.now()
  // 抖音首页在无头/风控环境会进验证码中间页；/user/self 未登录时仍渲染“登录/未登录”导航，
  // 登录后则直接是本人主页，因此状态检测统一走该入口。
  const nav = await page.goto(loginUrl, { timeoutMs: 40000 }).catch((e) => ({ url: '', error: String(e?.message ?? e) }))
  await waitReady(page)
  await new Promise((resolve) => setTimeout(resolve, 1200))
  const signal = await page.evaluate(STATUS_EXPR, { timeoutMs: 15000 })
  let state = 'unknown'
  let reason = '抖音页面信号不足'
  let confidence = 'low'
  if (signal?.uid) {
    state = 'logged_in'
    confidence = signal.avatar ? 'high' : 'medium'
    reason = '页面 _ROUTER_DATA 包含当前用户信息'
  } else if (signal?.profileTitle && (signal?.douyinId || signal?.avatar)) {
    state = 'logged_in'
    confidence = signal.douyinId ? 'high' : 'medium'
    reason = '页面标题与抖音号确认当前登录账号'
  } else if (signal?.loginUrl || signal?.loginWord || signal?.loginButton) {
    state = 'logged_out'
    confidence = signal.loginUrl ? 'high' : 'medium'
    reason = signal.loginUrl ? '跳转到登录页' : '页面出现登录入口'
  } else if (/验证码中间页|验证/.test(signal?.title || '')) {
    reason = '抖音触发验证码中间页，无法判断登录态'
  }
  const account = state === 'logged_in'
    ? {
        uid: signal?.uid || signal?.douyinId || null,
        nickname: signal?.nickname || signal?.titleNickname || null,
        avatarUrl: signal?.avatarUrl || null,
        uniqueId: signal?.uniqueId || null,
        secUid: signal?.secUid || null,
        signature: signal?.signature || null,
        followerCount: signal?.followerCount ?? null,
        followingCount: signal?.followingCount ?? null,
        awemeCount: signal?.awemeCount ?? null,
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
    signals: {
      url: signal?.url, uid: signal?.uid ?? null, loginUrl: !!signal?.loginUrl,
      loginWord: !!signal?.loginWord, loginButton: !!signal?.loginButton, avatar: !!signal?.avatar,
    },
    checks: {
      userInfo: !!signal?.uid, loginUrl: !!signal?.loginUrl,
      loginWord: !!signal?.loginWord, loginButton: !!signal?.loginButton, avatar: !!signal?.avatar,
    },
  }
}

async function profile(ctx) {
  const page = pageOf(ctx)
  const st = await status(ctx)
  if (st.state !== 'logged_in') throw notLoggedIn(id, '抖音资料同步需要登录态', { state: st.state, reason: st.reason })
  const uid = st.account?.uid
  if (!uid) throw parseFailure(id, '抖音登录态已确认但未找到 uid')
  let extra = null
  try { extra = await page.evaluate(PROFILE_EXPR, { timeoutMs: 10000 }) } catch { /* 资料字段允许降级为 status 的 account */ }
  const u = extra || st.account || {}
  const nativeId = String(u.uid || uid)
  const secUid = u.secUid || st.account?.secUid || null
  const handle = u.uniqueId || st.account?.uniqueId || nativeId
  return {
    platform: id,
    nativeId,
    handle: String(handle),
    displayName: cleanText(u.nickname || st.account?.nickname || '', 100) || null,
    avatarUrl: u.avatarUrl || st.account?.avatarUrl || null,
    bio: cleanText(u.signature || st.account?.signature || '', 500) || null,
    profileUrl: secUid ? `https://www.douyin.com/user/${secUid}` : `https://www.douyin.com/user/${nativeId}`,
    followers: parseCount(u.followerCount ?? st.account?.followerCount),
    following: parseCount(u.followingCount ?? st.account?.followingCount),
    worksCount: parseCount(u.awemeCount ?? st.account?.awemeCount),
    verified: false,
    fetchedAt: new Date().toISOString(),
    raw: extra,
  }
}

async function works(ctx, options = {}) {
  const page = pageOf(ctx)
  const limit = validateLimit(options.limit, 20)
  const st = options.precomputedStatus || (await status(ctx))
  if (st.state !== 'logged_in') throw notLoggedIn(id, '抖音作品同步需要登录态', { state: st.state, reason: st.reason })
  const uid = st.account?.uid
  if (!uid) throw parseFailure(id, '抖音登录态已确认但未找到 uid，无法读取作品')
  const secUid = st.account?.secUid
  if (secUid) {
    await page.goto(`https://www.douyin.com/user/${secUid}`, { timeoutMs: 40000 }).catch(() => {})
    await waitReady(page)
    if (typeof page.waitForFunction === 'function') {
      await page.waitForFunction(`document.querySelectorAll('a[href*="/video/"], li[data-e2e="scroll-list-item"]').length > 0`, { timeoutMs: 4000, intervalMs: 200 }).catch(() => {})
    }
  }
  const raw = []
  const seen = new Set()
  let res = await page.evaluate(WORKS_EXPR, { timeoutMs: 20000 })
  for (let round = 0; round < 8; round += 1) {
    let added = 0
    for (const x of [...(res?.stateItems || []), ...(res?.domItems || [])]) {
      if (!x?.id || seen.has(String(x.id))) continue
      seen.add(String(x.id))
      added += 1
      raw.push({
        nativeId: x.id,
        kind: 'video',
        url: x.url && x.url.startsWith('http') ? x.url : `https://www.douyin.com/video/${x.id}`,
        title: cleanText(x.desc, 120) || `抖音作品 ${x.id}`,
        summary: cleanText(x.desc, 500),
        authorName: x.authorName || st.account?.nickname || null,
        authorAvatar: st.account?.avatarUrl || null,
        authorId: uid,
        publishedAt: x.publishedAt,
        stats: { likes: x.likes, comments: x.comments, shares: x.shares, views: x.views },
        raw: x,
      })
    }
    if (raw.length >= limit || !res?.hasMore || added === 0) break
    await page.evaluate(`(() => { const el = document.scrollingElement || document.documentElement; if (el) window.scrollTo(0, el.scrollHeight); return el ? el.scrollHeight : 0 })()`)
    await new Promise((resolve) => setTimeout(resolve, 900))
    res = await page.evaluate(WORKS_EXPR, { timeoutMs: 20000 })
  }
  return normalizeWorkList(id, raw, { limit, fetchedAt: new Date().toISOString() })
}

async function login() {
  return loginDescriptor(id, loginUrl)
}

export default { id, label, homeUrl, loginUrl, meta, login, status, profile, works }
