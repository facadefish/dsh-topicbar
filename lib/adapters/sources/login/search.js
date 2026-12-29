// M5.3 登录态搜索：6 路（知乎/微博/小红书/抖音/快手/X）。
// 公众号搜索走 Google News RSS 公开索引 + 浏览器解析，已作为公开源注册在 search/wechat.js。
// 全部经各平台独立 profile 的浏览器会话执行只读页面提取，不读取 Cookie/Storage。
import { TopicBarError } from '../../../domain/errors.js'
import {
  assertRows, cleanText, detectLoginWall, gotoChecked, loginSourceMeta, looksLikeLoginWall,
  sleep, validatePageUrl, withLoginPage,
} from './shared.js'

function limitOf(opts) { return Math.max(1, Math.min(50, Number(opts?.limit) || 10)) }

async function waitFor(page, selector) {
  if (typeof page.waitForFunction !== 'function') return
  await page.waitForFunction(`!!document.querySelector(${JSON.stringify(selector)})`, { timeoutMs: 5000, intervalMs: 200 }).catch(() => {})
}

function extractZhihuSearch(query, limit) {
  const out = []
  const seen = new Set()
  const anchors = Array.from(document.querySelectorAll('a[href]'))
  for (const a of anchors) {
    const href = a.href || a.getAttribute('href') || ''
    if (!/zhihu\.com\/(?:question\/\d+|p\/\d+)|zhuanlan\.zhihu\.com\/p\/\d+/.test(href)) continue
    const isAnswer = /\/question\/\d+\/answer\/\d+/.test(href)
    const isPost = /\/p\/\d+/.test(href)
    const m = href.match(isAnswer ? /answer\/(\d+)/ : (isPost ? /p\/(\d+)/ : /question\/(\d+)/))
    if (!m) continue
    const key = (isAnswer ? 'answer-' : (isPost ? 'article-' : 'question-')) + m[1]
    if (seen.has(key)) continue
    let card = a
    for (let i = 0; i < 6 && card; i++) card = card.parentElement
    let title = (a.innerText || a.getAttribute('title') || '').replace(/[\u200b-\u200d\ufeff]/g, '').trim()
    if (!title && card) {
      const h = card.querySelector('h2, [class*="Title"], [class*="title"]')
      if (h) title = (h.innerText || '').replace(/[\u200b-\u200d\ufeff]/g, '').trim()
    }
    if (!title || title.length < 4) continue
    const authorEl = card ? card.querySelector('[class*="Author"], [class*="author"]') : null
    const timeEl = card ? card.querySelector('time') : null
    seen.add(key)
    out.push({
      nativeId: key, url: href.split('?')[0], kind: isAnswer ? 'answer' : (isPost ? 'article' : 'page'),
      title: title.slice(0, 200),
      summary: card ? (card.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 300) : '',
      authorName: authorEl ? authorEl.innerText.trim().slice(0, 80) : '',
      publishedAt: timeEl ? (timeEl.getAttribute('datetime') || timeEl.innerText || '') : null,
      raw: {},
    })
    if (out.length >= limit) break
  }
  return out
}

function extractWeiboSearch(query, limit) {
  const out = []
  const seen = new Set()
  // 只取外层卡片（.card-wrap/[action-type=feed_list_item]），避免内层 .card 重复；
  // 同一帖以状态链接中的短 id 去重，缺失时退回 mid。
  const cards = Array.from(document.querySelectorAll('.card-wrap, [action-type="feed_list_item"]'))
  for (const card of cards) {
    const href = Array.from(card.querySelectorAll('a[href]'))
      .map((a) => a.href || '')
      .find((h) => /weibo\.com\/\d+\/[A-Za-z0-9]+/.test(h)) || ''
    const m = href.match(/weibo\.com\/(\d+)\/([A-Za-z0-9]+)/)
    const id = (m ? m[2] : null) || card.getAttribute('mid')
    if (!id) continue
    if (seen.has(id)) continue
    const txtEl = card.querySelector('.txt, [node-type="feed_list_content"], p')
    const text = txtEl ? (txtEl.innerText || '').trim() : (card.innerText || '').trim()
    if (!text) continue
    const nameEl = card.querySelector('.name, .W_fb, [class*="name"]')
    const fromEl = card.querySelector('.from, .card-act, [class*="from"]')
    seen.add(id)
    out.push({
      nativeId: String(id), url: href || (m ? `https://weibo.com/${m[1]}/${m[2]}` : ''), kind: 'post', title: text.slice(0, 120), summary: text.slice(0, 300),
      authorName: nameEl ? nameEl.innerText.trim().slice(0, 80) : '',
      publishedAt: fromEl ? fromEl.innerText.trim() : null, raw: {},
    })
    if (out.length >= limit) break
  }
  return out
}

