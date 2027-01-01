// 选题思考上下文（topics.context）领域纯函数：词频、重叠/关系判定、空白领域、覆盖度诊断、完整信封渲染预算。
// 零 I/O、零 Node 内建；重叠统一复用 candidates.js 的 overlapScore（Dice，空集 0）。
import { normalizePlatform } from './platform.js'
import { tokenizeTitle } from './signals.js'
import { overlapScore } from './candidates.js'
import { interactionsOf } from './scoring.js'

const DEFAULT_LIMIT = 30
const MAX_LIMIT = 100
const DUPLICATE_THRESHOLD = 0.6
const EXTENSION_THRESHOLD = 0.2
const HISTORY_TERM_DAYS = 90
const OWN_ARTICLE_TERM_DAYS = 180
const GAP_TOPIC_WINDOW_MS = 30 * 86400000
const DEFAULT_OVERLAP_BUDGET = 100
const DEFAULT_PER_ITEM_MATCH_LIMIT = 5
const COMPACT_PER_ITEM_MATCH_LIMIT = 2
const DEFAULT_RENDER_BUDGET_CHARS = 7600

function asArray(value) {
  return Array.isArray(value) ? value : []
}

function toMs(value) {
  if (value instanceof Date) return value.getTime()
  if (typeof value === 'number' && Number.isFinite(value)) return value
  const parsed = Date.parse(value ?? '')
  return Number.isFinite(parsed) ? parsed : NaN
}

function round4(n) {
  return Math.round(n * 10000) / 10000
}

function clampInt(value, def, min, max) {
  if (value === null || value === undefined || value === '') return def
  const n = Number(value)
  if (!Number.isFinite(n)) return def
  return Math.max(min, Math.min(max, Math.trunc(n)))
}

function nonNegativeInt(value, def = 0) {
  if (value === null || value === undefined || value === '') return def
  const n = Number(value)
  if (!Number.isFinite(n) || n < 0) return def
  return Math.trunc(n)
}

