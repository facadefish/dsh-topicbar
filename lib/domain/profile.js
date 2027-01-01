// 定位/领域/素材元数据/证据引用的输入校验（纯领域函数，抛 TopicBarError INVALID_INPUT）。
// 零 I/O、零 Node 内建；领域规则直接复用 signals.js 的 parseSubscriptionRule。

import { TopicBarError } from './errors.js'
import { normalizePlatform } from './platform.js'
import { parseSubscriptionRule } from './signals.js'

const PROFILE_FIELDS = Object.freeze(['positioning', 'audience', 'platforms', 'platforms_json', 'notes', 'onboardingDone', 'onboarding_done'])
const DOMAIN_FIELDS = Object.freeze([
  'name', 'rule', 'platforms', 'platforms_json', 'keywords', 'keywords_json',
  'enabled', 'autoSearch', 'auto_search', 'maxHitsPerRun', 'max_hits_per_run',
  'backfill', 'backfillLimit',
])
const LIBRARY_META_FIELDS = Object.freeze(['origin', 'platform', 'publishedAt', 'published_at'])
const EVIDENCE_REF_FIELDS = Object.freeze([
  'itemId', 'item_id', 'materialId', 'material_id', 'accountId', 'account_id',
  'workItemId', 'work_item_id', 'workRelation', 'work_relation', 'quote', 'weight',
])
export const MATERIAL_ORIGINS = Object.freeze(['general', 'own_article'])
const ORIGINS = MATERIAL_ORIGINS
const MAX_PLATFORMS = 20

