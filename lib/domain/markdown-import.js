// Markdown/纯文本批量历史文章导入与摘录清洗（纯领域函数、零 I/O、零外部 YAML 依赖）。
import { normalizePlatform } from './platform.js'

export const ALLOWED_IMPORT_EXTENSIONS = Object.freeze(['.md', '.markdown', '.txt'])
export const MAX_BATCH_FILES = 100
export const MAX_BATCH_FILE_BYTES = 1024 * 1024
export const MAX_BATCH_TOTAL_BYTES = 10 * 1024 * 1024
export const MAX_FRONTMATTER_BYTES = 16 * 1024

const ALLOWED_FM_KEYS = new Set(['title', 'date', 'publishedAt', 'published_at', 'platform', 'tags'])

export function hasLoneSurrogate(str) {
  const s = String(str ?? '')
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i)
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < s.length ? s.charCodeAt(i + 1) : 0
      if (next < 0xdc00 || next > 0xdfff) return true
      i += 1
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true
    }
  }
  return false
}

export function sanitizeDisplayFilename(name) {
  const raw = String(name ?? '')
  const base = raw.split(/[\\/]/).pop() ?? ''
  return base.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 200)
}

export function isAllowedImportExtension(filename) {
  const safe = sanitizeDisplayFilename(filename).toLowerCase()
  return ALLOWED_IMPORT_EXTENSIONS.some((ext) => safe.endsWith(ext))
}

export function stripExtension(filename) {
  const safe = sanitizeDisplayFilename(filename)
  for (const ext of ALLOWED_IMPORT_EXTENSIONS) {
    if (safe.toLowerCase().endsWith(ext)) return safe.slice(0, -ext.length).trim()
  }
  return safe
}

export function isBinaryLike(text) {
  if (!text) return false
  if (text.includes('\0')) return true
  let ctrl = 0
  const len = Math.min(text.length, 4096)
  for (let i = 0; i < len; i++) {
    const c = text.charCodeAt(i)
    if (c < 32 && c !== 9 && c !== 10 && c !== 13) ctrl += 1
  }
  return len > 0 && (ctrl / len) > 0.05
}

export function normalizeMarkdownText(raw) {
  return String(raw ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
}

export function normalizeTextForHash(raw) {
  return normalizeMarkdownText(raw).trim().replace(/\s+/g, ' ')
}

// 严格日期校验：仅接受带时区的完整 ISO 8601（Z/±HH:MM）或合法日历 YYYY-MM-DD（按 UTC 校验）。
export function parseStrictImportDate(raw) {
  if (typeof raw !== 'string') return { ok: false, reason: 'invalid_date' }
  const s = raw.trim().replace(/^['"]|['"]$/g, '')
  if (!s) return { ok: false, reason: 'empty_date' }

  const dayMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (dayMatch) {
    const y = Number(dayMatch[1])
    const m = Number(dayMatch[2])
    const d = Number(dayMatch[3])
    const ms = Date.UTC(y, m - 1, d)
    const dt = new Date(ms)
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) {
      return { ok: false, reason: 'invalid_date' }
    }
    return { ok: true, iso: dt.toISOString() }
  }

  // 完整带时区的 ISO 8601 日期时间；拒绝无时区时间字符串（如 2026-12-30 12:00）。
  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/)
  if (!isoMatch) return { ok: false, reason: 'missing_timezone_or_invalid_date' }
  const y = Number(isoMatch[1])
  const m = Number(isoMatch[2])
  const d = Number(isoMatch[3])
  const hh = Number(isoMatch[4])
  const mm = Number(isoMatch[5])
  const ss = Number(isoMatch[6] ?? 0)
  const check = new Date(Date.UTC(y, m - 1, d))
  if (check.getUTCFullYear() !== y || check.getUTCMonth() + 1 !== m || check.getUTCDate() !== d) {
    return { ok: false, reason: 'invalid_date' }
  }
  if (hh > 23 || mm > 59 || ss > 59) return { ok: false, reason: 'invalid_date' }
  const ms = Date.parse(s)
  if (!Number.isFinite(ms)) return { ok: false, reason: 'invalid_date' }
  return { ok: true, iso: new Date(ms).toISOString() }
}

function unquoteScalar(v) {
  const s = v.trim()
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1).trim()
  }
  return s
}

/**
 * 解析受限扁平 Frontmatter 子集：
 * - 仅允许 title / date / publishedAt / published_at / platform / tags；
 * - 拒绝缩进嵌套对象、锚点/别名（&/*）、重复键、超 16 KiB header；
 * - tags 支持 [a, b] 单行数组、逗号分隔或 `- a` 简单列表。
 */
