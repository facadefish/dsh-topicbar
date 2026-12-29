// M3 公开阅读适配器：按 URL 匹配，把公开页面/接口归一成 RawItem。只读，不读 Cookie。
import { assertOk, num, toIso } from '../common.js'

function decodeEntities(s) {
  return String(s ?? '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
}

function meta(html, names) {
  for (const raw of String(html).match(/<meta\b[^>]*>/gi) ?? []) {
    const key = /(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(raw)?.[1]?.toLowerCase() ?? ''
    if (!names.includes(key)) continue
    const content = /content\s*=\s*["']([^"']*)["']/i.exec(raw)?.[1] ?? /content\s*=\s*([^\s>]+)/i.exec(raw)?.[1] ?? ''
    if (content) return decodeEntities(content)
  }
  return ''
}

function htmlPublished(html) {
  return meta(html, ['article:published_time', 'og:published_time', 'datepublished', 'date']) ||
    /<meta[^>]+itemprop=["']datePublished["'][^>]+content=["']([^"']+)["']/i.exec(html)?.[1] ||
    /"datePublished"\s*:\s*"([^"]+)"/i.exec(html)?.[1] || null
}

function htmlAuthor(html) {
  const a = meta(html, ['author', 'article:author'])
  if (a) return a
  const m = /"author"\s*:\s*\{\s*"@type"\s*:\s*"Person"\s*,\s*"name"\s*:\s*"([^"]+)"/i.exec(html)
  return m?.[1] ?? ''
}

function stripHtml(html) {
  return decodeEntities(String(html ?? '')
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(?:p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' '))
    .replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim()
}

function pageTitle(html) {
  return meta(html, ['og:title', 'twitter:title']) || decodeEntities(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '').trim()
}

function pageBody(html) {
  const article = /<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(html)?.[1] ?? ''
  return stripHtml(article || html).slice(0, 40_000)
}

function jsonAfter(html, name) {
  const at = html.indexOf(name)
  if (at < 0) return null
  const brace = html.indexOf('{', at)
  if (brace < 0) return null
  let depth = 0; let str = false; let esc = false
  for (let i = brace; i < html.length; i++) {
    const c = html[i]
    if (str) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') str = false; continue }
    if (c === '"') { str = true; continue }
    if (c === '{') depth++
    else if (c === '}' && --depth === 0) {
      try { return JSON.parse(html.slice(brace, i + 1)) } catch { return null }
    }
  }
  return null
}

function line(s) { return String(s ?? '').replace(/\s+/g, ' ').trim() }

function vttText(text) {
  const out = []
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const s = raw.trim()
    if (!s || s === 'WEBVTT' || s.startsWith('NOTE') || s.includes('-->') || /^\d+$/.test(s)) continue
    out.push(stripHtml(s))
  }
  return out.join(' ').replace(/\s+/g, ' ').trim()
}

async function invidiousSubtitles(id, ctx) {
  const instance = String(ctx.config?.invidiousInstance ?? '').replace(/\/+$/, '')
  if (!instance) throw Object.assign(new Error('Invidious instance not configured'), { code: 'CAPTION_BLOCKED' })
  const listRes = await ctx.http.get(`${instance}/api/v1/captions/${encodeURIComponent(id)}`, { signal: ctx.signal })
  const list = Array.isArray(listRes.json) ? listRes.json : (listRes.json?.captions ?? [])
  assertOk(Array.isArray(list) && list.length > 0, 'Invidious caption list empty')
  const track = list.find((c) => /^en/i.test(String(c?.languageCode ?? c?.label ?? ''))) ?? list[0]
  assertOk(track?.url, 'Invidious caption track missing url')
  const trackUrl = new URL(String(track.url), instance + '/').toString()
  const vtt = await ctx.http.get(trackUrl, { signal: ctx.signal, headers: { accept: 'text/vtt,*/*;q=0.8' } })
  const text = vttText(vtt.text)
  if (!text) throw Object.assign(new Error('Invidious caption body empty'), { code: 'CAPTION_BLOCKED' })
  return text
}

