// X（Twitter）账号适配器：登录态、资料与最近推文（DOM 提取）。
// 只读取页面渲染后的公开 DOM，不读取 Cookie/Storage。
import {
  cleanText, loginDescriptor, makeMeta, normalizeWorkList, notLoggedIn, pageOf,
  parseCount, parseFailure, validateLimit,
} from './common.js'

export const id = 'x'
export const label = 'X'
export const homeUrl = 'https://x.com/home'
export const loginUrl = 'https://x.com/i/flow/login'

export const meta = makeMeta(id, { name: label, homeUrl, loginUrl })

const STATUS_EXPR = `(() => {
  const out = { url: location.href };
  const link = document.querySelector('a[data-testid="AppTabBar_Profile_Link"], a[data-testid="SideNav_AccountSwitcher_Button"]');
  const href = link ? link.getAttribute('href') : null;
  out.profileHref = href;
  out.handle = href ? (String(href).split('/').filter(Boolean)[0] || null) : null;
  out.loggedIn = !!document.querySelector('[data-testid="SideNav_AccountSwitcher_Button"], [data-testid="AppTabBar_Profile_Link"]');
  out.loginUrl = /\\/i\\/flow\\/login|\\/login\\b/i.test(out.url);
  const body = String(document.body && document.body.innerText || '').slice(0, 4000);
  out.loginWord = /(Sign in to X|Log in to X|Sign in|登录到 X)/i.test(body);
  out.avatar = !!document.querySelector('[data-testid^="UserAvatar-Container"] img, [data-testid="SideNav_AccountSwitcher_Button"] img');
  const nameEl = document.querySelector('[data-testid="SideNav_AccountSwitcher_Button"]');
  out.nickname = nameEl ? (nameEl.innerText || '').replace(/^@\\S+\\s*/, '').trim().slice(0, 80) || null : null;
  return out;
})()`

const PROFILE_EXPR = `(() => {
  const txt = (sel) => { const el = document.querySelector(sel); return el ? (el.innerText || el.textContent || '').trim() : null; };
  const path = (location.pathname || '').split('/').filter(Boolean);
  const avatar = document.querySelector('[data-testid^="UserAvatar-Container"] img, a[href$="/photo"] img');
  const nameText = txt('[data-testid="UserName"]') || '';
  const nameLines = nameText.split('\\n').map((s) => s.trim()).filter(Boolean);
  const followerLink = document.querySelector('a[href$="/verified_followers"], a[href$="/followers"]');
  const followingLink = document.querySelector('a[href$="/following"]');
  return {
    handle: path[0] || null,
    displayName: nameLines[0] || null,
    bio: txt('[data-testid="UserDescription"]'),
    avatarUrl: avatar ? (avatar.getAttribute('src') || null) : null,
    profileUrl: location.href,
    followers: followerLink ? (followerLink.innerText || '').trim() : null,
    following: followingLink ? (followingLink.innerText || '').trim() : null,
    joined: txt('[data-testid="UserProfileHeader_Items"]'),
    nameText,
  };
})()`

