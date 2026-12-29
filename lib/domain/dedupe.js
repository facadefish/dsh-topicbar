// 去重策略：content_hash 相同 → 同一 dedupe_group。

export function normalizeTitle(title) {
  return String(title ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\u3000]+/g, ' ')
    .replace(/[，。！？、,.!?;；:：·]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function dedupeGroup(contentHash) {
  return contentHash || null
}

export function groupByDedupe(items) {
  const groups = new Map()
  for (const item of items) {
    const key = item.dedupe_group ?? item.content_hash ?? item.contentHash ?? item.id
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(item)
  }
  return groups
}

/** 一组重复里选最早一条作为主展示（无发布时间则按输入顺序第一条）。 */
export function pickPrimary(items) {
  if (!items?.length) return null
  return [...items].sort((a, b) => {
    const ta = Date.parse(a.published_at ?? a.publishedAt ?? '') || Number.POSITIVE_INFINITY
    const tb = Date.parse(b.published_at ?? b.publishedAt ?? '') || Number.POSITIVE_INFINITY
    return ta - tb
  })[0]
}
