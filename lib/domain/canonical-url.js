// URL 规范化（去追踪参数、统一大小写与尾斜杠）。
import { TopicBarError } from './errors.js'

const TRACKING_PARAMS = new Set([
  'from', 'spm', 'share_source', 'share_from', 'share_token', 'share_id', 'isappinstalled',
  'invite_code', 'vd_source', 'referrer',
])

// 平台必需的查询参数：即使出现在通用追踪黑名单里也必须保留。
export const PLATFORM_REQUIRED_PARAMS = Object.freeze({
  youtube: ['v', 'list', 't', 'si'],
  bilibili: ['p', 't', 'bvid', 'aid'],
  xiaohongshu: ['xsec_token', 'xsec_source'],
  douyin: ['modal_id', 'vid', 'timestamp'],
  weibo: ['type', 'timestamp'],
  x: ['s', 't'],
})

function isTracking(key) {
  const k = key.toLowerCase()
  return k.startsWith('utm_') || TRACKING_PARAMS.has(k)
}

export function canonicalizeUrl(raw, platform = null) {
  if (typeof raw !== 'string' || raw.trim() === '') {
    throw new TopicBarError('INVALID_INPUT', 'url must be a non-empty string')
  }
  let url
  try {
    url = new URL(raw.trim())
  } catch {
    throw new TopicBarError('INVALID_INPUT', `invalid url: ${raw}`)
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new TopicBarError('INVALID_INPUT', `unsupported url scheme: ${url.protocol}`)
  }
  url.hash = ''
  url.hostname = url.hostname.toLowerCase()
  const keep = new Set((PLATFORM_REQUIRED_PARAMS[String(platform ?? '').toLowerCase()] ?? []).map((k) => k.toLowerCase()))
  for (const key of [...url.searchParams.keys()]) {
    if (isTracking(key) && !keep.has(key.toLowerCase())) url.searchParams.delete(key)
  }
  url.searchParams.sort()
  if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, '')
  return url.toString()
}

export function canonicalHost(raw) {
  try {
    return new URL(raw).hostname.toLowerCase()
  } catch {
    return ''
  }
}

export function isHttpUrl(raw) {
  try {
    const u = new URL(raw)
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}
