// M5.3 登录态读取：9 路（知乎问答/微博正文/小红书笔记/抖音视频/快手视频/X 推文/
// 公众号历史文章/B站空间收藏/知乎主页收藏）。全部经独立 profile 的只读页面提取。
import {
  assertRows, cleanText, detectLoginWall, gotoChecked, loginSourceMeta, looksLikeLoginWall, parseCount, parseTime, sleep, stripHtml, validatePageUrl, withLoginPage,
} from './shared.js'
import { TopicBarError } from '../../../domain/errors.js'

function statMap(stats) {
  const out = {}
  for (const k of ['views', 'likes', 'comments', 'reposts', 'shares', 'collects', 'followers', 'following']) {
    const n = parseCount(stats?.[k])
    if (n !== null) out[k] = n
  }
  return out
}

function buildItem({ url, nativeId, kind, title, body, authorName, authorId, authorAvatar, publishedAt, coverUrl, stats, source }) {
  const text = stripHtml(body ?? '').trim()
  if (!text) throw Object.assign(new Error('读取结果正文为空'), { code: 'PARSE_ERROR' })
  const safeTitle = cleanText(title, 200) || cleanText(text, 80) || `${kind} ${nativeId}`
  return {
    nativeId: String(nativeId), url, kind, title: safeTitle, summary: cleanText(text, 300), bodyMd: text,
    authorName: cleanText(authorName, 100) || undefined,
    authorId: authorId ? String(authorId) : undefined,
    authorAvatar: authorAvatar || undefined,
    publishedAt: parseTime(publishedAt) ?? undefined,
    coverUrl: coverUrl || undefined,
    stats: statMap(stats),
    raw: { source: source ?? 'page' },
  }
}

async function waitFor(page, selector, timeoutMs = 5000) {
  if (typeof page.waitForFunction !== 'function') return
  await page.waitForFunction(`!!document.querySelector(${JSON.stringify(selector)})`, { timeoutMs, intervalMs: 200 }).catch(() => {})
}

async function extractZhihuAnswer(id) {
  try {
    const r = await fetch('/api/v4/answers/' + encodeURIComponent(id) + '?include=content,excerpt,author,question,created_time,updated_time,voteup_count,comment_count', {
      credentials: 'include', headers: { accept: 'application/json' },
    })
    let j = null
    try { j = await r.json() } catch { /* ignore */ }
    if (r.ok && j && !j.error && (j.id === undefined || String(j.id) === String(id))) {
      return {
        source: 'api', id: j.id, title: j.question?.title || '', authorName: j.author?.name || '',
        authorId: j.author?.url_token || j.author?.id || '', authorAvatar: j.author?.avatar_url || null,
        contentHtml: j.content || '', publishedAt: j.created_time || j.updated_time || null,
        stats: { likes: j.voteup_count, comments: j.comment_count },
      }
    }
  } catch { /* fallback DOM */ }
  const h1 = document.querySelector('h1.QuestionHeader-title, h1')
  const title = h1 ? (h1.innerText || '').trim() : String(document.title || '').replace(/\s*-\s*知乎\s*$/, '').trim()
  let target = null
  let meta = null
  for (const el of Array.from(document.querySelectorAll('[data-zop]'))) {
    let parsed = null
    try { parsed = JSON.parse(el.getAttribute('data-zop') || '') } catch { continue }
    if (!parsed || String(parsed.itemId) !== String(id)) continue
    const candidate = el.matches && el.matches('.RichContent-inner')
      ? el
      : (el.querySelector && el.querySelector('.RichContent-inner, .RichText, .Post-RichText'))
    if (!candidate) continue
    target = candidate
    meta = parsed
    break
  }
  if (!target) {
    return { source: 'dom', id, title, authorName: '', contentHtml: '', publishedAt: null, stats: {} }
  }
  const container = target.closest && target.closest('.AnswerItem, .List-item, .ContentItem, .AnswerCard')
  const authorEl = container && container.querySelector('.AuthorInfo-name, .UserLink-link')
  const timeEl = container && container.querySelector('time')
  return {
    source: 'dom', id, title,
    authorName: (meta && meta.authorName) || (authorEl ? (authorEl.innerText || '').trim() : ''),
    contentHtml: target.innerHTML || '',
    publishedAt: timeEl ? (timeEl.getAttribute('datetime') || timeEl.innerText) : null, stats: {},
  }
}

