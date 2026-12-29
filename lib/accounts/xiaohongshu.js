// 小红书账号适配器：登录态、资料与最近笔记（页面状态 + 个人页 DOM 兜底）。
// 不读取 Cookie/Storage，只消费页面已公开给前端的 __INITIAL_STATE__ 与 DOM。
import {
  cleanText, loginDescriptor, makeMeta, normalizeWorkList, notLoggedIn, pageOf,
  parseCount, parseFailure, validateLimit,
} from './common.js'

export const id = 'xiaohongshu'
export const label = '小红书'
export const homeUrl = 'https://www.xiaohongshu.com/'
export const loginUrl = 'https://www.xiaohongshu.com/login'

export const meta = makeMeta(id, { name: label, homeUrl, loginUrl })

const STATUS_EXPR = `(() => {
  const out = { url: location.href };
  const unwrap = (x) => x && typeof x === 'object' && ('_value' in x || '_rawValue' in x) ? (x._value ?? x._rawValue) : x;
  const st = window.__INITIAL_STATE__ || {};
  const user = unwrap(st.user) || {};
  const u = unwrap(user.userInfo) || null;
  out.uid = u ? String(u.userId || u.user_id || u.userid || u.id || '') : null;
  out.loggedIn = !!out.uid || unwrap(user.loggedIn) === true;
  out.nickname = u ? (u.nickname || u.nickName || u.name || null) : null;
  out.avatarUrl = u ? (u.avatar || u.image || null) : null;
  out.redId = u ? (u.redId || u.red_id || null) : null;
  out.desc = u ? (u.desc || u.description || null) : null;
  out.fans = u ? (u.fans || u.fansCount || u.fans_count || null) : null;
  out.follows = u ? (u.follows || u.followCount || u.follow_count || null) : null;
  out.notesCount = u ? (u.notesCount || u.noteCount || u.note_count || null) : null;
  // 小红书未登录时会先跳到 /website-login/error 或 /login，不能只匹配 /login 前缀。
  out.loginUrl = /login|signin|passport/i.test(out.url);
  const body = String(document.body && document.body.innerText || '').slice(0, 4000);
  out.loginWord = /登录后|扫码登录|手机号登录|验证码登录|登录\\/注册/.test(body);
  out.avatar = !!out.avatarUrl || !!document.querySelector('.avatar, .user-avatar, [class*="avatar"] img');
  return out;
})()`

const PROFILE_EXPR = `(() => {
  const unwrap = (x) => x && typeof x === 'object' && ('_value' in x || '_rawValue' in x) ? (x._value ?? x._rawValue) : x;
  const st = window.__INITIAL_STATE__ || {};
  const user = unwrap(st.user) || {};
  const u = unwrap(user.userInfo) || {};
  const pick = (o, keys) => { for (const k of keys) { if (o && o[k] !== undefined && o[k] !== null && o[k] !== '') return o[k]; } return null; };
  return {
    uid: pick(u, ['userId', 'user_id', 'userid', 'id']),
    nickname: pick(u, ['nickname', 'nickName', 'name']),
    avatarUrl: pick(u, ['avatar', 'image']),
    redId: pick(u, ['redId', 'red_id']),
    desc: pick(u, ['desc', 'description']),
    fans: pick(u, ['fans', 'fansCount', 'fans_count']),
    follows: pick(u, ['follows', 'followCount', 'follow_count']),
    notesCount: pick(u, ['notesCount', 'noteCount', 'note_count']),
    rawKeys: Object.keys(u).slice(0, 40),
  };
})()`

