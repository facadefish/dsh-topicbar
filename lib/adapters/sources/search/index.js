// M3 公开搜索适配器：每个适配器只读公开页面/接口，不写库、不读 Cookie。
import { assertOk, num, toIso } from '../common.js'
import { wechatSearch } from './wechat.js'

function decodeEntities(s) {
  return String(s ?? '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
}

function stripHtml(html) {
  return decodeEntities(String(html ?? '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ').trim()
}

function textOf(v) {
  if (v === null || v === undefined) return ''
  if (typeof v === 'string') return stripHtml(v)
  if (Array.isArray(v)) return v.map(textOf).join('')
  if (typeof v === 'object') return textOf(v.runs ?? v.simpleText ?? v.text ?? '')
  return String(v)
}

function clipped(s, n = 240) { return s ? String(s).slice(0, n) : undefined }
function numberOrNull(v) { const n = num(v); return n === null ? null : Math.round(n) }

function baseMeta(platform, name) {
  return { id: `${platform}.search`, platform, kind: 'search', name, category: '搜索', auth: 'none', rateProfile: 'search', capabilities: ['search'] }
}

const bilibiliSearch = {
  meta: baseMeta('bilibili', '哔哩哔哩搜索'),
  async search(query, opts = {}, ctx) {
    const limit = Math.max(1, Math.min(50, Number(opts.limit) || 10))
    const res = await ctx.http.get(`https://search.bilibili.com/all?keyword=${encodeURIComponent(query)}`, { signal: opts.signal })
    const html = String(res.text ?? '')
    const out = []
    const re = /<a[^>]+href="(?:(?:https?:)?\/\/)?(?:www\.)?bilibili\.com\/video\/(BV[0-9A-Za-z]+)[^"]*"[^>]*>([\s\S]*?)<\/a>/g
    let m
    while ((m = re.exec(html)) && out.length < limit) {
      const inner = m[2]
      const alt = /<img[^>]+alt="([^"]*)"/.exec(inner)
      const titleAttr = /<[^>]+title="([^"]*)"/.exec(inner)
      const title = stripHtml(alt?.[1] ?? titleAttr?.[1] ?? '')
      if (!title) continue
      out.push({ nativeId: m[1], url: `https://www.bilibili.com/video/${m[1]}/`, kind: 'video', title, summary: '', authorName: '', raw: { source: 'search-page' } })
    }
    assertOk(out.length > 0, 'bilibili search parse: no video cards')
    return out
  },
}

const v2exSearch = {
  meta: baseMeta('v2ex', 'V2EX 搜索'),
  async search(query, opts = {}, ctx) {
    const limit = Math.max(1, Math.min(50, Number(opts.limit) || 10))
    const res = await ctx.http.get(`https://www.sov2ex.com/api/search?q=${encodeURIComponent(query)}&size=${limit}`, { signal: opts.signal })
    const data = res.json
    assertOk(data && Array.isArray(data.hits), 'v2ex search shape')
    return data.hits.slice(0, limit).map((h) => {
      const s = h._source ?? {}
      return {
        nativeId: String(s.id ?? h._id ?? ''), url: `https://www.v2ex.com/t/${s.id ?? h._id ?? ''}`,
        kind: 'thread', title: stripHtml(s.title ?? ''), summary: clipped(stripHtml(s.content ?? '')),
        authorName: s.member ?? '', publishedAt: toIso(s.created), stats: { comments: num(s.replies) }, raw: h,
      }
    })
  },
}

const hackernewsSearch = {
  meta: baseMeta('hackernews', 'Hacker News 搜索'),
  async search(query, opts = {}, ctx) {
    const limit = Math.max(1, Math.min(50, Number(opts.limit) || 10))
    const res = await ctx.http.get(`https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&tags=story&hitsPerPage=${limit}`, { signal: opts.signal })
    const data = res.json
    assertOk(data && Array.isArray(data.hits), 'hackernews search shape')
    return data.hits.slice(0, limit).map((h) => ({
      nativeId: String(h.objectID), url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
      kind: 'link', title: h.title ?? '', summary: clipped(h.story_text ?? h.comment_text ?? ''),
      authorName: h.author ?? '', publishedAt: toIso(h.created_at_i),
      stats: { views: num(h.points), comments: num(h.num_comments) }, raw: h,
    }))
  },
}

