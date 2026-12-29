// 公开对标账号读取：不依赖登录态，只使用平台公开页面/公开接口。
// 目标对象是“对标账号”，不是用户自己的账号；因此这里绝不调用 status()，也不读取 Cookie。
import * as bilibili from './bilibili.js'
import {
  cleanText, normalizeWorkList, parseCount, parseFailure, toIso,
} from './common.js'
import { TopicBarError } from '../domain/errors.js'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

export const PUBLIC_BENCHMARK_META = Object.freeze({
  bilibili: { profile: true, works: true },
  weibo: { profile: true, works: 'partial', limitation: '微博公开接口首屏约 10 条，平台未提供稳定的匿名翻页入口' },
  douyin: { profile: true, works: 'partial', limitation: '抖音公开页首屏通常约 8 条，更多作品需要登录' },
  x: { profile: true, works: 'partial', limitation: 'X 通过第三方公开镜像读取，条数受上游缓存与频率限制影响，以本次实际返回为准' },
  xiaohongshu: { profile: 'token', works: 'token' },
  zhihu: { profile: false, works: false, limitation: '知乎匿名请求被重定向到登录风控页（HTTP 403）' },
  wechat: { profile: false, works: false, limitation: '公众号没有公开账号主页；视频号需客户端登录' },
  kuaishou: { profile: false, works: false, limitation: '快手没有无需登录的公开主页；仅支持登录态搜索/读取' },
})

export const publicBenchmarkPlatforms = Object.freeze(Object.keys(PUBLIC_BENCHMARK_META))

function invalid(platform, message) {
  return new TopicBarError('INVALID_INPUT', message, { platform })
}

function assertHost(url, hosts, platform, message) {
  if (!hosts.includes(url.hostname.toLowerCase())) throw invalid(platform, message)
}

