// 评分：热点分 / 爆款分 / 选题分（0–100，可解释，纯函数）。
// v1 导出保持不变；v2 在 v1 四维加权基础上叠加画像/领域适配奖励，并按领域归属调整竞争度。
// 约束：Domain 层零 I/O、零 Node 内建；空画像平台 + 空领域时 scoreTopicV2 与 v1 全等。

import { normalizePlatform } from './platform.js'

const STAT_KEYS = ['views', 'likes', 'comments', 'shares', 'favorites', 'danmaku']
const INTERACTION_KEYS = ['likes', 'comments', 'shares', 'favorites']
const V2_WEIGHTS = Object.freeze({
  relevance: 0.35,
  freshness: 0.25,
  heat: 0.25,
  competition: 0.15,
})

function clamp(n, lo = 0, hi = 100) {
  return Math.max(lo, Math.min(hi, n))
}

function round1(n) { return Math.round(n * 10) / 10 }

function normalizeNow(now) {
  if (now instanceof Date) return now.getTime()
  if (typeof now === 'number' && Number.isFinite(now)) return now
  const parsed = Date.parse(now ?? '')
  return Number.isFinite(parsed) ? parsed : Date.now()
}

export function freshnessScore(publishedAt, now = Date.now()) {
  const t = typeof publishedAt === 'number' ? publishedAt : Date.parse(publishedAt)
  if (!Number.isFinite(t)) return 0
  const days = Math.max(0, (normalizeNow(now) - t) / 86400000)
  return round1(100 * Math.exp(-days / 3))
}

export function relevanceScore(keywords, text) {
  const kws = (keywords ?? []).map((x) => String(x).toLowerCase()).filter(Boolean)
  if (!kws.length) return 0
  const hay = String(text ?? '').toLowerCase()
  const hits = kws.filter((k) => hay.includes(k)).length
  return round1((hits / kws.length) * 100)
}

/**
 * 互动量汇总（与 v1 heatScore / classifyViral 现有口径一致）：
 * likes + comments + shares + favorites。缺字段按 0 计，非数值按 0 计。
 */
export function interactionsOf(stats) {
  if (!stats || typeof stats !== 'object') return 0
  return INTERACTION_KEYS.reduce((sum, k) => sum + (Number(stats[k]) || 0), 0)
}

export function heatScore(stats = {}, rank) {
  const total = STAT_KEYS.reduce((s, k) => s + (Number(stats?.[k]) || 0), 0)
  let base = total > 0 ? 100 * Math.log1p(total) / Math.log1p(1_000_000) : 0
  if (typeof rank === 'number' && rank > 0) base += Math.max(0, 20 * (1 - Math.min(rank, 100) / 100))
  return round1(clamp(base))
}

export function competitionScore(sameKeywordCount) {
  return round1(clamp((Number(sameKeywordCount) || 0) * 10))
}

/** 四维加权：0.35 相关度 + 0.25 新鲜度 + 0.25 热度 + 0.15*(100-竞争度)。 */
export function scoreTopic({ relevance = 0, freshness = 0, heat = 0, competition = 0 } = {}) {
  const total = 0.35 * relevance + 0.25 * freshness + 0.25 * heat + 0.15 * (100 - competition)
  return {
    relevance: round1(relevance), freshness: round1(freshness), heat: round1(heat),
    competition: round1(competition), total: round1(total),
  }
}

/** 爆款分级：样本不足 > 数据偏低 > 比例档位。 */
export function classifyViral(interactions, sampleSize, median) {
  if (sampleSize < 5) return '样本不足'
  if (interactions < 20) return '数据偏低'
  const ratio = median > 0 ? interactions / median : 0
  if (ratio >= 8) return '现象级'
  if (ratio >= 4) return '爆款'
  if (ratio >= 2) return '潜力'
  return '普通'
}

export function rankScore(rank) {
  if (!Number.isFinite(rank) || rank < 1) return 0
  return round1(clamp(100 - (rank - 1) * 2))
}

function asArray(value) {
  return Array.isArray(value) ? value : []
}

function keywordHitOf(keywords, texts) {
  const kws = asArray(keywords).map((x) => String(x ?? '').toLowerCase().trim()).filter(Boolean)
  const hay = (Array.isArray(texts) ? texts : [texts]).map((t) => String(t ?? '').toLowerCase()).join('\n')
  if (!kws.length || !hay.trim()) return { score: 0, matched: [] }
  const matched = kws.filter((kw) => hay.includes(kw))
  return { score: round1((matched.length / kws.length) * 100), matched }
}

