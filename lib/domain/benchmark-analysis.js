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

function normWork(row, idx) {
  const r = row ?? {}
  const statsRaw = r.stats ?? parseJsonValue(r.stats_json)
  const stats = statsRaw && typeof statsRaw === 'object' && !Array.isArray(statsRaw) ? statsRaw : {}
  const interactionsRaw = r.interactions ?? interactionsOf(stats)
  const id = String(r.itemId ?? r.workItemId ?? r.work_item_id ?? r.item_id ?? r.id ?? `w${idx}`)
  return {
    id,
    title: String(r.title ?? ''),
    url: r.url ?? null,
    platform: normalizePlatform(r.platform) ?? r.platform ?? null,
    publishedAt: r.publishedAt ?? r.published_at ?? null,
    interactions: Number.isFinite(Number(interactionsRaw)) ? Number(interactionsRaw) : 0,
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