const githubSearch = {
  meta: baseMeta('github', 'GitHub 搜索'),
  async search(query, opts = {}, ctx) {
    const limit = Math.max(1, Math.min(50, Number(opts.limit) || 10))
    const res = await ctx.http.get(`https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&per_page=${limit}`, { signal: opts.signal })
    const data = res.json
    assertOk(data && Array.isArray(data.items), 'github search shape')
    return data.items.slice(0, limit).map((r) => ({
      nativeId: String(r.id ?? r.full_name), url: r.html_url, kind: 'page', title: r.full_name ?? r.name ?? '',
      summary: clipped(r.description ?? ''), authorName: r.owner?.login ?? '',
      publishedAt: r.created_at ?? null, coverUrl: r.owner?.avatar_url ?? null,
      stats: { likes: num(r.stargazers_count), comments: num(r.forks_count) }, tags: r.topics ?? [], raw: r,
    }))
  },
}

const juejinSearch = {
  meta: baseMeta('juejin', '掘金搜索'),
  async search(query, opts = {}, ctx) {
    const limit = Math.max(1, Math.min(50, Number(opts.limit) || 10))
    const res = await ctx.http.postJson('https://api.juejin.cn/search_api/v1/search', {
      key_word: query, id_type: 0, cursor: '0', limit, search_type: 0, sort_type: 0, user_id: '', client_type: 2608, aid: 2608,
    }, { signal: opts.signal })
    const data = res.json
    assertOk(data && Array.isArray(data.data), 'juejin search shape')
    const out = []
    for (const hit of data.data.slice(0, limit)) {
      const m = hit?.result_model?.article_info ?? hit?.result_model ?? hit?.article_info ?? hit
      const id = m?.article_id ?? hit?.article_id ?? hit?.result_model?.article_id
      if (!id || !m?.title) continue
      out.push({
        nativeId: String(id), url: `https://juejin.cn/post/${id}`, kind: 'article', title: stripHtml(m.title),
        summary: clipped(stripHtml(m.digest ?? m.abstract ?? '')), authorName: m.author_user_info?.user_name ?? m.user_name ?? '',
        publishedAt: m.ctime ? toIso(Number(m.ctime)) : null,
        stats: { views: num(m.view_count), likes: num(m.digg_count), comments: num(m.comment_count) },
        tags: (m.tag_ids ?? []).map(String), raw: hit,
      })
    }
    return out
  },
}

function collectYouTubeVideos(root, limit) {
  const out = []
  const seen = new Set()
  const stack = [root]
  while (stack.length && out.length < limit) {
    const node = stack.pop()
    if (!node || typeof node !== 'object') continue
    if (node.videoRenderer) {
      const v = node.videoRenderer
      if (v.videoId && !seen.has(v.videoId)) {
        seen.add(v.videoId)
        out.push(v)
      }
      continue
    }
    for (const child of Object.values(node)) {
      if (child && typeof child === 'object') stack.push(child)
    }
  }
  return out
}

const youtubeSearch = {
  meta: baseMeta('youtube', 'YouTube 搜索'),
  async search(query, opts = {}, ctx) {
    const limit = Math.max(1, Math.min(50, Number(opts.limit) || 10))
    const res = await ctx.http.get(`https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`, { signal: opts.signal })
    const html = String(res.text ?? '')
    const at = html.indexOf('ytInitialData')
    assertOk(at >= 0, 'youtube search shape')
    const brace = html.indexOf('{', at)
    let depth = 0; let end = -1; let inStr = false; let esc = false
    for (let i = brace; i < html.length; i++) {
      const c = html[i]
      if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue }
      if (c === '"') { inStr = true; continue }
      if (c === '{') depth++
      else if (c === '}' && --depth === 0) { end = i + 1; break }
    }
    assertOk(end > brace, 'youtube search json boundary')
    let data
    try { data = JSON.parse(html.slice(brace, end)) } catch { throw Object.assign(new Error('youtube search json parse'), { code: 'PARSE_ERROR' }) }
    const videos = collectYouTubeVideos(data, limit)
    assertOk(videos.length > 0, 'youtube search parse: no videoRenderer')
    return videos.map((v) => ({
      nativeId: v.videoId, url: `https://www.youtube.com/watch?v=${v.videoId}`, kind: 'video',
      title: textOf(v.title), summary: clipped(textOf(v.detailedMetadataTexts?.[0]?.text?.simpleText ?? '')),
      authorName: textOf(v.ownerText ?? v.longBylineText ?? ''),
      publishedAt: null, stats: { views: numberOrNull(v.viewCountText?.simpleText ?? '') },
      coverUrl: v.thumbnail?.thumbnails?.at(-1)?.url ?? null, raw: v,
    }))
  },
}

