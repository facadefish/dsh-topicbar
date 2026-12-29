import { decodeEntities, parseRss, stripTags } from '../html-utils.js'
import { sourceError } from '../common.js'

export function dateIso(value) {
  if (value === null || value === undefined || value === '') return null
  let ms
  if (typeof value === 'number') ms = value < 1e12 ? value * 1000 : value
  else {
    const s = String(value).trim()
    if (/^\d+$/.test(s)) { const n = Number(s); ms = n < 1e12 ? n * 1000 : n }
    else {
      const dt = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s)
      const dateOnly = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s)
      if (dt) ms = cstMs(+dt[1], +dt[2], +dt[3], +dt[4], +dt[5], +(dt[6] ?? 0))
      // JS 把补零的 YYYY-MM-DD 当作 UTC，不补零的日期和带时间的字符串按本地时区解释。
      // CI 是 UTC，这里统一复刻 Windows（Asia/Shanghai）下的解析结果。
      else if (dateOnly && (dateOnly[2].length < 2 || dateOnly[3].length < 2)) ms = cstMs(+dateOnly[1], +dateOnly[2], +dateOnly[3])
      else ms = Date.parse(s)
    }
  }
  if (!Number.isFinite(ms)) return null
  const d = new Date(ms)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

const UNIT = { 秒: 1000, 分钟: 60_000, 小时: 3_600_000, 天: 86_400_000, 周: 604_800_000, 月: 2_592_000_000, 年: 31_536_000_000 }
const CST_OFFSET = 8 * 3_600_000

// NewsNow 的中文日期没有时区，按来源所在地的北京时间解释。
function cstMs(year, month, day, hour = 0, minute = 0, second = 0) {
  return Date.UTC(year, month - 1, day, hour, minute, second) - CST_OFFSET
}

function cstParts(ms) {
  const d = new Date(ms + CST_OFFSET)
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() }
}

export function relativeDate(text, now = Date.now()) {
  const s = String(text ?? '').trim()
  if (!s) return null
  if (s === '刚刚') return new Date(now).toISOString()
  let m = /^(\d+)\s*(秒|分钟|小时|天|周|月|年)前/.exec(s)
  if (m) return new Date(now - Number(m[1]) * UNIT[m[2]]).toISOString()
  m = /^(今天|昨天)\s*(\d{1,2}):(\d{2})/.exec(s)
  if (m) {
    const p = cstParts(now)
    let ms = cstMs(p.year, p.month, p.day, Number(m[2]), Number(m[3]))
    if (m[1] === '昨天') ms -= UNIT.天
    else if (ms > now + 3_600_000) ms -= UNIT.天
    return new Date(ms).toISOString()
  }
  m = /^(\d{4})-(\d{2})-(\d{2})(?:\s*[- ]?\s*(\d{1,2}):(\d{2}))?/.exec(s)
  if (m) {
    return new Date(cstMs(Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4] ?? 9), Number(m[5] ?? 0))).toISOString()
  }
  m = /^(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日(?:\s*(\d{1,2}):(\d{2}))?/.exec(s)
  if (m) {
    let year = m[1] ? Number(m[1]) : cstParts(now).year
    let ms = cstMs(year, Number(m[2]), Number(m[3]), Number(m[4] ?? 9), Number(m[5] ?? 0))
    if (!m[1] && ms > now + 86_400_000) {
      year -= 1
      ms = cstMs(year, Number(m[2]), Number(m[3]), Number(m[4] ?? 9), Number(m[5] ?? 0))
    }
    return new Date(ms).toISOString()
  }
  return null
}

export async function fetchJson(ctx, url, options = {}) {
  const res = await ctx.http.get(url, { ...options, signal: options.signal ?? ctx.signal })
  if (res.json !== null && res.json !== undefined) return res.json
  try { return JSON.parse(res.text) } catch { throw sourceError('PARSE_ERROR', `invalid JSON from ${url}`) }
}

export async function fetchText(ctx, url, options = {}) {
  const res = await ctx.http.get(url, { ...options, signal: options.signal ?? ctx.signal })
  return res
}

export function rssItems(xml, baseUrl = '') {
  const items = parseRss(xml)
  if (!items.length) throw sourceError('PARSE_ERROR', 'rss feed empty or unparsable')
  return items.map((it) => ({
    id: it.id, title: it.title, url: it.url,
    pubDate: dateIso(it.pubDate),
    extra: { hover: stripTags(it.extra?.hover ?? '') },
  }))
}

export function chunks(html, re) {
  const out = []
  const rx = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`)
  let m
  while ((m = rx.exec(String(html ?? '')))) {
    out.push(m)
    if (m.index === rx.lastIndex) rx.lastIndex++
  }
  return out
}

export function firstMatch(text, re) {
  const m = re.exec(String(text ?? ''))
  return m ?? null
}

export function clean(text) {
  return decodeEntities(stripTags(text ?? '')).replace(/\s+/g, ' ').trim()
}

export function ensureItems(items, name) {
  if (!Array.isArray(items) || items.length === 0) throw sourceError('PARSE_ERROR', `${name} parse empty`)
  return items
}

/** 从 `{id,title,url,extra,pubDate}` 形状生成规范化 RawItem 列表。 */
export function toRaw(items, platform, { kind = 'article' } = {}) {
  const rows = ensureItems(items, platform).map((it) => ({
    nativeId: String(it.id ?? it.url ?? ''),
    url: String(it.url ?? it.mobileUrl ?? ''),
    kind: it.kind ?? kind,
    title: String(it.title ?? '').trim(),
    summary: it.extra?.hover || it.extra?.info || '',
    publishedAt: dateIso(it.pubDate ?? it.extra?.date),
    stats: it.stats ?? null,
    raw: it,
  })).filter((it) => it.title && it.url)
  // 按稳定 native ID 去重（无 ID 时退回 URL）；相同 URL 但 ID 不同的条目
  // （例如 Product Hunt 的多个产品）必须保留。
  const seen = new Set()
  const out = []
  for (const it of rows) {
    const key = it.nativeId || it.url
    if (seen.has(key)) continue
    seen.add(key)
    out.push(it)
  }
  if (!out.length) throw sourceError('PARSE_ERROR', `${platform} 去重后无条目`)
  return out
}