function extractXhsSearch(query, limit) {
  const out = []
  const seen = new Set()
  const push = (x) => {
    const id = x && (x.nativeId || x.id)
    if (!id || seen.has(id) || out.length >= limit) return
    seen.add(id)
    out.push({ ...x, nativeId: id })
  }
  try {
    const st = window.__INITIAL_STATE__ || {}
    const walk = (x, d) => {
      if (!x || d > 7 || out.length >= limit) return
      if (Array.isArray(x)) { for (const v of x) walk(v, d + 1); return }
      if (typeof x !== 'object') return
      const n = x.noteCard || x.note || x
      const id = n.noteId || n.note_id || n.id
      const title = n.displayTitle || n.display_title || n.title || n.desc
      if (id && typeof id === 'string' && /^[0-9a-f]{24}$/i.test(id) && (n.type === 'normal' || n.type === 'video' || n.displayTitle || n.cover || n.interactInfo)) {
        const token = n.xsecToken || n.xsec_token || ''
        if (!token) { /* state 中无 token 的卡片不可读，交给带 xsec_token 的 DOM 链接 */ }
        else {
        const cover = n.cover || {}
        const user = n.user || {}
        const inter = n.interactInfo || {}
        push({
          nativeId: id, url: 'https://www.xiaohongshu.com/search_result/' + id + '?xsec_token=' + encodeURIComponent(token) + '&xsec_source=pc_search',
          kind: n.type === 'video' ? 'video' : 'note', title: String(title || '').slice(0, 150),
          summary: String(n.desc || title || '').slice(0, 300), authorName: user.nickname || user.nickName || '',
          coverUrl: cover.urlDefault || cover.url || null, stats: { likes: inter.likedCount ?? null }, raw: {},
        })
        }
      }
      for (const k of Object.keys(x)) {
        if (k === 'user' || k === 'userInfo') continue
        const v = x[k]
        if (v && typeof v === 'object') walk(v, d + 1)
      }
    }
    for (const k of Object.keys(st)) {
      const v = st[k]
      if (v && typeof v === 'object' && /search/i.test(k)) walk(v, 0)
    }
  } catch { /* fallback to DOM */ }
  for (const a of Array.from(document.querySelectorAll('a[href*="/explore/"], a[href*="/discovery/item/"], a[href*="/search_result/"]'))) {
    const href = a.href || ''
    if (!href.includes('xsec_token')) continue
    const m = href.match(/\/(?:explore|discovery\/item|search_result)\/([0-9a-zA-Z]+)/)
    if (!m) continue
    const id = m[1]
    if (seen.has(id)) continue
    let card = a.closest('section.note-item, .note-item')
    if (!card) {
      card = a
      for (let i = 0; i < 5 && card; i++) card = card.parentElement
    }
    const titleEl = card ? card.querySelector('.title, [class*="title"]') : null
    const title = (titleEl ? titleEl.innerText : (a.innerText || card?.innerText || '')).trim()
    if (!title) continue
    const userEl = card ? card.querySelector('.author, .name, .user, [class*="author"], [class*="user"]') : null
    const likeEl = card ? card.querySelector('.like-wrapper .count, .count') : null
    const coverEl = a.querySelector('img')
    push({
      nativeId: id, url: href.includes('xsec_token') ? href : 'https://www.xiaohongshu.com/explore/' + id, kind: 'note', title: title.slice(0, 150), summary: title.slice(0, 300),
      authorName: userEl ? userEl.innerText.trim().slice(0, 60) : '',
      coverUrl: coverEl ? coverEl.getAttribute('src') : null,
      stats: { likes: likeEl ? likeEl.innerText.trim() : null }, raw: {},
    })
  }
  return out
}

