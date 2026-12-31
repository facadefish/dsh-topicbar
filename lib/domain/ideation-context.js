// 选题思考上下文（topics.context）领域纯函数：词频、重叠/关系判定、空白领域、截断口径。
// 零 I/O、零 Node 内建；重叠统一复用 candidates.js 的 overlapScore（Dice，空集 0）。
//
// 导出：
// - computeTermFreq(input, limit = 20) → [{term, count}]
//     input: string[] | Array<{title, keywords?}>；每篇文本内词项去重后计文档频次；
//     排序 count 降序、term 升序；limit 默认 20（兼容第二参为数字或 {limit} 对象）。
// - buildIdeationContext({...}) → {profile, hot, history, ownArticles, overlaps, gaps, limits}
//
// buildIdeationContext 入参（固定 JSDoc）：
// {
//   now?: number|string|Date,
//   windowHours?: number = 72,             // clamp 1..720
//   candidateLimit?: number = 30,          // clamp 1..100
//   historyLimit?: number = 30,            // clamp 1..100
//   ownArticleLimit?: number = 30,         // clamp 1..100（合并列表全局上限）
//   domainId?: string|null,                // 仅用于 gaps 范围（调用方已按领域过滤候选时可传）
//   profile?: {positioning?, audience?, platforms?, domainCount?, ruleCount?}|null,
//   domainCount?: number|null,             // 可选顶层覆盖（优先于 profile.domainCount）
//   ruleCount?: number|null,               // 可选顶层覆盖（优先于 profile.ruleCount）
//   candidates?: Array|{candidates, total}, // buildCandidateList 输出（完整未截断；context 固定 includeUsed=true）
//   candidateTotal?: number|null,          // 可选：截断前候选总数（缺省=candidates.length）
//   history?: Array<{topicId|id, title, angle?, audience?, platform?, status?, domainIds?, keywords?, scoreTotal?, evidenceCount?, createdAt?, usedAt?}>,
//   historyTerms?: Array<{term, count}>|null, // 可选：调用方已算好的 history.terms 覆盖
//   ownArticleTerms?: Array<{term, count}>|null, // 可选：调用方已算好的 ownArticles.terms 覆盖
//   ownArticles?: DTO|null,                // 可选：{fromAccounts:{count,accounts:[{accountId,platform,count,recent:[...]}]},fromMaterials:{count,recent:[...]},total?,hasOwnArticles?}（与原始列表二选一，优先）
//   ownAccountWorks?: Array<{itemId|id, accountId?, title, platform?, publishedAt?, interactions?, stats?, url?}>, // is_self=1 的 work 作品
//   ownAccounts?: Array<{id|accountId, platform?, name?}>,   // 我的账号（可选，用于补齐账号平台）
//   ownMaterials?: Array<{materialId|id, title, platform?, publishedAt?, sourceUrl?|url?}>, // origin='own_article' 素材
//   domains?: Array<{id, name, enabled?}>,                  // 用于计算 gaps 与 domainCount
//   domainHotCounts?: Record<string, number>|null,          // 可选：按领域覆盖热点命中数
//   gaps?: Array|null,                                      // 可选：调用方传入 gaps 时直接使用
//   overlaps?: Array|null,                                  // 可选：调用方传入 overlaps 时直接使用
//   used?: {itemIds?, workItemIds?, materialIds?, byTopic?: Array<{topicId, itemIds?, workItemIds?, materialIds?}>}|null,
// }
//
// 关系判定（duplicate → extension → fresh 短路）：
// - duplicate：候选标题与任一历史选题（标题+关键词）Dice ≥ 0.6，或候选证据已被历史选题引用；
// - extension：历史选题 overlap ∈ [0.2, 0.6)，或与我的历史文章（账号作品/own_article 素材标题）overlap ≥ 0.2，
//   或候选所属领域存在未归档历史选题；
// - fresh：其余。matchedHistory/matchedOwnArticles 只列命中项及其 overlap（round4）。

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

/**
 * 词频统计：每篇文本（标题+关键词）用 tokenizeTitle 切词并去重后计 1 次，返回 [{term, count}]。
 * input: string[] | Array<{title, keywords?}>；limit 默认 20。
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
    sourceUrl: r.sourceUrl ?? r.source_url ?? r.url ?? null,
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
  const am = toMs(a.publishedAt)
  const bm = toMs(b.publishedAt)
  const av = Number.isFinite(am) ? am : -Infinity
  const bv = Number.isFinite(bm) ? bm : -Infinity
  if (av !== bv) return bv - av
  const idCmp = compareStrings(a.id, b.id)
  if (idCmp) return idCmp
  return compareStrings(a.source, b.source)
}

/**
 * 构造选题思考上下文 DTO（设计 5.7.3）。确定性、只读、无模型调用。
 * 入参见文件头 JSDoc；返回 {profile, hot, history, ownArticles, overlaps, gaps, limits}。
 */
