// 情报信号纯函数：轻量词项切分、跨平台有界事件聚合、同口径趋势计算、TrendRadar 风格词组匹配（零 I/O / 零依赖 / 无用户正则）。
// 说明：
// - 事件聚合参考 Celerum（倒排剪枝、IDF 降权）与 RadarRSS（时间窗 + 代表项校验），采用有界 Dice 相似度 + 代表项约束，防止链式误聚。
// - 词组规则借鉴 TrendRadar（普通词、+必须词、!排除词），本项目额外提供 - 别名与双引号短语；不执行用户输入正则。
import { TopicBarError } from './errors.js'
import { normalizePlatform } from './platform.js'

const MAX_RULE_LEN = 300
const MAX_TERMS = 24
const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'are', 'was', 'were', 'have', 'has', 'had',
  'not', 'but', 'you', 'your', 'our', 'will', 'can', 'about', 'into', 'over', 'after', 'before',
  'new', 'how', 'why', 'what', 'when', 'where', 'who', 'all', 'more', 'out', 'off', 'now', 'just',
  '一个', '这个', '那个', '我们', '你们', '他们', '什么', '为什么', '怎么', '如何', '可以', '还是',
  '以及', '因为', '所以', '但是', '已经', '正在', '今天', '昨日', '最新', '刚刚', '正式', '发布',
  '公布', '回应', '曝光', '消息', '报道', '热搜', '视频', '文章', '话题', '讨论', '网友', '官方',
])
const LOW_SIGNAL_TOKENS = new Set(['ai', 'gpt', 'llm', 'app', 'api', '2024', '2025', '2026', '2027', '10', '20', '30', '50', '100'])