const WORKS_EXPR = `(() => {
  const unwrap = (x) => x && typeof x === 'object' && ('_value' in x || '_rawValue' in x) ? (x._value ?? x._rawValue) : x;
  const st = window.__INITIAL_STATE__ || {};
  const user = unwrap(st.user) || {};
  const u = unwrap(user.userInfo) || {};
  const arrays = [
    user.notes, user.noteList, unwrap(st.notes), unwrap(st.noteList),
    u.notes, u.noteList, u.notesList,
  ];
  const stateItems = [];
  const seen = new Set();
  const visit = (x, depth) => {
    if (!x || depth > 5 || stateItems.length >= 80) return;
    if (Array.isArray(x)) { for (const v of x) visit(v, depth + 1); return; }
    if (typeof x !== 'object') return;
    const nid = x.noteId || x.note_id || x.id;
    const title = x.title || x.displayTitle || x.display_title || x.desc || x.content || '';
    if (nid && title) {
      const key = String(nid);
      if (!seen.has(key)) {
        seen.add(key);
        const cover = x.cover || x.imageList || x.image_list || null;
        const coverUrl = (cover && (cover.urlDefault || cover.url || cover.url_default))
          || (Array.isArray(cover) && cover[0] && (cover[0].urlDefault || cover[0].url || cover[0].url_default))
          || x.coverUrl || null;
        const interact = x.interactInfo || x.interact_info || {};
        stateItems.push({
          id: key,
          title,
          desc: x.desc || x.content || '',
          type: x.type || x.noteType || null,
          url: x.url || x.noteUrl || x.note_url || ('https://www.xiaohongshu.com/explore/' + key),
          likes: x.likedCount ?? x.likeCount ?? interact.likedCount ?? interact.liked_count ?? null,
          coverUrl,
          authorName: (x.user && (x.user.nickname || x.user.nickName)) || u.nickname || null,
          publishedAt: x.time || x.publishTime || x.publish_time || null,
        });
      }
    }
    for (const k of Object.keys(x)) {
      if (k === 'userInfo' || k === 'user') continue;
      const v = x[k];
      if (v && typeof v === 'object') visit(v, depth + 1);
    }
  };
  for (const a of arrays) visit(a, 0);

  const domItems = Array.from(document.querySelectorAll('section.note-item, .note-item, [class*="note-item"]'))
    .slice(0, 80)
    .map((el) => {
      const a = el.querySelector('a[href*="/explore/"], a[href*="/discovery/item/"], a[href*="/user/profile/"]');
      const href = a ? a.getAttribute('href') : null;
      const idMatch = href ? href.match(/\\/(?:explore|discovery\\/item)\\/([0-9a-zA-Z]+)/) : null;
      const titleEl = el.querySelector('.title, .footer .title, .note-title, [class*="title"]');
      const likeEl = el.querySelector('.like-wrapper .count, .count, [class*="like"]');
      const timeEl = el.querySelector('time, [class*="time"]');
      const coverEl = el.querySelector('img');
      return {
        id: idMatch ? idMatch[1] : null,
        title: titleEl ? (titleEl.innerText || titleEl.textContent || '').trim() : '',
        url: href ? new URL(href, location.origin).href : null,
        likes: likeEl ? (likeEl.innerText || likeEl.textContent || '').trim() : null,
        coverUrl: coverEl ? (coverEl.getAttribute('src') || null) : null,
        publishedAt: timeEl ? (timeEl.getAttribute('datetime') || (timeEl.innerText || '').trim()) : null,
        authorName: u.nickname || null,
      };
    })
    .filter((x) => x.id && x.title);
  const scroller = document.scrollingElement || document.documentElement;
  return { stateItems, domItems, hasMore: !!(scroller && scroller.scrollHeight > window.innerHeight + 200) };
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
  // 首页常先渲染壳再 302 到登录/风控页；等一个短暂窗口，避免把过渡页误判 unknown。
  await new Promise((resolve) => setTimeout(resolve, 1200))
  const signal = await page.evaluate(STATUS_EXPR, { timeoutMs: 15000 })
  const apiOk = signal?.loggedIn === true
  let state = 'unknown'
  let reason = '小红书页面信号不足'
  let confidence = 'low'
  if (apiOk) {
    state = 'logged_in'
    confidence = signal.avatar ? 'high' : 'medium'
    reason = '页面 __INITIAL_STATE__.user 包含当前账号'
  } else if (signal?.loginUrl || signal?.loginWord) {
    state = 'logged_out'
    confidence = signal.loginUrl ? 'high' : 'medium'
    reason = signal.loginUrl ? '跳转到登录页' : '页面出现登录入口'
  }
  const account = state === 'logged_in'
    ? {
        uid: signal?.uid || null,
        nickname: signal?.nickname || null,
        avatarUrl: signal?.avatarUrl || null,
        redId: signal?.redId || null,
        desc: signal?.desc || null,
        fans: signal?.fans ?? null,
        follows: signal?.follows ?? null,
        notesCount: signal?.notesCount ?? null,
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
    signals: { url: signal?.url, loggedIn: !!signal?.loggedIn, loginUrl: !!signal?.loginUrl, loginWord: !!signal?.loginWord, avatar: !!signal?.avatar },
    checks: { stateSignal: !!signal?.loggedIn, loginUrl: !!signal?.loginUrl, loginWord: !!signal?.loginWord, avatar: !!signal?.avatar },
  }
}

async function profile(ctx) {
  const page = pageOf(ctx)
  const st = await status(ctx)
  if (st.state !== 'logged_in') throw notLoggedIn(id, '小红书资料同步需要登录态', { state: st.state, reason: st.reason })
  const uid = st.account?.uid
  if (!uid) throw parseFailure(id, '小红书登录态已确认但未找到 userId')
  const res = await page.evaluate(PROFILE_EXPR, { timeoutMs: 10000 })
  const u = res || st.account || {}
  const nativeId = String(u.uid || uid)
  return {
    platform: id,
    nativeId,
    handle: String(u.redId || u.red_id || nativeId),
    displayName: cleanText(u.nickname || st.account?.nickname || '', 100) || null,
    avatarUrl: u.avatarUrl || st.account?.avatarUrl || null,
    bio: cleanText(u.desc || st.account?.desc || '', 500) || null,
    profileUrl: `https://www.xiaohongshu.com/user/profile/${nativeId}`,
    followers: parseCount(u.fans ?? st.account?.fans),
    following: parseCount(u.follows ?? st.account?.follows),
    worksCount: parseCount(u.notesCount ?? st.account?.notesCount),
    verified: false,
    fetchedAt: new Date().toISOString(),
    raw: res,
  }
}