const bilibiliRead = {
  meta: { id: 'bilibili.read', platform: 'bilibili', kind: 'read', name: '哔哩哔哩视频', category: '阅读', auth: 'none', rateProfile: 'read', capabilities: ['read', 'comments'] },
  canHandle(url) { return /bilibili\.com\/video\/BV[0-9A-Za-z]+/i.test(url) },
  async read(ref, ctx) {
    const bv = /BV[0-9A-Za-z]+/i.exec(ref)?.[0]
    assertOk(bv, 'bilibili url missing BV id')
    const res = await ctx.http.get(`https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(bv)}`, { signal: ctx.signal })
    const d = res.json?.data
    assertOk(d && d.bvid, 'bilibili view shape')
    let comments = ''
    try {
      const cr = await ctx.http.get(`https://api.bilibili.com/x/v2/reply?type=1&oid=${d.aid}&sort=2&ps=20`, { signal: ctx.signal })
      const rows = cr.json?.data?.replies ?? []
      comments = rows.slice(0, 10).map((r) => `- ${line(r.member?.uname)}：${line(r.content?.message)}`).join('\n')
    } catch { /* 评论可选 */ }
    const body = [d.desc ?? '', comments ? `\n## 热门评论\n${comments}` : ''].join('')
    return {
      nativeId: d.bvid, url: `https://www.bilibili.com/video/${d.bvid}/`, kind: 'video', title: d.title,
      summary: d.desc ?? '', bodyMd: body.trim(),
      authorId: String(d.owner?.mid ?? ''), authorName: d.owner?.name ?? '', publishedAt: toIso(d.pubdate),
      coverUrl: d.pic ?? null,
      stats: { views: num(d.stat?.view), likes: num(d.stat?.like), comments: num(d.stat?.reply), danmaku: num(d.stat?.danmaku) }, raw: d,
    }
  },
}

const v2exRead = {
  meta: { id: 'v2ex.read', platform: 'v2ex', kind: 'read', name: 'V2EX 帖子', category: '阅读', auth: 'none', rateProfile: 'read', capabilities: ['read', 'replies'] },
  canHandle(url) { return /v2ex\.com\/t\/\d+/i.test(url) },
  async read(ref, ctx) {
    const id = /v2ex\.com\/t\/(\d+)/i.exec(ref)?.[1]
    assertOk(id, 'v2ex url missing topic id')
    const res = await ctx.http.get(`https://www.v2ex.com/api/topics/show.json?id=${id}`, { signal: ctx.signal })
    const t = Array.isArray(res.json) ? res.json[0] : res.json
    assertOk(t && t.id, 'v2ex topic shape')
    let replies = ''
    try {
      const rr = await ctx.http.get(`https://www.v2ex.com/api/topics/replies/show.json?topic_id=${id}`, { signal: ctx.signal })
      replies = (Array.isArray(rr.json) ? rr.json : []).slice(0, 20).map((r) => `- ${line(r.member?.username)}：${line(r.content_rendered ?? r.content)}`).join('\n')
    } catch { /* optional */ }
    return {
      nativeId: String(t.id), url: t.url ?? `https://www.v2ex.com/t/${id}`, kind: 'thread', title: t.title,
      summary: line(t.content ?? ''), bodyMd: `${line(t.content ?? '')}${replies ? `\n\n## 回复\n${replies}` : ''}`,
      authorName: t.member?.username ?? '', publishedAt: toIso(t.created),
      coverUrl: t.member?.avatar_large ?? null, stats: { comments: num(t.replies) }, raw: t,
    }
  },
}

