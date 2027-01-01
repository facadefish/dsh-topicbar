// 对标账号作品拆解与我的账号基线（纯函数、确定性、零 I/O）。
// 设计 5.5：样本量、时间窗、互动中位数/均值/最大、classifyViral 等级分布、Top5 作品、
// 标题高频词 Top15、加权 Dice 主题簇（复用 signals.js clusterEvents/tokenizeTitle）、发布节奏、模板化确定性洞察句。
//
// 导出：
// - analyzeWorks({ works, now, sampleLimit = 30 }) → {
//     sampleSize, totalWorks, window:{from,to,days},
//     interactions:{median,mean,max,total},
//     viral:{counts:{样本不足,数据偏低,普通,潜力,爆款,现象级}, distribution:[{level,count}], viralCount},
//     topWorks:[{itemId,title,url,interactions,level,publishedAt}],   // Top5
//     topTerms:[{term,count}],                                       // Top15
//     topicClusters:[{terms,workCount,avgInteractions,exampleWorkIds}],   // 加权 Dice 主题簇（≥2 条）
//     cadence:{avgIntervalDays, byWeek:[{week,count}], firstAt, lastAt},
//     insights:[string],
//   }
// - computeBaseline({ works, now, sampleLimit = 30 }) → 同口径（无洞察句）：
//     { sampleSize, totalWorks, window, interactions, avgInteractions, lastWorkAt, topTerms, clusters, cadence }
// works 行：{itemId|workItemId|id, title, url?, platform?, publishedAt|published_at?, interactions?|stats?|stats_json?}

import { normalizePlatform } from './platform.js'
import { tokenizeTitle, clusterEvents } from './signals.js'
import { interactionsOf, classifyViral } from './scoring.js'

const DEFAULT_SAMPLE_LIMIT = 30
const VIRAL_LEVELS = Object.freeze(['样本不足', '数据偏低', '普通', '潜力', '爆款', '现象级'])
const TOP_WORKS_LIMIT = 5
const TOP_TERMS_LIMIT = 15
const CLUSTER_THRESHOLD = 0.45
const CLUSTER_LIMIT = 10
const CLUSTER_WINDOW_HOURS = 24 * 365 * 100

function asArray(value) {
  return Array.isArray(value) ? value : []
}

function toMs(value) {
  if (value instanceof Date) return value.getTime()
  if (typeof value === 'number' && Number.isFinite(value)) return value
  const parsed = Date.parse(value ?? '')
  return Number.isFinite(parsed) ? parsed : NaN
}

function round1(n) {
  return Math.round(n * 10) / 10
}

function compareStrings(a, b) {
  const sa = String(a ?? '')
  const sb = String(b ?? '')
  return sa < sb ? -1 : (sa > sb ? 1 : 0)
}

function parseJsonValue(raw) {
  if (raw === null || raw === undefined) return null
  if (typeof raw !== 'string') return raw
  try { return JSON.parse(raw) } catch { return null }
}

const INTERACTION_KEYS = Object.freeze(['likes', 'comments', 'shares', 'favorites'])
const DEFAULT_TOPIC_SAMPLE_LIMIT = 200

function finiteNonNegative(val) {
  if (val === null || val === undefined || typeof val === 'boolean' || Array.isArray(val) || typeof val === 'object') return null
  if (typeof val === 'string' && !val.trim()) return null
  const n = Number(val)
  return Number.isFinite(n) && n >= 0 ? n : null
}