function extractDouyinSearch(query, limit) {
  const out = []
  const seen = new Set()
  const anchors = Array.from(document.querySelectorAll('a[href*="/video/"]'))
  for (const a of anchors) {
    const href = a.href || ''
    const m = href.match(/\/video\/(\d+)/)
    if (!m) continue
    const rect = a.getBoundingClientRect()
    if (!(rect.width > 0 && rect.height > 0)) continue
    if (/source=Baiduspider/.test(href)) continue
    const id = m[1]
    if (seen.has(id)) continue
    let card = a
    for (let i = 0; i < 6 && card; i++) card = card.parentElement
    const titleEl = card ? card.querySelector('[data-e2e="video-desc"], [class*="title"], p') : null
    let title = titleEl ? (titleEl.innerText || '').trim() : ''
    if (!title) {
      const img = card ? card.querySelector('img') : null
      title = img ? (img.getAttribute('alt') || '') : ''
    }
    if (!title) title = (a.innerText || '').trim()
    if (!title) continue
    const userEl = card ? card.querySelector('[data-e2e="video-author-name"], [class*="author"], [class*="user"]') : null
    const likeEl = card ? card.querySelector('[data-e2e="video-like-count"], [class*="like"]') : null
    seen.add(id)
    out.push({
      nativeId: id, url: 'https://www.douyin.com/video/' + id, kind: 'video', title: title.slice(0, 150),
      summary: card ? (card.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 300) : '',
      authorName: userEl ? userEl.innerText.trim().slice(0, 60) : '',
      stats: { likes: likeEl ? likeEl.innerText.trim() : null }, raw: {},
    })
    if (out.length >= limit) break
  }
  return out
}

function extractKuaishouSearch(query, limit) {
  const out = []
  const seen = new Set()
  try {
    const state = window.__APOLLO_STATE__ || {}
    for (const key of Object.keys(state)) {
      const v = state[key]
      if (!v || typeof v !== 'object') continue
      const id = v.photoId || v.id
      const title = v.caption || v.title || v.desc
      if (!id || !title || seen.has(String(id))) continue
      seen.add(String(id))
      out.push({
        nativeId: String(id), url: 'https://www.kuaishou.com/short-video/' + String(id), kind: 'video',
        title: String(title).slice(0, 150), summary: String(title).slice(0, 300),
        authorName: (v.author && v.author.name) || v.userName || '',
        coverUrl: v.coverUrl || v.thumbnailUrl || null, stats: { likes: v.realLikeCount || v.likeCount || null }, raw: {},
      })
      if (out.length >= limit) break
    }
  } catch { /* fallback to DOM */ }
  for (const a of Array.from(document.querySelectorAll('a[href*="/short-video/"], a[href*="/video/"]'))) {
    const href = a.href || ''
    const m = href.match(/\/(?:short-video|video)\/([A-Za-z0-9_-]+)/)
    if (!m) continue
    const id = m[1]
    if (seen.has(id)) continue
    const card = a.closest('div, li') || a
    const title = (a.innerText || card.innerText || '').replace(/\s+/g, ' ').trim()
    if (!title) continue
    const img = a.querySelector('img') || card.querySelector('img')
    seen.add(id)
    out.push({
      nativeId: id, url: 'https://www.kuaishou.com/short-video/' + id, kind: 'video', title: title.slice(0, 150), summary: title.slice(0, 300),
      authorName: '', coverUrl: img ? img.getAttribute('src') : null, raw: {},
    })
    if (out.length >= limit) break
  }
  return out
}

export function extractWechatSearch(query, limit) {
  const out = []
  const seen = new Set()
  for (const li of Array.from(document.querySelectorAll('.news-list li, li'))) {
    const a = li.querySelector('h3 a, .txt-box a, a[href*="mp.weixin.qq.com"], a[href*="weixin.sogou.com/link"]')
    if (!a) continue
    const href = a.href || ''
    if (!/weixin|mp\.weixin|sogou/.test(href)) continue
    const title = (a.innerText || a.textContent || '').trim()
    if (!title || seen.has(href)) continue
    seen.add(href)
    const summaryEl = li.querySelector('.txt-info, p')
    const authorEl = li.querySelector('.account, .all-time-y2')
    const timeEl = li.querySelector('.s2, .s-p')
    out.push({
      nativeId: href.split('#')[0], url: href, kind: 'article', title: title.slice(0, 150),
      summary: summaryEl ? summaryEl.innerText.trim().slice(0, 300) : '',
      authorName: authorEl ? authorEl.innerText.trim().slice(0, 80) : '',
      publishedAt: timeEl ? timeEl.innerText.trim() : null, raw: {},
    })
    if (out.length >= limit) break
  }
  return out
}