function normText(s) {
  return String(s ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim()
}

export function tokenizeTitle(title) {
  const clean = normText(title)
  if (!clean) return []
  const tokens = new Set()
  // 英文/数字/符号词（保留 c++ / node.js / next-js 等常见实体形式）
  for (const m of clean.matchAll(/[a-z0-9][a-z0-9+.#_-]{1,31}/g)) {
    const tok = m[0].replace(/^[._-]+|[._-]+$/g, '')
    if (tok.length < 2 || STOPWORDS.has(tok) || /^\d{1,2}$/.test(tok)) continue
    tokens.add(tok)
  }
  // 中文连续片段提取 bigram（≥2 字片段）
  for (const m of clean.matchAll(/[\u4e00-\u9fff]{2,}/g)) {
    const seg = m[0]
    if (STOPWORDS.has(seg)) continue
    if (seg.length === 2) {
      tokens.add(seg)
      continue
    }
    for (let i = 0; i <= seg.length - 2; i++) {
      const bi = seg.slice(i, i + 2)
      if (!STOPWORDS.has(bi)) tokens.add(bi)
    }
  }
  return [...tokens]
}

function weightedDice(tokensA, tokensB, idf) {
  if (!tokensA.length || !tokensB.length) return 0
  const setB = new Set(tokensB)
  let shared = 0
  let sumA = 0
  let sumB = 0
  for (const t of tokensA) {
    const w = idf.get(t) ?? 1
    sumA += w
    if (setB.has(t)) shared += w
  }
  for (const t of tokensB) sumB += idf.get(t) ?? 1
  if (sumA + sumB === 0) return 0
  return (2 * shared) / (sumA + sumB)
}

function itemTimestampMs(it) {
  const ms = Date.parse(it.published_at ?? it.first_seen_at ?? it.last_seen_at ?? it.fetched_at ?? '')
  return Number.isFinite(ms) ? ms : 0
}

function itemRank(it) {
  const r = Number(it.rank)
  return Number.isFinite(r) && r > 0 ? r : null
}

/**
 * 跨平台事件聚合（与 content_hash 精确去重分层）：
 * - 按时间倒序 + ID 固定顺序处理；
 * - 倒排词桶跳过大桶与高 DF 词；每条最多检查 top-K 候选；
 * - 新条目须同时满足时间窗（相对簇代表与簇跨度）和与簇代表项的加权 Dice 阈值，避免 A-B、B-C 链式误聚。
 */
export function clusterEvents(items = [], {
  threshold = 0.45,
  maxWindowHours = 72,
  maxBucketSize = 80,
  maxCandidatesPerItem = 24,
  maxItems = 1500,
} = {}) {
  const list = [...(items ?? [])].slice(0, Math.max(1, maxItems))
    .map((it) => ({
      item: it,
      ts: itemTimestampMs(it),
      tokens: tokenizeTitle(it.title ?? ''),
    }))
    .sort((a, b) => (b.ts - a.ts) || String(a.item.id ?? '').localeCompare(String(b.item.id ?? '')))

  if (!list.length) return []

  // 文档频率 IDF（抑制常见词如 AI / 年份）
  const df = new Map()
  for (const entry of list) {
    for (const tok of entry.tokens) df.set(tok, (df.get(tok) ?? 0) + 1)
  }
  const n = list.length
  const idf = new Map()
  for (const [tok, count] of df.entries()) {
    let w = Math.log(1 + (n / (1 + count)))
    if (LOW_SIGNAL_TOKENS.has(tok)) w *= 0.35
    idf.set(tok, Math.max(0.1, w))
  }

  const windowMs = Math.max(1, Number(maxWindowHours) || 72) * 3600 * 1000
  const clusters = []
  const inverted = new Map() // token -> cluster index[]

  for (const entry of list) {
    let bestIdx = -1
    let bestSim = 0
    if (entry.tokens.length) {
      // 仅使用非大桶词召回，并按稀有词交集次数排序限 K 候选
      const hits = new Map()
      for (const tok of entry.tokens) {
        const bucket = inverted.get(tok)
        if (!bucket || bucket.length > maxBucketSize) continue
        const w = idf.get(tok) ?? 1
        for (const ci of bucket) hits.set(ci, (hits.get(ci) ?? 0) + w)
      }
      const candidates = [...hits.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, maxCandidatesPerItem)
        .map(([ci]) => ci)
      for (const ci of candidates) {
        const cl = clusters[ci]
        // 时间窗约束：与代表项及簇内最晚/最早跨度均不超过 maxWindowHours
        if (entry.ts && cl.repTs && Math.abs(cl.repTs - entry.ts) > windowMs) continue
        if (entry.ts && cl.maxTs && Math.max(cl.maxTs, entry.ts) - Math.min(cl.minTs || entry.ts, entry.ts) > windowMs) continue
        const sim = weightedDice(entry.tokens, cl.repTokens, idf)
        if (sim >= threshold && sim > bestSim) {
          bestSim = sim
          bestIdx = ci
        }
      }
    }
    if (bestIdx >= 0) {
      const cl = clusters[bestIdx]
      cl.entries.push(entry)
      if (entry.ts) {
        cl.minTs = cl.minTs ? Math.min(cl.minTs, entry.ts) : entry.ts
        cl.maxTs = cl.maxTs ? Math.max(cl.maxTs, entry.ts) : entry.ts
      }
    } else {
      const ci = clusters.length
      clusters.push({
        repTokens: entry.tokens,
        repTs: entry.ts,
        minTs: entry.ts,
        maxTs: entry.ts,
        entries: [entry],
      })
      for (const tok of entry.tokens) {
        if (!inverted.has(tok)) inverted.set(tok, [])
        inverted.get(tok).push(ci)
      }
    }
  }

  return clusters.map((cl) => {
    const rep = cl.entries[0].item
    // 按平台去重计独立平台覆盖（同平台多源/转载不算独立跨平台验证）
    const platforms = [...new Set(cl.entries.map((e) => e.item.platform).filter(Boolean))].sort()
    const ranks = cl.entries.map((e) => itemRank(e.item)).filter((r) => r !== null)
    const ids = cl.entries.map((e) => String(e.item.id ?? '')).filter(Boolean).sort()
    const latestMs = cl.entries.reduce((m, e) => Math.max(m, e.ts || 0), 0)
    const earliestMs = cl.entries.reduce((m, e) => (e.ts > 0 ? (m === 0 ? e.ts : Math.min(m, e.ts)) : m), 0)
    return {
      clusterKey: `cl:${ids[0] ?? 'empty'}`,
      title: rep.title,
      primaryItemId: rep.id,
      platforms,
      platformCount: platforms.length,
      itemCount: cl.entries.length,
      bestRank: ranks.length ? Math.min(...ranks) : null,
      latestAt: latestMs ? new Date(latestMs).toISOString() : null,
      earliestAt: earliestMs ? new Date(earliestMs).toISOString() : null,
      items: cl.entries.map((e) => e.item),
    }
  })
}

function parseExtra(raw) {
  if (!raw) return null
  if (typeof raw === 'object') return raw
  try {
    const v = JSON.parse(raw)
    return v && typeof v === 'object' ? v : null
  } catch { return null }
}

/**
 * 基于同一 item + source + 同口径指标/单位 计算趋势，不跨平台混加原始数，不从覆盖后的 rank 反推曲线。
 * 规则：0 点 -> unknown；1 点 -> new；2 点 -> rising/steady/cooling；3 点以上额外计算 acceleration。
 */
export function computeMomentum(snapshots = [], { metric = null } = {}) {
  // 仅采纳带 sourceId 的有效新口径快照；历史无口径快照标为 unknown。
  const normalized = []
  const seenAt = new Set()
  for (const s of snapshots ?? []) {
    const extra = parseExtra(s.extra_json ?? s.extra)
    const sourceId = extra?.sourceId ?? s.source_id ?? null
    const t = Date.parse(s.captured_at ?? s.capturedAt ?? '')
    if (!Number.isFinite(t)) continue
    const dedupeKey = `${sourceId ?? 'legacy'}@${t}`
    if (seenAt.has(dedupeKey)) continue
    seenAt.add(dedupeKey)
    normalized.push({ t, sourceId, rank: extra?.rank ?? s.rank ?? null, snap: s, extra })
  }
  normalized.sort((a, b) => a.t - b.t)

  const sourced = normalized.filter((x) => Boolean(x.sourceId))
  if (!sourced.length) {
    return { trend: 'unknown', metric: null, unit: null, sourceId: null, seenCount: normalized.length, delta: null, velocityPerHour: null, spanHours: 0, acceleration: null }
  }

  // 选择样本最多（平局取最新）的单一来源序列，避免混源口径。
  const bySource = new Map()
  for (const row of sourced) {
    if (!bySource.has(row.sourceId)) bySource.set(row.sourceId, [])
    bySource.get(row.sourceId).push(row)
  }
  let chosenSource = null
  let series = []
  for (const [sid, rows] of bySource.entries()) {
    if (rows.length > series.length || (rows.length === series.length && rows[rows.length - 1].t > (series[series.length - 1]?.t ?? 0))) {
      chosenSource = sid
      series = rows
    }
  }

  const evaluateKey = (key) => {
    const pts = series
      .map((r) => {
        const raw = key === 'rank' ? r.rank : r.snap[key]
        if (raw === null || raw === undefined || raw === '') return null
        const v = Number(raw)
        return Number.isFinite(v) && v >= 0 ? { t: r.t, v } : null
      })
      .filter(Boolean)
    if (pts.length === 0) return null
    if (pts.length === 1) {
      return { trend: 'new', metric: key, unit: key === 'rank' ? 'rank' : 'count', sourceId: chosenSource, seenCount: pts.length, latestValue: pts[0].v, delta: null, velocityPerHour: null, spanHours: 0, acceleration: null }
    }
    const first = pts[0]
    const last = pts[pts.length - 1]
    const spanHours = Math.max(0, (last.t - first.t) / 3600000)
    // 异常重置剔除：计数类大幅回落超过 50% 不误报暴跌
    if (key !== 'rank' && first.v > 0 && last.v < first.v * 0.5) {
      return { trend: 'unknown', metric: key, unit: 'count', sourceId: chosenSource, seenCount: pts.length, latestValue: last.v, delta: null, velocityPerHour: null, spanHours, acceleration: null, note: 'counter_reset' }
    }
    // 排名上升为 old - new（正数=名次提前）；计数上升为 new - old。
    const delta = key === 'rank' ? (first.v - last.v) : (last.v - first.v)
    const velocityPerHour = spanHours > 0 ? Math.round((delta / spanHours) * 100) / 100 : null
    let acceleration = null
    if (pts.length >= 3) {
      const mid = pts[pts.length - 2]
      const h1 = (mid.t - first.t) / 3600000
      const h2 = (last.t - mid.t) / 3600000
      if (h1 > 0 && h2 > 0) {
        const d1 = key === 'rank' ? (first.v - mid.v) : (mid.v - first.v)
        const d2 = key === 'rank' ? (mid.v - last.v) : (last.v - mid.v)
        const v1 = d1 / h1
        const v2 = d2 / h2
        acceleration = v2 > v1 * 1.1 ? 'accelerating' : (v2 < v1 * 0.9 ? 'decelerating' : 'steady')
      }
    }
    const trend = delta > 0 ? 'rising' : (delta < 0 ? 'cooling' : 'steady')
    return {
      trend, metric: key, unit: key === 'rank' ? 'rank' : 'count', sourceId: chosenSource,
      seenCount: pts.length, latestValue: last.v, delta, velocityPerHour,
      spanHours: Math.round(spanHours * 100) / 100, acceleration,
    }
  }

  // 独立评估计数指标与名次轨迹：优先选择样本 ≥2 且 trend!=='unknown' 的计数序列，防止单点 views 遮蔽真实排名跃升。
  const countKeys = ['views', 'likes', 'comments', 'favorites', 'shares', 'danmaku']
  const countResults = countKeys.map(evaluateKey).filter(Boolean)
  const byMetric = countResults.find((r) => r.seenCount >= 2 && r.trend !== 'unknown')
    ?? countResults.find((r) => r.seenCount >= 2)
    ?? countResults[0]
    ?? null
  const byRank = evaluateKey('rank')

  if (metric) {
    const exact = evaluateKey(metric)
    return exact
      ? { ...exact, byMetric, byRank }
      : { trend: 'unknown', metric, unit: metric === 'rank' ? 'rank' : 'count', sourceId: chosenSource, seenCount: 0, delta: null, velocityPerHour: null, spanHours: 0, acceleration: null, byMetric, byRank }
  }
  const primary = (byMetric && byMetric.seenCount >= 2 && byMetric.trend !== 'unknown' ? byMetric : null)
    ?? (byRank && byRank.seenCount >= 2 && byRank.trend !== 'unknown' ? byRank : null)
    ?? byMetric
    ?? byRank
    ?? { trend: 'unknown', metric: null, unit: null, sourceId: chosenSource, seenCount: series.length, delta: null, velocityPerHour: null, spanHours: 0, acceleration: null }
  return { ...primary, byMetric, byRank }
}

function isPureAsciiWord(term) {
  return /^[a-z0-9]+$/.test(term)
}

function containsTerm(haystack, term) {
  if (!term) return false
  if (!isPureAsciiWord(term)) return haystack.includes(term)
  // ASCII 词做词边界扫描，避免 "ai" 误命中 "paid" / "email"
  let idx = 0
  while ((idx = haystack.indexOf(term, idx)) !== -1) {
    const before = idx === 0 ? ' ' : haystack[idx - 1]
    const after = idx + term.length >= haystack.length ? ' ' : haystack[idx + term.length]
    const isWordChar = (ch) => /[a-z0-9]/.test(ch)
    if (!isWordChar(before) && !isWordChar(after)) return true
    idx += 1
  }
  return false
}

/**
 * 字面量词组规则扫描器（借鉴 TrendRadar 普通词/+必须词/!排除词，本项目扩展 - 别名与引号短语）：
 * 规则：无排除命中 AND 全部必须词命中 AND (普通词为空 OR 至少一个普通词命中)；必须至少含一个正向词。
 */
export function parseSubscriptionRule(rawRule) {
  const text = String(rawRule ?? '').trim()
  if (!text || text.length > MAX_RULE_LEN) {
    throw new TopicBarError('INVALID_INPUT', `subscription rule must be 1..${MAX_RULE_LEN} characters`)
  }
  const any = []
  const must = []
  const exclude = []
  let i = 0
  while (i < text.length) {
    while (i < text.length && /\s/.test(text[i])) i++
    if (i >= text.length) break
    let mode = 'any'
    if (text[i] === '+') { mode = 'must'; i++ }
    else if (text[i] === '!' || text[i] === '-') { mode = 'exclude'; i++ }
    let term = ''
    if (text[i] === '"') {
      i++
      const start = i
      while (i < text.length && text[i] !== '"') i++
      if (i >= text.length) throw new TopicBarError('INVALID_INPUT', 'unclosed quote in subscription rule')
      term = text.slice(start, i)
      i++
      if (!term.trim()) throw new TopicBarError('INVALID_INPUT', 'empty quoted term in subscription rule')
    } else {
      const start = i
      while (i < text.length && !/\s/.test(text[i])) i++
      term = text.slice(start, i)
      if (!term) throw new TopicBarError('INVALID_INPUT', 'isolated prefix in subscription rule')
    }
    const norm = normText(term)
    if (!norm) throw new TopicBarError('INVALID_INPUT', 'empty term in subscription rule')
    if (mode === 'must') must.push(norm)
    else if (mode === 'exclude') exclude.push(norm)
    else any.push(norm)
  }
  const dedupe = (arr) => [...new Set(arr)]
  const parsed = { any: dedupe(any), must: dedupe(must), exclude: dedupe(exclude) }
  const totalTerms = parsed.any.length + parsed.must.length + parsed.exclude.length
  if (totalTerms > MAX_TERMS) throw new TopicBarError('INVALID_INPUT', `subscription rule allows at most ${MAX_TERMS} terms`)
  if (parsed.any.length === 0 && parsed.must.length === 0) {
    throw new TopicBarError('INVALID_INPUT', 'subscription rule requires at least one positive term')
  }
  for (const t of [...parsed.must, ...parsed.any]) {
    if (parsed.exclude.includes(t)) throw new TopicBarError('INVALID_INPUT', `conflicting term in rule: ${t}`)
  }
  return parsed
}

export function matchSubscription(item, subscription) {
  if (!item || !subscription || subscription.enabled === false || subscription.enabled === 0) return null
  if (item.deleted_at) return null
  let platforms = subscription.platforms ?? null
  if (!platforms && subscription.platforms_json) {
    try { platforms = JSON.parse(subscription.platforms_json) } catch { platforms = null }
  }
  if (Array.isArray(platforms) && platforms.length > 0) {
    const allowed = new Set(platforms.map((p) => normalizePlatform(String(p))))
    if (!allowed.has(normalizePlatform(String(item.platform ?? '')))) return null
  }
  const parsed = typeof subscription.rule === 'object' && subscription.rule !== null
    ? subscription.rule
    : parseSubscriptionRule(subscription.rule)
  const hay = normText([item.title, item.summary, item.body_md, item.author_name].filter(Boolean).join(' '))
  if (!hay) return null
  for (const ex of parsed.exclude) {
    if (containsTerm(hay, ex)) return null
  }
  const matched = []
  for (const m of parsed.must) {
    if (!containsTerm(hay, m)) return null
    matched.push(m)
  }
  if (parsed.any.length > 0) {
    const anyHits = parsed.any.filter((a) => containsTerm(hay, a))
    if (!anyHits.length) return null
    matched.push(...anyHits)
  }
  return { matchedTerms: [...new Set(matched)] }
}