function normWork(row, idx, { preserveValidity = false } = {}) {
  const r = row ?? {}
  const statsRaw = r.stats ?? parseJsonValue(r.stats_json)
  const stats = statsRaw && typeof statsRaw === 'object' && !Array.isArray(statsRaw) ? statsRaw : {}
  const id = String(r.itemId ?? r.workItemId ?? r.work_item_id ?? r.item_id ?? r.id ?? `w${idx}`)
  if (!preserveValidity) {
    const interactionsRaw = r.interactions ?? interactionsOf(stats)
    return {
      id,
      title: String(r.title ?? ''),
      url: r.url ?? null,
      platform: normalizePlatform(r.platform) ?? r.platform ?? null,
      publishedAt: r.publishedAt ?? r.published_at ?? null,
      interactions: Number.isFinite(Number(interactionsRaw)) ? Number(interactionsRaw) : 0,
    }
  }
  const views = finiteNonNegative(stats.views ?? r.views)
  let hasInteraction = false
  let interactions = null
  if (r.interactions !== undefined && r.interactions !== null && r.interactions !== '') {
    const n = finiteNonNegative(r.interactions)
    if (n !== null) {
      hasInteraction = true
      interactions = n
    }
  } else {
    let sum = 0
    for (const k of INTERACTION_KEYS) {
      const n = finiteNonNegative(stats[k])
      if (n !== null) {
        hasInteraction = true
        sum += n
      }
    }
    if (hasInteraction) interactions = sum
  }
  return {
    id,
    accountId: r.accountId ?? r.account_id ?? null,
    relation: r.relation ?? r.workRelation ?? r.work_relation ?? null,
    title: String(r.title ?? ''),
    url: r.url ?? r.canonicalUrl ?? r.canonical_url ?? null,
    platform: normalizePlatform(r.platform) ?? r.platform ?? null,
    publishedAt: r.publishedAt ?? r.published_at ?? null,
    views,
    hasInteraction,
    interactions,
  }
}

function medianOf(values) {
  const list = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b)
  if (!list.length) return 0
  const mid = Math.floor(list.length / 2)
  return list.length % 2 === 1 ? list[mid] : (list[mid - 1] + list[mid]) / 2
}

function weekStartIso(ms) {
  const d = new Date(ms)
  const day = d.getUTCDay()
  const diff = (day + 6) % 7
  const monday = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - diff)
  return new Date(monday).toISOString().slice(0, 10)
}

function selectSample(works, sampleLimit) {
  const limit = Math.max(1, Math.trunc(Number(sampleLimit) || DEFAULT_SAMPLE_LIMIT))
  const sorted = [...works].sort((a, b) => {
    const am = toMs(a.publishedAt)
    const bm = toMs(b.publishedAt)
    const av = Number.isFinite(am) ? am : -Infinity
    const bv = Number.isFinite(bm) ? bm : -Infinity
    if (av !== bv) return bv - av
    return compareStrings(a.id, b.id)
  })
  return sorted.slice(0, limit)
}

function windowOf(sample) {
  const times = sample.map((w) => toMs(w.publishedAt)).filter((t) => Number.isFinite(t))
  if (!times.length) return { from: null, to: null, days: null }
  const min = Math.min(...times)
  const max = Math.max(...times)
  return {
    from: new Date(min).toISOString(),
    to: new Date(max).toISOString(),
    days: round1((max - min) / 86400000),
  }
}

function interactionStats(sample) {
  const values = sample.map((w) => w.interactions)
  if (!values.length) return { median: 0, mean: 0, max: 0, total: 0 }
  const sum = values.reduce((s, v) => s + v, 0)
  return {
    median: round1(medianOf(values)),
    mean: round1(sum / values.length),
    max: round1(Math.max(...values)),
    total: round1(sum),
  }
}