const WORKS_EXPR = `(() => {
  const labelsOf = (a) => Array.from(a.querySelectorAll('[role="group"] [aria-label]'))
    .map((el) => el.getAttribute('aria-label') || '');
  const countFrom = (labels, word) => {
    const re = new RegExp('([\\\\d,.]+\\\\s*[KMB]?)\\\\s+' + word, 'i');
    for (const l of labels) { const m = l.match(re); if (m) return m[1].trim(); }
    return null;
  };
  const articles = Array.from(document.querySelectorAll('article[data-testid="tweet"]')).slice(0, 80);
  const items = [];
  for (const a of articles) {
    const links = Array.from(a.querySelectorAll('a[href*="/status/"]')).map((x) => x.href)
      .filter((u) => /\\/status\\/\\d+/.test(u));
    const url = links[0] || null;
    const idMatch = url ? url.match(/\\/status\\/(\\d+)/) : null;
    const textEl = a.querySelector('[data-testid="tweetText"]');
    const text = textEl ? (textEl.innerText || textEl.textContent || '').trim() : '';
    if (!idMatch || !text) continue;
    const timeEl = a.querySelector('time');
    const labels = labelsOf(a);
    items.push({
      id: idMatch[1],
      url,
      text,
      publishedAt: timeEl ? (timeEl.getAttribute('datetime') || null) : null,
      likes: countFrom(labels, 'Likes?'),
      comments: countFrom(labels, 'Replies|Reply'),
      shares: countFrom(labels, 'Reposts?|Repost'),
      views: countFrom(labels, 'Views?|View'),
    });
  }
  const scroller = document.scrollingElement || document.documentElement;
  return { items, hasMore: !!(scroller && scroller.scrollHeight > window.innerHeight + 200) };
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
  let state = 'unknown'
  let reason = 'X 页面信号不足'
  let confidence = 'low'
  if (signal?.loggedIn) {
    state = 'logged_in'
    confidence = signal.handle ? 'high' : 'medium'
    reason = 'X 导航栏账号/个人页入口可见'
  } else if (signal?.loginUrl || signal?.loginWord) {
    state = 'logged_out'
    confidence = signal.loginUrl ? 'high' : 'medium'
    reason = signal.loginUrl ? '跳转到登录流程' : '页面出现登录入口'
  }
  const account = state === 'logged_in'
    ? { handle: signal?.handle || null, nickname: signal?.nickname || null, avatarUrl: null }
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
      url: signal?.url, loggedIn: !!signal?.loggedIn, handle: signal?.handle || null,
      loginUrl: !!signal?.loginUrl, loginWord: !!signal?.loginWord, avatar: !!signal?.avatar,
    },
    checks: { loggedIn: !!signal?.loggedIn, loginUrl: !!signal?.loginUrl, loginWord: !!signal?.loginWord, avatar: !!signal?.avatar },
  }
}

async function profile(ctx) {
  const page = pageOf(ctx)
  const st = await status(ctx)
  if (st.state !== 'logged_in') throw notLoggedIn(id, 'X 资料同步需要登录态', { state: st.state, reason: st.reason })
  const handle = st.account?.handle
  if (!handle) throw parseFailure(id, 'X 登录态已确认但未找到当前账号 handle')
  await page.goto(`https://x.com/${handle}`, { timeoutMs: 40000 }).catch(() => {})
  await waitReady(page)
  if (typeof page.waitForFunction === 'function') {
    await page.waitForFunction(`!!document.querySelector('[data-testid="UserName"]')`, { timeoutMs: 6000, intervalMs: 200 }).catch(() => {})
  }
  const res = await page.evaluate(PROFILE_EXPR, { timeoutMs: 15000 })
  const displayName = cleanText(res?.displayName || st.account?.nickname || '', 100) || null
  return {
    platform: id,
    nativeId: String(res?.handle || handle),
    handle: String(res?.handle || handle),
    displayName,
    avatarUrl: res?.avatarUrl || null,
    bio: cleanText(res?.bio, 500) || null,
    profileUrl: res?.profileUrl || `https://x.com/${handle}`,
    followers: parseCount(res?.followers),
    following: parseCount(res?.following),
    worksCount: null,
    verified: false,
    fetchedAt: new Date().toISOString(),
    raw: res,
  }
}

async function works(ctx, options = {}) {
  const page = pageOf(ctx)
  const limit = validateLimit(options.limit, 20)
  const st = options.precomputedStatus || (await status(ctx))
  if (st.state !== 'logged_in') throw notLoggedIn(id, 'X 作品同步需要登录态', { state: st.state, reason: st.reason })
  const handle = st.account?.handle
  if (!handle) throw parseFailure(id, 'X 登录态已确认但未找到当前账号 handle，无法读取作品')
  await page.goto(`https://x.com/${handle}`, { timeoutMs: 40000 }).catch(() => {})
  await waitReady(page)
  if (typeof page.waitForFunction === 'function') {
    await page.waitForFunction(`document.querySelectorAll('article[data-testid="tweet"]').length > 0`, { timeoutMs: 8000, intervalMs: 300 }).catch(() => {})
  }
  const raw = []
  const seen = new Set()
  let res = await page.evaluate(WORKS_EXPR, { timeoutMs: 20000 })
  for (let round = 0; round < 8; round += 1) {
    const list = Array.isArray(res) ? res : (res?.items || [])
    let added = 0
    for (const t of list) {
      if (!t?.id || seen.has(String(t.id))) continue
      seen.add(String(t.id))
      added += 1
      raw.push({
        nativeId: t.id,
        kind: 'post',
        url: t.url,
        title: cleanText(t.text, 120) || `X 推文 ${t.id}`,
        summary: cleanText(t.text, 500),
        authorName: st.account?.nickname || handle,
        authorId: handle,
        publishedAt: t.publishedAt,
        stats: { likes: t.likes, comments: t.comments, shares: t.shares, views: t.views },
        raw: t,
      })
    }
    const hasMore = !Array.isArray(res) && !!res?.hasMore
    if (raw.length >= limit || !hasMore || added === 0) break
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