const juejinRead = {
  meta: { id: 'juejin.read', platform: 'juejin', kind: 'read', name: '掘金文章', category: '阅读', auth: 'none', rateProfile: 'read', capabilities: ['read'] },
  canHandle(url) { return /juejin\.cn\/(?:post|entry)\/\d+/i.test(url) },
  async read(ref, ctx) {
    const id = /juejin\.cn\/(?:post|entry)\/(\d+)/i.exec(ref)?.[1]
    assertOk(id, 'juejin url missing article id')
    let d = {}
    let info = null
    try {
      const res = await ctx.http.postJson('https://api.juejin.cn/content_api/v1/article/detail', { article_id: id }, { signal: ctx.signal })
      d = res.json?.data ?? {}
      if (res.json?.err_no === 0) info = d.article_info ?? d
    } catch { /* public detail API may reject anonymous callers — fall back to SSR page */ }
    if (!info || !info.title) {
      const page = await ctx.http.get(ref, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: ctx.signal })
      const html = String(page.text ?? '')
      const title = meta(html, ['og:title', 'twitter:title']) || pageTitle(html).replace(/\s*[-–—]\s*掘金.*$/, '')
      assertOk(title, 'juejin detail shape')
      return {
        nativeId: id, url: `https://juejin.cn/post/${id}`, kind: 'article', title,
        summary: meta(html, ['description', 'og:description']).slice(0, 300), bodyMd: pageBody(html),
        authorName: htmlAuthor(html), publishedAt: htmlPublished(html), coverUrl: meta(html, ['og:image', 'twitter:image']) || null,
        raw: { htmlLen: html.length },
      }
    }
    const body = stripHtml(info.content ?? info.mark_content ?? '')
    return {
      nativeId: id, url: `https://juejin.cn/post/${id}`, kind: 'article', title: info.title,
      summary: line(info.digest ?? info.abstract ?? '').slice(0, 300), bodyMd: body,
      authorName: info.author_user_info?.user_name ?? '', publishedAt: toIso(Number(info.ctime ?? 0) || null),
      stats: { views: num(info.view_count), likes: num(info.digg_count), comments: num(info.comment_count) }, raw: d,
    }
  },
}

const sspaiRead = {
  meta: { id: 'sspai.read', platform: 'sspai', kind: 'read', name: '少数派文章', category: '阅读', auth: 'none', rateProfile: 'read', capabilities: ['read'] },
  canHandle(url) { return /sspai\.com\/(?:post|article)\/\d+/i.test(url) },
  async read(ref, ctx) {
    const res = await ctx.http.get(ref, { signal: ctx.signal })
    const html = String(res.text ?? '')
    const title = pageTitle(html)
    assertOk(title, 'sspai title missing')
    return {
      nativeId: /sspai\.com\/(?:post|article)\/(\d+)/i.exec(ref)?.[1] ?? ref, url: ref, kind: 'article', title,
      summary: meta(html, ['description', 'og:description']).slice(0, 300), bodyMd: pageBody(html),
      authorName: htmlAuthor(html), publishedAt: htmlPublished(html), coverUrl: meta(html, ['og:image', 'twitter:image']) || null,
      raw: { htmlLen: html.length },
    }
  },
}

function extractById(html, id) {
  const re = new RegExp(`<div[^>]+id=["']${id}["'][^>]*>`, 'i')
  const m = re.exec(html)
  if (!m) return ''
  const start = m.index + m[0].length
  let depth = 1; let i = start
  while (i < html.length && depth > 0) {
    const open = html.indexOf('<div', i)
    const close = html.indexOf('</div', i)
    if (close < 0) break
    if (open >= 0 && open < close) { depth++; i = open + 4 } else { depth--; i = close + 5 }
  }
  return html.slice(start, Math.max(start, i - 5))
}