function topTermsOf(sample, limit = TOP_TERMS_LIMIT) {
  const counts = new Map()
  for (const w of sample) {
    const tokens = new Set(tokenizeTitle(w.title))
    for (const tok of tokens) counts.set(tok, (counts.get(tok) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([term, count]) => ({ term, count }))
    .sort((a, b) => (b.count - a.count) || compareStrings(a.term, b.term))
    .slice(0, limit)
}

function clustersOf(sample) {
  if (sample.length < 2) return []
  const input = sample.map((w) => ({
    id: w.id,
    title: w.title,
    platform: w.platform ?? '',
    published_at: w.publishedAt,
    _work: w,
  }))
  const raw = clusterEvents(input, {
    threshold: CLUSTER_THRESHOLD,
    maxWindowHours: CLUSTER_WINDOW_HOURS,
  })
  const byId = new Map(sample.map((w) => [w.id, w]))
  const out = []
  for (const cl of raw) {
    const ids = []
    for (const it of cl.items ?? []) {
      const id = String(it?.id ?? '')
      if (id && !ids.includes(id)) ids.push(id)
    }
    if (ids.length < 2) continue
    const members = ids.map((id) => byId.get(id)).filter(Boolean)
    if (members.length < 2) continue
    const termCounts = new Map()
    for (const w of members) {
      const tokens = new Set(tokenizeTitle(w.title))
      for (const tok of tokens) termCounts.set(tok, (termCounts.get(tok) ?? 0) + 1)
    }
    const terms = [...termCounts.entries()]
      .map(([term, count]) => ({ term, count }))
      .sort((a, b) => (b.count - a.count) || compareStrings(a.term, b.term))
      .slice(0, 3)
      .map((x) => x.term)
    const sortedMembers = [...members].sort((a, b) => (b.interactions - a.interactions) || compareStrings(a.id, b.id))
    const sum = members.reduce((s, w) => s + w.interactions, 0)
    out.push({
      terms,
      workCount: members.length,
      avgInteractions: round1(sum / members.length),
      exampleWorkIds: sortedMembers.slice(0, 3).map((w) => w.id),
    })
  }
  out.sort((a, b) => (b.workCount - a.workCount)
    || (b.avgInteractions - a.avgInteractions)
    || compareStrings(a.terms.join(' '), b.terms.join(' ')))
  return out.slice(0, CLUSTER_LIMIT)
}

function cadenceOf(sample) {
  const dated = sample
    .map((w) => ({ id: w.id, ms: toMs(w.publishedAt) }))
    .filter((x) => Number.isFinite(x.ms))
    .sort((a, b) => (a.ms - b.ms) || compareStrings(a.id, b.id))
  if (!dated.length) {
    return { avgIntervalDays: null, byWeek: [], firstAt: null, lastAt: null }
  }
  const first = dated[0].ms
  const last = dated[dated.length - 1].ms
  let avgIntervalDays = null
  if (dated.length >= 2) {
    let sumGapDays = 0
    for (let i = 1; i < dated.length; i++) sumGapDays += (dated[i].ms - dated[i - 1].ms) / 86400000
    avgIntervalDays = round1(sumGapDays / (dated.length - 1))
  }
  const weekCounts = new Map()
  for (const d of dated) {
    const week = weekStartIso(d.ms)
    weekCounts.set(week, (weekCounts.get(week) ?? 0) + 1)
  }
  const byWeek = [...weekCounts.entries()]
    .map(([week, count]) => ({ week, count }))
    .sort((a, b) => compareStrings(a.week, b.week))
  return {
    avgIntervalDays,
    byWeek,
    firstAt: new Date(first).toISOString(),
    lastAt: new Date(last).toISOString(),
  }
}

function viralStats(sample, median) {
  const counts = {}
  for (const level of VIRAL_LEVELS) counts[level] = 0
  const levels = new Map()
  for (const w of sample) {
    const level = classifyViral(w.interactions, sample.length, median)
    levels.set(w.id, level)
    if (counts[level] === undefined) counts[level] = 0
    counts[level] += 1
  }
  const distribution = VIRAL_LEVELS.map((level) => ({ level, count: counts[level] }))
  return {
    counts,
    distribution,
    viralCount: counts['爆款'] + counts['现象级'],
    levels,
  }
}

/**
 * 拆解一组作品（默认最近 30 条）。纯函数、确定性；返回含模板化洞察句的完整分析对象。
 */
export function analyzeWorks({ works = [], now = Date.now(), sampleLimit = DEFAULT_SAMPLE_LIMIT } = {}) {
  void now
  const all = asArray(works).map(normWork)
  const sample = selectSample(all, sampleLimit)
  const window = windowOf(sample)
  const interactions = interactionStats(sample)
  const median = medianOf(sample.map((w) => w.interactions))
  const viral = viralStats(sample, median)

  const topWorks = [...sample]
    .map((w) => ({
      itemId: w.id,
      title: w.title,
      url: w.url,
      interactions: round1(w.interactions),
      level: viral.levels.get(w.id),
      publishedAt: w.publishedAt ?? null,
    }))
    .sort((a, b) => (b.interactions - a.interactions)
      || compareStrings(String(b.publishedAt ?? ''), String(a.publishedAt ?? ''))
      || compareStrings(a.itemId, b.itemId))
    .slice(0, TOP_WORKS_LIMIT)

  const topTerms = topTermsOf(sample, TOP_TERMS_LIMIT)
  const clusters = clustersOf(sample)
  const cadence = cadenceOf(sample)

  const insights = []
  if (!sample.length) {
    insights.push('暂无作品样本')
  } else {
    insights.push(`近 ${sample.length} 条作品中爆款 ${viral.viralCount} 条`)
    insights.push(`互动中位数 ${interactions.median}，均值 ${interactions.mean}，最高 ${interactions.max}`)
    const viralWorks = sample.filter((w) => {
      const lv = viral.levels.get(w.id)
      return lv === '爆款' || lv === '现象级'
    })
    if (viralWorks.length >= 2) {
      const viralClusters = clustersOf(viralWorks)
      const top = viralClusters[0]
      if (top && top.workCount >= 2) {
        insights.push(`爆款集中在主题：${top.terms.join(' ')}（${top.workCount}/${viral.viralCount}）`)
      }
    }
    if (cadence.avgIntervalDays !== null) {
      insights.push(`发布频率约 ${cadence.avgIntervalDays} 天/条`)
    } else if (sample.length === 1) {
      insights.push('样本仅 1 条作品，暂无发布节奏')
    }
    if (topTerms.length) {
      insights.push(`高频词首位：${topTerms[0].term}（${topTerms[0].count} 条）`)
    }
  }

  return {
    sampleSize: sample.length,
    totalWorks: all.length,
    window,
    interactions,
    viral: { counts: viral.counts, distribution: viral.distribution, viralCount: viral.viralCount },
    topWorks,
    topTerms,
    topicClusters: clusters,
    cadence,
    insights,
  }
}

/**
 * 我的账号方向基线：与 analyzeWorks 同口径（最近 30 条），无洞察句，供候选查重与 baseline 理由使用。
 * 返回 { sampleSize, totalWorks, window, interactions, avgInteractions, lastWorkAt, topTerms, clusters, cadence }
 */
export function computeBaseline({ works = [], now = Date.now(), sampleLimit = DEFAULT_SAMPLE_LIMIT } = {}) {
  void now
  const all = asArray(works).map(normWork)
  const sample = selectSample(all, sampleLimit)
  const window = windowOf(sample)
  const interactions = interactionStats(sample)
  const topTerms = topTermsOf(sample, TOP_TERMS_LIMIT)
  const clusters = clustersOf(sample)
  const cadence = cadenceOf(sample)
  return {
    sampleSize: sample.length,
    totalWorks: all.length,
    window,
    interactions,
    avgInteractions: interactions.mean,
    lastWorkAt: cadence.lastAt,
    topTerms,
    clusters,
    cadence,
  }
}

function normalizeDedupeUrl(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null
  try {
    const u = new URL(raw.trim())
    for (const k of [...u.searchParams.keys()]) {
      if (/^(?:utm_.*|spm|fbclid|gclid|ref|from|share_token|vd_source)$/i.test(k)) u.searchParams.delete(k)
    }
    const qs = u.searchParams.toString()
    const path = u.pathname.replace(/\/+$/, '') || '/'
    return `${u.protocol}//${u.host.toLowerCase()}${path}${qs ? `?${qs}` : ''}`
  } catch {
    return raw.trim().replace(/\/+$/, '').toLowerCase()
  }
}

function dateDayKey(raw) {
  const ms = toMs(raw)
  return Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : null
}

function normDedupeTitle(title) {
  return String(title ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim()
}

function dedupeOwnMaterials(works, ownMaterials) {
  const urlSet = new Set()
  const titleDateSet = new Set()
  for (const w of works) {
    const u = normalizeDedupeUrl(w.url)
    if (u) urlSet.add(u)
    const t = normDedupeTitle(w.title)
    const d = dateDayKey(w.publishedAt)
    if (t && d) titleDateSet.add(`${t}\u0000${d}`)
  }
  const kept = []
  for (const m of ownMaterials) {
    const u = normalizeDedupeUrl(m.url)
    if (u && urlSet.has(u)) continue
    const t = normDedupeTitle(m.title)
    const d = dateDayKey(m.publishedAt)
    if (t && d && titleDateSet.has(`${t}\u0000${d}`)) continue
    kept.push(m)
    if (u) urlSet.add(u)
    if (t && d) titleDateSet.add(`${t}\u0000${d}`)
  }
  return kept
}

function sortByPublishedDesc(list) {
  return [...list].sort((a, b) => {
    const am = toMs(a.publishedAt)
    const bm = toMs(b.publishedAt)
    const av = Number.isFinite(am) ? am : -Infinity
    const bv = Number.isFinite(bm) ? bm : -Infinity
    if (av !== bv) return bv - av
    return compareStrings(a.id, b.id)
  })
}

function round4(n) {
  return Math.round(n * 10000) / 10000
}

function shortHash8(text) {
  // 纯函数确定性 FNV-1a 32-bit 短哈希（零 Node 内建依赖，符合 Domain 层纯函数约束）。
  let h = 0x811c9dc5
  const s = String(text ?? '')
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

function summarizeGroupMembers({ groupKey, label, terms, members }) {
  const viewsValues = []
  const interactionValues = []
  let rateInteractionSum = 0
  let rateViewsSum = 0
  let rateSampleCount = 0

  for (const w of members) {
    if (w.views !== null) viewsValues.push(w.views)
    if (w.hasInteraction) interactionValues.push(w.interactions)
    if (w.hasInteraction && w.views !== null && w.views > 0) {
      rateInteractionSum += w.interactions
      rateViewsSum += w.views
      rateSampleCount += 1
    }
  }
  const viewsMedian = viewsValues.length ? round1(medianOf(viewsValues)) : null
  const interactionsMedian = interactionValues.length ? round1(medianOf(interactionValues)) : null
  const interactionsMean = interactionValues.length
    ? round1(interactionValues.reduce((s, v) => s + v, 0) / interactionValues.length)
    : null
  const engagementRate = rateSampleCount > 0 ? round4(rateInteractionSum / rateViewsSum) : null
  const interactionLowSample = interactionValues.length < 5
  const rateLowSample = rateSampleCount < 5
  const sortedMembers = [...members].sort((a, b) => {
    const ai = a.hasInteraction ? a.interactions : -1
    const bi = b.hasInteraction ? b.interactions : -1
    if (bi !== ai) return bi - ai
    return compareStrings(a.id, b.id)
  })
  return {
    groupKey,
    label,
    terms,
    count: members.length,
    workCount: members.length,
    viewsValidCount: viewsValues.length,
    viewsMedian,
    interactionsValidCount: interactionValues.length,
    interactionsMedian,
    interactionsMean,
    rateSampleCount,
    engagementRate,
    interactionLowSample,
    rateLowSample,
    lowSample: interactionLowSample || rateLowSample,
    exampleWorkIds: sortedMembers.slice(0, 3).map((w) => w.id),
  }
}

/**
 * 自动主题簇表现统计（v1.2，对应 SpaceWrite group_stats 选题适配版）。
 * 基于传入的同一组采样作品（不再二次采样），显式传入 maxItems 与百年主题窗避免 clusterEvents 默认 1500/72h 截断。
 * 单成员与未成簇作品统一归入 ungrouped，保证各组 workCount 之和严格等于 sampledWorks.length。
 */
export function computeGroupStats({ sampledWorks = [] } = {}) {
  const seenKeys = new Map()
  const list = asArray(sampledWorks).map((w, i) => {
    const norm = Object.hasOwn(w ?? {}, 'hasInteraction') && Object.hasOwn(w ?? {}, 'views')
      ? { ...w }
      : normWork(w, i, { preserveValidity: true })
    const baseKey = norm.accountId
      ? `${norm.accountId}\u0000${norm.id}\u0000${norm.relation ?? 'work'}`
      : String(norm.id)
    const count = seenKeys.get(baseKey) ?? 0
    seenKeys.set(baseKey, count + 1)
    const memberKey = count === 0 ? baseKey : `${baseKey}\u0000#${count}`
    return { ...norm, memberKey }
  })
  if (!list.length) return []

  const byKey = new Map(list.map((w) => [w.memberKey, w]))
  const clusterInput = list.map((w) => ({
    id: w.memberKey,
    title: w.title,
    platform: w.platform ?? '',
    published_at: w.publishedAt,
  }))
  const rawClusters = clusterEvents(clusterInput, {
    threshold: CLUSTER_THRESHOLD,
    maxWindowHours: CLUSTER_WINDOW_HOURS,
    maxItems: Math.max(1, clusterInput.length),
  })

  const groupedKeys = new Set()
  const groups = []
  for (const cl of rawClusters) {
    const keys = []
    for (const it of cl.items ?? []) {
      const k = String(it?.id ?? '')
      if (k && byKey.has(k) && !groupedKeys.has(k) && !keys.includes(k)) keys.push(k)
    }
    if (keys.length < 2) continue
    for (const k of keys) groupedKeys.add(k)
    const members = keys.map((k) => byKey.get(k))
    const termCounts = new Map()
    for (const w of members) {
      const tokens = new Set(tokenizeTitle(w.title))
      for (const tok of tokens) termCounts.set(tok, (termCounts.get(tok) ?? 0) + 1)
    }
    const terms = [...termCounts.entries()]
      .map(([term, count]) => ({ term, count }))
      .sort((a, b) => (b.count - a.count) || compareStrings(a.term, b.term))
      .slice(0, 3)
      .map((x) => x.term)
    const sortedMemberIds = members.map((m) => m.accountId ? `${m.accountId}:${m.id}:${m.relation ?? 'work'}` : m.id).sort(compareStrings)
    const keySlug = terms.length ? terms.slice().sort(compareStrings).join('-') : 'cluster'
    const groupKey = `c:${keySlug}:${shortHash8(sortedMemberIds.join('\u0000'))}`
    const label = terms.length ? terms.join(' / ') : '主题簇'
    groups.push(summarizeGroupMembers({ groupKey, label, terms, members }))
  }

  const ungrouped = list.filter((w) => !groupedKeys.has(w.memberKey))
  if (ungrouped.length) {
    groups.push(summarizeGroupMembers({
      groupKey: 'ungrouped',
      label: '未成簇',
      terms: [],
      members: ungrouped,
    }))
  }

  groups.sort((a, b) => {
    if (a.groupKey === 'ungrouped' && b.groupKey !== 'ungrouped') return 1
    if (b.groupKey === 'ungrouped' && a.groupKey !== 'ungrouped') return -1
    return (b.workCount - a.workCount)
      || ((b.interactionsMedian ?? -1) - (a.interactionsMedian ?? -1))
      || compareStrings(a.groupKey, b.groupKey)
  })
  return groups
}

/**
 * 双口径方向基线（v1.2）：
 * - topicProfile：本人账号作品 + 去重后全量 own_article 素材（不计互动，clusters 受 topicSampleLimit=200）。
 * - performanceProfile：仅含任一有效指标（hasInteraction || views !== null）的本人账号作品，
 *   统一排序采样后供互动指标与 groupStats 共用同一组 ID。
 */
export function computeDualBaseline({
  works = [],
  ownMaterials = [],
  topicSampleLimit = DEFAULT_TOPIC_SAMPLE_LIMIT,
  perfSampleLimit = DEFAULT_SAMPLE_LIMIT,
  sampleLimit = undefined,
  now = Date.now(),
} = {}) {
  void now
  const workNorm = asArray(works).map((w, i) => normWork(w, i, { preserveValidity: true }))
  const matNorm = asArray(ownMaterials).map((m, i) => normWork(m, i, { preserveValidity: true }))

  const dedupedMats = dedupeOwnMaterials(workNorm, matNorm)
  const topicAll = sortByPublishedDesc([...workNorm, ...dedupedMats])
  const safeTopicLimit = Math.max(1, Math.trunc(Number(topicSampleLimit) || DEFAULT_TOPIC_SAMPLE_LIMIT))
  const topicClusterSample = topicAll.slice(0, safeTopicLimit)

  const topicProfile = {
    totalCount: topicAll.length,
    sampledForTerms: topicAll.length,
    topTerms: topTermsOf(topicAll, TOP_TERMS_LIMIT),
    cadence: cadenceOf(topicAll),
    clusters: clustersOf(topicClusterSample),
    clustersTruncated: topicAll.length > safeTopicLimit,
    truncated: false,
  }

  const effectivePerfLimit = Math.max(1, Math.trunc(Number(perfSampleLimit ?? sampleLimit) || DEFAULT_SAMPLE_LIMIT))
  const eligiblePerf = workNorm.filter((w) => w.hasInteraction || w.views !== null)
  const sampledWorks = sortByPublishedDesc(eligiblePerf).slice(0, effectivePerfLimit)
  const validInteractionWorks = sampledWorks.filter((w) => w.hasInteraction)
  const validViewsWorks = sampledWorks.filter((w) => w.views !== null)
  const interactions = validInteractionWorks.length > 0
    ? interactionStats(validInteractionWorks.map((w) => ({ interactions: w.interactions })))
    : null
  const groupStats = computeGroupStats({ sampledWorks })

  const performanceProfile = {
    totalWorks: workNorm.length,
    sampleSize: sampledWorks.length,
    validInteractionCount: validInteractionWorks.length,
    validViewsCount: validViewsWorks.length,
    interactions,
    insufficient: validInteractionWorks.length < 5,
    groupStats,
  }

  return {
    topicProfile,
    performanceProfile,
  }
}