async function extractWeiboPost(id) {
  try {
    const r = await fetch('https://weibo.com/ajax/statuses/show?id=' + encodeURIComponent(id), {
      credentials: 'include', headers: { accept: 'application/json' },
    })
    let j = null
    try { j = await r.json() } catch { /* ignore */ }
    if (r.ok && j && (j.text_raw || j.text)) {
      return {
        source: 'api', id: j.idstr || j.id || id, text: j.text_raw || j.text || '',
        title: j.page_info?.page_title || '',
        authorName: j.user?.screen_name || '', authorId: j.user?.idstr || j.user?.id || '',
        authorAvatar: j.user?.avatar_hd || j.user?.profile_image_url || null,
        publishedAt: j.created_at || null,
        stats: { likes: j.attitudes_count, comments: j.comments_count, reposts: j.reposts_count },
      }
    }
  } catch { /* fallback DOM */ }
  const el = document.querySelector('[data-testid="mainContent"], .detail_wbtext, .txt, article')
  const txt = el ? (el.innerText || '').trim() : ''
  const name = document.querySelector('.ProfileHeaderName, .name')
  return {
    source: 'dom', id, text: txt, title: document.title, authorName: name ? (name.innerText || '').trim() : '',
    publishedAt: null, stats: {},
  }
}

function extractXhsNote(id) {
  try {
    const st = window.__INITIAL_STATE__ || {}
    const map = (st.note && st.note.noteDetailMap) || {}
    let note = (map[id] && map[id].note) || null
    if (!note) {
      const firstKey = Object.keys(map)[0]
      if (firstKey) note = map[firstKey]?.note || null
    }
    if (note && String(note.noteId ?? id) !== String(id)) note = null
    if (note) {
      const u = note.user || {}
      const inter = note.interactInfo || {}
      const cover = (note.imageList && note.imageList[0] && (note.imageList[0].urlDefault || note.imageList[0].url)) || note.video?.cover || null
      return {
        source: 'state', id: note.noteId || id, title: note.title || '', desc: note.desc || '',
        authorName: u.nickname || u.nickName || '', authorId: u.userId || u.user_id || '',
        authorAvatar: u.avatar || null, publishedAt: note.time || null,
        stats: { likes: inter.likedCount, collects: inter.collectedCount, comments: inter.commentCount },
        coverUrl: cover,
      }
    }
  } catch { /* fallback DOM */ }
  const t = document.querySelector('#detail-title, .title')
  const d = document.querySelector('#detail-desc, .desc')
  const a = document.querySelector('.author-wrapper .username, .username')
  return {
    source: 'dom', id, title: t ? (t.innerText || '').trim() : '',
    desc: d ? (d.innerText || '').trim() : '', authorName: a ? (a.innerText || '').trim() : '',
    publishedAt: null, stats: {},
  }
}