function finiteNumberOrNull(value) {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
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

function uniqueStrings(list) {
  const out = []
  const seen = new Set()
  for (const raw of asArray(list)) {
    const s = String(raw ?? '').trim()
    if (!s || seen.has(s)) continue
    seen.add(s)
    out.push(s)
  }
  return out
}

function normalizePlatformList(value) {
  const list = Array.isArray(value) ? value : parseJsonValue(value)
  const out = []
  const seen = new Set()
  for (const raw of asArray(list)) {
    const p = normalizePlatform(raw)
    if (!p || seen.has(p)) continue
    seen.add(p)
    out.push(p)
  }
  return out
}

function toList(value) {
  if (value instanceof Set) return [...value].map(String)
  if (Array.isArray(value)) return value.map(String)
  return []
}

function sliceCodePoints(text, maxChars) {
  const chars = Array.from(String(text ?? ''))
  if (chars.length <= maxChars) return { text: chars.join(''), truncated: false }
  return { text: chars.slice(0, Math.max(1, maxChars)).join(''), truncated: true }
}

function buildHotEvidence(cand) {
  const ev = cand?.evidence ?? {}
  const itemId = typeof (ev.itemId ?? ev.item_id) === 'string' ? (ev.itemId ?? ev.item_id).trim() : ''
  const materialId = typeof (ev.materialId ?? ev.material_id) === 'string' ? (ev.materialId ?? ev.material_id).trim() : ''
  const accountId = typeof (ev.accountId ?? ev.account_id) === 'string' ? (ev.accountId ?? ev.account_id).trim() : ''
  const workItemId = typeof (ev.workItemId ?? ev.work_item_id) === 'string' ? (ev.workItemId ?? ev.work_item_id).trim() : ''
  const workRelation = typeof (ev.workRelation ?? ev.work_relation) === 'string' ? (ev.workRelation ?? ev.work_relation).trim() : ''

  const hasItem = Boolean(itemId)
  const hasMat = Boolean(materialId)
  const hasWork = Boolean(accountId && workItemId && workRelation)
  const partialWork = Boolean((accountId || workItemId || workRelation) && !hasWork)
  if (partialWork || (Number(hasItem) + Number(hasMat) + Number(hasWork) !== 1)) {
    return { quotable: false, evidence: null, unquotableReason: 'missing_ref' }
  }

  const rawQuote = [ev.quote, cand?.summary, cand?.title]
    .map((v) => (typeof v === 'string' ? v.trim() : ''))
    .find((v) => v.length > 0) ?? ''
  if (!rawQuote) {
    return { quotable: false, evidence: null, unquotableReason: 'missing_quote' }
  }
  const quote = sliceCodePoints(rawQuote, 2000).text
  return {
    quotable: true,
    evidence: {
      itemId: hasItem ? itemId : null,
      materialId: hasMat ? materialId : null,
      accountId: hasWork ? accountId : null,
      workItemId: hasWork ? workItemId : null,
      workRelation: hasWork ? workRelation : null,
      quote,
    },
  }
}

/**
 * 词频统计：每篇文本（标题+关键词）用 tokenizeTitle 切词并去重后计 1 次，返回 [{term, count}]。
 */
export function computeTermFreq(input, limitOrOptions = 20) {
  const limit = (limitOrOptions && typeof limitOrOptions === 'object')
    ? (limitOrOptions.limit ?? 20)
    : limitOrOptions
  const counts = new Map()
  for (const entry of asArray(input)) {
    let text = ''
    if (typeof entry === 'string') {
      text = entry
    } else if (entry && typeof entry === 'object') {
      const keywords = uniqueStrings(entry.keywords ?? parseJsonValue(entry.keywords_json))
      text = [entry.title ?? '', ...keywords].join(' ')
    }
    const tokens = new Set(tokenizeTitle(text))
    for (const tok of tokens) counts.set(tok, (counts.get(tok) ?? 0) + 1)
  }
  const max = Math.max(1, Math.trunc(Number(limit) || 20))
  return [...counts.entries()]
    .map(([term, count]) => ({ term, count }))
    .sort((a, b) => (b.count - a.count) || compareStrings(a.term, b.term))
    .slice(0, max)
}

function normHistory(row) {
  const r = row ?? {}
  const scoreTotalRaw = r.scoreTotal ?? r.score_total ?? r.score?.total ?? 0
  const scoreTotal = Number.isFinite(Number(scoreTotalRaw)) ? Math.round(Number(scoreTotalRaw) * 10) / 10 : 0
  return {
    topicId: String(r.topicId ?? r.topic_id ?? r.id ?? ''),
    title: String(r.title ?? ''),
    angle: r.angle ?? '',
    audience: r.audience ?? '',
    platform: normalizePlatform(r.platform) ?? r.platform ?? null,
    status: String(r.status ?? 'idea'),
    domainIds: uniqueStrings(r.domainIds ?? r.domain_ids ?? parseJsonValue(r.domain_ids_json) ?? []),
    keywords: uniqueStrings(r.keywords ?? parseJsonValue(r.keywords_json) ?? []),
    scoreTotal,
    evidenceCount: Math.max(0, Number(r.evidenceCount ?? r.evidence_count ?? 0) || 0),
    createdAt: r.createdAt ?? r.created_at ?? null,
    usedAt: r.usedAt ?? r.used_at ?? null,
  }
}

function normOwnWork(row) {
  const r = row ?? {}
  const statsRaw = r.stats ?? parseJsonValue(r.stats_json)
  const stats = statsRaw && typeof statsRaw === 'object' && !Array.isArray(statsRaw) ? statsRaw : {}
  const interactionsRaw = r.interactions ?? interactionsOf(stats)
  return {
    itemId: String(r.itemId ?? r.item_id ?? r.id ?? ''),
    accountId: String(r.accountId ?? r.account_id ?? ''),
    title: String(r.title ?? ''),
    platform: normalizePlatform(r.platform) ?? r.platform ?? null,
    publishedAt: r.publishedAt ?? r.published_at ?? null,
    sortAt: r.sortAt ?? r.sort_at ?? r.publishedAt ?? r.published_at ?? null,
    interactions: Number.isFinite(Number(interactionsRaw)) ? Number(interactionsRaw) : 0,
    url: r.url ?? null,
  }
}

function normOwnMaterial(row) {
  const r = row ?? {}
  return {
    materialId: String(r.materialId ?? r.material_id ?? r.id ?? ''),
    title: String(r.title ?? ''),
    platform: normalizePlatform(r.platform) ?? r.platform ?? null,
    publishedAt: r.publishedAt ?? r.published_at ?? null,
    sortAt: r.sortAt ?? r.sort_at ?? r.publishedAt ?? r.published_at ?? null,
    sourceUrl: r.sourceUrl ?? r.source_url ?? r.url ?? null,
    ...(r.tags !== undefined ? { tags: uniqueStrings(r.tags) } : {}),
    ...(r.excerpt !== undefined ? { excerpt: r.excerpt } : {}),
    ...(r.excerptSource !== undefined ? { excerptSource: r.excerptSource } : {}),
  }
}

function normOwnAccount(row) {
  const r = row ?? {}
  return {
    accountId: String(r.accountId ?? r.account_id ?? r.id ?? ''),
    platform: normalizePlatform(r.platform) ?? r.platform ?? null,
    name: r.name ?? r.displayName ?? r.display_name ?? null,
  }
}

function compareOwnArticles(a, b) {
  const am = toMs(a.sortAt ?? a.publishedAt)
  const bm = toMs(b.sortAt ?? b.publishedAt)
  const av = Number.isFinite(am) ? am : -Infinity
  const bv = Number.isFinite(bm) ? bm : -Infinity
  if (av !== bv) return bv - av
  const idCmp = compareStrings(a.id, b.id)
  if (idCmp) return idCmp
  return compareStrings(a.source, b.source)
}

function envelopeLen(data) {
  return JSON.stringify({ ok: true, data }).length
}

function compactCandidateItem(item, quoteLimit = null) {
  const out = {
    candidateKey: item.candidateKey,
    title: quoteLimit !== null ? sliceCodePoints(item.title, Math.max(20, Math.min(80, quoteLimit))).text : item.title,
    scoreTotal: item.scoreTotal,
    quotable: item.quotable,
    evidence: item.evidence,
    ...(item.quotable ? {} : { unquotableReason: item.unquotableReason }),
  }
  if (item.evidence && quoteLimit !== null && typeof item.evidence.quote === 'string') {
    const sliced = sliceCodePoints(item.evidence.quote, quoteLimit)
    out.evidence = { ...item.evidence, quote: sliced.text }
    if (sliced.truncated) out.quoteTruncated = true
  }
  return out
}

function compactOverlapItem(ov, hitLimit = 2) {
  if (!ov) return null
  const out = {
    candidateKey: ov.candidateKey,
    relation: ov.relation,
  }
  if (Array.isArray(ov.matchedHistory) && ov.matchedHistory.length && hitLimit > 0) {
    out.matchedHistory = ov.matchedHistory.slice(0, hitLimit)
    if (ov.matchedHistoryTotal !== undefined) out.matchedHistoryTotal = ov.matchedHistoryTotal
  }
  if (Array.isArray(ov.matchedOwnArticles) && ov.matchedOwnArticles.length && hitLimit > 0) {
    out.matchedOwnArticles = ov.matchedOwnArticles.slice(0, hitLimit)
    if (ov.matchedOwnArticlesTotal !== undefined) out.matchedOwnArticlesTotal = ov.matchedOwnArticlesTotal
  }
  if (ov.truncated || (ov.matchedHistory?.length ?? 0) > hitLimit || (ov.matchedOwnArticles?.length ?? 0) > hitLimit) {
    out.truncated = true
  }
  return out
}

function minimalOverlapItem(ov) {
  if (!ov) return null
  const histTotal = ov.matchedHistoryTotal ?? (Array.isArray(ov.matchedHistory) ? ov.matchedHistory.length : 0)
  const ownTotal = ov.matchedOwnArticlesTotal ?? (Array.isArray(ov.matchedOwnArticles) ? ov.matchedOwnArticles.length : 0)
  const out = { candidateKey: ov.candidateKey, relation: ov.relation }
  if (histTotal > 0) out.matchedHistoryTotal = histTotal
  if (ownTotal > 0) out.matchedOwnArticlesTotal = ownTotal
  if (histTotal > 0 || ownTotal > 0 || ov.truncated) out.truncated = true
  return out
}

function applyEnvelopeBudget(payload, {
  compact = false,
  candidateOffset = 0,
  candidateTotalCount = 0,
  budgetChars = DEFAULT_RENDER_BUDGET_CHARS,
}) {
  const markBudgetTrunc = () => {
    if (!payload.coverage) return
    if (!Array.isArray(payload.coverage.truncatedSections)) payload.coverage.truncatedSections = []
    if (!payload.coverage.truncatedSections.includes('renderBudget')) {
      payload.coverage.truncatedSections.push('renderBudget')
    }
  }
  const addDegraded = (section) => {
    if (!payload.coverage) return
    if (!Array.isArray(payload.coverage.degradedSections)) payload.coverage.degradedSections = []
    if (!payload.coverage.degradedSections.includes(section)) {
      payload.coverage.degradedSections.push(section)
    }
  }
  const setPageLimits = (offset, kept, total, forceEmpty = false) => {
    payload.limits.candidateOffset = offset
    if (forceEmpty || !total) {
      payload.limits.nextCandidateOffset = null
      return
    }
    const consumed = kept > 0 ? kept : (offset < total ? 1 : 0)
    payload.limits.nextCandidateOffset = (offset + consumed < total) ? offset + consumed : null
  }
  const stripOwnExcerpts = () => {
    if (!Array.isArray(payload.ownArticles?.fromMaterials?.recent)) return
    payload.ownArticles.fromMaterials.recent = payload.ownArticles.fromMaterials.recent.map((m) => {
      const { excerpt: _e, excerptSource: _s, ...rest } = m
      return rest
    })
  }
  const enforceFinalHardCap = () => {
    if (envelopeLen(payload) <= budgetChars) return
    if (payload.coverage && payload.coverage.windowHitCounts) {
      payload.coverage.windowHitCountsCount = Object.keys(payload.coverage.windowHitCounts).length
      payload.coverage.windowHitCounts = null
      addDegraded('coverage.windowHitCounts')
    }
    if (envelopeLen(payload) <= budgetChars) return
    if (payload.coverage) {
      if (payload.coverage.emptyDomains?.length) {
        payload.coverage.emptyDomainsCount = payload.coverage.emptyDomains.length
        payload.coverage.emptyDomains = []
        addDegraded('coverage.emptyDomains')
      }
      if (payload.coverage.unavailableSections?.length) {
        payload.coverage.unavailableSectionsCount = payload.coverage.unavailableSections.length
        payload.coverage.unavailableSections = []
        addDegraded('coverage.unavailableSections')
      }
      if (payload.coverage.truncatedSections?.length > 1) {
        payload.coverage.truncatedSectionsCount = payload.coverage.truncatedSections.length
        payload.coverage.truncatedSections = ['renderBudget']
      }
      if (payload.coverage.sourceHealth) {
        payload.coverage.sourceHealth = null
        addDegraded('coverage.sourceHealth')
      }
    }
    if (envelopeLen(payload) > budgetChars && payload.profile) {
      payload.profile = { domainCount: payload.profile.domainCount ?? 0, ruleCount: payload.profile.ruleCount ?? 0 }
      addDegraded('profile')
    }
    if (envelopeLen(payload) > budgetChars && Array.isArray(payload.gaps) && payload.gaps.length) {
      payload.coverage.gapsCount = payload.gaps.length
      payload.gaps = []
      addDegraded('gaps')
    }
    if (envelopeLen(payload) > budgetChars && payload.coverage) {
      payload.coverage = {
        upstreamTruncated: Boolean(payload.coverage.upstreamTruncated),
        truncatedSections: ['renderBudget'],
        degradedSections: payload.coverage.degradedSections ?? ['renderBudget'],
      }
    }
  }

  const origHotItems = asArray(payload.hot?.items)
  const origOverlaps = asArray(payload.overlaps)
  const ovByKey = new Map(origOverlaps.map((o) => [o.candidateKey, o]))

  // 显式 compact 模式先去掉冗余理由与摘录
  if (compact) {
    payload.hot.items = origHotItems.map((it) => ({
      ...it,
      reasons: [],
    }))
    payload.overlaps = origOverlaps.map((o) => compactOverlapItem(o, COMPACT_PER_ITEM_MATCH_LIMIT))
    payload.overlapMeta.perItemMatchLimit = COMPACT_PER_ITEM_MATCH_LIMIT
    stripOwnExcerpts()
  }

  // 先补齐显式游标（空池/末页统一返回 null），再按完整信封长度判定是否超预算
  setPageLimits(candidateOffset, payload.hot.items.length, candidateTotalCount, !origHotItems.length)
  if (envelopeLen(payload) <= budgetChars) {
    return payload
  }

  // 超预算：逐级降级非候选区 + 保留候选引用
  markBudgetTrunc()
  payload.limits.truncated = true

  // Step 1: 剥离历史选题的 angle / audience 与候选的 reasons
  payload.hot.items = payload.hot.items.map((it) => {
    const { reasons: _r, url: _u, domainIds: _d, ...rest } = it
    return rest
  })
  if (Array.isArray(payload.history?.items) && payload.history.items.length) {
    payload.history.items = payload.history.items.map((h) => ({
      topicId: h.topicId,
      title: h.title,
      status: h.status,
      platform: h.platform,
      scoreTotal: h.scoreTotal,
      evidenceCount: h.evidenceCount,
    }))
    addDegraded('history.fields')
  }
  payload.overlaps = payload.hot.items.map((it) => compactOverlapItem(ovByKey.get(it.candidateKey), 1)).filter(Boolean)
  payload.overlapMeta.perItemMatchLimit = 1
  setPageLimits(candidateOffset, payload.hot.items.length, candidateTotalCount, !origHotItems.length)
  if (envelopeLen(payload) <= budgetChars) {
    return payload
  }

  // Step 2: 收缩所有非候选列表（history / ownArticles / accounts / gaps / coverage 明细）至计数
  if (payload.history) {
    payload.history.items = []
    payload.history.terms = []
    payload.history.truncated = payload.history.total > 0
    addDegraded('history')
  }
  if (payload.ownArticles) {
    payload.ownArticles.fromAccounts = { count: payload.ownArticles.fromAccounts?.count ?? 0, accounts: [] }
    payload.ownArticles.fromMaterials = { count: payload.ownArticles.fromMaterials?.count ?? 0, recent: [] }
    payload.ownArticles.terms = []
    payload.ownArticles.truncated = payload.ownArticles.total > 0
    addDegraded('ownArticles')
  }
  if (Array.isArray(payload.gaps) && payload.gaps.length) {
    payload.coverage.gapsCount = payload.gaps.length
    payload.gaps = []
    addDegraded('gaps')
  }
  if (payload.coverage) {
    if (payload.coverage.windowHitCounts && typeof payload.coverage.windowHitCounts === 'object') {
      payload.coverage.windowHitCountsCount = Object.keys(payload.coverage.windowHitCounts).length
      payload.coverage.windowHitCounts = null
      addDegraded('coverage.windowHitCounts')
    }
    if (Array.isArray(payload.coverage.emptyDomains) && payload.coverage.emptyDomains.length) {
      payload.coverage.emptyDomainsCount = payload.coverage.emptyDomains.length
      payload.coverage.emptyDomains = []
      addDegraded('coverage.emptyDomains')
    }
    if (Array.isArray(payload.coverage.truncatedSections) && payload.coverage.truncatedSections.length > 5) {
      payload.coverage.truncatedSectionsCount = payload.coverage.truncatedSections.length
      payload.coverage.truncatedSections = ['renderBudget']
    }
    if (Array.isArray(payload.coverage.unavailableSections) && payload.coverage.unavailableSections.length > 5) {
      payload.coverage.unavailableSectionsCount = payload.coverage.unavailableSections.length
      payload.coverage.unavailableSections = payload.coverage.unavailableSections.slice(0, 3)
    }
  }

  // Step 3: 无候选 → 有界空页 + nextCandidateOffset: null（终验长度）
  if (!origHotItems.length) {
    payload.hot.items = []
    payload.overlaps = []
    payload.overlapMeta.evaluatedCandidates = 0
    payload.overlapMeta.totalReturnedCandidates = 0
    setPageLimits(candidateOffset, 0, candidateTotalCount, true)
    enforceFinalHardCap()
    return payload
  }

  // Step 4: 按最终信封长度整条装入候选（先尝试保留 120 码点真实前缀摘录）
  const packWithQuoteLimit = (quoteLimit) => {
    const keptItems = []
    const keptOverlaps = []
    for (const rawItem of origHotItems) {
      const ci = compactCandidateItem(rawItem, quoteLimit)
      const minOv = minimalOverlapItem(ovByKey.get(rawItem.candidateKey))
      payload.hot.items = [...keptItems, ci]
      payload.overlaps = minOv ? [...keptOverlaps, minOv] : keptOverlaps
      payload.overlapMeta.evaluatedCandidates = payload.overlaps.filter((x) => x.relation !== 'unevaluated').length
      payload.overlapMeta.totalReturnedCandidates = payload.hot.items.length
      setPageLimits(candidateOffset, payload.hot.items.length, candidateTotalCount)
      if (envelopeLen(payload) <= budgetChars) {
        keptItems.push(ci)
        if (minOv) keptOverlaps.push(minOv)
      } else {
        break
      }
    }
    payload.hot.items = keptItems
    payload.overlaps = keptOverlaps
    return keptItems.length
  }

  let keptCount = packWithQuoteLimit(120)
  if (keptCount === 0) keptCount = packWithQuoteLimit(60)
  if (keptCount === 0) keptCount = packWithQuoteLimit(24)

  // Step 5: 极端兜底（即便 24 码点前缀 quote 仍超预算）→ 仅留最小标识并标 render_overflow（禁止落卡）
  if (keptCount === 0) {
    const first = origHotItems[0]
    const minOv = minimalOverlapItem(ovByKey.get(first.candidateKey))
    payload.hot.items = [{
      candidateKey: first.candidateKey,
      scoreTotal: first.scoreTotal,
      quotable: false,
      evidence: null,
      unquotableReason: 'render_overflow',
    }]
    payload.overlaps = minOv ? [minOv] : []
  }

  payload.hot.truncated = candidateTotalCount > payload.hot.items.length
  payload.overlapMeta.evaluatedCandidates = payload.overlaps.filter((x) => x.relation !== 'unevaluated').length
  payload.overlapMeta.totalReturnedCandidates = payload.hot.items.length
  payload.overlapMeta.truncated = payload.overlapMeta.truncated || payload.hot.truncated
  setPageLimits(candidateOffset, keptCount, candidateTotalCount)
  enforceFinalHardCap()
  return payload
}

/**
 * 构造选题思考上下文 DTO（v1.2）。确定性、只读、无模型调用。
 * 返回 {profile, hot, history, ownArticles, overlaps, overlapMeta, gaps, coverage, limits}。
 */
export function buildIdeationContext({
  now = Date.now(),
  windowHours = 72,
  candidateLimit = DEFAULT_LIMIT,
  candidateOffset = 0,
  historyLimit = DEFAULT_LIMIT,
  ownArticleLimit = DEFAULT_LIMIT,
  compact = false,
  overlapCandidateBudget = DEFAULT_OVERLAP_BUDGET,
  renderBudgetChars = DEFAULT_RENDER_BUDGET_CHARS,
  domainId = null,
  profile = null,
  domainCount = null,
  ruleCount = null,
  candidates = [],
  candidateTotal = null,
  history = [],
  historyTerms = null,
  ownArticleTerms = null,
  ownArticles = null,
  ownAccountWorks = [],
  ownAccounts = [],
  ownMaterials = [],
  domains = [],
  domainHotCounts = null,
  gaps = null,
  overlaps: overlapsOverride = null,
  used = null,
  coverage: coverageInput = null,
} = {}) {
  const nowMs = Number.isFinite(toMs(now)) ? toMs(now) : Date.now()
  const safeWindow = clampInt(windowHours, 72, 1, 720)
  const safeCandidateLimit = clampInt(candidateLimit, DEFAULT_LIMIT, 1, MAX_LIMIT)
  const safeCandidateOffset = nonNegativeInt(candidateOffset, 0)
  const safeHistoryLimit = clampInt(historyLimit, DEFAULT_LIMIT, 1, MAX_LIMIT)
  const safeOwnArticleLimit = clampInt(ownArticleLimit, DEFAULT_LIMIT, 1, MAX_LIMIT)
  const perItemLimit = compact ? COMPACT_PER_ITEM_MATCH_LIMIT : DEFAULT_PER_ITEM_MATCH_LIMIT

  // ---------- 候选 ----------
  const candidateList = Array.isArray(candidates)
    ? candidates
    : asArray(candidates?.candidates)
  const candidateTotalCount = finiteNumberOrNull(candidateTotal)
    ?? finiteNumberOrNull(candidates?.total)
    ?? candidateList.length
  const hotSliceRaw = candidateList.slice(safeCandidateOffset, safeCandidateOffset + safeCandidateLimit)

  // ---------- 历史选题 ----------
  const historyRows = asArray(history).map(normHistory).filter((h) => h.topicId)
  const historySorted = [...historyRows].sort((a, b) => {
    const am = toMs(a.createdAt)
    const bm = toMs(b.createdAt)
    const av = Number.isFinite(am) ? am : -Infinity
    const bv = Number.isFinite(bm) ? bm : -Infinity
    if (av !== bv) return bv - av
    return compareStrings(a.topicId, b.topicId)
  })
  const historySlice = historySorted.slice(0, safeHistoryLimit)
  const historyTokensById = new Map(historyRows.map((h) => [
    h.topicId,
    tokenizeTitle([h.title, ...h.keywords].join(' ')),
  ]))

  // ---------- 我的历史文章 ----------
  const ownArticlesDto = (ownArticles && typeof ownArticles === 'object' && !Array.isArray(ownArticles)
    && (ownArticles.fromAccounts !== undefined || ownArticles.fromMaterials !== undefined))
    ? ownArticles
    : null
  let accountMeta = new Map()
  let workRows = []
  let ownMaterialRows = []
  let dtoWorkCount = null
  let dtoMaterialCount = null
  const dtoAccountCounts = new Map()
  if (ownArticlesDto) {
    const dtoAccounts = asArray(ownArticlesDto.fromAccounts?.accounts)
    for (const acc of dtoAccounts) {
      const accountId = String(acc?.accountId ?? acc?.account_id ?? acc?.id ?? '')
      const accPlatform = normalizePlatform(acc?.platform) ?? acc?.platform ?? null
      if (accountId) {
        accountMeta.set(accountId, { accountId, platform: accPlatform, name: acc?.name ?? null })
        dtoAccountCounts.set(accountId, finiteNumberOrNull(acc?.count) ?? asArray(acc?.recent).length)
      }
      for (const row of asArray(acc?.recent)) {
        workRows.push(normOwnWork({
          ...row,
          accountId: row?.accountId ?? row?.account_id ?? accountId,
          platform: row?.platform ?? accPlatform,
        }))
      }
    }
    for (const row of asArray(ownArticlesDto.fromMaterials?.recent)) {
      ownMaterialRows.push(normOwnMaterial(row))
    }
    workRows = workRows.filter((w) => w.itemId)
    ownMaterialRows = ownMaterialRows.filter((m) => m.materialId)
    dtoWorkCount = finiteNumberOrNull(ownArticlesDto.fromAccounts?.count)
    dtoMaterialCount = finiteNumberOrNull(ownArticlesDto.fromMaterials?.count)
  } else {
    accountMeta = new Map(asArray(ownAccounts).map(normOwnAccount).filter((a) => a.accountId).map((a) => [a.accountId, a]))
    workRows = asArray(ownAccountWorks).map(normOwnWork).filter((w) => w.itemId)
    ownMaterialRows = asArray(ownMaterials).map(normOwnMaterial).filter((m) => m.materialId)
  }

  const mergedOwn = [
    ...workRows.map((w) => ({
      source: 'account_work',
      id: w.itemId,
      accountId: w.accountId,
      title: w.title,
      platform: w.platform ?? accountMeta.get(w.accountId)?.platform ?? null,
      publishedAt: w.publishedAt,
      sortAt: w.sortAt ?? w.publishedAt,
      url: w.url,
      interactions: w.interactions,
    })),
    ...ownMaterialRows.map((m) => ({
      source: 'own_article',
      id: m.materialId,
      title: m.title,
      platform: m.platform,
      publishedAt: m.publishedAt,
      sortAt: m.sortAt ?? m.publishedAt,
      url: m.sourceUrl,
      materialId: m.materialId,
      ...(m.tags !== undefined ? { tags: m.tags } : {}),
      ...(m.excerpt !== undefined ? { excerpt: m.excerpt } : {}),
      ...(m.excerptSource !== undefined ? { excerptSource: m.excerptSource } : {}),
    })),
  ].sort(compareOwnArticles)
  const mergedOwnSlice = mergedOwn.slice(0, safeOwnArticleLimit)

  const worksByAccount = new Map()
  for (const w of workRows) {
    const key = w.accountId || `__unknown__:${w.platform ?? ''}`
    if (!worksByAccount.has(key)) worksByAccount.set(key, [])
    worksByAccount.get(key).push(w)
  }
  if (ownArticlesDto) {
    for (const [accountId] of dtoAccountCounts.entries()) {
      if (!worksByAccount.has(accountId)) worksByAccount.set(accountId, [])
    }
  }
  const accountsOut = [...worksByAccount.entries()]
    .map(([accountId, list]) => {
      const recent = mergedOwnSlice
        .filter((x) => x.source === 'account_work' && (x.accountId || `__unknown__:${x.platform ?? ''}`) === accountId)
        .map((x) => ({
          itemId: x.id,
          title: x.title,
          publishedAt: x.publishedAt ?? null,
          interactions: x.interactions ?? 0,
          url: x.url ?? null,
        }))
      const meta = accountMeta.get(accountId)
      const dtoCount = dtoAccountCounts.has(accountId) ? dtoAccountCounts.get(accountId) : null
      return {
        accountId: accountId.startsWith('__unknown__:') ? '' : accountId,
        platform: meta?.platform ?? list[0]?.platform ?? null,
        count: dtoCount !== null ? dtoCount : list.length,
        recent,
      }
    })
    .sort((a, b) => (b.count - a.count) || compareStrings(a.accountId, b.accountId))

  const materialsRecent = mergedOwnSlice
    .filter((x) => x.source === 'own_article')
    .map((x) => ({
      materialId: x.materialId,
      title: x.title,
      platform: x.platform ?? null,
      publishedAt: x.publishedAt ?? null,
      sourceUrl: x.url ?? null,
      ...(x.tags !== undefined ? { tags: x.tags } : {}),
      ...(x.excerpt !== undefined ? { excerpt: x.excerpt } : {}),
      ...(x.excerptSource !== undefined ? { excerptSource: x.excerptSource } : {}),
    }))

  const workCount = dtoWorkCount !== null ? dtoWorkCount : workRows.length
  const materialCount = dtoMaterialCount !== null ? dtoMaterialCount : ownMaterialRows.length
  const ownTotal = finiteNumberOrNull(ownArticlesDto?.total) ?? workCount + materialCount
  const ownTermsInput = mergedOwn.filter((x) => {
    const t = toMs(x.publishedAt ?? x.sortAt)
    return !Number.isFinite(t) || t >= nowMs - OWN_ARTICLE_TERM_DAYS * 86400000
  })

  const ownArticlesOut = {
    fromAccounts: { count: workCount, accounts: accountsOut },
    fromMaterials: { count: materialCount, recent: materialsRecent },
    total: ownTotal,
    truncated: ownTotal > mergedOwnSlice.length,
    terms: Array.isArray(ownArticleTerms)
      ? ownArticleTerms
      : computeTermFreq(ownTermsInput.map((x) => ({ title: x.title })), 20),
    hasOwnArticles: typeof ownArticlesDto?.hasOwnArticles === 'boolean' ? ownArticlesDto.hasOwnArticles : ownTotal > 0,
  }

  const historyOut = {
    items: historySlice.map((h) => ({
      topicId: h.topicId,
      title: h.title,
      angle: h.angle,
      audience: h.audience,
      platform: h.platform,
      status: h.status,
      domainIds: h.domainIds,
      keywords: h.keywords,
      scoreTotal: h.scoreTotal,
      evidenceCount: h.evidenceCount,
      createdAt: h.createdAt,
      usedAt: h.usedAt,
    })),
    total: historyRows.length,
    truncated: historyRows.length > historySlice.length,
    terms: Array.isArray(historyTerms)
      ? historyTerms
      : computeTermFreq(
        historyRows
          .filter((h) => {
            const t = toMs(h.createdAt)
            return !Number.isFinite(t) || t >= nowMs - HISTORY_TERM_DAYS * 86400000
          })
          .map((h) => ({ title: h.title, keywords: h.keywords })),
        20,
      ),
  }

  // ---------- 已用证据集合 ----------
  const usedItemIds = new Set([...toList(used?.itemIds), ...toList(used?.workItemIds)])
  const usedMaterialIds = new Set(toList(used?.materialIds))
  const usedByTopic = asArray(used?.byTopic).map((row) => ({
    topicId: String(row?.topicId ?? row?.topic_id ?? ''),
    itemIds: new Set([...toList(row?.itemIds), ...toList(row?.workItemIds)]),
    materialIds: new Set(toList(row?.materialIds)),
  })).filter((row) => row.topicId)

  function evidenceUsageOf(candidate) {
    const ev = candidate?.evidence ?? {}
    const itemId = ev.itemId ?? null
    const materialId = ev.materialId ?? null
    const workItemId = ev.workItemId ?? null
    const usedByEvidence = (itemId && usedItemIds.has(String(itemId)))
      || (workItemId && usedItemIds.has(String(workItemId)))
      || (materialId && usedMaterialIds.has(String(materialId)))
      || false
    const topicIds = new Set()
    for (const row of usedByTopic) {
      if (itemId && row.itemIds.has(String(itemId))) topicIds.add(row.topicId)
      if (workItemId && row.itemIds.has(String(workItemId))) topicIds.add(row.topicId)
      if (materialId && row.materialIds.has(String(materialId))) topicIds.add(row.topicId)
    }
    return { usedByEvidence, topicIds }
  }

  const ownArticleTokenRows = [
    ...workRows.map((w) => ({ source: 'account_work', accountId: w.accountId, id: w.itemId, title: w.title, tokens: tokenizeTitle(w.title) })),
    ...ownMaterialRows.map((m) => ({ source: 'own_article', accountId: null, id: m.materialId, title: m.title, tokens: tokenizeTitle(m.title) })),
  ]

  const unarchivedDomains = new Set()
  for (const h of historyRows) {
    if (h.status === 'archived') continue
    for (const d of h.domainIds) unarchivedDomains.add(d)
  }

  // ---------- overlaps（仅覆盖已返回的 hot.items 切片，超预算标 unevaluated） ----------
  const safeOverlapBudget = Math.max(1, Math.trunc(Number(overlapCandidateBudget) || DEFAULT_OVERLAP_BUDGET))
  const overlaps = []
  let evaluatedCount = 0
  let overlapsPerItemTruncated = false
  const useProvidedOverlaps = Array.isArray(overlapsOverride)
  if (!useProvidedOverlaps) {
    for (let i = 0; i < hotSliceRaw.length; i++) {
      const cand = hotSliceRaw[i]
      if (i >= safeOverlapBudget) {
        overlaps.push({
          candidateKey: cand?.key ?? '',
          relation: 'unevaluated',
          matchedHistory: [],
          matchedOwnArticles: [],
          matchedHistoryTotal: 0,
          matchedOwnArticlesTotal: 0,
          truncated: false,
        })
        continue
      }
      evaluatedCount += 1
      const titleTokens = tokenizeTitle(cand?.title ?? '')
      const matchedHistoryMap = new Map()
      for (const h of historyRows) {
        const ov = overlapScore(titleTokens, historyTokensById.get(h.topicId) ?? [])
        if (ov >= EXTENSION_THRESHOLD) {
          matchedHistoryMap.set(h.topicId, { topicId: h.topicId, title: h.title, overlap: round4(ov), _raw: ov })
        }
      }
      const usage = evidenceUsageOf(cand)
      for (const topicId of usage.topicIds) {
        if (matchedHistoryMap.has(topicId)) continue
        const h = historyRows.find((x) => x.topicId === topicId)
        if (!h) continue
        const ov = overlapScore(titleTokens, historyTokensById.get(topicId) ?? [])
        matchedHistoryMap.set(topicId, { topicId, title: h.title, overlap: round4(ov), _raw: ov })
      }
      const allMatchedHistory = [...matchedHistoryMap.values()]
        .sort((a, b) => (b._raw - a._raw) || compareStrings(a.topicId, b.topicId))
        .map(({ topicId, title, overlap }) => ({ topicId, title, overlap }))

      const matchedOwnMap = new Map()
      for (const row of ownArticleTokenRows) {
        const ov = overlapScore(titleTokens, row.tokens)
        if (ov < EXTENSION_THRESHOLD) continue
        const key = `${row.source}:${row.accountId ?? ''}:${row.id}`
        matchedOwnMap.set(key, {
          source: row.source,
          ...(row.source === 'account_work' ? { accountId: row.accountId } : {}),
          id: row.id,
          title: row.title,
          overlap: round4(ov),
          _raw: ov,
        })
      }
      const allMatchedOwn = [...matchedOwnMap.values()]
        .sort((a, b) => (b._raw - a._raw) || compareStrings(a.source, b.source) || compareStrings(a.id, b.id))
        .map(({ _raw, ...rest }) => rest)

      const candDomainIds = uniqueStrings(cand?.domainIds ?? [])
      const hasDuplicate = allMatchedHistory.some((m) => m.overlap >= DUPLICATE_THRESHOLD) || usage.usedByEvidence
      const hasExtension = allMatchedHistory.length > 0
        || allMatchedOwn.length > 0
        || candDomainIds.some((d) => unarchivedDomains.has(d))
      const relation = hasDuplicate ? 'duplicate' : (hasExtension ? 'extension' : 'fresh')

      const histTrunc = allMatchedHistory.length > perItemLimit
      const ownTrunc = allMatchedOwn.length > perItemLimit
      if (histTrunc || ownTrunc) overlapsPerItemTruncated = true

      overlaps.push({
        candidateKey: cand?.key ?? '',
        relation,
        matchedHistory: allMatchedHistory.slice(0, perItemLimit),
        matchedOwnArticles: allMatchedOwn.slice(0, perItemLimit),
        matchedHistoryTotal: allMatchedHistory.length,
        matchedOwnArticlesTotal: allMatchedOwn.length,
        truncated: histTrunc || ownTrunc,
      })
    }
  }
  const finalOverlaps = useProvidedOverlaps ? overlapsOverride : overlaps
  const overlapMeta = {
    matchScope: { history: 'title_keywords_evidence_domain', ownArticles: 'title_only' },
    evaluatedCandidates: useProvidedOverlaps ? finalOverlaps.length : evaluatedCount,
    totalReturnedCandidates: hotSliceRaw.length,
    perItemMatchLimit: perItemLimit,
    truncated: Boolean(
      (!useProvidedOverlaps && hotSliceRaw.length > safeOverlapBudget)
      || overlapsPerItemTruncated,
    ),
  }

  // ---------- hot ----------
  const hot = {
    items: hotSliceRaw.map((c) => {
      const ev = buildHotEvidence(c)
      return {
        candidateKey: c?.key ?? '',
        kinds: asArray(c?.kinds),
        title: c?.title ?? '',
        platform: c?.platform ?? null,
        url: c?.url ?? null,
        scoreTotal: Number.isFinite(Number(c?.total))
          ? Number(c.total)
          : (Number.isFinite(Number(c?.scorePreview?.total)) ? Number(c.scorePreview.total) : 0),
        reasons: asArray(c?.reasons).map((r) => (typeof r === 'string' ? r : String(r?.text ?? ''))).filter(Boolean),
        domainIds: uniqueStrings(c?.domainIds ?? []),
        quotable: ev.quotable,
        evidence: ev.evidence,
        ...(ev.quotable ? {} : { unquotableReason: ev.unquotableReason }),
      }
    }),
    total: candidateTotalCount,
    truncated: candidateTotalCount > hotSliceRaw.length,
  }

  // ---------- gaps ----------
  let gapsOut
  if (Array.isArray(gaps)) {
    gapsOut = gaps
  } else {
    const domainRows = asArray(domains).filter((d) => d && d.id !== undefined && d.id !== null)
      .filter((d) => d.enabled !== false && d.enabled !== 0)
      .filter((d) => (domainId ? String(d.id) === String(domainId) : true))
    const hotCounts = new Map()
    for (const c of candidateList) {
      for (const did of uniqueStrings(c?.domainIds ?? [])) {
        hotCounts.set(did, (hotCounts.get(did) ?? 0) + 1)
      }
    }
    const overrideCounts = domainHotCounts && typeof domainHotCounts === 'object' ? domainHotCounts : null
    const lastUnarchivedByDomain = new Map()
    for (const h of historyRows) {
      if (h.status === 'archived') continue
      const t = toMs(h.createdAt)
      if (!Number.isFinite(t)) continue
      for (const did of h.domainIds) {
        const prev = lastUnarchivedByDomain.get(did)
        if (!prev || t > prev.ms) lastUnarchivedByDomain.set(did, { ms: t, iso: h.createdAt })
      }
    }
    gapsOut = []
    for (const d of domainRows) {
      const id = String(d.id)
      const hotCount = overrideCounts && Number.isFinite(Number(overrideCounts[id]))
        ? Number(overrideCounts[id])
        : (hotCounts.get(id) ?? 0)
      if (hotCount <= 0) continue
      const last = lastUnarchivedByDomain.get(id) ?? null
      const lastTopicAt = last?.iso ?? null
      const lastMs = last?.ms ?? NaN
      const recentTopic = Number.isFinite(lastMs) && lastMs >= nowMs - GAP_TOPIC_WINDOW_MS
      if (recentTopic) continue
      gapsOut.push({
        domainId: id,
        name: d.name ?? id,
        hotCount,
        lastTopicAt,
      })
    }
    gapsOut.sort((a, b) => (b.hotCount - a.hotCount) || compareStrings(a.domainId, b.domainId))
  }

  // ---------- profile ----------
  const enabledDomains = asArray(domains).filter((d) => d && d.id !== undefined && d.id !== null
    && d.enabled !== false && d.enabled !== 0)
  const profileOut = {
    positioning: profile?.positioning ?? '',
    audience: profile?.audience ?? '',
    platforms: normalizePlatformList(profile?.platforms ?? profile?.platforms_json),
    domainCount: finiteNumberOrNull(domainCount)
      ?? finiteNumberOrNull(profile?.domainCount)
      ?? enabledDomains.length,
    ruleCount: finiteNumberOrNull(ruleCount)
      ?? finiteNumberOrNull(profile?.ruleCount)
      ?? 0,
  }

  // ---------- coverage ----------
  const missingInputs = []
  const hasNotes = Boolean(typeof profile?.notes === 'string' && profile.notes.trim())
  const profileReady = Boolean(profileOut.positioning || profileOut.audience || profileOut.platforms.length)
  if (!profileReady && !hasNotes) missingInputs.push('profile_empty')
  if (profileOut.domainCount === 0) missingInputs.push('no_enabled_domains')
  if (ownTotal === 0) missingInputs.push('no_own_articles')
  if (coverageInput?.benchmarkBreakdown?.accounts === 0) missingInputs.push('no_benchmarks')
  if (historyRows.length === 0) missingInputs.push('no_history_topics')
  if (candidateTotalCount === 0) missingInputs.push('no_window_candidates')

  const truncatedSections = new Set(asArray(coverageInput?.truncatedSections))
  if (hot.truncated) truncatedSections.add('hot')
  if (historyOut.truncated) truncatedSections.add('history')
  if (ownArticlesOut.truncated) truncatedSections.add('ownArticles')
  if (!useProvidedOverlaps && hotSliceRaw.length > safeOverlapBudget) truncatedSections.add('overlapsBudget')
  if (overlapsPerItemTruncated) truncatedSections.add('overlapsPerItem')

  const coverageOut = {
    missingInputs: uniqueStrings([...(asArray(coverageInput?.missingInputs)), ...missingInputs]),
    profileReady,
    ownBreakdown: coverageInput?.ownBreakdown ?? { accountWorks: workCount, materialArticles: materialCount },
    benchmarkBreakdown: coverageInput?.benchmarkBreakdown ?? null,
    windowHitCounts: coverageInput?.windowHitCounts ?? null,
    emptyDomains: asArray(coverageInput?.emptyDomains),
    truncatedSections: [...truncatedSections],
    upstreamTruncated: Boolean(coverageInput?.upstreamTruncated),
    unavailableSections: uniqueStrings(coverageInput?.unavailableSections),
    sourceHealth: coverageInput?.sourceHealth ?? null,
  }

  const limits = {
    windowHours: safeWindow,
    candidateLimit: safeCandidateLimit,
    historyLimit: safeHistoryLimit,
    ownArticleLimit: safeOwnArticleLimit,
    truncated: Boolean(hot.truncated || historyOut.truncated || ownArticlesOut.truncated),
  }

  const payload = {
    profile: profileOut,
    hot,
    history: historyOut,
    ownArticles: ownArticlesOut,
    overlaps: finalOverlaps,
    overlapMeta,
    gaps: gapsOut,
    coverage: coverageOut,
    limits,
  }

  return applyEnvelopeBudget(payload, {
    compact: Boolean(compact),
    candidateOffset: safeCandidateOffset,
    candidateTotalCount,
    budgetChars: Number.isFinite(Number(renderBudgetChars)) ? Math.max(500, Math.trunc(Number(renderBudgetChars))) : DEFAULT_RENDER_BUDGET_CHARS,
  })
}