export function buildIdeationContext({
  now = Date.now(),
  windowHours = 72,
  candidateLimit = DEFAULT_LIMIT,
  historyLimit = DEFAULT_LIMIT,
  ownArticleLimit = DEFAULT_LIMIT,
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
} = {}) {
  const nowMs = Number.isFinite(toMs(now)) ? toMs(now) : Date.now()
  const safeWindow = clampInt(windowHours, 72, 1, 720)
  const safeCandidateLimit = clampInt(candidateLimit, DEFAULT_LIMIT, 1, MAX_LIMIT)
  const safeHistoryLimit = clampInt(historyLimit, DEFAULT_LIMIT, 1, MAX_LIMIT)
  const safeOwnArticleLimit = clampInt(ownArticleLimit, DEFAULT_LIMIT, 1, MAX_LIMIT)

  // ---------- 候选 ----------
  const candidateList = Array.isArray(candidates)
    ? candidates
    : asArray(candidates?.candidates)
  const candidateTotalCount = finiteNumberOrNull(candidateTotal)
    ?? finiteNumberOrNull(candidates?.total)
    ?? candidateList.length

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
  // ownArticles 可传应用层已构造的 DTO（fromAccounts.accounts[].recent / fromMaterials.recent），
  // 也可传原始列表（ownAccountWorks / ownAccounts / ownMaterials）。DTO 存在时优先。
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
      title: w.title,
      platform: w.platform ?? accountMeta.get(w.accountId)?.platform ?? null,
      publishedAt: w.publishedAt,
      url: w.url,
      interactions: w.interactions,
      accountId: w.accountId,
    })),
    ...ownMaterialRows.map((m) => ({
      source: 'own_article',
      id: m.materialId,
      title: m.title,
      platform: m.platform,
      publishedAt: m.publishedAt,
      url: m.sourceUrl,
      materialId: m.materialId,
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
    // DTO 中可能包含 recent 为空但 count>0 的账号（全局上限截断后近期作品落在别处），保留计数。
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
    }))

  const workCount = dtoWorkCount !== null ? dtoWorkCount : workRows.length
  const materialCount = dtoMaterialCount !== null ? dtoMaterialCount : ownMaterialRows.length
  const ownTotal = finiteNumberOrNull(ownArticlesDto?.total) ?? workCount + materialCount
  const ownTermsInput = mergedOwn.filter((x) => {
    const t = toMs(x.publishedAt)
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

  // 我的历史文章词项（全部，用于 overlap）
  const ownArticleTokenRows = [
    ...workRows.map((w) => ({ source: 'account_work', id: w.itemId, title: w.title, tokens: tokenizeTitle(w.title) })),
    ...ownMaterialRows.map((m) => ({ source: 'own_article', id: m.materialId, title: m.title, tokens: tokenizeTitle(m.title) })),
  ]

  // 未归档历史选题的领域集合
  const unarchivedDomains = new Set()
  for (const h of historyRows) {
    if (h.status === 'archived') continue
    for (const d of h.domainIds) unarchivedDomains.add(d)
  }

  // ---------- overlaps ----------
  const overlaps = []
  const useProvidedOverlaps = Array.isArray(overlapsOverride)
  for (const cand of (useProvidedOverlaps ? [] : candidateList)) {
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
    const matchedHistory = [...matchedHistoryMap.values()]
      .sort((a, b) => (b._raw - a._raw) || compareStrings(a.topicId, b.topicId))
      .map(({ topicId, title, overlap }) => ({ topicId, title, overlap }))

    const matchedOwnMap = new Map()
    for (const row of ownArticleTokenRows) {
      const ov = overlapScore(titleTokens, row.tokens)
      if (ov < EXTENSION_THRESHOLD) continue
      const key = `${row.source}:${row.id}`
      matchedOwnMap.set(key, { source: row.source, id: row.id, title: row.title, overlap: round4(ov), _raw: ov })
    }
    const matchedOwnArticles = [...matchedOwnMap.values()]
      .sort((a, b) => (b._raw - a._raw) || compareStrings(a.source, b.source) || compareStrings(a.id, b.id))
      .map(({ source, id, title, overlap }) => ({ source, id, title, overlap }))

    const candDomainIds = uniqueStrings(cand?.domainIds ?? [])
    const hasDuplicate = matchedHistory.some((m) => m.overlap >= DUPLICATE_THRESHOLD) || usage.usedByEvidence
    const hasExtension = matchedHistory.length > 0
      || matchedOwnArticles.length > 0
      || candDomainIds.some((d) => unarchivedDomains.has(d))
    const relation = hasDuplicate ? 'duplicate' : (hasExtension ? 'extension' : 'fresh')

    overlaps.push({
      candidateKey: cand?.key ?? '',
      relation,
      matchedHistory,
      matchedOwnArticles,
    })
  }

  // ---------- hot ----------
  const hotSlice = candidateList.slice(0, safeCandidateLimit)
  const hot = {
    items: hotSlice.map((c) => ({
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
    })),
    total: candidateTotalCount,
    truncated: candidateTotalCount > hotSlice.length,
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
  const enabledDomainCount = asArray(domains).filter((d) => d && d.id !== undefined && d.id !== null
    && d.enabled !== false && d.enabled !== 0).length
  const profileOut = {
    positioning: profile?.positioning ?? '',
    audience: profile?.audience ?? '',
    platforms: normalizePlatformList(profile?.platforms ?? profile?.platforms_json),
    domainCount: finiteNumberOrNull(domainCount)
      ?? finiteNumberOrNull(profile?.domainCount)
      ?? enabledDomainCount,
    ruleCount: finiteNumberOrNull(ruleCount)
      ?? finiteNumberOrNull(profile?.ruleCount)
      ?? 0,
  }

  const limits = {
    windowHours: safeWindow,
    candidateLimit: safeCandidateLimit,
    historyLimit: safeHistoryLimit,
    ownArticleLimit: safeOwnArticleLimit,
    truncated: Boolean(hot.truncated || historyOut.truncated || ownArticlesOut.truncated),
  }

  return {
    profile: profileOut,
    hot,
    history: historyOut,
    ownArticles: ownArticlesOut,
    overlaps: useProvidedOverlaps ? overlapsOverride : overlaps,
    gaps: gapsOut,
    limits,
  }
}