function extractDouyinVideo(id) {
  const candidates = []
  const visit = (x, d) => {
    if (!x || d > 9 || candidates.length > 60) return
    if (Array.isArray(x)) { for (const v of x) visit(v, d + 1); return }
    if (typeof x !== 'object') return
    if ((x.aweme_id || x.awemeId) && (x.desc !== undefined || x.video || x.author)) candidates.push(x)
    for (const k of Object.keys(x)) {
      if (k === 'video' || k === 'music' || k === 'images') continue
      const v = x[k]
      if (v && typeof v === 'object') visit(v, d + 1)
    }
  }
  try {
    const raw = document.getElementById('RENDER_DATA')?.textContent
    if (raw) visit(JSON.parse(decodeURIComponent(raw)), 0)
  } catch { /* ignore */ }
  try { if (window._ROUTER_DATA) visit(window._ROUTER_DATA, 0) } catch { /* ignore */ }
  const item = candidates.find((x) => String(x.aweme_id || x.awemeId) === String(id)) || null
  if (item) {
    const v = item.video || {}
    const a = item.author || {}
    const stat = item.statistics || {}
    return {
      source: 'state', id: item.aweme_id || item.awemeId || id, desc: item.desc || '',
      authorName: a.nickname || '', authorId: a.uid || '', authorAvatar: a.avatar_larger?.url_list?.[0] || null,
      publishedAt: item.create_time || null,
      stats: { likes: stat.digg_count, comments: stat.comment_count, shares: stat.share_count, views: stat.play_count },
      coverUrl: v.cover?.url_list?.[0] || null, videoUrl: v.play_addr?.url_list?.[0] || null,
    }
  }
  const t = document.querySelector('[data-e2e="video-desc"], .video-info-detail, h1')
  const a = document.querySelector('[data-e2e="video-author-name"], .author-name')
  return {
    source: 'dom', id, desc: t ? (t.innerText || '').trim() : '',
    authorName: a ? (a.innerText || '').trim() : '', publishedAt: null, stats: {},
  }
}

function extractKuaishouVideo(id) {
  try {
    const state = window.__APOLLO_STATE__ || {}
    let item = null
    for (const k of Object.keys(state)) {
      const v = state[k]
      if (!v || typeof v !== 'object') continue
      const vid = v.photoId || v.id
      if ((String(vid) === String(id) || k.endsWith(':' + id)) && (v.caption || v.photoUrl || v.coverUrl || v.timestamp)) { item = v; break }
    }
    if (item) {
      const u = item.author || item.user || {}
      return {
        source: 'state', id: item.photoId || item.id || id, caption: item.caption || item.title || '',
        authorName: u.name || u.userName || '', authorId: u.id || u.userId || '',
        authorAvatar: u.avatar || null, publishedAt: item.timestamp || item.time || null,
        stats: { likes: item.realLikeCount || item.likeCount, comments: item.commentCount, shares: item.shareCount, views: item.viewCount },
        coverUrl: item.coverUrl || item.thumbnailUrl || null, videoUrl: item.photoUrl || null,
      }
    }
  } catch { /* fallback DOM */ }
  const c = document.querySelector('.video-info .caption, .caption, .video-desc')
  const a = document.querySelector('.user-name, .author-name')
  return {
    source: 'dom', id, caption: c ? (c.innerText || '').trim() : '',
    authorName: a ? (a.innerText || '').trim() : '', publishedAt: null, stats: {},
  }
}

function extractXPost(id) {
  const art = document.querySelector('article[data-testid="tweet"]')
  if (!art) {
    return { source: 'dom', id, text: '', authorName: '', publishedAt: null, stats: {} }
  }
  const statusLinks = Array.from(art.querySelectorAll('a[href*="/status/"]'))
  const matchesTarget = statusLinks.some((a) => {
    const m = String(a.href || '').match(/\/status\/(\d+)/)
    return m && m[1] === String(id)
  })
  if (!matchesTarget) return { source: 'dom', id, text: '', authorName: '', publishedAt: null, stats: {} }
  const textEl = art.querySelector('[data-testid="tweetText"]')
  const userEl = art.querySelector('[data-testid="User-Name"]')
  const timeEl = art.querySelector('time')
  const avatar = art.querySelector('[data-testid="Tweet-User-Avatar"] img')
  const stat = (testid) => { const el = art.querySelector('[data-testid="' + testid + '"]'); return el ? el.innerText.trim() : null }
  return {
    source: 'dom', id, text: textEl ? (textEl.innerText || '').trim() : '',
    authorName: userEl ? userEl.innerText.replace(/\s+/g, ' ').trim() : '',
    authorAvatar: avatar ? avatar.getAttribute('src') : null,
    publishedAt: timeEl ? timeEl.getAttribute('datetime') : null,
    stats: { comments: stat('reply'), likes: stat('like'), reposts: stat('retweet') },
  }
}