const wechatRead = {
  meta: { id: 'wechat.read', platform: 'wechat', kind: 'read', name: '微信公众号文章', category: '阅读', auth: 'none', rateProfile: 'read', capabilities: ['read'] },
  canHandle(url) { return /mp\.weixin\.qq\.com\/s/i.test(url) },
  async read(ref, ctx) {
    const res = await ctx.http.get(ref, { maxBytes: 8_000_000, signal: ctx.signal })
    const html = String(res.text ?? '')
    const content = extractById(html, 'js_content')
    const title = pageTitle(html) || meta(html, ['og:title'])
    assertOk(title && content, 'wechat article shape (js_content missing)')
    return {
      nativeId: /\/s\/([^?&#]+)/i.exec(ref)?.[1] ?? ref, url: ref, kind: 'article', title,
      summary: meta(html, ['description', 'og:description']).slice(0, 300), bodyMd: stripHtml(content).slice(0, 50_000),
      authorName: htmlAuthor(html), publishedAt: toIso(/ori_create_time:\s*['"]?(\d+)/i.exec(html)?.[1] ?? null),
      coverUrl: meta(html, ['og:image', 'twitter:image']) || null, raw: { htmlLen: html.length },
    }
  },
}

function ytId(url) {
  return /(?:youtube\.com\/watch\?[^#]*\bv=|youtu\.be\/|youtube\.com\/shorts\/)([\w-]{6,})/i.exec(url)?.[1] ?? null
}

const youtubeRead = {
  meta: { id: 'youtube.read', platform: 'youtube', kind: 'read', name: 'YouTube 视频', category: '阅读', auth: 'none', rateProfile: 'read', capabilities: ['read', 'subtitles'] },
  canHandle(url) { return /(?:youtube\.com\/(?:watch|shorts)|youtu\.be\/)/i.test(url) },
  async read(ref, ctx) {
    const id = ytId(ref)
    assertOk(id, 'youtube url missing video id')
    const canonical = `https://www.youtube.com/watch?v=${id}`
    const parsed = []
    try {
      const oe = await ctx.http.get(`https://www.youtube.com/oembed?url=${encodeURIComponent(canonical)}&format=json`, { signal: ctx.signal })
      if (oe.json?.title) parsed.push(oe.json)
    } catch { /* optional */ }
    const page = await ctx.http.get(canonical, { signal: ctx.signal })
    const html = String(page.text ?? '')
    const pr = jsonAfter(html, 'ytInitialPlayerResponse') ?? {}
    const vd = pr.videoDetails ?? {}
    const title = vd.title ?? parsed[0]?.title ?? pageTitle(html)
    assertOk(title, 'youtube player shape')
    const tracks = pr.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? []
    let subtitles = ''
    for (const track of tracks.slice(0, 2)) {
      try {
        const sr = await ctx.http.get(track.baseUrl + '&fmt=json3', { signal: ctx.signal })
        const ev = sr.json?.events ?? []
        subtitles = ev.flatMap((e) => (e.segs ?? []).map((s) => s.utf8 ?? '')).join(' ').replace(/\s+/g, ' ').trim()
        if (subtitles) break
      } catch { /* subtitle optional */ }
    }
    let subtitleSource = subtitles ? 'youtube' : null
    if (!subtitles) {
      try {
        subtitles = await invidiousSubtitles(id, ctx)
        subtitleSource = 'invidious'
      } catch (e) {
        if (e?.code === 'ABORTED') throw e
        throw Object.assign(new Error(`YouTube 字幕不可用（官方 timedtext 空，Invidious 降级失败：${e?.message ?? e}）`), { code: 'CAPTION_BLOCKED' })
      }
    }
    if (!subtitles) throw Object.assign(new Error('YouTube 字幕不可用'), { code: 'CAPTION_BLOCKED' })
    return {
      nativeId: id, url: canonical, kind: 'video', title,
      summary: line(vd.shortDescription ?? '').slice(0, 300),
      bodyMd: [vd.shortDescription ?? '', `\n\n## 字幕\n${subtitles.slice(0, 20000)}${subtitleSource === 'invidious' ? '\n\n> 字幕来自第三方 Invidious 公共实例（非 YouTube 官方，可能不稳定）' : ''}`].join('').trim(),
      authorName: vd.author ?? parsed[0]?.author_name ?? '',
      publishedAt: vd.publishDate ?? pr.microformat?.playerMicroformatRenderer?.publishDate ?? pr.microformat?.playerMicroformatRenderer?.uploadDate ?? null,
      coverUrl: parsed[0]?.thumbnail_url ?? null,
      stats: { views: num(vd.viewCount), comments: num(vd.commentCount ?? null) }, subtitleSource,
      raw: { videoId: id, hasCaptions: tracks.length > 0, subtitleSource },
    }
  },
}

const githubRead = {
  meta: { id: 'github.read', platform: 'github', kind: 'read', name: 'GitHub 仓库', category: '阅读', auth: 'none', rateProfile: 'read', capabilities: ['read'] },
  canHandle(url) { return /github\.com\/[^/]+\/[^/#?]+/i.test(url) },
  async read(ref, ctx) {
    const m = /github\.com\/([^/]+)\/([^/#?]+)/i.exec(ref)
    assertOk(m, 'github url shape')
    const repo = (m[2] ?? '').replace(/\.git$/, '')
    const r = await ctx.http.get(`https://api.github.com/repos/${m[1]}/${repo}`, { signal: ctx.signal })
    const d = r.json
    assertOk(d && d.full_name, 'github repo shape')
    let readme = ''
    try {
      const rr = await ctx.http.get(`https://api.github.com/repos/${m[1]}/${repo}/readme`, { signal: ctx.signal })
      if (rr.json?.content) readme = Buffer.from(rr.json.content, 'base64').toString('utf8')
    } catch { /* optional */ }
    if (!readme) { try { const raw = await ctx.http.get(`https://raw.githubusercontent.com/${m[1]}/${repo}/HEAD/README.md`, { signal: ctx.signal }); readme = raw.text } catch { /* */ } }
    return {
      nativeId: d.full_name, url: d.html_url, kind: 'page', title: d.full_name,
      summary: line(d.description ?? '').slice(0, 300), bodyMd: readme.slice(0, 50_000),
      authorName: d.owner?.login ?? '', publishedAt: d.created_at ?? null, coverUrl: d.owner?.avatar_url ?? null,
      stats: { likes: num(d.stargazers_count), comments: num(d.forks_count), views: num(d.watchers_count) }, tags: d.topics ?? [], raw: d,
    }
  },
}

const hackernewsRead = {
  meta: { id: 'hackernews.read', platform: 'hackernews', kind: 'read', name: 'Hacker News 讨论', category: '阅读', auth: 'none', rateProfile: 'read', capabilities: ['read', 'comments'] },
  canHandle(url) { return /news\.ycombinator\.com\/item\?id=\d+/i.test(url) },
  async read(ref, ctx) {
    const id = /[?&]id=(\d+)/.exec(ref)?.[1]
    assertOk(id, 'hn url missing id')
    const r = await ctx.http.get(`https://hn.algolia.com/api/v1/items/${id}`, { signal: ctx.signal })
    const d = r.json
    assertOk(d && (d.title || d.text), 'hn item shape')
    const comments = []
    const walk = (n, depth = 0) => { if (!n || depth > 2) return; if (n.text) comments.push(`- ${line(n.author ?? '')}: ${stripHtml(n.text)}`); for (const c of (n.children ?? []).slice(0, 10)) walk(c, depth + 1) }
    for (const c of (d.children ?? []).slice(0, 10)) walk(c)
    return {
      nativeId: id, url: `https://news.ycombinator.com/item?id=${id}`, kind: 'thread', title: d.title ?? `HN discussion ${id}`,
      summary: stripHtml(d.text ?? '').slice(0, 300), bodyMd: [stripHtml(d.text ?? ''), comments.join('\n')].filter(Boolean).join('\n\n').slice(0, 30_000),
      authorName: d.author ?? d.by ?? '', publishedAt: d.created_at ?? toIso(d.created_at_i),
      stats: { views: num(d.points), comments: num(d.children?.length) }, raw: d,
    }
  },
}

const blueskyRead = {
  meta: { id: 'bluesky.read', platform: 'bluesky', kind: 'read', name: 'Bluesky 帖子', category: '阅读', auth: 'none', rateProfile: 'read', capabilities: ['read'] },
  canHandle(url) { return /bsky\.app\/profile\/[^/]+\/post\/[^/?#]+/i.test(url) },
  async read(ref, ctx) {
    const m = /bsky\.app\/profile\/([^/]+)\/post\/([^/?#]+)/i.exec(ref)
    assertOk(m, 'bsky url shape')
    const rh = await ctx.http.get(`https://api.bsky.app/xrpc/com.atproto.identity.resolveHandle?handle=${encodeURIComponent(m[1])}`, { signal: ctx.signal })
    const did = rh.json?.did
    assertOk(did, 'bsky handle resolve')
    const uri = `at://${did}/app.bsky.feed.post/${m[2]}`
    const r = await ctx.http.get(`https://api.bsky.app/xrpc/app.bsky.feed.getPostThread?uri=${encodeURIComponent(uri)}`, { signal: ctx.signal })
    const p = r.json?.thread?.post
    assertOk(p && p.record, 'bsky thread shape')
    const replies = (r.json.thread?.replies ?? []).slice(0, 10).map((x) => `- ${x.post?.author?.displayName ?? x.post?.author?.handle}: ${line(x.post?.record?.text ?? '')}`)
    return {
      nativeId: p.uri, url: ref, kind: 'post', title: (p.record.text ?? '').split('\n')[0].slice(0, 140) || `@${p.author?.handle}`,
      summary: line(p.record.text ?? '').slice(0, 300), bodyMd: [p.record.text ?? '', replies.join('\n')].filter(Boolean).join('\n\n'),
      authorName: p.author?.displayName ?? p.author?.handle ?? '', authorId: p.author?.did ?? null, publishedAt: p.record.createdAt ?? null,
      stats: { likes: num(p.likeCount), comments: num(p.replyCount), shares: num(p.repostCount) }, raw: p,
    }
  },
}

const mastodonRead = {
  meta: { id: 'mastodon.read', platform: 'mastodon', kind: 'read', name: 'Mastodon 帖子', category: '阅读', auth: 'none', rateProfile: 'read', capabilities: ['read'] },
  canHandle(url) { try { const u = new URL(url); return /^\/@[^/]+\/\d+/.test(u.pathname) && !u.hostname.includes('bsky') } catch { return false } },
  async read(ref, ctx) {
    const u = new URL(ref)
    const id = /\/@[^/]+\/(\d+)/.exec(u.pathname)?.[1]
    assertOk(id, 'mastodon url missing id')
    const r = await ctx.http.get(`${u.origin}/api/v1/statuses/${id}`, { signal: ctx.signal })
    const s = r.json
    assertOk(s && s.id, 'mastodon status shape')
    const txt = stripHtml(s.content ?? '')
    return {
      nativeId: String(s.id), url: s.url ?? ref, kind: 'post', title: txt.slice(0, 140) || `@${s.account?.acct}`,
      summary: txt.slice(0, 300), bodyMd: txt, authorName: s.account?.display_name ?? s.account?.acct ?? '', authorId: s.account?.id ?? null,
      publishedAt: s.created_at ?? null, stats: { likes: num(s.favourites_count), comments: num(s.replies_count), shares: num(s.reblogs_count) }, raw: s,
    }
  },
}

const telegramRead = {
  meta: { id: 'telegram.read', platform: 'telegram', kind: 'read', name: 'Telegram 公开频道', category: '阅读', auth: 'none', rateProfile: 'read', capabilities: ['read'] },
  canHandle(url) { return /(?:t\.me|telegram\.me)\/(?:s\/)?[^/]+\/\d+/i.test(url) },
  async read(ref, ctx) {
    const m = /(?:t\.me|telegram\.me)\/(?:s\/)?([^/]+)\/(\d+)/i.exec(ref)
    assertOk(m, 'telegram url shape')
    const html = String((await ctx.http.get(`https://t.me/s/${m[1]}/${m[2]}`, { signal: ctx.signal })).text ?? '')
    const text = stripHtml(/<div[^>]+class="[^"]*tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/i.exec(html)?.[1] ?? '')
    assertOk(text, 'telegram post text missing')
    return {
      nativeId: `${m[1]}/${m[2]}`, url: `https://t.me/${m[1]}/${m[2]}`, kind: 'post', title: text.slice(0, 140),
      summary: text.slice(0, 300), bodyMd: text, authorName: m[1],
      publishedAt: /<time[^>]*datetime=["']([^"']+)["']/i.exec(html)?.[1] ?? null, raw: { channel: m[1], post: m[2] },
    }
  },
}

const webRead = {
  meta: { id: 'web.read', platform: 'web', kind: 'read', name: '通用网页正文', category: '阅读', auth: 'none', rateProfile: 'read', capabilities: ['read'] },
  canHandle() { return true },
  async read(ref, ctx) {
    const res = await ctx.http.get(ref, { signal: ctx.signal })
    const html = String(res.text ?? '')
    const title = pageTitle(html) || line(html.slice(0, 80))
    assertOk(title, 'web page title missing')
    const body = pageBody(html)
    assertOk(body.length > 20, 'web page body too short')
    return {
      nativeId: ref, url: ref, kind: 'page', title,
      summary: meta(html, ['description', 'og:description']).slice(0, 300), bodyMd: body,
      authorName: htmlAuthor(html) || '', publishedAt: htmlPublished(html),
      coverUrl: meta(html, ['og:image', 'twitter:image']) || null, raw: { htmlLen: html.length },
    }
  },
}

export const readAdapters = [
  bilibiliRead, v2exRead, juejinRead, sspaiRead, wechatRead, youtubeRead,
  githubRead, hackernewsRead, blueskyRead, mastodonRead, telegramRead, webRead,
]

export default readAdapters