function invalid(message, details) {
  throw new TopicBarError('INVALID_INPUT', message, details)
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function parseJsonValue(raw) {
  if (raw === null || raw === undefined) return null
  if (typeof raw !== 'string') return raw
  try { return JSON.parse(raw) } catch { return undefined }
}

function asTrimmedString(value) {
  if (value === null || value === undefined) return ''
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeBool(value, field) {
  if (value === true || value === 1) return true
  if (value === false || value === 0) return false
  invalid(`${field} must be a boolean`)
}

function normalizePlatformsInput(raw, field = 'platforms') {
  if (raw === undefined) return undefined
  const list = typeof raw === 'string' ? parseJsonValue(raw) : raw
  if (list === undefined) invalid(`${field} must be a valid JSON array`)
  if (list === null) return []
  if (!Array.isArray(list)) invalid(`${field} must be an array of platform names`)
  if (list.length > MAX_PLATFORMS) invalid(`${field} has too many entries`)
  const out = []
  const seen = new Set()
  for (const item of list) {
    if (typeof item !== 'string' || !item.trim()) invalid(`${field} must contain non-empty platform names`)
    const p = normalizePlatform(item)
    if (!p) invalid(`unknown platform in ${field}: ${String(item)}`)
    if (seen.has(p)) continue
    seen.add(p)
    out.push(p)
  }
  if (out.length > MAX_PLATFORMS) invalid(`${field} has too many entries`)
  return out
}

/**
 * 校验画像更新入参（部分更新；只校验并返回出现的字段）。
 * 允许键：positioning / audience / platforms（或 platforms_json）/ notes / onboardingDone（或 onboarding_done）。
 * 返回规范化对象：{ positioning?, audience?, platforms?, notes?, onboardingDone? }（平台为规范化枚举、去重）。
 */
export function validateProfileInput(input) {
  if (!isPlainObject(input)) invalid('profile input must be an object')
  const unknown = Object.keys(input).filter((k) => !PROFILE_FIELDS.includes(k))
  if (unknown.length) invalid(`unknown profile field: ${unknown.join(', ')}`, { unknown })
  const out = {}

  if (input.positioning !== undefined) {
    if (input.positioning !== null && typeof input.positioning !== 'string') invalid('positioning must be a string')
    const v = asTrimmedString(input.positioning)
    if (v.length > 500) invalid('positioning must be at most 500 characters')
    out.positioning = v
  }
  if (input.audience !== undefined) {
    if (input.audience !== null && typeof input.audience !== 'string') invalid('audience must be a string')
    const v = asTrimmedString(input.audience)
    if (v.length > 500) invalid('audience must be at most 500 characters')
    out.audience = v
  }
  if (input.notes !== undefined) {
    if (input.notes !== null && typeof input.notes !== 'string') invalid('notes must be a string')
    const v = asTrimmedString(input.notes)
    if (v.length > 5000) invalid('notes must be at most 5000 characters')
    out.notes = v
  }
  if (input.platforms !== undefined || input.platforms_json !== undefined) {
    const raw = input.platforms !== undefined ? input.platforms : input.platforms_json
    out.platforms = normalizePlatformsInput(raw, 'platforms')
  }
  if (input.onboardingDone !== undefined || input.onboarding_done !== undefined) {
    const raw = input.onboardingDone !== undefined ? input.onboardingDone : input.onboarding_done
    out.onboardingDone = normalizeBool(raw, 'onboardingDone')
  }
  return out
}

/** 由规则派生展示/评分用关键词（正词：must + any，去重保序）。 */
export function deriveDomainKeywords(rule) {
  const parsed = parseSubscriptionRule(rule)
  const out = []
  const seen = new Set()
  for (const term of [...parsed.must, ...parsed.any]) {
    if (seen.has(term)) continue
    seen.add(term)
    out.push(term)
  }
  return out
}

/**
 * 校验领域创建/更新入参（规则复用 parseSubscriptionRule）。
 * - 入参键：name / rule / platforms（或 platforms_json）/ keywords（或 keywords_json）/ enabled / autoSearch / maxHitsPerRun / backfill / backfillLimit。
 * - 默认完整校验（partial=false）：name 必填（≤60 字）、rule 必填且必须通过 parseSubscriptionRule；
 *   keywords 缺省/空时由规则派生；platforms 缺省 []；enabled 缺省 true；autoSearch 缺省 false；maxHitsPerRun 缺省 null。
 * - partial=true 时仅校验出现字段（rule 出现才校验并派生 keywords）。
 * 返回规范化对象（camelCase）；backfill/backfillLimit 原样透传。
 */
export function validateDomainInput(input, { partial = false } = {}) {
  if (!isPlainObject(input)) invalid('domain input must be an object')
  const unknown = Object.keys(input).filter((k) => !DOMAIN_FIELDS.includes(k))
  if (unknown.length) invalid(`unknown domain field: ${unknown.join(', ')}`, { unknown })
  const out = {}

  const hasName = input.name !== undefined
  const hasRule = input.rule !== undefined
  if (!partial) {
    if (!hasName) invalid('domain name is required')
    if (!hasRule) invalid('domain rule is required')
  }

  if (hasName) {
    if (typeof input.name !== 'string' || !input.name.trim()) invalid('domain name must be a non-empty string')
    const name = input.name.trim()
    if (name.length > 60) invalid('domain name must be at most 60 characters')
    out.name = name
  }

  let derivedKeywords = null
  if (hasRule) {
    if (typeof input.rule !== 'string' || !input.rule.trim()) invalid('domain rule must be a non-empty string')
    const rule = input.rule.trim()
    // parseSubscriptionRule 自身对长度/词数/冲突/空规则抛 INVALID_INPUT
    const parsed = parseSubscriptionRule(rule)
    derivedKeywords = []
    const seen = new Set()
    for (const term of [...parsed.must, ...parsed.any]) {
      if (seen.has(term)) continue
      seen.add(term)
      derivedKeywords.push(term)
    }
    out.rule = rule
  }

  const rawKeywords = input.keywords !== undefined ? input.keywords : input.keywords_json
  if (rawKeywords !== undefined) {
    const list = typeof rawKeywords === 'string' ? parseJsonValue(rawKeywords) : rawKeywords
    if (list === undefined || list === null) invalid('domain keywords must be an array of strings')
    if (!Array.isArray(list)) invalid('domain keywords must be an array of strings')
    const outKeywords = []
    const seen = new Set()
    for (const kw of list) {
      if (typeof kw !== 'string' || !kw.trim()) invalid('domain keywords must contain non-empty strings')
      const k = kw.trim()
      if (seen.has(k)) continue
      seen.add(k)
      outKeywords.push(k)
    }
    if (outKeywords.length > 50) invalid('domain keywords has too many entries')
    if (outKeywords.length) out.keywords = outKeywords
    else if (derivedKeywords) out.keywords = derivedKeywords
    else if (!partial) out.keywords = derivedKeywords ?? []
  } else if (derivedKeywords) {
    out.keywords = derivedKeywords
  } else if (!partial) {
    out.keywords = []
  }

  const rawPlatforms = input.platforms !== undefined ? input.platforms : input.platforms_json
  if (rawPlatforms !== undefined) {
    out.platforms = normalizePlatformsInput(rawPlatforms, 'platforms')
  } else if (!partial) {
    out.platforms = []
  }

  if (input.enabled !== undefined) out.enabled = normalizeBool(input.enabled, 'enabled')
  else if (!partial) out.enabled = true

  const rawAuto = input.autoSearch !== undefined ? input.autoSearch : input.auto_search
  if (rawAuto !== undefined) out.autoSearch = normalizeBool(rawAuto, 'autoSearch')
  else if (!partial) out.autoSearch = false

  const rawMaxHits = input.maxHitsPerRun !== undefined ? input.maxHitsPerRun : input.max_hits_per_run
  if (rawMaxHits !== undefined) {
    if (rawMaxHits === null) out.maxHitsPerRun = null
    else {
      const n = Number(rawMaxHits)
      if (!Number.isInteger(n) || n < 1 || n > 500) invalid('maxHitsPerRun must be an integer between 1 and 500')
      out.maxHitsPerRun = n
    }
  } else if (!partial) {
    out.maxHitsPerRun = null
  }

  if (input.backfill !== undefined) out.backfill = Boolean(input.backfill)
  if (input.backfillLimit !== undefined) {
    const n = Number(input.backfillLimit)
    if (!Number.isInteger(n) || n < 1) invalid('backfillLimit must be a positive integer')
    out.backfillLimit = n
  }
  return out
}

/**
 * 校验素材元数据（增量字段）：{origin, platform, publishedAt}。
 * - origin: 'general' | 'own_article'（缺省 'general'）
 * - platform: 可空；非空时必须是平台枚举/可规范化别名
 * - publishedAt: 可空；非空时必须是可解析日期，返回 ISO 字符串
 * 返回 {origin, platform, publishedAt}。
 */
export function validateLibraryMeta(input) {
  if (input === null || input === undefined) input = {}
  if (!isPlainObject(input)) invalid('library meta must be an object')
  const unknown = Object.keys(input).filter((k) => !LIBRARY_META_FIELDS.includes(k))
  if (unknown.length) invalid(`unknown library meta field: ${unknown.join(', ')}`, { unknown })

  let origin = 'general'
  if (input.origin !== undefined && input.origin !== null && input.origin !== '') {
    if (typeof input.origin !== 'string' || !ORIGINS.includes(input.origin)) {
      invalid("origin must be 'general' or 'own_article'")
    }
    origin = input.origin
  }

  let platform = null
  if (input.platform !== undefined && input.platform !== null && input.platform !== '') {
    if (typeof input.platform !== 'string') invalid('platform must be a string or null')
    const p = normalizePlatform(input.platform)
    if (!p) invalid(`unknown platform: ${input.platform}`)
    platform = p
  }

  let publishedAt = null
  const rawPublished = input.publishedAt !== undefined ? input.publishedAt : input.published_at
  if (rawPublished !== undefined && rawPublished !== null && rawPublished !== '') {
    let ms = NaN
    if (rawPublished instanceof Date) ms = rawPublished.getTime()
    else if (typeof rawPublished === 'number') ms = rawPublished
    else if (typeof rawPublished === 'string') ms = Date.parse(rawPublished)
    if (!Number.isFinite(ms)) invalid('publishedAt must be a valid ISO date string or null')
    publishedAt = new Date(ms).toISOString()
  }

  return { origin, platform, publishedAt }
}

/**
 * 校验选题证据引用（三选一）：itemId | materialId | (accountId + workItemId + workRelation)。
 * - 三者必须恰好出现一个；作品证据必须同时给全 accountId/workItemId/workRelation；
 * - quote 可选（字符串，trim 后 ≤ 2000，缺省 ''）；weight 可选（有限数 ≥ 0，缺省 1）。
 * 返回规范化对象 {itemId, materialId, accountId, workItemId, workRelation, quote, weight}。
 */
export function validateEvidenceRef(ref) {
  if (!isPlainObject(ref)) invalid('evidence ref must be an object')
  const unknown = Object.keys(ref).filter((k) => !EVIDENCE_REF_FIELDS.includes(k))
  if (unknown.length) invalid(`unknown evidence field: ${unknown.join(', ')}`, { unknown })

  const pick = (camel, snake) => {
    const raw = ref[camel] !== undefined ? ref[camel] : ref[snake]
    if (raw === undefined || raw === null) return null
    if (typeof raw !== 'string') invalid(`${camel} must be a string`)
    const v = raw.trim()
    return v || null
  }
  const itemId = pick('itemId', 'item_id')
  const materialId = pick('materialId', 'material_id')
  const accountId = pick('accountId', 'account_id')
  const workItemId = pick('workItemId', 'work_item_id')
  const workRelation = pick('workRelation', 'work_relation')

  const chosen = [itemId, materialId, workItemId].filter(Boolean).length
  if (chosen !== 1) {
    invalid('evidence must reference exactly one of itemId, materialId or workItemId')
  }
  if (itemId) {
    if (accountId || workRelation) invalid('work fields are not allowed with itemId')
  }
  if (materialId) {
    if (accountId || workRelation) invalid('work fields are not allowed with materialId')
  }
  if (workItemId) {
    if (!accountId || !workRelation) {
      invalid('work evidence requires accountId, workItemId and workRelation')
    }
  }

  let quote = ''
  if (ref.quote !== undefined && ref.quote !== null) {
    if (typeof ref.quote !== 'string') invalid('quote must be a string')
    quote = ref.quote.trim()
    if (quote.length > 2000) invalid('quote must be at most 2000 characters')
  }

  let weight = 1
  if (ref.weight !== undefined && ref.weight !== null) {
    const w = Number(ref.weight)
    if (!Number.isFinite(w) || w < 0) invalid('weight must be a non-negative finite number')
    weight = w
  }

  return {
    itemId,
    materialId,
    accountId: workItemId ? accountId : null,
    workItemId,
    workRelation: workItemId ? workRelation : null,
    quote,
    weight,
  }
}