export function parsePublicTarget(platform, raw) {
  const input = String(raw ?? '').trim()
  if (!input) throw invalid(platform, '缺少目标账号（需要主页 URL、handle 或平台 ID）')
  let url = null
  try { url = new URL(input) } catch { /* 纯 handle/id */ }

  if (platform === 'bilibili') {
    if (url) assertHost(url, ['space.bilibili.com'], 'bilibili', 'B站目标需为 space.bilibili.com/<mid> 或数字 mid')
    const m = url ? url.pathname.replace(/\/+$/, '').match(/^\/(\d+)$/) : input.match(/^(\d+)$/)
    if (!m) throw invalid('bilibili', 'B站目标需为 space.bilibili.com/<mid> 或数字 mid')
    return { platform, id: m[1], url: `https://space.bilibili.com/${m[1]}` }
  }
  if (platform === 'weibo') {
    if (url) assertHost(url, ['weibo.com', 'www.weibo.com', 'm.weibo.cn'], 'weibo', '微博目标需为 weibo.com/u/<uid>、m.weibo.cn/u/<uid> 或数字 uid')
    const m = url ? url.pathname.replace(/\/+$/, '').match(/^\/(?:u\/)?(\d{5,})$/) : input.match(/^(\d{5,})$/)
    if (!m) throw invalid('weibo', '微博目标需为 weibo.com/u/<uid> 或数字 uid')
    return { platform, id: m[1], url: `https://m.weibo.cn/u/${m[1]}` }
  }
  if (platform === 'douyin') {
    if (url) assertHost(url, ['douyin.com', 'www.douyin.com', 'iesdouyin.com', 'www.iesdouyin.com'], 'douyin', '抖音目标需为 douyin.com/user/<secUid> 或 secUid')
    const m = url ? url.pathname.replace(/\/+$/, '').match(/^\/(?:share\/)?user\/([^/?#]+)$/) : input.match(/^([A-Za-z0-9_-]{3,})$/)
    if (!m) throw invalid('douyin', '抖音目标需为 douyin.com/user/<secUid> 或 secUid')
    return { platform, id: m[1], url: `https://www.douyin.com/user/${m[1]}` }
  }
  if (platform === 'x') {
    if (url) assertHost(url, ['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'], 'x', 'X 目标需为 x.com/<handle> 或 handle')
    const m = url ? url.pathname.replace(/\/+$/, '').match(/^\/([A-Za-z0-9_]{1,30})$/) : input.match(/^@?([A-Za-z0-9_]{1,30})$/)
    if (!m) throw invalid('x', 'X 目标需为 x.com/<handle> 或 handle')
    return { platform, id: m[1].replace(/^@/, ''), url: `https://x.com/${m[1].replace(/^@/, '')}` }
  }
  if (platform === 'xiaohongshu') {
    if (!url) throw invalid('xiaohongshu', '小红书目标需为 /user/profile/<userId> 的公开主页 URL')
    assertHost(url, ['xiaohongshu.com', 'www.xiaohongshu.com'], 'xiaohongshu', '小红书目标需为 xiaohongshu.com/user/profile/<userId> 的公开主页 URL')
    const m = url.pathname.replace(/\/+$/, '').match(/^\/user\/profile\/([0-9a-zA-Z]+)$/)
    if (!m) throw invalid('xiaohongshu', '小红书目标需为 /user/profile/<userId> 的公开主页 URL')
    const token = url?.searchParams.get('xsec_token') || ''
    return {
      platform, id: m[1], token,
      url: `https://www.xiaohongshu.com/user/profile/${m[1]}${token ? `?xsec_token=${encodeURIComponent(token)}&xsec_source=pc_search` : ''}`,
    }
  }
  if (platform === 'zhihu') {
    if (!url) throw invalid('zhihu', '知乎目标需为 zhihu.com/people/<urlToken>')
    assertHost(url, ['zhihu.com', 'www.zhihu.com'], 'zhihu', '知乎目标需为 zhihu.com/people/<urlToken>')
    const m = url.pathname.replace(/\/+$/, '').match(/^\/people\/([^/?#]+)$/)
    if (!m) throw invalid('zhihu', '知乎目标需为 zhihu.com/people/<urlToken>')
    return { platform, id: m[1], url: `https://www.zhihu.com/people/${m[1]}` }
  }
  throw invalid(platform, `不支持的公开展示平台：${platform}`)
}

function mapProfile(platform, p, fetchedAt) {
  return {
    platform,
    nativeId: String(p.nativeId ?? p.id ?? ''),
    handle: String(p.handle ?? p.nativeId ?? p.id ?? ''),
    displayName: cleanText(p.displayName ?? p.name ?? '', 100) || null,
    avatarUrl: p.avatarUrl ?? null,
    bio: cleanText(p.bio ?? p.description ?? '', 500) || null,
    profileUrl: p.profileUrl ?? null,
    followers: parseCount(p.followers),
    following: parseCount(p.following),
    worksCount: parseCount(p.worksCount),
    verified: Boolean(p.verified),
    fetchedAt,
    raw: p.raw ?? null,
  }
}

function publicHttpError(platform, res, fallbackMessage) {
  const status = Number(res?.httpStatus || 0)
  const detail = { platform, httpStatus: status || null, upstream: res?.error ?? null }
  if (!status && res?.error) {
    return new TopicBarError('NETWORK_ERROR', `${platform} 公开接口请求失败：${String(res.error).slice(0, 160)}`, detail)
  }
  if (status === 403 || status === 412 || status === 429) {
    return new TopicBarError('RATE_LIMITED', `${platform} 公开接口触发风控/限流（HTTP ${status}）`, detail)
  }
  if (status === 401 || res?.loginRequired) {
    return new TopicBarError('PLATFORM_LIMITED', `${platform} 公开接口要求登录，无法匿名读取`, detail)
  }
  if (status >= 500) return new TopicBarError('SOURCE_DOWN', `${platform} 公开接口上游不可用（HTTP ${status}）`, detail)
  return new TopicBarError('PARSE_ERROR', fallbackMessage, detail)
}

async function bilibiliProfile(target, page) {
  await page.goto(`https://space.bilibili.com/${target.id}`, { timeoutMs: 40000 }).catch(() => {})
  if (typeof page.waitForFunction === 'function') {
    await page.waitForFunction('document.readyState === "complete"', { timeoutMs: 6000, intervalMs: 150 }).catch(() => {})
  }
  return bilibili.profile(page, { mid: target.id })
}

async function bilibiliWorks(target, page, limit) {
  let result = await bilibili.works(page, { mid: target.id, limit })
  // 全新匿名 profile 访问 B站时，匿名风控 Cookie 尚未稳定，首跑常只返回 12 条甚至更少。
  // 复用同一匿名 profile 做最多两次有界重试（不登录、不读 Cookie），拿到更多即采用。
  for (let attempt = 0; attempt < 2 && (result.items || []).length < limit; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 2500))
    const retry = await bilibili.works(page, { mid: target.id, limit })
    if ((retry.items || []).length > (result.items || []).length) result = retry
    if ((result.items || []).length >= limit) break
  }
  const mapped = (result.items || []).map((it) => ({
    nativeId: it.nativeId,
    kind: it.type === 'image_text' ? 'note' : it.type,
    url: it.url,
    title: it.title,
    summary: it.summary,
    authorId: it.author?.mid ?? target.id,
    authorName: it.author?.name ?? null,
    publishedAt: it.publishedAt,
    stats: {
      likes: it.stats?.like,
      comments: it.stats?.comment,
      shares: it.stats?.forward,
      favorites: it.stats?.favorite,
    },
    raw: it,
  }))
  return {
    items: normalizeWorkList('bilibili', mapped, { limit, fetchedAt: new Date().toISOString() }),
    pages: result.attempts,
    stopReason: result.hasMore ? 'limit' : 'no_more',
  }
}

function httpsUrl(value) {
  const u = String(value ?? '').trim()
  if (!u) return null
  if (u.startsWith('//')) return `https:${u}`
  if (u.startsWith('http://')) return `https://${u.slice(7)}`
  return u
}

// B站公开资料可完全走 HTTP：card + relation/stat 不需要登录或浏览器。
// 作品列表依赖公开动态接口（匿名节点常返回 -352），有浏览器时仍走页面会话。
async function bilibiliProfileHttp(target, http) {
  const [cardRes, relRes] = await Promise.all([
    http.get(`https://api.bilibili.com/x/web-interface/card?mid=${encodeURIComponent(target.id)}`, {
      headers: { accept: 'application/json' },
    }),
    http.get(`https://api.bilibili.com/x/relation/stat?vmid=${encodeURIComponent(target.id)}`, {
      headers: { accept: 'application/json' },
    }),
  ])
  const cardJson = cardRes?.json ?? null
  if (cardRes?.status !== 200 || cardJson?.code !== 0) {
    throw publicHttpError('bilibili', { httpStatus: cardRes?.status, error: cardRes?.error ?? null }, 'B站公开资料接口返回异常')
  }
  const card = cardJson?.data?.card ?? {}
  const relation = relRes?.json?.data ?? {}
  const n = (value) => {
    const num = Number(value)
    return value !== null && value !== undefined && value !== '' && Number.isFinite(num) ? num : null
  }
  const verified = Boolean(
    (card.Official && Number(card.Official.role) > 0)
    || (card.official_verify && (card.official_verify.type === 1 || card.official_verify.desc)),
  )
  return mapProfile('bilibili', {
    id: card.mid || relation.mid || target.id,
    handle: target.id,
    name: card.name,
    avatarUrl: httpsUrl(card.face),
    description: card.sign,
    followers: n(card.fans ?? relation.follower),
    following: n(card.attention ?? relation.following),
    worksCount: n(card.arc_count ?? card.archive_count ?? relation.archive_count),
    verified,
    profileUrl: `https://space.bilibili.com/${target.id}`,
    raw: { card, relation },
  }, new Date().toISOString())
}

const WEIBO_PROFILE_EXPR = (uid) => `(async () => {
  const url = 'https://m.weibo.cn/api/container/getIndex?type=uid&value=' + encodeURIComponent(${JSON.stringify(uid)});
  try {
    const r = await fetch(url, { credentials: 'include', headers: { accept: 'application/json' } });
    let j = null; try { j = await r.json(); } catch {}
    const d = j && j.data || {};
    const u = d.userInfo || (d.cards && d.cards[0] && d.cards[0].card_group && d.cards[0].card_group[0] && d.cards[0].card_group[0].user) || {};
    return {
      ok: r.status === 200 && !!u && (!!u.id || !!u.idstr),
      httpStatus: r.status,
      user: {
        id: u.idstr || (u.id != null ? String(u.id) : null),
        screenName: u.screen_name || null,
        avatar: u.avatar_hd || u.profile_image_url || null,
        description: u.description || null,
        followers: u.followers_count ?? null,
        following: u.friends_count ?? null,
        posts: u.statuses_count ?? null,
        verified: !!u.verified,
        profileUrl: u.profile_url || ('https://m.weibo.cn/u/' + ${JSON.stringify(uid)}),
      },
    };
  } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
})()`

async function weiboProfile(target, page) {
  await page.goto(target.url, { timeoutMs: 40000 }).catch(() => {})
  // 匿名首次访问 m.weibo.cn 会跳到 visitor.passport.weibo.cn 发访客 Cookie，再跳回目标页。
  // 必须等到回到 m.weibo.cn 后再从页面内调 API，否则 evaluate 的 fetch 会因跨源直接失败。
  if (typeof page.waitForFunction === 'function') {
    await page.waitForFunction(`location.hostname === "m.weibo.cn"`, { timeoutMs: 20000, intervalMs: 250 }).catch(() => {})
  }
  if (typeof page.waitForFunction === 'function') {
    await page.waitForFunction('document.readyState === "complete"', { timeoutMs: 6000, intervalMs: 150 }).catch(() => {})
  }
  const res = await page.evaluate(WEIBO_PROFILE_EXPR(target.id), { timeoutMs: 20000 })
  if (!res?.ok || !res.user) throw publicHttpError('weibo', res, '微博公开资料返回为空或格式异常')
  return mapProfile('weibo', {
    id: res.user.id || target.id,
    handle: res.user.id || target.id,
    name: res.user.screenName,
    avatarUrl: res.user.avatar,
    description: res.user.description,
    followers: res.user.followers,
    following: res.user.following,
    worksCount: res.user.posts,
    verified: res.user.verified,
    profileUrl: res.user.profileUrl,
    raw: res.user,
  }, new Date().toISOString())
}

const WEIBO_WORKS_EXPR = (uid, pageNo, sinceId) => `(async () => {
  try {
    const since = ${JSON.stringify(sinceId ?? null)};
    const pagePart = since ? '' : ('&page=' + ${Number(pageNo)});
    const r = await fetch('https://m.weibo.cn/api/container/getIndex?type=uid&value=' + encodeURIComponent(${JSON.stringify(uid)}) + '&containerid=107603' + encodeURIComponent(${JSON.stringify(uid)}) + pagePart + (since ? '&since_id=' + encodeURIComponent(since) : ''), {
      credentials: 'include', headers: { accept: 'application/json' }
    });
    let j = null; try { j = await r.json(); } catch {}
    const cards = j && j.data && Array.isArray(j.data.cards) ? j.data.cards : [];
    const items = [];
    const blogs = [];
    for (const c of cards) {
      if (c && c.mblog) blogs.push(c.mblog);
      if (c && Array.isArray(c.card_group)) {
        for (const g of c.card_group) if (g && g.mblog) blogs.push(g.mblog);
      }
    }
    for (const blog of blogs) {
      if (!blog || !blog.id) continue;
      items.push({
        id: String(blog.id),
        text: blog.text || blog.text_raw || '',
        createdAt: blog.created_at,
        likes: blog.attitudes_count,
        comments: blog.comments_count,
        shares: blog.reposts_count,
        authorName: blog.user && blog.user.screen_name || null,
        authorAvatar: blog.user && (blog.user.avatar_hd || blog.user.profile_image_url) || null,
      });
    }
    return { ok: r.status === 200, httpStatus: r.status, items, sinceId: (j && j.data && j.data.cardlistInfo && j.data.cardlistInfo.since_id) || null, loginRequired: r.status === 401 };
  } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
})()`

async function weiboWorks(target, page, limit) {
  if (typeof page.waitForFunction === 'function') {
    await page.waitForFunction(`location.hostname === "m.weibo.cn"`, { timeoutMs: 20000, intervalMs: 250 }).catch(() => {})
  }
  const out = []
  const seen = new Set()
  let sinceId = null
  let pages = 0
  let stopReason = 'limit'
  for (let pageNo = 1; out.length < limit && pageNo <= 20; pageNo += 1) {
    const res = await page.evaluate(WEIBO_WORKS_EXPR(target.id, pageNo, sinceId), { timeoutMs: 20000 })
    if (!res?.ok) {
      if (pageNo === 1) throw publicHttpError('weibo', res, '微博公开作品读取失败')
      stopReason = `page_${pageNo}_${res?.httpStatus || res?.error || 'failed'}`
      break
    }
    pages = pageNo
    let added = 0
    for (const item of res.items || []) {
      if (!item.id || seen.has(item.id)) continue
      seen.add(item.id)
      out.push({
        nativeId: item.id, kind: 'post',
        url: `https://m.weibo.cn/detail/${item.id}`,
        title: cleanText(item.text, 120) || `微博 ${item.id}`,
        summary: cleanText(item.text, 500),
        authorName: item.authorName, authorAvatar: item.authorAvatar, authorId: target.id,
        publishedAt: toIso(item.createdAt),
        stats: { likes: item.likes, comments: item.comments, shares: item.shares },
        raw: item,
      })
      added += 1
      if (out.length >= limit) break
    }
    if (!added) { stopReason = 'no_new_items'; break }
    sinceId = res.sinceId || null
    if (!sinceId) { stopReason = 'no_since_id'; break }
  }
  return {
    items: normalizeWorkList('weibo', out, { limit, fetchedAt: new Date().toISOString() }),
    pages,
    stopReason,
  }
}

async function douyinProfile(target, http) {
  let r
  try {
    r = await http.get(`https://www.iesdouyin.com/web/api/v2/user/info/?sec_uid=${encodeURIComponent(target.id)}`, {
      headers: { accept: 'application/json' },
    })
  } catch (err) {
    if (err?.code === 'PARSE_ERROR') {
      throw new TopicBarError('RATE_LIMITED', '抖音公开资料接口返回非 JSON 挑战页（可能触发风控）', { platform: 'douyin', cause: String(err?.message ?? err) })
    }
    throw err
  }
  const u = r.json?.user_info
  if (!u) throw publicHttpError('douyin', { httpStatus: r.status }, '抖音公开资料返回为空或格式异常')
  return mapProfile('douyin', {
    id: u.uid || u.sec_uid || target.id,
    handle: u.unique_id || u.short_id || u.sec_uid || target.id,
    name: u.nickname,
    avatarUrl: u.avatar_larger?.url_list?.[0] || u.avatar_medium?.url_list?.[0] || u.avatar_thumb?.url_list?.[0] || null,
    description: u.signature,
    followers: u.follower_count,
    following: u.following_count,
    worksCount: u.aweme_count,
    profileUrl: `https://www.douyin.com/user/${u.sec_uid || target.id}`,
    raw: u,
  }, new Date().toISOString())
}

const DOUYIN_WORKS_EXPR = `(() => ({ url: location.href, items: Array.from(document.querySelectorAll('a[href*="/video/"]')).map((a) => {
  const href = String(a.getAttribute('href') || '')
  const id = href.includes('/video/') ? href.split('/video/')[1].split(/[?#]/)[0] : ''
  const box = a.closest('li, div[data-e2e], article') || a
  const titleEl = box.querySelector('[data-e2e="video-desc"], .video-desc, img[alt]')
  const text = (titleEl && (titleEl.innerText || titleEl.getAttribute('alt'))) || ''
  return id ? { id, url: new URL(href, location.origin).href, text: String(text || '').trim(), likes: (box.querySelector('[data-e2e="video-like-count"], [class*="like"]')?.innerText || '').trim() } : null
}).filter(Boolean) }))()`

async function douyinWorks(target, page, limit) {
  await page.goto(`https://www.iesdouyin.com/share/user/${target.id}`, { timeoutMs: 40000 }).catch(() => {})
  if (typeof page.waitForFunction === 'function') {
    await page.waitForFunction('document.readyState === "complete"', { timeoutMs: 6000, intervalMs: 150 }).catch(() => {})
    await page.waitForFunction('document.querySelectorAll(\'a[href*="/video/"]\').length > 0', { timeoutMs: 8000, intervalMs: 200 }).catch(() => {})
  }
  const items = []
  const seen = new Set()
  let res = await page.evaluate(DOUYIN_WORKS_EXPR, { timeoutMs: 15000 })
  if (!res?.items?.length) {
    await new Promise((resolve) => setTimeout(resolve, 1500))
    res = await page.evaluate(DOUYIN_WORKS_EXPR, { timeoutMs: 15000 })
  }
  for (let round = 0; round < 6; round += 1) {
    let added = 0
    for (const it of res?.items || []) {
      if (!it.id || seen.has(it.id)) continue
      seen.add(it.id); added += 1
      items.push({
        nativeId: it.id, kind: 'video', url: it.url,
        title: cleanText(it.text, 120) || `抖音作品 ${it.id}`,
        summary: cleanText(it.text, 500),
        authorName: null, authorId: target.id,
        stats: { likes: it.likes },
        raw: it,
      })
      if (items.length >= limit) break
    }
    if (items.length >= limit || !added) break
    await page.evaluate(`(() => { const el = document.scrollingElement || document.documentElement; if (el) window.scrollTo(0, el.scrollHeight); return el ? el.scrollHeight : 0 })()`)
    await new Promise((resolve) => setTimeout(resolve, 800))
    res = await page.evaluate(DOUYIN_WORKS_EXPR, { timeoutMs: 15000 })
  }
  return {
    items: normalizeWorkList('douyin', items, { limit, fetchedAt: new Date().toISOString() }),
    pages: 1,
    stopReason: items.length >= limit ? 'limit' : 'first_screen_only',
  }
}

async function xProfile(target, http) {
  let r
  try {
    r = await http.get(`https://api.fxtwitter.com/2/profile/${encodeURIComponent(target.id)}`, {
      headers: { accept: 'application/json', 'user-agent': UA },
    })
  } catch (err) {
    if (err?.code === 'NOT_FOUND') {
      throw new TopicBarError('SOURCE_DOWN', 'X 公开镜像未返回资料（HTTP 404 可能是上游缓存/限频，不代表 X 账号不存在）', { platform: 'x', status: 404 })
    }
    throw err
  }
  const u = r.json?.user
  if (!u) throw publicHttpError('x', { httpStatus: r.status }, 'X 公开资料返回为空或格式异常')
  return mapProfile('x', {
    id: u.id || target.id,
    handle: u.screen_name || target.id,
    name: u.name,
    avatarUrl: u.avatar_url || u.profile_image_url || null,
    description: u.description,
    followers: u.followers,
    following: u.following,
    worksCount: u.statuses,
    verified: u.verification?.verified ?? false,
    profileUrl: u.url || `https://x.com/${target.id}`,
    raw: u,
  }, new Date().toISOString())
}

async function xWorks(target, page, limit) {
  // Node 的 TLS 指纹会被 FxTwitter 偶发 500；浏览器会话调用同一公开 API 稳定。
  await page.goto(`https://x.com/${encodeURIComponent(target.id)}`, { timeoutMs: 25000 }).catch(() => {})
  const url = `https://api.fxtwitter.com/2/profile/${encodeURIComponent(target.id)}/statuses?count=${Math.min(limit, 100)}`
  const response = await page.evaluate(`(async () => {
    const r = await fetch(${JSON.stringify(url)})
    return { status: r.status, text: await r.text() }
  })()`, { timeoutMs: 20000 })
  if (response?.status !== 200) {
    const status = Number(response?.status || 0)
    if (status === 403 || status === 429) {
      throw new TopicBarError('RATE_LIMITED', `X 公开作品接口触发限流（HTTP ${status}）`, { platform: 'x' })
    }
    throw new TopicBarError('SOURCE_DOWN', `X 公开作品接口 HTTP ${status || 'unknown'}（上游镜像不可用，不代表账号不存在）`, { platform: 'x' })
  }
  let json = {}
  try { json = JSON.parse(response.text) } catch { throw new TopicBarError('PARSE_ERROR', 'X 公开作品接口返回非 JSON', { platform: 'x' }) }
  const results = Array.isArray(json?.results) ? json.results : []
  const raw = results.map((s) => ({
    nativeId: s.id,
    kind: 'post',
    url: s.url,
    title: cleanText(s.text, 120) || `X ${s.id}`,
    summary: cleanText(s.text, 500),
    authorName: s.author?.name ?? s.author?.screen_name ?? null,
    authorId: target.id,
    publishedAt: s.created_at,
    stats: {
      likes: s.likes, comments: s.replies, shares: s.reposts, views: s.views,
    },
    raw: s,
  }))
  return {
    items: normalizeWorkList('x', raw, { limit, fetchedAt: new Date().toISOString() }),
    pages: 1,
    stopReason: raw.length >= limit ? 'limit' : 'upstream_partial',
  }
}

async function xiaohongshuPublic(target, page, limit) {
  if (!target.token) {
    throw new TopicBarError('PLATFORM_LIMITED', '小红书公开主页需要带 xsec_token 的分享链接（无 token 会触发风控 300012）', { platform: 'xiaohongshu' })
  }
  await page.goto(target.url, { timeoutMs: 40000 }).catch(() => {})
  if (typeof page.waitForFunction === 'function') {
    await page.waitForFunction('document.readyState === "complete"', { timeoutMs: 6000, intervalMs: 150 }).catch(() => {})
  }
  const data = await page.evaluate(`(() => {
    const st = window.__INITIAL_STATE__ || {};
    const u = (st.user && (st.user.userPageData || st.user.userInfo)) || {};
    return { url: location.href, u, keys: Object.keys(u).slice(0, 40) };
  })()`, { timeoutMs: 15000 })
  const u = data?.u || {}
  if (!u || !Object.keys(u).length) {
    throw new TopicBarError('PLATFORM_LIMITED', '小红书公开主页未返回用户数据（可能需要重新获取 xsec_token）', { platform: 'xiaohongshu', url: data?.url })
  }
  const profile = mapProfile('xiaohongshu', {
    id: u.userId || u.user_id || u.id || target.id,
    handle: u.redId || u.red_id || u.userId || target.id,
    name: u.nickname || u.nickName || u.name,
    avatarUrl: u.avatar || u.image || null,
    description: u.desc || u.description,
    followers: u.fans || u.fansCount,
    following: u.follows || u.followCount,
    worksCount: u.notesCount || u.noteCount,
    profileUrl: data.url,
    raw: u,
  }, new Date().toISOString())
  const works = await xiaohongshuWorks(target, page, limit, u)
  return { profile, works }
}

async function xiaohongshuWorks(target, page, limit, user) {
  const res = await page.evaluate(`(() => {
    const st = window.__INITIAL_STATE__ || {};
    const u = (st.user && (st.user.userPageData || st.user.userInfo)) || {};
    const out = [];
    const seen = new Set();
    const visit = (x, depth) => {
      if (!x || depth > 6 || out.length >= 60) return;
      if (Array.isArray(x)) { for (const v of x) visit(v, depth + 1); return; }
      if (typeof x !== 'object') return;
      const id = x.noteId || x.note_id || x.id;
      const title = x.title || x.displayTitle || x.desc || x.content || '';
      if (id && title && !seen.has(String(id))) {
        seen.add(String(id));
        out.push({ id: String(id), title, desc: x.desc || x.content || '', likes: x.likedCount ?? x.likeCount ?? null, url: x.url || ('https://www.xiaohongshu.com/explore/' + id) });
      }
      for (const k of Object.keys(x)) {
        if (k === 'user' || k === 'userInfo') continue;
        if (x[k] && typeof x[k] === 'object') visit(x[k], depth + 1);
      }
    };
    for (const value of [u.notes, u.noteList, u.notesList, st.notes, st.noteList]) visit(value, 0);
    return out;
  })()`, { timeoutMs: 15000 })
  return normalizeWorkList('xiaohongshu', Array.isArray(res) ? res : [], { limit, fetchedAt: new Date().toISOString() })
}

function resolvePublicTarget(platform, rawTarget) {
  if (rawTarget && typeof rawTarget === 'object') {
    const source = rawTarget.url ?? rawTarget.profileUrl ?? rawTarget.id
    const target = parsePublicTarget(platform, source)
    if (platform === 'xiaohongshu' && rawTarget.token && !target.token) {
      target.token = String(rawTarget.token)
      const u = new URL(target.url)
      u.searchParams.set('xsec_token', target.token)
      u.searchParams.set('xsec_source', 'pc_search')
      target.url = u.toString()
    }
    return target
  }
  return parsePublicTarget(platform, rawTarget)
}

function buildPublicLimitations(platform, worksCount, limit, meta, worksError, stopReason) {
  if (worksError) {
    if (worksError.code === 'BROWSER_UNAVAILABLE') {
      return [worksError.message || `${platform} 作品读取需要系统 Chrome/Edge，已保留公开资料`]
    }
    return [`${platform} 作品读取失败：${worksError.code || 'UNKNOWN'} ${worksError.message || ''}`.trim()]
  }
  const targetCount = Math.min(Number(limit) || 20, 20)
  if (worksCount >= targetCount) return []
  const suffix = stopReason && !['limit', 'no_more', 'no_since_id'].includes(stopReason) ? `；停止原因：${stopReason}` : ''
  if (platform === 'bilibili') return [`B站公开动态本次返回 ${worksCount} 条（匿名会话预热可能截断，已做两次有界重试）${suffix}`]
  if (platform === 'weibo') return [`微博公开接口本次返回 ${worksCount} 条（首屏约 10 条，匿名翻页不稳定）${suffix}`]
  if (platform === 'douyin') return [`抖音公开页本次返回 ${worksCount} 条（首屏通常约 8 条，更多作品需要登录）${suffix}`]
  if (platform === 'x') return [`X 公开镜像本次返回 ${worksCount} 条（上游缓存/频率限制可能影响，以实际返回为准）${suffix}`]
  if (platform === 'xiaohongshu') return [`小红书公开主页本次返回 ${worksCount} 条${suffix}`]
  return [`${meta?.limitation || `${platform} 公开入口`}；本次实际返回 ${worksCount} 条${suffix}`]
}

export async function fetchPublicBenchmark({ platform, target: rawTarget, http, page, limit = 20 }) {
  const meta = PUBLIC_BENCHMARK_META[platform]
  if (!meta) throw invalid(platform, `不支持的平台：${platform}`)
  if (meta.profile === false) throw new TopicBarError('PLATFORM_LIMITED', meta.limitation || `${platform} 不支持无登录公开读取`, { platform })
  if (!page && (platform === 'weibo' || platform === 'xiaohongshu')) {
    throw new TopicBarError('BROWSER_UNAVAILABLE', `${platform} 公开对标读取需要系统 Chrome/Edge（公开主页依赖浏览器渲染与匿名会话）`, { platform })
  }
  const target = resolvePublicTarget(platform, rawTarget)
  if (!target?.id) throw invalid(platform, '目标账号解析失败')

  let profile
  let worksResult = { items: [], pages: 0, stopReason: 'limit' }
  let worksError = null
  if (platform === 'bilibili') {
    profile = page ? await bilibiliProfile(target, page) : await bilibiliProfileHttp(target, http)
    try {
      if (!page) {
        throw new TopicBarError('BROWSER_UNAVAILABLE', '未检测到系统 Chrome/Edge：已读取 B站公开资料，公开作品列表需要浏览器', { platform })
      }
      worksResult = await bilibiliWorks(target, page, limit)
    } catch (err) { worksError = err; worksResult.stopReason = 'error' }
  } else if (platform === 'weibo') {
    profile = await weiboProfile(target, page)
    try { worksResult = await weiboWorks(target, page, limit) } catch (err) { worksError = err; worksResult.stopReason = 'error' }
  } else if (platform === 'douyin') {
    profile = await douyinProfile(target, http)
    try {
      if (!page) {
        throw new TopicBarError('BROWSER_UNAVAILABLE', '未检测到系统 Chrome/Edge：已读取抖音公开资料，公开作品列表需要浏览器', { platform })
      }
      worksResult = await douyinWorks(target, page, limit)
    } catch (err) { worksError = err; worksResult.stopReason = 'error' }
  } else if (platform === 'x') {
    profile = await xProfile(target, http)
    try {
      if (!page) {
        throw new TopicBarError('BROWSER_UNAVAILABLE', '未检测到系统 Chrome/Edge：已读取 X 公开资料，公开作品列表需要浏览器', { platform })
      }
      worksResult = await xWorks(target, page, limit)
    } catch (err) { worksError = err; worksResult.stopReason = 'error' }
  } else if (platform === 'xiaohongshu') {
    try {
      const r = await xiaohongshuPublic(target, page, limit)
      profile = r.profile
      worksResult = { items: r.works, pages: 1, stopReason: r.works.length >= Math.min(limit, 20) ? 'limit' : 'token_partial' }
    } catch (err) {
      if (!profile) throw err
      worksError = err
      worksResult.stopReason = 'error'
    }
  } else {
    throw new TopicBarError('PLATFORM_LIMITED', meta.limitation || `${platform} 不支持无登录公开读取`, { platform })
  }
  const works = worksResult.items || []
  return {
    platform,
    target,
    profile,
    works,
    worksCount: works.length,
    enoughWorks: works.length >= Math.min(limit, 20),
    limitations: buildPublicLimitations(platform, works.length, limit, meta, worksError, worksResult.stopReason),
    worksRequested: Math.min(Number(limit) || 20, 20),
    worksStopReason: worksError ? 'error' : (worksResult.stopReason ?? null),
    worksError: worksError ? { code: worksError.code || 'UNKNOWN', message: worksError.message || String(worksError) } : null,
  }
}

export default { PUBLIC_BENCHMARK_META, publicBenchmarkPlatforms, parsePublicTarget, fetchPublicBenchmark }
