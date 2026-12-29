// 兼容包装：纯归一化逻辑已下沉至 lib/domain/normalize.js，此处保留默认时间戳签名。
import { normalizeRawItem as domainNormalizeRawItem } from '../domain/normalize.js'

export function normalizeRawItem(raw, platform, now = new Date().toISOString()) {
  return domainNormalizeRawItem(raw, platform, now)
}

export function normalizeRawItems(rawItems, platform, now = new Date().toISOString()) {
  if (!Array.isArray(rawItems)) throw new Error('adapter must return an array')
  const out = []
  for (const raw of rawItems) out.push(domainNormalizeRawItem(raw, platform, now))
  return out
}