function normalizeDomains(matchedDomains) {
  return asArray(matchedDomains).map((d) => {
    if (typeof d === 'string') return { domainId: d, name: null, matchedTerms: [] }
    return {
      domainId: d?.domainId ?? d?.id ?? null,
      name: d?.name ?? null,
      matchedTerms: asArray(d?.matchedTerms).map((t) => String(t)),
    }
  })
}

/**
 * 评分 v2（设计 5.3 封闭公式）。
 * 输入：
 * - keywords: string[] 领域关键词表（展示/评分用）
 * - texts: string[]|string 候选证据文本（标题/摘要/正文等）
 * - platforms: string[] 候选来源平台（cluster 时为多平台）
 * - latestAt: string|number 候选最新时间
 * - now: number|string|Date
 * - stats: object 候选累计统计
 * - bestRank: number|null 候选最佳排名
 * - sameKeyword: number 近 7 天同关键词已建/已用选题数
 * - matchedDomains: [{domainId?, name?, matchedTerms?}]|string[] 命中领域（历史归属快照，含 manual/auto）
 * - domainHit: boolean 可选，调用方按【当前启用领域规则】重算出的命中；缺省回退到「有领域归属」
 * - sameDomainTopics: number 近 30 天同领域（非 archived、排除本题）选题数
 * - profilePlatforms: string[] 画像主投平台
 * 输出：{version:2, relevance, freshness, heat, competition, total, breakdown}
 * - keywordHit = relevanceScore(keywords, texts)
 * - diversity = min(20, max(0, platforms.length - 1) * 10)
 * - fitBonus = (domainHit ? 10 : 0) + (profilePlatforms 非空且命中 ? 10 : 0)
 * - relevance = min(100, keywordHit + diversity + fitBonus)
 * - competitionV1 = competitionScore(max(0, sameKeyword - 1))
 * - competition = matchedDomains 非空 ? round1(0.6*competitionV1 + 0.4*min(100, 20*sameDomainTopics)) : competitionV1
 * - total = round1(clamp(0.35*relevance + 0.25*freshness + 0.25*heat + 0.15*(100 - competition)))
 * 空画像平台 + 空领域时 relevance/freshness/heat/competition/total 与 v1 scoreTopic 全等。
 */
export function scoreTopicV2({
  keywords = [],
  texts = [],
  platforms = [],
  latestAt = null,
  now = Date.now(),
  stats = {},
  bestRank = null,
  sameKeyword = 0,
  matchedDomains = [],
  sameDomainTopics = 0,
  profilePlatforms = [],
  domainHit: domainHitInput = undefined,
} = {}) {
  const hit = keywordHitOf(keywords, texts)
  const platformList = asArray(platforms).map((p) => normalizePlatform(p)).filter(Boolean)
  const diversity = Math.min(20, Math.max(0, platformList.length - 1) * 10)

  const domains = normalizeDomains(matchedDomains)
  const hasDomains = domains.length > 0
  // domainHit 默认取「有领域归属」；调用方给出当前规则命中时以其为准（评分随规则变更漂移）。
  const domainHit = typeof domainHitInput === 'boolean' ? domainHitInput : hasDomains
  const profileList = asArray(profilePlatforms).map((p) => normalizePlatform(p)).filter(Boolean)
  const platformHit = profileList.some((p) => platformList.includes(p))
  const fitBonus = (domainHit ? 10 : 0) + (profileList.length && platformHit ? 10 : 0)

  const relevance = round1(clamp(hit.score + diversity + fitBonus))
  const freshness = freshnessScore(latestAt, now)
  const heat = heatScore(stats ?? {}, bestRank ?? undefined)

  const sameKeywordCount = Number(sameKeyword) || 0
  const competitionV1 = competitionScore(Math.max(0, sameKeywordCount - 1))
  const sameDomainCount = Math.max(0, Number(sameDomainTopics) || 0)
  // 竞争度口径看领域归属快照（matchedDomains），不看当前规则命中。
  const competition = hasDomains
    ? round1(0.6 * competitionV1 + 0.4 * Math.min(100, 20 * sameDomainCount))
    : competitionV1

  const total = round1(clamp(
    0.35 * relevance + 0.25 * freshness + 0.25 * heat + 0.15 * (100 - competition),
  ))

  return {
    version: 2,
    relevance,
    freshness,
    heat,
    competition,
    total,
    breakdown: {
      keywordHit: hit.score,
      diversity,
      fitBonus: { domainHit, platformHit },
      latestAt: latestAt ?? null,
      stats: stats ?? {},
      bestRank: bestRank ?? null,
      sameKeyword: sameKeywordCount,
      sameDomainTopics: sameDomainCount,
      matchedDomains: domains,
      competitionV1,
      weights: { ...V2_WEIGHTS },
    },
  }
}

export { round1 }
