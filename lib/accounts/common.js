// 账号适配器公共工具：统一 meta 契约、计数/时间解析与 RawItem 归一化。
// 这里不碰任何浏览器 Cookie/存储，只处理适配器已经公开返回的页面数据。
import { TopicBarError } from '../domain/errors.js'
import { classifyViral } from '../domain/scoring.js'

const KINDS = new Set(['article', 'video', 'note', 'post', 'answer', 'thread', 'page'])
const KIND_ALIASES = Object.freeze({
  image_text: 'note',
  text: 'post',
  repost: 'post',
  dynamic: 'post',
  normal: 'note',
  answer: 'answer',
  article: 'article',
  video: 'video',
  note: 'note',
  post: 'post',
  thread: 'thread',
  page: 'page',
})

export function pageOf(ctx) {
  return ctx?.page ?? ctx?.session ?? ctx
}

export function makeMeta(platform, {
  name, homeUrl, loginUrl, loginOnly = false,
  profile = true, works = true, favorites = false, rateProfile = 'account',
} = {}) {
  return Object.freeze({
    id: platform,
    platform,
    name,
    kind: 'account',
    auth: 'login',
    rateProfile,
    loginOnly,
    homeUrl,
    loginUrl,
    capabilities: Object.freeze({ login: true, status: true, profile, works, favorites }),
  })
}

export function loginDescriptor(platform, loginUrl) {
  return {
    platform,
    loginUrl,
    mode: 'browser',
    message: '请在已打开的浏览器窗口中完成登录。',
  }
}

export function notLoggedIn(platform, message, details) {
  return new TopicBarError('NOT_LOGGED_IN', message, details ? { platform, ...details } : { platform })
}

export function cleanText(value, max = 500) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
}

/** 解析 "1.2万" / "3.4k" / "1,234" / 数字 等计数文本，失败返回 null。 */
export function parseCount(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string') return null
  const raw = value.replace(/,/g, '').trim()
  if (!raw) return null
  const m = raw.match(/(\d+(?:\.\d+)?)\s*(亿|万|千|w|k|m)?/i)
  if (!m) return null
  const base = Number(m[1])
  if (!Number.isFinite(base)) return null
  const unit = (m[2] || '').toLowerCase()
  const factor = unit === '亿' ? 100_000_000
    : (unit === '万' || unit === 'w') ? 10_000
      : unit === '千' ? 1_000
        : unit === 'k' ? 1_000
          : unit === 'm' ? 1_000_000 : 1
  return Math.round(base * factor)
}

/** 兼容秒/毫秒时间戳与日期字符串；无法解析返回 null。 */
export function toIso(value) {
  if (value === null || value === undefined || value === '') return null
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString()
  if (typeof value === 'number') {
    const ms = value < 10_000_000_000 ? value * 1000 : value
    const d = new Date(ms)
    return Number.isNaN(d.getTime()) ? null : d.toISOString()
  }
  const s = String(value).trim()
  if (/^\d{10}$/.test(s)) return new Date(Number(s) * 1000).toISOString()
  if (/^\d{13}$/.test(s)) return new Date(Number(s)).toISOString()
  const t = Date.parse(s)
  return Number.isNaN(t) ? null : new Date(t).toISOString()
}

export function contentKind(...values) {
  for (const v of values) {
    if (typeof v !== 'string') continue
    const key = v.toLowerCase()
    if (KINDS.has(key)) return key
    if (KIND_ALIASES[key]) return KIND_ALIASES[key]
  }
  return 'post'
}

function firstCount(stats, keys) {
  for (const key of keys) {
    if (stats[key] === undefined || stats[key] === null) continue
    const n = parseCount(stats[key])
    if (n !== null) return n
  }
  return null
}

/** 把各平台零散字段统一成 metrics_snapshots 使用的复数键。 */
export function normalizeStats(stats = {}) {
  if (!stats || typeof stats !== 'object') return null
  const s = stats
  const out = {
    views: firstCount(s, ['views', 'view', 'viewCount', 'view_count', 'play', 'plays', 'read', 'reads', 'playCount', 'play_count']),
    likes: firstCount(s, ['likes', 'like', 'likeCount', 'like_count', 'attitudes_count', 'digg_count', 'praise_count', 'likedCount']),
    comments: firstCount(s, ['comments', 'comment', 'commentCount', 'comment_count', 'comments_count', 'reply_count', 'replies']),
    shares: firstCount(s, ['shares', 'share', 'shareCount', 'share_count', 'reposts_count', 'repost_count', 'forward']),
    favorites: firstCount(s, ['favorites', 'favorite', 'favoriteCount', 'favorite_count', 'collects', 'collect_count']),
    danmaku: firstCount(s, ['danmaku', 'danmaku_count']),
  }
  return Object.values(out).some((v) => v !== null) ? out : null
}