async function works(ctx, options = {}) {
  const page = pageOf(ctx)
  const limit = validateLimit(options.limit, 20)
  const st = options.precomputedStatus || (await status(ctx))
  if (st.state !== 'logged_in') throw notLoggedIn(id, '小红书作品同步需要登录态', { state: st.state, reason: st.reason })
  const uid = st.account?.uid
  if (!uid) throw parseFailure(id, '小红书登录态已确认但未找到 userId，无法读取作品')
  await page.goto(`https://www.xiaohongshu.com/user/profile/${uid}`, { timeoutMs: 40000 }).catch(() => {})
  await waitReady(page)
  if (typeof page.waitForFunction === 'function') {
    await page.waitForFunction(`document.querySelectorAll('section.note-item, .note-item').length > 0`, { timeoutMs: 4000, intervalMs: 200 }).catch(() => {})
  }
  const raw = []
  const seen = new Set()
  let res = await page.evaluate(WORKS_EXPR, { timeoutMs: 15000 })
  for (let round = 0; round < 8; round += 1) {
    let added = 0
    for (const x of [...(res?.stateItems || []), ...(res?.domItems || [])]) {
      if (!x?.id || seen.has(String(x.id))) continue
      seen.add(String(x.id))
      added += 1
      raw.push({
        nativeId: x.id,
        kind: x.type === 'video' ? 'video' : 'note',
        url: x.url && x.url.startsWith('http') ? x.url : new URL(x.url || `/explore/${x.id}`, 'https://www.xiaohongshu.com').href,
        title: cleanText(x.title, 120) || `小红书笔记 ${x.id}`,
        summary: cleanText(x.desc || x.title, 500),
        authorName: x.authorName || st.account?.nickname || null,
        authorAvatar: st.account?.avatarUrl || null,
        authorId: uid,
        publishedAt: x.publishedAt,
        stats: { likes: x.likes },
        raw: x,
      })
    }
    if (raw.length >= limit || !res?.hasMore || added === 0) break
    await page.evaluate(`(() => { const el = document.scrollingElement || document.documentElement; if (el) window.scrollTo(0, el.scrollHeight); return el ? el.scrollHeight : 0 })()`)
    await new Promise((resolve) => setTimeout(resolve, 900))
    res = await page.evaluate(WORKS_EXPR, { timeoutMs: 15000 })
  }
  return normalizeWorkList(id, raw, { limit, fetchedAt: new Date().toISOString() })
}

async function login() {
  return loginDescriptor(id, loginUrl)
}

export default { id, label, homeUrl, loginUrl, meta, login, status, profile, works }
