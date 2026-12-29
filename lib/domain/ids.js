// 稳定 ID、contentHash、默认 ID 生成。
import { sha256Hex } from './hash.js'

/** 内容主键：platform:native_id；无 native_id → platform:sha256(canonical_url)[0:16]。 */
export function contentId(platform, nativeId, canonicalUrl) {
  if (nativeId !== undefined && nativeId !== null && String(nativeId).length > 0) {
    return `${platform}:${nativeId}`
  }
  return `${platform}:${sha256Hex(canonicalUrl).slice(0, 16)}`
}

/** content_hash = sha256(title + '\n' + body_md + '\n' + author_name)。 */
export function contentHash({ title = '', bodyMd = '', authorName = '' } = {}) {
  return sha256Hex(`${title}\n${bodyMd}\n${authorName}`)
}

/** 生成 UUID 型 ID（material/topic 等无天然业务键的实体）。 */
export function makeId(prefix = '') {
  const uuid = globalThis.crypto?.randomUUID
    ? globalThis.crypto.randomUUID()
    : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`
  return prefix ? `${prefix}:${uuid}` : uuid
}

export function accountId(platform, nativeId) {
  return `${platform}:${nativeId}`
}
