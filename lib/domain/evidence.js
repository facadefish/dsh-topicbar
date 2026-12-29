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