function extractXSearch(query, limit) {
  const out = []
  const seen = new Set()
  for (const art of Array.from(document.querySelectorAll('article[data-testid="tweet"]'))) {
    const link = art.querySelector('a[href*="/status/"]')
    if (!link) continue
    const href = link.href || ''
    const m = href.match(/\/status\/(\d+)/)
    if (!m) continue
    const id = m[1]
    if (seen.has(id)) continue
    const textEl = art.querySelector('[data-testid="tweetText"]')
    const text = textEl ? (textEl.innerText || '').trim() : ''
    if (!text) continue
    const userEl = art.querySelector('[data-testid="User-Name"]')
    const timeEl = art.querySelector('time')
    const avatar = art.querySelector('[data-testid="Tweet-User-Avatar"] img')
    const stat = (testid) => { const el = art.querySelector('[data-testid="' + testid + '"]'); return el ? el.innerText.trim() : null }
    const path = (href.match(/\/[^/]+\/status\/\d+/) || [''])[0]
    seen.add(id)
    out.push({
      nativeId: id, url: 'https://x.com' + path, kind: 'post', title: text.slice(0, 140), summary: text.slice(0, 300),
      authorName: userEl ? userEl.innerText.replace(/\s+/g, ' ').trim().slice(0, 100) : '',
      coverUrl: avatar ? avatar.getAttribute('src') : null,
      publishedAt: timeEl ? timeEl.getAttribute('datetime') : null,
      stats: { comments: stat('reply'), likes: stat('like'), reposts: stat('retweet') }, raw: {},
    })
    if (out.length >= limit) break
  }
  return out
}

export async function douyinSearchFailure(page) {
  let captcha = false
  try {
    const info = await page.evaluate(`(() => {
      const href = String(location.href || '');
      const text = String((document.body && document.body.innerText) || '').slice(0, 6000);
      const selector = !!document.querySelector('#captcha_container, .captcha_verify_container, [class*="captcha_verify"], [class*="captcha-container"], [id*="captcha"]');
      return { captcha: /(captcha|verify|验证码|secsdk)/i.test(href) || /(滑块|拖动滑块|请完成验证|安全验证|验证码)/.test(text) || selector };
    })()`)
    captcha = info === true || info?.captcha === true
  } catch { /* evaluate 失败时按未知错误处理 */ }
  if (captcha) {
    return Object.assign(new Error('抖音搜索触发验证码，已进入冷却'), { code: 'RATE_LIMITED' })
  }
  return Object.assign(new Error('抖音搜索被验证码拦截或结果未加载，请稍后重试'), { code: 'SOURCE_DOWN' })
}

export async function openDouyinSearch(page, query, opts = {}) {
  // 直接访问 /search/ 会被抖音切到验证码中间页；从已登录的精选首页引导搜索可进入搜索壳，
  // 但当前网络环境仍会被滑块验证拦截，因此必须等到真正可见的结果卡片才继续。
  try {
    await gotoChecked(page, 'https://www.douyin.com/jingxuan', opts)
    await page.waitFor('input[data-e2e="searchbar-input"]', 15000)
    await sleep(2000)
    await page.evaluate(`(() => {
      const inp = document.querySelector('input[data-e2e="searchbar-input"]')
      if (!inp) return false
      inp.focus()
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      setter.call(inp, ${JSON.stringify(query)})
      inp.dispatchEvent(new Event('input', { bubbles: true }))
      inp.dispatchEvent(new Event('change', { bubbles: true }))
      return true
    })()`)
    await sleep(1000)
    await page.evaluate(`(() => {
      const btn = document.querySelector('button[data-e2e="searchbar-button"]')
      if (btn) { btn.click(); return true }
      const e = document.activeElement
      for (const t of ['keydown', 'keypress', 'keyup']) {
        e.dispatchEvent(new KeyboardEvent(t, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }))
      }
      return true
    })()`)
    await page.waitForFunction(
      `location.pathname.includes('/search/') && Array.from(document.querySelectorAll('a[href*="/video/"]')).some((a) => { const r = a.getBoundingClientRect(); return r.width > 50 && r.height > 30 && !/source=Baiduspider/.test(a.href) })`,
      { timeoutMs: 20000 },
    )
  } catch (error) {
    // 登录/安全策略错误必须保留原始语义，不能被验证码兜底误吞。
    if (error instanceof TopicBarError) throw error
    // 验证码可能在进入搜索框前就出现；因此整个 open 流程任何阶段失败都必须检查验证码并映射 RATE_LIMITED。
    throw await douyinSearchFailure(page)
  }
}

/**
 * 提取搜索结果；抖音等平台在 open 之后仍可能跳转验证码页，导致 page.evaluate 抛错。
 * 对非业务错误统一交给平台 recover 钩子映射，业务错误（登录墙/结构变化）保持原语义。
 */
