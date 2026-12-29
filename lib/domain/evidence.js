// 选题证据规则：至少 1 条；item_id 与 material_id 恰一非空。
import { TopicBarError } from './errors.js'

export function validateEvidence(evidence) {
  if (!Array.isArray(evidence) || evidence.length === 0) {
    throw new TopicBarError('INVALID_INPUT', 'a topic requires at least one evidence')
  }
  for (const e of evidence) {
    const hasItem = e.itemId !== undefined && e.itemId !== null && e.itemId !== ''
    const hasMaterial = e.materialId !== undefined && e.materialId !== null && e.materialId !== ''
    if (Number(hasItem) + Number(hasMaterial) !== 1) {
      throw new TopicBarError('INVALID_INPUT', 'evidence must have exactly one of itemId/materialId')
    }
    if (e.weight !== undefined && (typeof e.weight !== 'number' || e.weight < 0)) {
      throw new TopicBarError('INVALID_INPUT', 'evidence weight must be a non-negative number')
    }
  }
  return true
}

export function evidenceCounts(evidence = []) {
  let items = 0
  let materials = 0
  for (const e of evidence) {
    if (e.itemId) items++
    if (e.materialId) materials++
  }
  return { items, materials, total: evidence.length }
}

function parseTagArray(raw) {
  if (!raw) return []
  if (Array.isArray(raw)) return raw.filter(Boolean).map(String)
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter(Boolean).map(String) : []
  } catch { return [] }
}

/**
 * 统一选题证据标签组装（TopicService 详情/列表与 ExportService 导出共用）：
 * - item 证据取内容条目 tags_json；
 * - material 证据依次合并素材 tags_json、material_tags 与关联内容 tags_json。
 */
export function collectEvidenceTags({ item = null, material = null, materialTags = [] } = {}) {
  if (!material) return parseTagArray(item?.tags_json)
  const relTags = Array.isArray(materialTags)
    ? materialTags.map((t) => (typeof t === 'string' ? t : t?.name)).filter(Boolean)
    : []
  return [
    ...parseTagArray(material.tags_json),
    ...relTags,
    ...(item ? parseTagArray(item.tags_json) : []),
  ].filter(Boolean)
}

/**
 * 统一选题证据视图（TopicService 与 ExportService 共用唯一优先级规则）：
 * - item 证据以内容条目自身字段为准；
 * - material 证据以素材标题与 source_url 为准，缺失时回退关联内容条目。
 */
export function buildEvidenceView(ev, item = null, material = null, tags = null) {
  const isItem = Boolean(ev.item_id ?? ev.itemId)
  if (isItem) {
    if (!item) return { ...ev, kind: 'item' }
    return {
      ...ev,
      kind: 'item',
      title: item.title ?? null,
      url: item.url ?? null,
      platform: item.platform ?? null,
      published_at: item.published_at ?? item.fetched_at ?? null,
      ...(tags ? { tags } : {}),
    }
  }
  if (!material) return { ...ev, kind: 'material' }
  return {
    ...ev,
    kind: 'material',
    title: material.title ?? item?.title ?? null,
    url: material.source_url ?? item?.url ?? null,
    platform: item?.platform ?? null,
    published_at: item?.published_at ?? item?.fetched_at ?? material.created_at ?? null,
    ...(tags ? { tags } : {}),
  }
}