function extractWechatHistory() {
  const items = []
  const seen = new Set()
  for (const a of Array.from(document.querySelectorAll('a[href*="mp.weixin.qq.com/s"], a[href*="/s?"]'))) {
    const href = a.href || ''
    const title = (a.innerText || a.getAttribute('title') || '').trim()
    if (!title || seen.has(href)) continue
    seen.add(href)
    items.push({ url: href, title: title.slice(0, 160) })
    if (items.length >= 30) break
  }
  const titleEl = document.querySelector('.profile_nickname, .wx_follow_nickname, h1')
  const bodyText = (document.body?.innerText || '').slice(0, 4000)
  return {
    title: titleEl ? (titleEl.innerText || '').trim() : document.title,
    items, loginWall: /请登录|登录后|扫码登录/.test(bodyText) && items.length === 0,
  }
}

function extractBilibiliSpace() {
  const items = []
  const seen = new Set()
  for (const a of Array.from(document.querySelectorAll('a[href*="/video/BV"]'))) {
    const href = a.href || ''
    const title = (a.innerText || a.getAttribute('title') || '').trim()
    if (!title || seen.has(href)) continue
    seen.add(href)
    items.push({ url: href.split('?')[0], title: title.slice(0, 160) })
    if (items.length >= 30) break
  }
  const nameEl = document.querySelector('.nickname, .h-name, h1')
  const bioEl = document.querySelector('.sign, .user-sign')
  return {
    title: document.title,
    name: nameEl ? (nameEl.innerText || '').trim() : '',
    bio: bioEl ? (bioEl.innerText || '').trim() : '',
    items,
  }
}

function extractZhihuProfile() {
  const items = []
  const seen = new Set()
  for (const a of Array.from(document.querySelectorAll('a[href*="/question/"], a[href*="/p/"], a[href*="/collection/"], a[href*="/pins/"]'))) {
    const href = a.href || ''
    const title = (a.innerText || a.getAttribute('title') || '').trim()
    if (!title || seen.has(href)) continue
    seen.add(href)
    items.push({ url: href.split('?')[0], title: title.slice(0, 160) })
    if (items.length >= 30) break
  }
  const nameEl = document.querySelector('.ProfileHeader-name, h1')
  const bioEl = document.querySelector('.ProfileHeader-infoItem, .RichText')
  return {
    title: document.title,
    name: nameEl ? (nameEl.innerText || '').trim() : '',
    bio: bioEl ? (bioEl.innerText || '').trim().slice(0, 500) : '',
    items,
  }
}

const loginUrlByPlatform = {
  zhihu: 'https://www.zhihu.com/signin',
  weibo: 'https://passport.weibo.com/sso/signin',
  xiaohongshu: 'https://www.xiaohongshu.com/login',
  douyin: 'https://www.douyin.com/user/self',
  kuaishou: 'https://www.kuaishou.com/',
  wechat: 'https://mp.weixin.qq.com/',
  x: 'https://x.com/i/flow/login',
  bilibili: 'https://passport.bilibili.com/login',
}

function urlParts(raw) {
  try {
    const u = new URL(String(raw))
    return { host: u.hostname.toLowerCase(), path: u.pathname || '/' }
  } catch {
    return { host: '', path: '' }
  }
}
function hostIs(host, ...bases) {
  return bases.some((base) => host === base || host.endsWith(`.${base}`))
}

function makeRead({ platform, suffix, name, canHandle, extract, waitSelector, waitTimeoutMs = 5000, goto, build, arg = (ref) => ref, requiresLogin = () => true }) {
  return {
    meta: loginSourceMeta(platform, suffix, 'read', name, loginUrlByPlatform[platform], ['read']),
    canHandle,
    async read(ref, ctx = {}) {
      const loginRequired = typeof requiresLogin === 'function' ? requiresLogin(ref) : requiresLogin
      return withLoginPage(ctx, platform, async (page) => {
        const nav = { platform, loginUrl: loginUrlByPlatform[platform], lookup: ctx.lookup }
        await gotoChecked(page, goto(ref), nav)
        if (waitSelector) await waitFor(page, waitSelector, waitTimeoutMs)
        await sleep(600)
        await validatePageUrl(page, nav)
        const earlyWall = await detectLoginWall(page)
        if (earlyWall.wall) {
          throw new TopicBarError('NOT_LOGGED_IN', `${platform} 需要登录`, {
            platform, loginUrl: loginUrlByPlatform[platform] ?? null, state: 'logged_out',
            reason: earlyWall.reason ?? '登录页拦截',
          })
        }
        const data = await page.evaluate(`(${extract.toString()})(${JSON.stringify(arg(ref))})`)
        const wall = await detectLoginWall(page)
        if (wall.wall || looksLikeLoginWall(data)) {
          throw new TopicBarError('NOT_LOGGED_IN', `${platform} 需要登录`, {
            platform, loginUrl: loginUrlByPlatform[platform] ?? null, state: 'logged_out',
            reason: wall.reason ?? 'login prompt in extracted content',
          })
        }
        return build(ref, data)
      }, { requiresLogin: loginRequired })
    },
  }
}

