// 创作者偏好与三态规则纯函数（零 I/O / 零依赖）。
// 设计说明：借鉴 NewsBlur Intelligence Trainer 的透明多维规则与集中管理理念；
// 本项目扩展为显式 boost / demote / hide（无规则=neutral）且任一 hide 规则硬优先压过所有 boost。
// 硬约束：仅消费创作者显式偏好规则（preference_rules）与明确行为账本（creator_signals），绝不扫描全库 materials/topics。
import { TopicBarError } from './errors.js'
import { normalizePlatform } from './platform.js'

export const PREFERENCE_FACETS = Object.freeze(['keyword', 'author', 'tag', 'platform'])
export const PREFERENCE_STANCES = Object.freeze(['boost', 'demote', 'hide'])
export const CREATOR_SIGNAL_ACTIONS = Object.freeze(['save', 'adopt', 'edit', 'tag', 'dismiss', 'mark_used'])

const IMPLICIT_WEIGHTS = Object.freeze({
  save: 1.5,
  adopt: 2.0,
  edit: 1.0,
  tag: 1.0,
  mark_used: 2.5,
  dismiss: -2.0,
})
const IMPLICIT_CAP = 6.0

export function normalizeRuleValue(facet, rawValue) {
  const s = String(rawValue ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ')
  if (!s) throw new TopicBarError('INVALID_INPUT', 'preference rule value is required')
  if (s.length > 120) throw new TopicBarError('INVALID_INPUT', 'preference rule value must be <= 120 characters')
  if (facet === 'platform') {
    const p = normalizePlatform(s)
    if (!p) throw new TopicBarError('INVALID_INPUT', `unknown platform: ${s}`)
    return p
  }
  return s.toLowerCase()
}

export function normalizeRuleScope(rawScope) {
  if (rawScope === null || rawScope === undefined || String(rawScope).trim() === '' || String(rawScope).trim() === '*') {
    return '*'
  }
  const s = String(rawScope).trim()
  const p = normalizePlatform(s)
  if (!p) throw new TopicBarError('INVALID_INPUT', `unknown scope platform: ${s}`)
  return p
}

function isPureAscii(s) { return /^[a-z0-9]+$/.test(s) }

function textContains(haystack, term) {
  if (!haystack || !term) return false
  if (!isPureAscii(term)) return haystack.includes(term)
  let idx = 0
  while ((idx = haystack.indexOf(term, idx)) !== -1) {
    const before = idx === 0 ? ' ' : haystack[idx - 1]
    const after = idx + term.length >= haystack.length ? ' ' : haystack[idx + term.length]
    const isWord = (ch) => /[a-z0-9]/.test(ch)
    if (!isWord(before) && !isWord(after)) return true
    idx += 1
  }
  return false
}

function parseTerms(raw) {
  if (!raw) return null
  if (typeof raw === 'object') return Array.isArray(raw) ? null : raw
  try {
    const v = JSON.parse(raw)
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null
  } catch { return null }
}

/**
 * 仅由显式规则与明确创作者行为账本构建偏好画像（撤回/清空行为后重算立即生效，不复活）。
 */
export function buildCreatorProfile({ signals = [], rules = [] } = {}) {
  const normalizedRules = (rules ?? [])
    .filter((r) => PREFERENCE_FACETS.includes(r.facet) && PREFERENCE_STANCES.includes(r.stance))
    .map((r) => ({
      id: r.id,
      facet: r.facet,
      value: normalizeRuleValue(r.facet, r.value),
      scope: normalizeRuleScope(r.scope),
      stance: r.stance,
      note: r.note ?? null,
    }))

  const kwScores = new Map()
  const tagScores = new Map()
  const platformScores = new Map()
  const authorScores = new Map()
  const bump = (map, rawKey, delta) => {
    const k = String(rawKey ?? '').normalize('NFKC').trim().toLowerCase()
    if (!k) return
    const next = Math.max(-IMPLICIT_CAP, Math.min(IMPLICIT_CAP, (map.get(k) ?? 0) + delta))
    if (next === 0) map.delete(k)
    else map.set(k, Math.round(next * 100) / 100)
  }

  for (const sig of signals ?? []) {
    const w = IMPLICIT_WEIGHTS[sig?.action]
    if (!w) continue
    const terms = parseTerms(sig.terms_json ?? sig.terms)
    if (!terms) continue
    if (Array.isArray(terms.keywords)) {
      for (const kw of terms.keywords) if (typeof kw === 'string') bump(kwScores, kw, w)
    }
    if (Array.isArray(terms.tags)) {
      for (const tg of terms.tags) if (typeof tg === 'string') bump(tagScores, tg, w)
    }
    if (typeof terms.platform === 'string' && terms.platform.trim()) {
      bump(platformScores, normalizePlatform(terms.platform), w * 0.5)
    }
    if (typeof terms.authorKey === 'string' && terms.authorKey.trim()) bump(authorScores, terms.authorKey, w)
    else if (typeof terms.authorName === 'string' && terms.authorName.trim()) bump(authorScores, terms.authorName, w)
  }

  const topEntries = (map, positive = true) => [...map.entries()]
    .filter(([, v]) => (positive ? v > 0 : v < 0))
    .sort((a, b) => (positive ? b[1] - a[1] : a[1] - b[1]))
    .slice(0, 30)
    .map(([key, weight]) => ({ key, weight }))

  return {
    rules: normalizedRules,
    signalCount: (signals ?? []).length,
    implicit: {
      keywords: kwScores,
      tags: tagScores,
      platforms: platformScores,
      authors: authorScores,
    },
    summary: {
      ruleCount: normalizedRules.length,
      hideCount: normalizedRules.filter((r) => r.stance === 'hide').length,
      boostCount: normalizedRules.filter((r) => r.stance === 'boost').length,
      demoteCount: normalizedRules.filter((r) => r.stance === 'demote').length,
      signalCount: (signals ?? []).length,
      preferredKeywords: topEntries(kwScores, true),
      preferredTags: topEntries(tagScores, true),
      preferredPlatforms: topEntries(platformScores, true),
      dismissedKeywords: topEntries(kwScores, false),
    },
  }
}

function ruleMatchesCandidate(rule, candidate) {
  const plat = candidate.platform ? normalizePlatform(String(candidate.platform)) : null
  if (rule.scope !== '*' && rule.scope !== plat) return false
  if (rule.facet === 'platform') return plat === rule.value
  if (rule.facet === 'author') {
    const keys = [
      candidate.authorId && plat ? `${plat}:${candidate.authorId}` : null,
      candidate.authorKey ?? null,
      candidate.authorName ?? candidate.author_name ?? null,
    ].filter(Boolean).map((x) => String(x).normalize('NFKC').trim().toLowerCase())
    return keys.includes(rule.value)
  }
  if (rule.facet === 'tag') {
    const tags = (candidate.tags ?? []).map((t) => String(t).normalize('NFKC').trim().toLowerCase())
    return tags.includes(rule.value)
  }
  // keyword：匹配标题 + 摘要 + 正文
  const hay = [candidate.title, candidate.summary, candidate.body_md]
    .filter(Boolean)
    .join(' ')
    .normalize('NFKC')
    .toLowerCase()
  return textContains(hay, rule.value)
}

/**
 * 评估候选条目相对创作者画像的可见性与推荐理由（绝不伪装成“客观统一总分”）：
 * - 任一命中 hide 硬屏蔽规则永远压过所有 boost / 隐式加权；
 * - 同 facet/value 冲突时具体 platform scope 优先于全局 '*'；
 * - 无命中规则且无显著隐式信号时为 neutral。
 */
export function evaluateCandidate(candidate, profile) {
  const allMatched = (profile?.rules ?? []).filter((rule) => ruleMatchesCandidate(rule, candidate))
  // 硬约束：任一匹配 hide 规则（无论全局或指定平台 scope）永远压过所有 boost / 隐式加权，不得被 scope 去重淘汰。
  const hides = allMatched.filter((r) => r.stance === 'hide')
  if (hides.length) {
    const reasons = hides.map((r) => `硬屏蔽（${r.facet}）：${r.value}`)
    return { visibility: 'hidden', affinity: -100, reasons: [...new Set(reasons)], matchedRules: hides }
  }

  const byFacetValue = new Map()
  for (const rule of allMatched) {
    const k = `${rule.facet}:${rule.value}`
    const prev = byFacetValue.get(k)
    // 非 hide 规则冲突时，具体平台作用域优先于全局 '*'
    if (!prev || (prev.scope === '*' && rule.scope !== '*')) byFacetValue.set(k, rule)
  }
  const matchedRules = [...byFacetValue.values()]
  const reasons = []

  let affinity = 0
  const boosts = matchedRules.filter((r) => r.stance === 'boost')
  const demotes = matchedRules.filter((r) => r.stance === 'demote')
  for (const r of boosts) { affinity += 5; reasons.push(`关注规则（${r.facet}）：${r.value}`) }
  for (const r of demotes) { affinity -= 3; reasons.push(`降权规则（${r.facet}）：${r.value}`) }

  // 隐式行为偏好（限幅，仅作温和参考）
  const imp = profile?.implicit
  if (imp) {
    const plat = candidate.platform ? normalizePlatform(String(candidate.platform)) : null
    if (plat && imp.platforms.has(plat)) {
      const w = imp.platforms.get(plat)
      affinity += w * 0.4
      if (w >= 1.5) reasons.push(`常关注平台：${plat}`)
    }
    const authorCandidates = [
      candidate.authorId && plat ? `${plat}:${candidate.authorId}` : null,
      candidate.authorName ?? candidate.author_name ?? null,
    ].filter(Boolean).map((x) => String(x).normalize('NFKC').trim().toLowerCase())
    for (const ak of authorCandidates) {
      if (imp.authors.has(ak)) {
        const w = imp.authors.get(ak)
        affinity += w * 0.6
        if (w >= 1.5) reasons.push(`常关注作者：${candidate.authorName ?? candidate.author_name ?? ak}`)
        break
      }
    }
    for (const tg of candidate.tags ?? []) {
      const tk = String(tg).normalize('NFKC').trim().toLowerCase()
      if (imp.tags.has(tk)) {
        const w = imp.tags.get(tk)
        affinity += w * 0.6
        if (w >= 1.5) reasons.push(`常收藏标签：${tg}`)
        else if (w <= -1.5) reasons.push(`曾忽略标签：${tg}`)
      }
    }
    const hay = [candidate.title, candidate.summary].filter(Boolean).join(' ').normalize('NFKC').toLowerCase()
    let kwHits = 0
    for (const [kw, w] of imp.keywords.entries()) {
      if (kwHits >= 3) break
      if (Math.abs(w) < 1.5 || !textContains(hay, kw)) continue
      affinity += w * 0.5
      reasons.push(w > 0 ? `匹配历史关注词：${kw}` : `曾忽略同类词：${kw}`)
      kwHits++
    }
  }

  affinity = Math.round(affinity * 100) / 100
  const visibility = boosts.length || affinity >= 2.5
    ? 'boosted'
    : (demotes.length || affinity <= -2.0 ? 'demoted' : 'neutral')
  return { visibility, affinity, reasons: [...new Set(reasons)], matchedRules }
}
