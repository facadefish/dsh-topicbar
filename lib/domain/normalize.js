// RawItem → content_items 行（纯领域归一化，无 I/O；时间参数由调用方显式传入）。
import { canonicalizeUrl } from './canonical-url.js'
import { dedupeGroup } from './dedupe.js'
import { contentHash, contentId } from './ids.js'
import { CONTENT_KINDS } from './value-objects.js'

export function normalizeRawItem(raw, platform, now) {
  if (!raw || typeof raw !== 'object') throw new Error('invalid raw item')
  if (typeof now !== 'string' || !now) throw new Error('normalizeRawItem requires explicit ISO timestamp')
  const title = String(raw.title ?? '').trim()
  const url = String(raw.url ?? '').trim()
  if (!title) throw new Error('raw item missing title')
  if (!url) throw new Error('raw item missing url')
  const canonical = raw.canonicalUrl ?? raw.canonical_url ?? canonicalizeUrl(url, platform)
  const nativeId = raw.nativeId ?? raw.native_id ?? null
  const kind = CONTENT_KINDS.includes(raw.kind) ? raw.kind : 'article'
  const bodyMd = raw.bodyMd ?? raw.body_md ?? null
  const authorName = raw.authorName ?? raw.author_name ?? null
  const stats = raw.stats ?? null
  const content_hash = raw.contentHash ?? raw.content_hash ?? contentHash({ title, bodyMd: bodyMd ?? '', authorName: authorName ?? '' })
  return {
    id: raw.id ?? contentId(platform, nativeId, canonical),
    platform,
    native_id: nativeId,
    kind,
    url,
    canonical_url: canonical,
    title,
    summary: raw.summary ?? null,
    body_md: bodyMd,
    author_id: raw.authorId ?? raw.author_id ?? null,
    author_name: authorName,
    author_avatar: raw.authorAvatar ?? raw.author_avatar ?? null,
    published_at: raw.publishedAt ?? raw.published_at ?? null,
    fetched_at: raw.fetchedAt ?? raw.fetched_at ?? now,
    cover_path: raw.coverPath ?? raw.cover_path ?? raw.coverUrl ?? raw.cover_url ?? null,
    stats_json: stats === null ? (raw.stats_json ?? null) : JSON.stringify(stats),
    tags_json: raw.tags ? JSON.stringify(raw.tags) : (raw.tags_json ?? null),
    content_hash,
    dedupe_group: raw.dedupeGroup ?? raw.dedupe_group ?? dedupeGroup(content_hash),
    raw_json: raw.raw !== undefined ? JSON.stringify(raw.raw) : (raw.raw_json ?? null),
    deleted_at: null,
  }
}

export function normalizeRawItems(rawItems, platform, now) {
  if (!Array.isArray(rawItems)) throw new Error('adapter must return an array')
  const out = []
  for (const raw of rawItems) out.push(normalizeRawItem(raw, platform, now))
  return out
}
