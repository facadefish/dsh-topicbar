// 实体工厂与类型校验（JSDoc typedef + 简单校验；不依赖 I/O）。
import { canonicalizeUrl } from './canonical-url.js'
import { contentHash, contentId } from './ids.js'
import { assertInput } from './errors.js'
import { CONTENT_KINDS, MATERIAL_TYPES, TOPIC_STATUSES, isPlatform } from './value-objects.js'

export function createContentItem(input = {}, now = new Date().toISOString()) {
  assertInput(input.platform && isPlatform(input.platform), 'valid platform required')
  assertInput(typeof input.title === 'string' && input.title.length > 0, 'title required')
  assertInput(typeof input.url === 'string' && input.url.length > 0, 'url required')
  assertInput(CONTENT_KINDS.includes(input.kind), 'invalid content kind')
  const canonical = input.canonicalUrl ?? canonicalizeUrl(input.url)
  const id = input.id ?? contentId(input.platform, input.nativeId, canonical)
  return {
    id,
    platform: input.platform,
    nativeId: input.nativeId ?? null,
    kind: input.kind,
    url: input.url,
    canonicalUrl: canonical,
    title: input.title,
    summary: input.summary ?? null,
    bodyMd: input.bodyMd ?? null,
    authorId: input.authorId ?? null,
    authorName: input.authorName ?? null,
    authorAvatar: input.authorAvatar ?? null,
    publishedAt: input.publishedAt ?? null,
    fetchedAt: input.fetchedAt ?? now,
    coverPath: input.coverPath ?? null,
    stats: input.stats ?? null,
    tags: input.tags ?? [],
    contentHash: input.contentHash ?? contentHash({ title: input.title, bodyMd: input.bodyMd ?? '', authorName: input.authorName ?? '' }),
    dedupeGroup: input.dedupeGroup ?? null,
    raw: input.raw ?? null,
    deletedAt: null,
  }
}

export function createMaterial(input = {}, now = new Date().toISOString()) {
  assertInput(MATERIAL_TYPES.includes(input.type), 'invalid material type')
  assertInput(typeof input.title === 'string' && input.title.length > 0, 'title required')
  return {
    id: input.id ?? globalThis.crypto.randomUUID(), itemId: input.itemId ?? null, type: input.type,
    title: input.title, textContent: input.textContent ?? null, note: input.note ?? null,
    sourceUrl: input.sourceUrl ?? null, createdAt: now, updatedAt: now,
  }
}

export function createTopic(input = {}, now = new Date().toISOString()) {
  assertInput(typeof input.title === 'string' && input.title.length > 0, 'title required')
  assertInput(TOPIC_STATUSES.includes(input.status ?? 'idea'), 'invalid topic status')
  return {
    id: input.id ?? globalThis.crypto.randomUUID(), title: input.title, angle: input.angle ?? null,
    audience: input.audience ?? null, platform: input.platform ?? null, score: input.score ?? null,
    status: input.status ?? 'idea', rationale: input.rationale ?? null, createdAt: now, updatedAt: now,
  }
}

export function validateContentItem(item) {
  const required = ['id', 'platform', 'kind', 'url', 'canonical_url', 'title', 'fetched_at', 'content_hash']
  for (const k of required) assertInput(item?.[k] !== undefined && item?.[k] !== null, `missing ${k}`)
  assertInput(CONTENT_KINDS.includes(item.kind), 'invalid content kind')
  return true
}