const blueskySearch = {
  meta: baseMeta('bluesky', 'Bluesky 搜索'),
  async search(query, opts = {}, ctx) {
    const limit = Math.max(1, Math.min(50, Number(opts.limit) || 10))
    const res = await ctx.http.get(`https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?q=${encodeURIComponent(query)}&limit=${limit}`, { signal: opts.signal })
    const data = res.json
    assertOk(data && Array.isArray(data.posts), 'bluesky search shape')
    return data.posts.slice(0, limit).map((p) => {
      const rk = String(p.uri ?? '').split('/').pop()
      const handle = p.author?.handle ?? ''
      return {
        nativeId: p.uri, url: `https://bsky.app/profile/${handle}/post/${rk}`, kind: 'post',
        title: (p.record?.text ?? '').split('\n')[0].slice(0, 140) || `@${handle} 的帖子`,
        summary: clipped(p.record?.text ?? ''), authorName: p.author?.displayName ?? handle,
        authorId: p.author?.did ?? null, publishedAt: p.record?.createdAt ?? null,
        stats: { likes: num(p.likeCount), comments: num(p.replyCount), shares: num(p.repostCount) }, raw: p,
      }
    })
  },
}

const mastodonSearch = {
  meta: baseMeta('mastodon', 'Mastodon 搜索'),
  async search(query, opts = {}, ctx) {
    const limit = Math.max(1, Math.min(50, Number(opts.limit) || 10))
    const tag = query.trim().replace(/^#/, '').replace(/\s+/g, '')
    const res = await ctx.http.get(`https://mastodon.social/api/v1/timelines/tag/${encodeURIComponent(tag)}?limit=${limit}`, { signal: opts.signal })
    const data = res.json
    assertOk(Array.isArray(data), 'mastodon search shape')
    return data.slice(0, limit).map((s) => ({
      nativeId: String(s.id), url: s.url ?? s.uri, kind: 'post', title: clipped(stripHtml(s.content ?? ''), 120) || `@${s.account?.acct ?? ''}`,
      summary: clipped(stripHtml(s.content ?? '')), authorName: s.account?.display_name ?? s.account?.acct ?? '',
      authorId: s.account?.id ?? null, publishedAt: s.created_at ?? null,
      stats: { likes: num(s.favourites_count), comments: num(s.replies_count), shares: num(s.reblogs_count) }, raw: s,
    }))
  },
}

const xueqiuSearch = {
  meta: baseMeta('xueqiu', '雪球搜索'),
  async search(query, opts = {}, ctx) {
    const limit = Math.max(1, Math.min(50, Number(opts.limit) || 10))
    const res = await ctx.http.get(`https://xueqiu.com/statuses/search.json?count=${limit}&comment=0&symbol=&q=${encodeURIComponent(query)}`, { signal: opts.signal })
    const data = res.json
    if (data?.error_code) throw Object.assign(new Error(data.error_description ?? '雪球搜索需要登录'), { code: 'NOT_LOGGED_IN' })
    assertOk(data && Array.isArray(data.list), 'xueqiu search shape')
    return data.list.slice(0, limit).map((s) => ({
      nativeId: String(s.id ?? ''), url: `https://xueqiu.com/${s.user?.id ?? ''}/${s.id ?? ''}`, kind: 'post',
      title: clipped(stripHtml(s.title ?? s.text ?? ''), 100) || `@${s.user?.screen_name ?? ''}`,
      summary: clipped(stripHtml(s.text ?? '')), authorName: s.user?.screen_name ?? '',
      publishedAt: s.created_at ? new Date(Number(s.created_at)).toISOString() : null,
      stats: { likes: num(s.like_count), comments: num(s.reply_count), views: num(s.view_count) }, raw: s,
    }))
  },
}

function rssTag(block, tag) {
  const m = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i').exec(block)
  return m ? decodeEntities(m[1]).trim() : ''
}

const webSearch = {
  meta: baseMeta('web', '网页搜索（Bing RSS）'),
  async search(query, opts = {}, ctx) {
    const limit = Math.max(1, Math.min(50, Number(opts.limit) || 10))
    const res = await ctx.http.get(`https://www.bing.com/search?format=rss&q=${encodeURIComponent(query)}`, { signal: opts.signal })
    const xml = String(res.text ?? '')
    const blocks = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].map((m) => m[1]).slice(0, limit)
    assertOk(blocks.length > 0, 'bing rss search parse')
    return blocks.map((b, i) => {
      const link = rssTag(b, 'link').replace(/&amp;/g, '&')
      return {
        nativeId: link, url: link, kind: 'page', title: rssTag(b, 'title') || link,
        summary: clipped(rssTag(b, 'description')), authorName: '', publishedAt: null, raw: { index: i, snippet: rssTag(b, 'description') },
      }
    }).filter((x) => x.url)
  },
}

export const searchAdapters = [
  bilibiliSearch, v2exSearch, juejinSearch, youtubeSearch, githubSearch,
  hackernewsSearch, blueskySearch, mastodonSearch, xueqiuSearch, wechatSearch, webSearch,
]

export default searchAdapters