function firstMatch(re, value) {
  const m = String(value).match(re)
  return m ? m[1] : null
}

export const loginReadAdapters = [
  makeRead({
    platform: 'zhihu', suffix: 'answer', name: '知乎问答（登录态）',
    canHandle: (url) => {
      const { host, path } = urlParts(url)
      return hostIs(host, 'zhihu.com') && (/^\/question\/\d+\/answer\/\d+\/?$/.test(path) || /^\/answer\/\d+\/?$/.test(path))
    },
    arg: (ref) => firstMatch(/answer\/(\d+)/, ref) || ref,
    waitSelector: '.RichContent-inner, .RichText, h1',
    goto: (ref) => {
      const q = firstMatch(/question\/(\d+)\/answer\/\d+/, ref)
      return q ? `https://www.zhihu.com/question/${q}` : ref
    },
    extract: extractZhihuAnswer,
    build: (ref, d) => {
      const id = firstMatch(/answer\/(\d+)/, ref) || d.id
      return buildItem({
        url: ref, nativeId: d.id || id, kind: 'answer', title: d.title || `知乎回答 ${id}`,
        body: d.contentHtml || d.content || '', authorName: d.authorName, authorId: d.authorId,
        authorAvatar: d.authorAvatar, publishedAt: d.publishedAt, stats: d.stats, source: d.source,
      })
    },
  }),
  makeRead({
    platform: 'weibo', suffix: 'read', name: '微博正文（登录态）',
    canHandle: (url) => {
      const { host, path } = urlParts(url)
      return (hostIs(host, 'weibo.com') && /^\/\d+\/[A-Za-z0-9]+\/?$/.test(path))
        || (hostIs(host, 'weibo.cn') && /^\/detail\/\d+\/?$/.test(path))
    },
    arg: (ref) => firstMatch(/(?:status|detail)\/([A-Za-z0-9]+)/, ref) || firstMatch(/weibo\.com\/\d+\/([A-Za-z0-9]+)/, ref) || ref,
    waitSelector: '[data-testid="mainContent"], .detail_wbtext, .txt, article',
    goto: (ref) => ref,
    extract: extractWeiboPost,
    build: (ref, d) => {
      const id = firstMatch(/(?:status|detail)\/([A-Za-z0-9]+)/, ref) || firstMatch(/weibo\.com\/\d+\/([A-Za-z0-9]+)/, ref) || d.id
      return buildItem({
        url: ref, nativeId: d.id || id, kind: 'post', title: d.title || `微博 ${id}`,
        body: d.text || '', authorName: d.authorName, authorId: d.authorId, authorAvatar: d.authorAvatar,
        publishedAt: d.publishedAt, stats: d.stats, source: d.source,
      })
    },
  }),
  makeRead({
    platform: 'xiaohongshu', suffix: 'read', name: '小红书笔记（登录态）',
    canHandle: (url) => {
      const { host, path } = urlParts(url)
      return hostIs(host, 'xiaohongshu.com') && /^\/(?:explore|discovery\/item|search_result)\/[0-9a-zA-Z]+\/?$/.test(path)
    },
    arg: (ref) => firstMatch(/(?:explore|discovery\/item|search_result)\/([0-9a-zA-Z]+)/, ref) || ref,
    waitSelector: '#detail-title, #detail-desc, .note-content',
    goto: (ref) => ref,
    extract: extractXhsNote,
    build: (ref, d) => {
      const id = firstMatch(/(?:explore|discovery\/item|search_result)\/([0-9a-zA-Z]+)/, ref) || d.id
      return buildItem({
        url: ref, nativeId: d.id || id, kind: 'note', title: d.title || d.desc?.slice(0, 80) || `小红书笔记 ${id}`,
        body: d.desc || d.title || '', authorName: d.authorName, authorId: d.authorId, authorAvatar: d.authorAvatar,
        publishedAt: d.publishedAt, coverUrl: d.coverUrl, stats: d.stats, source: d.source,
      })
    },
  }),
  makeRead({
    platform: 'douyin', suffix: 'read', name: '抖音视频（登录态）',
    canHandle: (url) => {
      const { host, path } = urlParts(url)
      return (hostIs(host, 'douyin.com') && /^\/video\/\d+\/?$/.test(path))
        || (hostIs(host, 'iesdouyin.com') && /^\/share\/video\/\d+\/?$/.test(path))
    },
    arg: (ref) => firstMatch(/\/video\/(\d+)/, ref) || ref,
    waitSelector: '[data-e2e="video-desc"], h1',
    goto: (ref) => ref,
    extract: extractDouyinVideo,
    build: (ref, d) => {
      const id = firstMatch(/\/video\/(\d+)/, ref) || d.id
      return buildItem({
        url: ref, nativeId: d.id || id, kind: 'video', title: d.desc?.slice(0, 120) || `抖音视频 ${id}`,
        body: d.desc || '', authorName: d.authorName, authorId: d.authorId, authorAvatar: d.authorAvatar,
        publishedAt: d.publishedAt, coverUrl: d.coverUrl, stats: d.stats, source: d.source,
      })
    },
  }),
  makeRead({
    platform: 'kuaishou', suffix: 'read', name: '快手视频（登录态）',
    canHandle: (url) => {
      const { host, path } = urlParts(url)
      return hostIs(host, 'kuaishou.com') && /^\/(?:short-video|f|video)\/[A-Za-z0-9_-]+\/?$/.test(path)
    },
    arg: (ref) => firstMatch(/\/(?:short-video|f|video)\/([A-Za-z0-9_-]+)/, ref) || ref,
    waitSelector: '.video-info .caption, .caption, video',
    goto: (ref) => ref,
    extract: extractKuaishouVideo,
    build: (ref, d) => {
      const id = firstMatch(/\/(?:short-video|f|video)\/([A-Za-z0-9_-]+)/, ref) || d.id
      return buildItem({
        url: ref, nativeId: d.id || id, kind: 'video', title: d.caption?.slice(0, 120) || `快手视频 ${id}`,
        body: d.caption || '', authorName: d.authorName, authorId: d.authorId, authorAvatar: d.authorAvatar,
        publishedAt: d.publishedAt, coverUrl: d.coverUrl, stats: d.stats, source: d.source,
      })
    },
  }),
  makeRead({
    platform: 'x', suffix: 'read', name: 'X 推文（登录态）',
    canHandle: (url) => {
      const { host, path } = urlParts(url)
      return hostIs(host, 'x.com', 'twitter.com') && /^\/[^/]+\/status\/\d+\/?$/.test(path)
    },
    arg: (ref) => firstMatch(/\/status\/(\d+)/, ref) || ref,
    waitSelector: 'article[data-testid="tweet"]',
    goto: (ref) => ref,
    extract: extractXPost,
    build: (ref, d) => {
      const id = firstMatch(/\/status\/(\d+)/, ref) || d.id
      return buildItem({
        url: ref, nativeId: d.id || id, kind: 'post', title: d.text?.slice(0, 120) || `X 推文 ${id}`,
        body: d.text || '', authorName: d.authorName, authorAvatar: d.authorAvatar,
        publishedAt: d.publishedAt, stats: d.stats, source: d.source,
      })
    },
  }),
  makeRead({
    platform: 'wechat', suffix: 'history', name: '公众号历史文章（登录态）',
    canHandle: (url) => {
      const { host, path } = urlParts(url)
      return host === 'mp.weixin.qq.com' && /^\/mp\/(?:profile_ext|appmsgalbum)(?:\/|$)/.test(path)
    },
    waitSelector: '.weui_media_box, a[href*="mp.weixin.qq.com/s"]',
    goto: (ref) => ref,
    extract: extractWechatHistory,
    build: (ref, d) => {
      if (d.loginWall) {
        throw new TopicBarError('NOT_LOGGED_IN', '公众号历史文章需要登录', {
          platform: 'wechat', loginUrl: loginUrlByPlatform.wechat, state: 'logged_out', reason: 'history page shows login wall',
        })
      }
      const items = Array.isArray(d.items) ? d.items : []
      if (!items.length) throw Object.assign(new Error('公众号历史文章列表为空或页面结构变化'), { code: 'PARSE_ERROR' })
      const body = items.map((x, i) => `${i + 1}. [${x.title}](${x.url})`).join('\n')
      const biz = firstMatch(/(?:__biz=)([^&#]+)/, ref)
      const nativeId = biz ? `wechat-history-${biz}` : 'wechat-history'
      return buildItem({
        url: ref, nativeId, kind: 'page', title: d.title || '公众号历史文章', body,
        authorName: d.title || '', source: 'dom',
      })
    },
  }),
  makeRead({
    platform: 'bilibili', suffix: 'space', name: 'B站空间/收藏（登录态）',
    canHandle: (url) => {
      const { host, path } = urlParts(url)
      return host === 'space.bilibili.com' && /^\/\d+(?:\/|$)/.test(path)
    },
    requiresLogin: (ref) => /\/favlist/.test(ref),
    waitSelector: 'a[href*="/video/BV"], .nickname, .h-name',
    waitTimeoutMs: 15000,
    goto: (ref) => ref,
    extract: extractBilibiliSpace,
    build: (ref, d) => {
      const mid = firstMatch(/space\.bilibili\.com\/(\d+)/, ref) || 'unknown'
      const isFav = /\/favlist/.test(ref)
      const items = Array.isArray(d.items) ? d.items : []
      if (!items.length) throw Object.assign(new Error('B站空间/收藏列表为空或页面结构变化'), { code: 'PARSE_ERROR' })
      const body = [d.bio, ...items.map((x, i) => `${i + 1}. [${x.title}](${x.url})`)].filter(Boolean).join('\n')
      return buildItem({
        url: ref, nativeId: `bilibili-${isFav ? 'favlist' : 'space'}-${mid}`, kind: 'page',
        title: isFav ? `B站收藏 ${d.name || mid}` : `${d.name || mid} 的B站空间`, body,
        authorName: d.name, source: 'dom',
      })
    },
  }),
  makeRead({
    platform: 'zhihu', suffix: 'profile', name: '知乎主页/收藏（登录态）',
    canHandle: (url) => {
      const { host, path } = urlParts(url)
      return hostIs(host, 'zhihu.com') && /^\/people\/[^/?#]+(?:\/|$)/.test(path)
    },
    waitSelector: '.ProfileHeader-name, h1',
    goto: (ref) => ref,
    extract: extractZhihuProfile,
    build: (ref, d) => {
      const handle = firstMatch(/zhihu\.com\/people\/([^/?#]+)/, ref) || 'unknown'
      const items = Array.isArray(d.items) ? d.items : []
      if (!items.length) throw Object.assign(new Error('知乎主页/收藏列表为空或页面结构变化'), { code: 'PARSE_ERROR' })
      const body = [d.bio, ...items.map((x, i) => `${i + 1}. [${x.title}](${x.url})`)].filter(Boolean).join('\n')
      return buildItem({
        url: ref, nativeId: `zhihu-profile-${handle}`, kind: 'page', title: d.name ? `${d.name} 的知乎主页` : (d.title || '知乎主页'),
        body, authorName: d.name, source: 'dom',
      })
    },
  }),
]

export default loginReadAdapters