export async function extractSearchRows(page, { query, limit, label, extract, recover, platform = null, loginUrl = null }) {
  const expression = `(${extract.toString()})(${JSON.stringify(query)}, ${limit})`
  try {
    let rows = []
    // 搜索结果常为异步渲染：在 waitSelector 命中后再给页面最多 8 秒的补数据窗口。
    for (let attempt = 0; attempt < 8; attempt += 1) {
      rows = await page.evaluate(expression)
      if (Array.isArray(rows) && rows.length > 0) break
      await sleep(1000)
    }
    if (!Array.isArray(rows) || rows.length === 0) {
      const lateWall = await detectLoginWall(page)
      if (lateWall.wall) {
        throw new TopicBarError('NOT_LOGGED_IN', `${label} 需要登录`, {
          platform, loginUrl, state: 'logged_out', reason: lateWall.reason ?? '登录页拦截',
        })
      }
      if (recover) {
        const failure = await recover(page)
        if (failure?.code === 'RATE_LIMITED') throw failure
      }
    }
    if (Array.isArray(rows) && rows.some((row) => looksLikeLoginWall(row))) {
      throw new TopicBarError('NOT_LOGGED_IN', `${label} 需要登录`, {
        platform, loginUrl, state: 'logged_out', reason: '搜索结果出现登录墙文案',
      })
    }
    return assertRows(rows, `${label} 搜索无结果或页面结构变化`).slice(0, limit)
  } catch (error) {
    if (error instanceof TopicBarError) throw error
    if (recover) throw await recover(page)
    throw error
  }
}

function makeSearch({ platform, suffix, name, loginUrl, homeUrl, open, waitSelector, extract, recover, encodeQuery, label }) {
  return {
    meta: loginSourceMeta(platform, suffix, 'search', name, loginUrl),
    async search(query, opts = {}, ctx = {}) {
      const limit = limitOf(opts)
      return withLoginPage(ctx, platform, async (page) => {
        const nav = { platform, loginUrl, lookup: ctx.lookup }
        if (open) await open(page, query, nav)
        else await gotoChecked(page, homeUrl(encodeURIComponent(query)), nav)
        await validatePageUrl(page, nav)
        await waitFor(page, waitSelector)
        await sleep(700)
        const wall = await detectLoginWall(page)
        if (wall.wall) {
          throw new TopicBarError('NOT_LOGGED_IN', `${label} 需要登录`, {
            platform, loginUrl, state: 'logged_out', reason: wall.reason ?? '登录页拦截',
          })
        }
        return extractSearchRows(page, { query, limit, label, extract, recover, platform, loginUrl })
      })
    },
  }
}

export const loginSearchAdapters = [
  makeSearch({
    platform: 'zhihu', suffix: 'search', name: '知乎搜索（登录态）', label: '知乎',
    loginUrl: 'https://www.zhihu.com/signin', homeUrl: (q) => `https://www.zhihu.com/search?type=content&q=${q}`,
    waitSelector: '.SearchResult-Card, .List-item, .ContentItem', extract: extractZhihuSearch,
  }),
  makeSearch({
    platform: 'weibo', suffix: 'search', name: '微博搜索（登录态）', label: '微博',
    loginUrl: 'https://passport.weibo.com/sso/signin', homeUrl: (q) => `https://s.weibo.com/weibo?q=${q}`,
    waitSelector: '.card-wrap', extract: extractWeiboSearch,
  }),
  makeSearch({
    platform: 'xiaohongshu', suffix: 'search', name: '小红书搜索（登录态）', label: '小红书',
    loginUrl: 'https://www.xiaohongshu.com/login', homeUrl: (q) => `https://www.xiaohongshu.com/search_result?keyword=${q}&source=web_search_result_notes`,
    waitSelector: 'section.note-item', extract: extractXhsSearch,
  }),
  makeSearch({
    platform: 'douyin', suffix: 'search', name: '抖音搜索（登录态）', label: '抖音',
    loginUrl: 'https://www.douyin.com/user/self', homeUrl: (q) => `https://www.douyin.com/search/${q}?type=video`,
    open: openDouyinSearch,
    recover: douyinSearchFailure,
    waitSelector: '[data-e2e="scroll-list-item"], a[href*="/video/"]', extract: extractDouyinSearch,
  }),
  makeSearch({
    platform: 'kuaishou', suffix: 'search', name: '快手搜索（登录态）', label: '快手',
    loginUrl: 'https://www.kuaishou.com/', homeUrl: (q) => `https://www.kuaishou.com/search/video?searchKey=${q}`,
    waitSelector: 'a[href*="/short-video/"], a[href*="/video/"]', extract: extractKuaishouSearch,
  }),
  makeSearch({
    platform: 'x', suffix: 'search', name: 'X 搜索（登录态）', label: 'X',
    loginUrl: 'https://x.com/i/flow/login', homeUrl: (q) => `https://x.com/search?q=${q}&src=typed_query&f=top`,
    waitSelector: 'article[data-testid="tweet"]', extract: extractXSearch,
  }),
]

export default loginSearchAdapters