/**
 * 单个账号作品 → RawItem（字段名与公开读取/热榜统一）。
 * 缺少 id/url/title 的条目直接丢弃，避免把占位卡当成作品。
 */
export function normalizeWork(platform, raw, fetchedAt = new Date().toISOString()) {
  if (!raw || typeof raw !== 'object') return null
  const nativeId = raw.nativeId ?? raw.native_id ?? raw.id ?? raw.id_str ?? raw.noteId ?? raw.awemeId
  const url = raw.url ?? raw.shareUrl ?? raw.share_url ?? null
  const title = cleanText(raw.title ?? raw.desc ?? raw.text ?? raw.description ?? '', 200)
  if (!nativeId || !url || !title) return null
  const author = raw.author && typeof raw.author === 'object' ? raw.author : {}
  return {
    platform,
    nativeId: String(nativeId),
    kind: contentKind(raw.kind, raw.type, raw.rawType),
    url: String(url),
    canonicalUrl: raw.canonicalUrl ?? raw.canonical_url ?? null,
    title,
    summary: cleanText(raw.summary ?? raw.desc ?? raw.text ?? raw.description ?? '', 500) || null,
    bodyMd: raw.bodyMd ?? raw.body_md ?? null,
    authorId: raw.authorId ?? raw.author_id ?? author.id ?? author.mid ?? author.urlToken ?? null,
    authorName: raw.authorName ?? raw.author_name ?? author.name ?? author.nickname ?? null,
    authorAvatar: raw.authorAvatar ?? raw.author_avatar ?? author.avatar ?? author.avatarUrl ?? null,
    publishedAt: toIso(raw.publishedAt ?? raw.published_at ?? raw.createdAt ?? raw.created_at ?? raw.time),
    fetchedAt,
    stats: normalizeStats(raw.stats ?? {}),
    raw,
  }
}

export function normalizeWorkList(platform, list, { limit = 20, fetchedAt = new Date().toISOString() } = {}) {
  const max = Number.isFinite(Number(limit)) && Number(limit) > 0 ? Math.min(Math.floor(Number(limit)), 100) : 20
  const out = []
  const seen = new Set()
  for (const raw of Array.isArray(list) ? list : []) {
    const work = normalizeWork(platform, raw, fetchedAt)
    if (!work || seen.has(work.nativeId)) continue
    seen.add(work.nativeId)
    out.push(work)
    if (out.length >= max) break
  }
  // 爆款分级需要以“同一账号当前样本”为基准，因此在整批归一化后再统一计算。
  // 互动量 = 赞 + 评 + 转 + 藏（缺失按 0）；爆款分级规则见 lib/domain/scoring.js。
  const scored = out.map((work) => {
    const s = work.stats ?? {}
    const interactions = ['likes', 'comments', 'shares', 'favorites']
      .reduce((sum, key) => sum + (Number(s[key]) || 0), 0)
    return { ...work, interactions }
  })
  const sorted = scored.map((work) => work.interactions).sort((a, b) => a - b)
  const sampleSize = sorted.length
  const median = sampleSize === 0
    ? 0
    : sampleSize % 2 === 1
      ? sorted[(sampleSize - 1) / 2]
      : (sorted[sampleSize / 2 - 1] + sorted[sampleSize / 2]) / 2
  return scored.map((work) => ({
    ...work,
    viralLevel: classifyViral(work.interactions, sampleSize, median),
  }))
}

/** 页面脚本返回空值时给一个稳定错误，避免把空资料/空作品当成成功。 */
export function parseFailure(platform, message, details) {
  return new TopicBarError('PARSE_ERROR', message, { platform, ...(details || {}) })
}

export function validateLimit(limit, fallback = 20) {
  const n = Number(limit)
  return Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), 100) : fallback
}