export function parseLimitedFrontmatter(text) {
  const normalized = normalizeMarkdownText(text)
  if (!normalized.startsWith('---\n')) {
    return { ok: true, frontmatter: {}, body: normalized }
  }
  const endIdx = normalized.indexOf('\n---\n', 4)
  const endEofIdx = endIdx === -1 && normalized.endsWith('\n---') ? normalized.length - 4 : endIdx
  if (endEofIdx === -1) {
    return { ok: true, frontmatter: {}, body: normalized }
  }
  const header = normalized.slice(4, endEofIdx)
  if (new TextEncoder().encode(header).length > MAX_FRONTMATTER_BYTES) {
    return { ok: false, reason: 'frontmatter_too_large' }
  }
  const body = endIdx === -1 ? '' : normalized.slice(endIdx + 5)
  const lines = header.split('\n')
  const frontmatter = {}
  const seenKeys = new Set()
  let currentListKey = null

  for (const rawLine of lines) {
    if (!rawLine.trim() || rawLine.trim().startsWith('#')) continue
    if (/^\s*-\s+/.test(rawLine)) {
      if (currentListKey !== 'tags') return { ok: false, reason: 'unsupported_frontmatter_list' }
      const itemRaw = rawLine.replace(/^\s*-\s+/, '').trim()
      if (/^[&*]/.test(itemRaw) || itemRaw.includes(': ')) return { ok: false, reason: 'unsupported_frontmatter_value' }
      frontmatter.tags.push(unquoteScalar(itemRaw))
      continue
    }
    if (/^\s+/.test(rawLine)) return { ok: false, reason: 'unsupported_nested_frontmatter' }
    const sep = rawLine.indexOf(':')
    if (sep <= 0) return { ok: false, reason: 'invalid_frontmatter_line' }
    const key = rawLine.slice(0, sep).trim()
    const val = rawLine.slice(sep + 1).trim()
    if (!ALLOWED_FM_KEYS.has(key)) return { ok: false, reason: 'unsupported_frontmatter_key' }
    if (seenKeys.has(key)) return { ok: false, reason: 'duplicate_frontmatter_key' }
    seenKeys.add(key)
    currentListKey = null

    if (val && /^[&*]/.test(val)) return { ok: false, reason: 'unsupported_frontmatter_alias' }
    if (key === 'tags') {
      if (!val) {
        frontmatter.tags = []
        currentListKey = 'tags'
      } else {
        const rawItems = val.startsWith('[') && val.endsWith(']')
          ? (val.slice(1, -1).trim() ? val.slice(1, -1).split(',') : [])
          : val.split(',')
        const parsedTags = []
        for (const rawItem of rawItems) {
          const t = String(rawItem ?? '').trim()
          if (!t) continue
          if (/^[&*]/.test(t)) return { ok: false, reason: 'unsupported_frontmatter_alias' }
          if (t.includes(': ')) return { ok: false, reason: 'unsupported_frontmatter_value' }
          const unq = unquoteScalar(t)
          if (unq) parsedTags.push(unq)
        }
        frontmatter.tags = parsedTags
      }
      continue
    }
    frontmatter[key] = unquoteScalar(val)
  }

  return { ok: true, frontmatter, body }
}

export function extractMarkdownTitle(body, filename) {
  const m = String(body ?? '').match(/^\s{0,3}#\s+(.+)$/m)
  if (m && m[1].trim()) return m[1].trim().slice(0, 200)
  return stripExtension(filename).slice(0, 200) || '未命名历史文章'
}

export function resolveImportDate(frontmatter, lastModified) {
  const rawPub = frontmatter?.publishedAt ?? frontmatter?.published_at
  if (rawPub !== undefined && rawPub !== '') {
    const parsed = parseStrictImportDate(String(rawPub))
    if (!parsed.ok) return { ok: false, reason: parsed.reason }
    return { ok: true, publishedAt: parsed.iso, dateHint: null }
  }
  const rawDate = frontmatter?.date
  if (rawDate !== undefined && rawDate !== '') {
    const parsed = parseStrictImportDate(String(rawDate))
    if (!parsed.ok) return { ok: false, reason: parsed.reason }
    return { ok: true, publishedAt: parsed.iso, dateHint: null }
  }
  if (typeof lastModified === 'number' && Number.isInteger(lastModified) && lastModified > 0 && Number.isFinite(new Date(lastModified).getTime())) {
    return { ok: true, publishedAt: null, dateHint: { mtimeHint: new Date(lastModified).toISOString(), publishedAtSource: 'file_mtime' } }
  }
  return { ok: true, publishedAt: null, dateHint: { mtimeHint: null, publishedAtSource: 'unknown' } }
}

export function resolveImportPlatform(frontmatter, defaultPlatform) {
  const raw = frontmatter?.platform ?? defaultPlatform ?? null
  if (!raw) return { ok: true, platform: null }
  const norm = normalizePlatform(String(raw))
  if (!norm) return { ok: false, reason: 'unknown_platform' }
  return { ok: true, platform: norm }
}

/**
 * 纯函数摘录清洗：剥离 Markdown 标题符、链接语法与 HTML 注释，按 Unicode 码点截断。
 */
export function cleanExcerpt(raw, maxCodePoints = 160) {
  if (typeof raw !== 'string' || !raw.trim()) return null
  const stripped = raw
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1 ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/[*_~`]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!stripped) return null
  const chars = Array.from(stripped)
  return chars.length <= maxCodePoints ? stripped : chars.slice(0, maxCodePoints).join('')
}
