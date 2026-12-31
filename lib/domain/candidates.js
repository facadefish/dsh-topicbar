// 候选池领域纯函数：五类来源聚合（domain/rising/cluster/benchmark/material）、身份合并、查重、偏好应用、确定性排序。
// 零 I/O、零 Node 内建；簇与升温复用 signals.js 的 clusterEvents/computeMomentum（只读调用），
// 偏好复用 preferences.js 的 buildCreatorProfile/evaluateCandidate（不改语义）。
//
// 导出：
// - overlapScore(aTokens, bTokens)：Dice = 2×|A∩B|/(|A|+|B|)，任一为空集返回 0（候选查重与 context 重叠共用）。
// - buildCandidateList({...}) → {candidates, total}
//
// buildCandidateList 入参（契约形状 + 可选扩展，全部有默认值）：
// {
//   now?: number|string|Date,
//   windowHours?: number = 72,
//   domainId?: string|null,          // 仅过滤 domain 来源（该启用领域）；不传=全部启用领域
//   includeUsed?: boolean = false,
//   profile?: {platforms?: string[]}|null,           // 创作者画像（主投平台用于评分 fitBonus）
//   preferenceProfile?: {rules, implicit}|null,      // buildCreatorProfile 输出；缺省视为空画像
//   items?: [{id,title,summary,platform,url,publishedAt,fetchedAt,stats,bestRank,tags,authorId,authorName}],
//   domains?: [{id,name,rule,keywords?,platforms?,enabled?}],
//   domainLinks?: [{domainId,itemId,origins,matchedTerms,state,firstSeenAt}],  // domain_items 行
//   works?: [{accountId,workItemId,workRelation,platform,accountName,title,url,publishedAt,fetchedAt,stats}],
//   materials?: [{id,title,platform,tags,createdAt,sourceUrl,origin?,itemId?}],        // 未用素材；origin='own_article' 额外防御性剔除；itemId=素材底层条目（查重按底层 item_id 闭合）
//   used?: {itemIds?: string[]|Set, workItemIds?: string[]|Set, materialIds?: string[]|Set}|null,
//   topics?: [{id,title,keywords,status,createdAt?,domainIds?}],               // 查重/竞争度
//   accounts?: [{id,name,platform,isSelf?,role?}],                              // 账号名回退；isSelf=1 的作品不作对标
//   // 可选扩展（契约外，用于 rising 与筛选）：
//   snapshots?: Map<string, object[]>|object|object[],   // 指标快照（computeMomentum 输入），按 itemId 分组或行含 itemId
//   risingItemIds?: string[],                            // 或由调用方直接传入已算好的升温 item id
//   platform?: string|null,                              // 可选平台过滤（应用于所有候选）
//   limit?: number|null,                                 // 可选截断（total 仍为截断前总数）
// }
//
// 输出字段：{key, kinds, title, platform, url, publishedAt, domainIds, [clusterKey,platforms,platformCount,itemCount,bestRank,latestAt],
//   scorePreview:{total, breakdown}, total, sourceBonus, preference:{visibility, affinity}, reasons[], evidence, [duplicateOfTopic]}
// - kinds 固定顺序 domain→rising→cluster（benchmark/material 为单元素）；
// - scorePreview.total = 用候选证据构造的 v2 口径 baseTotal；total = clamp(0,100,round1(baseTotal+sourceBonus+affinity)) 为最终排序分；
// - duplicateOfTopic = {topicId, title, overlap}（仅当标题与未归档选题 Dice ≥ 0.6）。

import { normalizePlatform } from './platform.js'
import {
  tokenizeTitle,
  clusterEvents,
  computeMomentum,
  parseSubscriptionRule,
  matchSubscription,
} from './signals.js'
import { buildCreatorProfile, evaluateCandidate } from './preferences.js'
import { scoreTopicV2, interactionsOf, classifyViral, round1 } from './scoring.js'
import { buildReasons } from './reasons.js'

const KIND_ORDER = Object.freeze(['domain', 'rising', 'cluster', 'benchmark', 'material'])
const BENCHMARK_LEVELS = new Set(['潜力', '爆款', '现象级'])
const BENCHMARK_VIRAL_LEVELS = new Set(['爆款', '现象级'])
const BENCHMARK_LEVEL_BONUS = Object.freeze({ 现象级: 12, 爆款: 8, 潜力: 3 })
const HOT_FALLBACK_MAX_RANK = 10
const BENCHMARK_WINDOW_DAYS = 30
const DUPLICATE_THRESHOLD = 0.6
const CLUSTER_MIN_PLATFORMS = 2
const CLUSTER_THRESHOLD = 0.45
const WEEK_MS = 7 * 86400000
const DOMAIN_COMPETITION_WINDOW_MS = 30 * 86400000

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

function clamp(n, lo = 0, hi = 100) {
  return Math.max(lo, Math.min(hi, n))
}

function compareStrings(a, b) {
  const sa = String(a ?? '')
  const sb = String(b ?? '')
  return sa < sb ? -1 : (sa > sb ? 1 : 0)
}

function parseJsonValue(raw) {
  if (raw === null || raw === undefined) return null
  if (typeof raw !== 'string') return raw
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

function toList(value) {
  if (value instanceof Set) return [...value].map(String)
  if (Array.isArray(value)) return value.map(String)
  return []
}

function toSet(value) {
  return new Set(toList(value))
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

/** 评分用关键词切分（与旧 topic-service tokenize 一致）：小写字母数字/中文词，长度 ≥ 2，去重。 */
function tokenizeKeywords(text) {
  const tokens = new Set()
  for (const m of String(text ?? '').toLowerCase().matchAll(/[\p{L}\p{N}_]+/gu)) {
    if (m[0].length >= 2) tokens.add(m[0])
  }
  return [...tokens]
}

/**
 * 标题词集合 Dice 重叠系数：2×|A∩B| / (|A|+|B|)，任一为空集返回 0。
 * aTokens/bTokens 为词项数组（内部去重；非数组按空集处理）。
 */
export function overlapScore(aTokens, bTokens) {
  const a = new Set(asArray(aTokens).map((t) => String(t ?? '')).filter(Boolean))
  const b = new Set(asArray(bTokens).map((t) => String(t ?? '')).filter(Boolean))
  if (!a.size || !b.size) return 0
  let inter = 0
  for (const t of a) if (b.has(t)) inter += 1
  return (2 * inter) / (a.size + b.size)
}

// ---------- 输入行规范化 ----------

function normItem(row) {
  const r = row ?? {}
  const statsRaw = r.stats ?? parseJsonValue(r.stats_json)
  const stats = statsRaw && typeof statsRaw === 'object' && !Array.isArray(statsRaw) ? statsRaw : {}
  const tagsRaw = r.tags ?? parseJsonValue(r.tags_json)
  const bestRankRaw = r.bestRank ?? r.best_rank ?? r.rank ?? null
  const bestRank = Number.isFinite(Number(bestRankRaw)) && Number(bestRankRaw) > 0 ? Number(bestRankRaw) : null
  return {
    id: String(r.id ?? r.itemId ?? r.item_id ?? ''),
    title: String(r.title ?? ''),
    summary: String(r.summary ?? r.summary_md ?? ''),
    platform: normalizePlatform(r.platform) ?? r.platform ?? null,
    url: r.url ?? r.canonicalUrl ?? r.canonical_url ?? null,
    publishedAt: r.publishedAt ?? r.published_at ?? null,
    fetchedAt: r.fetchedAt ?? r.fetched_at ?? null,
    stats,
    bestRank,
    tags: asArray(tagsRaw).map((t) => String(t)),
    authorId: r.authorId ?? r.author_id ?? null,
    authorName: r.authorName ?? r.author_name ?? null,
    // 升温判定所需：条目自带的指标快照行（computeMomentum 输入），不进入对外 DTO。
    snapshots: asArray(r.snapshots).filter((s) => s && typeof s === 'object'),
  }
}

function normDomain(row) {
  const r = row ?? {}
  const keywords = uniqueStrings(r.keywords ?? parseJsonValue(r.keywords_json))
  return {
    id: String(r.id ?? r.domainId ?? ''),
    name: String(r.name ?? r.id ?? ''),
    rule: r.rule ?? '',
    keywords,
    platforms: normalizePlatformList(r.platforms ?? r.platforms_json),
    enabled: r.enabled !== false && r.enabled !== 0,
    autoSearch: r.autoSearch === true || r.auto_search === 1 || r.auto_search === true,
  }
}

function normLink(row) {
  const r = row ?? {}
  const matched = r.matchedTerms ?? parseJsonValue(r.matched_terms_json) ?? r.matched_terms ?? []
  return {
    domainId: String(r.domainId ?? r.domain_id ?? ''),
    itemId: String(r.itemId ?? r.item_id ?? ''),
    state: String(r.state ?? 'unread'),
    matchedTerms: uniqueStrings(matched),
    origins: uniqueStrings(r.origins ?? parseJsonValue(r.origins_json) ?? []),
    firstSeenAt: r.firstSeenAt ?? r.first_seen_at ?? null,
  }
}

function normWork(row) {
  const r = row ?? {}
  const statsRaw = r.stats ?? parseJsonValue(r.stats_json)
  const stats = statsRaw && typeof statsRaw === 'object' && !Array.isArray(statsRaw) ? statsRaw : {}
  return {
    accountId: String(r.accountId ?? r.account_id ?? ''),
    workItemId: String(r.workItemId ?? r.work_item_id ?? r.itemId ?? r.item_id ?? ''),
    workRelation: String(r.workRelation ?? r.work_relation ?? 'work'),
    platform: normalizePlatform(r.platform) ?? r.platform ?? null,
    accountName: r.accountName ?? r.account_name ?? null,
    title: String(r.title ?? ''),
    url: r.url ?? r.canonicalUrl ?? r.canonical_url ?? null,
    publishedAt: r.publishedAt ?? r.published_at ?? null,
    fetchedAt: r.fetchedAt ?? r.fetched_at ?? null,
    stats,
  }
}

function normMaterial(row) {
  const r = row ?? {}
  const tagsRaw = r.tags ?? parseJsonValue(r.tags_json)
  const itemIdRaw = r.itemId ?? r.item_id ?? null
  return {
    id: String(r.id ?? r.materialId ?? r.material_id ?? ''),
    title: String(r.title ?? ''),
    platform: normalizePlatform(r.platform) ?? r.platform ?? null,
    tags: asArray(tagsRaw).map((t) => String(t)),
    createdAt: r.createdAt ?? r.created_at ?? null,
    publishedAt: r.publishedAt ?? r.published_at ?? null,
    sourceUrl: r.sourceUrl ?? r.source_url ?? r.url ?? null,
    origin: r.origin ?? 'general',
    // 素材的底层条目关联（materials.item_id）：查重按底层 item_id 闭合。
    itemId: itemIdRaw === null || itemIdRaw === undefined ? null : String(itemIdRaw),
  }
}

function normTopic(row) {
  const r = row ?? {}
  return {
    id: String(r.id ?? r.topicId ?? r.topic_id ?? ''),
    title: String(r.title ?? ''),
    keywords: uniqueStrings(r.keywords ?? parseJsonValue(r.keywords_json)),
    status: String(r.status ?? 'idea'),
    createdAt: r.createdAt ?? r.created_at ?? null,
    domainIds: uniqueStrings(r.domainIds ?? r.domain_ids ?? parseJsonValue(r.domain_ids_json)),
  }
}

function normAccount(row) {
  const r = row ?? {}
  return {
    id: String(r.id ?? r.accountId ?? r.account_id ?? ''),
    name: r.name ?? r.displayName ?? r.display_name ?? r.accountName ?? r.account_name ?? null,
    platform: normalizePlatform(r.platform) ?? r.platform ?? null,
    isSelf: r.isSelf === true || r.is_self === 1 || r.is_self === true || r.role === 'self',
  }
}

function normSnapshots(snapshots) {
  const out = new Map()
  const push = (itemId, row) => {
    if (!itemId || !row) return
    const key = String(itemId)
    if (!out.has(key)) out.set(key, [])
    out.get(key).push(row)
  }
  if (!snapshots) return out
  if (snapshots instanceof Map) {
    for (const [itemId, rows] of snapshots.entries()) {
      for (const row of asArray(rows)) push(itemId, row)
    }
    return out
  }
  if (Array.isArray(snapshots)) {
    for (const row of snapshots) {
      if (!row || typeof row !== 'object') continue
      push(row.itemId ?? row.item_id, row)
    }
    return out
  }
  if (typeof snapshots === 'object') {
    for (const [itemId, rows] of Object.entries(snapshots)) {
      for (const row of asArray(rows)) push(itemId, row)
    }
  }
  return out
}

function medianOf(values) {
  const list = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b)
  if (!list.length) return 0
  const mid = Math.floor(list.length / 2)
  return list.length % 2 === 1 ? list[mid] : (list[mid - 1] + list[mid]) / 2
}

function comparePublishedDesc(aMs, bMs, aKey, bKey) {
  const av = Number.isFinite(aMs) ? aMs : -Infinity
  const bv = Number.isFinite(bMs) ? bMs : -Infinity
  if (av !== bv) return bv - av
  return compareStrings(aKey, bKey)
}

/**
 * 构造候选池（设计 5.4）。纯函数、确定性；返回 {candidates, total}。
 * 隐藏先行：先对全部原始条目（含未来会并入簇的成员）evaluateCandidate，hidden 在聚类与合并前剔除。
 */
export function buildCandidateList({
  now = Date.now(),
  windowHours = 72,
  domainId = null,
  includeUsed = false,
  profile = null,
  preferenceProfile = null,
  items = [],
  domains = [],
  domainLinks = [],
  works = [],
  materials = [],
  used = null,
  topics = [],
  accounts = [],
  snapshots = null,
  risingItemIds = null,
  platform = null,
  limit = null,
} = {}) {
  const nowMs = Number.isFinite(toMs(now)) ? toMs(now) : Date.now()
  const safeWindow = Math.max(1, Math.min(720, Number(windowHours) || 72))
  const cutoff = nowMs - safeWindow * 3600000
  const benchmarkCutoff = nowMs - BENCHMARK_WINDOW_DAYS * 86400000
  const prefProfile = preferenceProfile ?? buildCreatorProfile({ signals: [], rules: [] })
  const profilePlatforms = normalizePlatformList(profile?.platforms ?? profile?.platforms_json)
  const platformFilter = platform ? (normalizePlatform(platform) ?? String(platform)) : null

  const usedItems = new Set([...toList(used?.itemIds), ...toList(used?.workItemIds)])
  const usedMaterials = new Set(toList(used?.materialIds))
  const usedArray = Array.isArray(used) ? new Set(used.map(String)) : null
  if (usedArray) for (const id of usedArray) usedItems.add(id)

  const isUsedItem = (id) => usedItems.has(String(id))
  const isUsedMaterial = (id) => usedMaterials.has(String(id))

  // ---------- 领域 ----------
  const allDomains = asArray(domains).map(normDomain).filter((d) => d.id)
  const enabledDomains = allDomains.filter((d) => d.enabled)
  const enabledDomainById = new Map(enabledDomains.map((d) => [d.id, d]))
  const targetDomains = domainId
    ? enabledDomains.filter((d) => d.id === String(domainId))
    : enabledDomains
  const targetDomainIdSet = new Set(targetDomains.map((d) => d.id))
  const fallbackHot = allDomains.length === 0 && !domainId

  const parsedRuleCache = new Map()
  function ruleMatches(domain, text, platformValue) {
    if (!domain?.rule) return null
    let parsed = parsedRuleCache.get(domain.id)
    if (parsed === undefined) {
      try {
        parsed = parseSubscriptionRule(domain.rule)
      } catch {
        parsed = null
      }
      parsedRuleCache.set(domain.id, parsed)
    }
    if (!parsed) return null
    const res = matchSubscription(
      { title: text, summary: '', platform: platformValue ?? '' },
      { rule: parsed, platforms: domain.platforms?.length ? domain.platforms : null, enabled: true },
    )
    return res ? res.matchedTerms : null
  }

  function matchDomainsByRule(text, platformValue) {
    const out = []
    for (const d of enabledDomains) {
      const terms = ruleMatches(d, text, platformValue)
      if (terms) out.push({ domainId: d.id, name: d.name, matchedTerms: uniqueStrings(terms) })
    }
    out.sort((a, b) => compareStrings(a.domainId, b.domainId))
    return out
  }

  // ---------- 条目与领域关联 ----------
  const itemRows = asArray(items).map(normItem).filter((r) => r.id)
  const itemMap = new Map(itemRows.map((r) => [r.id, r]))
  const itemTimeMs = (it) => toMs(it.publishedAt ?? it.fetchedAt)
  const inItemWindow = (it) => {
    const t = itemTimeMs(it)
    return !Number.isFinite(t) || t >= cutoff
  }
  const poolItems = itemRows.filter(inItemWindow)

  // 领域链接聚合（仅启用领域、状态 unread/read、条目在池中）
  const linkInfoByItem = new Map()
  for (const link of asArray(domainLinks).map(normLink)) {
    if (!link.domainId || !link.itemId) continue
    if (link.state !== 'unread' && link.state !== 'read') continue
    if (!enabledDomainById.has(link.domainId)) continue
    if (!itemMap.has(link.itemId)) continue
    const domain = enabledDomainById.get(link.domainId)
    let info = linkInfoByItem.get(link.itemId)
    if (!info) {
      info = { domains: new Map(), firstSeenAt: null }
      linkInfoByItem.set(link.itemId, info)
    }
    const prev = info.domains.get(link.domainId) ?? { domainId: link.domainId, name: domain.name, matchedTerms: [] }
    prev.matchedTerms = uniqueStrings([...prev.matchedTerms, ...link.matchedTerms])
    info.domains.set(link.domainId, prev)
    if (link.firstSeenAt) {
      const t = toMs(link.firstSeenAt)
      if (Number.isFinite(t)) {
        const cur = toMs(info.firstSeenAt)
        if (!Number.isFinite(cur) || t < cur) info.firstSeenAt = link.firstSeenAt
      }
    }
  }

  function domainsOfItemIds(ids) {
    const byDomain = new Map()
    for (const id of ids) {
      const info = linkInfoByItem.get(id)
      if (!info) continue
      for (const [did, entry] of info.domains.entries()) {
        const prev = byDomain.get(did) ?? { domainId: did, name: entry.name, matchedTerms: [] }
        prev.matchedTerms = uniqueStrings([...prev.matchedTerms, ...entry.matchedTerms])
        byDomain.set(did, prev)
      }
    }
    return [...byDomain.values()].sort((a, b) => compareStrings(a.domainId, b.domainId))
  }

  function firstSeenOfItemIds(ids) {
    let best = null
    let bestMs = Infinity
    for (const id of ids) {
      const info = linkInfoByItem.get(id)
      const it = itemMap.get(id)
      const candidates = [info?.firstSeenAt, it?.fetchedAt, it?.publishedAt]
      for (const c of candidates) {
        const t = toMs(c)
        if (Number.isFinite(t) && t < bestMs) {
          bestMs = t
          best = c
        }
      }
    }
    return best
  }

  // ---------- 偏好：隐藏先行 ----------
  const evalCache = new Map()
  function evalOf(kind, id, candidate) {
    const k = `${kind}:${id}`
    if (!evalCache.has(k)) evalCache.set(k, evaluateCandidate(candidate, prefProfile))
    return evalCache.get(k)
  }
  const itemEval = new Map()
  for (const it of poolItems) {
    const ev = evalOf('item', it.id, {
      platform: it.platform,
      title: it.title,
      summary: it.summary ?? '',
      authorId: it.authorId ?? null,
      authorName: it.authorName ?? null,
      tags: it.tags ?? [],
    })
    itemEval.set(it.id, ev)
  }
  const eligibleItems = poolItems.filter((it) => itemEval.get(it.id)?.visibility !== 'hidden')

  // ---------- 簇（输入仅限非隐藏条目） ----------
  const clusterInput = eligibleItems.map((it) => ({
    ...it,
    published_at: it.publishedAt ?? it.fetchedAt ?? null,
    fetched_at: it.fetchedAt ?? null,
    rank: it.bestRank ?? null,
  }))
  const rawClusters = clusterEvents(clusterInput, {
    threshold: CLUSTER_THRESHOLD,
    maxWindowHours: safeWindow,
  }).filter((cl) => cl.platformCount >= CLUSTER_MIN_PLATFORMS)

  const clusterByRepId = new Map()
  const clusterByMemberId = new Map()
  for (const cl of rawClusters) {
    const repId = String(cl.primaryItemId ?? cl.items?.[0]?.id ?? '')
    if (!repId) continue
    clusterByRepId.set(repId, cl)
    for (const m of cl.items ?? []) {
      if (m?.id) clusterByMemberId.set(String(m.id), cl)
    }
  }

  // ---------- 升温（computeMomentum） ----------
  const risingSet = new Set()
  for (const id of toList(risingItemIds)) risingSet.add(id)
  const snapshotsByItem = normSnapshots(snapshots)
  for (const it of eligibleItems) {
    // 快照来源二选一：调用方按 itemId 分组传入，或条目自带 snapshots。
    let rows = snapshotsByItem.get(it.id)
    if (!rows?.length && Array.isArray(it.snapshots)) rows = it.snapshots
    if (!rows?.length) continue
    const windowed = rows.filter((row) => {
      const t = toMs(row?.captured_at ?? row?.capturedAt)
      return !Number.isFinite(t) || t >= cutoff
    })
    if (!windowed.length) continue
    const m = computeMomentum(windowed)
    if (m?.byMetric?.trend === 'rising' || m?.byRank?.trend === 'rising') risingSet.add(it.id)
  }

  // ---------- 对标账号与作品 ----------
  const accountById = new Map(asArray(accounts).map(normAccount).filter((a) => a.id).map((a) => [a.id, a]))
  const allWorks = asArray(works).map(normWork).filter((w) => w.accountId && w.workItemId)
  const worksByAccount = new Map()
  for (const w of allWorks) {
    if (!worksByAccount.has(w.accountId)) worksByAccount.set(w.accountId, [])
    worksByAccount.get(w.accountId).push(w)
  }
  const accountStats = new Map()
  for (const [accountId, list] of worksByAccount.entries()) {
    const values = list.map((w) => interactionsOf(w.stats))
    const median = medianOf(values)
    accountStats.set(accountId, { sampleSize: list.length, median })
  }
  const isSelfAccount = (accountId) => {
    const acc = accountById.get(accountId)
    return Boolean(acc?.isSelf)
  }
  const benchmarkWorks = []
  for (const w of allWorks) {
    if (w.workRelation !== 'work') continue
    if (isSelfAccount(w.accountId)) continue
    const t = toMs(w.publishedAt ?? w.fetchedAt)
    if (!Number.isFinite(t) || t < benchmarkCutoff) continue
    const st = accountStats.get(w.accountId) ?? { sampleSize: 1, median: 0 }
    const interactions = interactionsOf(w.stats)
    const level = classifyViral(interactions, st.sampleSize, st.median)
    if (!BENCHMARK_LEVELS.has(level)) continue
    benchmarkWorks.push({
      work: w,
      level,
      interactions,
      median: st.median,
      accountName: w.accountName ?? accountById.get(w.accountId)?.name ?? null,
    })
  }
  const viralWorksForMatching = benchmarkWorks.filter((b) => BENCHMARK_VIRAL_LEVELS.has(b.level))

  // ---------- 素材 ----------
  const materialRows = asArray(materials).map(normMaterial).filter((m) => m.id)
  // 查重按底层 item_id 闭合：被 material 证据引用的素材，其底层条目同样计入已用集合（设计 5.4）。
  for (const m of materialRows) {
    if (!m.itemId) continue
    if (usedMaterials.has(m.id)) usedItems.add(m.itemId)
  }
  const unusedMaterialsPool = materialRows.filter((m) => m.origin !== 'own_article' && !isUsedMaterial(m.id))

  // ---------- 未归档选题（查重） ----------
  const unarchivedTopics = asArray(topics).map(normTopic).filter((t) => t.id && t.status !== 'archived')
  const allTopics = asArray(topics).map(normTopic).filter((t) => t.id)

  function duplicateOf(title) {
    const tokens = tokenizeTitle(title)
    if (!tokens.length) return null
    let best = null
    for (const topic of unarchivedTopics) {
      const topicTokens = tokenizeTitle([topic.title, ...topic.keywords].join(' '))
      const ov = overlapScore(tokens, topicTokens)
      if (ov < DUPLICATE_THRESHOLD) continue
      if (!best || ov > best.ov || (ov === best.ov && compareStrings(topic.id, best.topic.id) < 0)) {
        best = { topic, ov }
      }
    }
    if (!best) return null
    return { topicId: best.topic.id, title: best.topic.title, overlap: round4(best.ov) }
  }

  function countSameKeyword(title) {
    const keywords = tokenizeKeywords(title)
    const primary = keywords[0]
    if (!primary) return 0
    const since = nowMs - WEEK_MS
    let count = 0
    for (const it of poolItems) {
      const t = itemTimeMs(it)
      if (Number.isFinite(t) && t < since) continue
      const hay = `${it.title} ${it.summary}`.toLowerCase()
      if (hay.includes(primary)) count += 1
    }
    return count
  }

  function countSameDomainTopics(domainIds) {
    if (!domainIds.length) return 0
    const set = new Set(domainIds)
    const since = nowMs - DOMAIN_COMPETITION_WINDOW_MS
    const matched = new Set()
    for (const topic of allTopics) {
      if (topic.status === 'archived') continue
      const t = toMs(topic.createdAt)
      if (Number.isFinite(t) && t < since) continue
      if (topic.domainIds.some((d) => set.has(d))) matched.add(topic.id)
    }
    return matched.size
  }

  function benchmarkHitsFor(title, selfWork) {
    if (selfWork) {
      return [{
        accountName: selfWork.accountName ?? accountById.get(selfWork.work.accountId)?.name ?? null,
        term: selfWork.work.title,
        sharedWords: [],
      }]
    }
    const tokens = tokenizeTitle(title)
    if (!tokens.length) return []
    const tokenSet = new Set(tokens)
    const hits = []
    for (const b of viralWorksForMatching) {
      const wt = tokenizeTitle(b.work.title)
      const shared = wt.filter((t) => tokenSet.has(t)).sort(compareStrings)
      if (!shared.length) continue
      hits.push({
        accountName: b.accountName,
        term: b.work.title,
        sharedWords: shared.slice(0, 5),
        _accountId: b.work.accountId,
        _workItemId: b.work.workItemId,
      })
    }
    hits.sort((a, b) => (b.sharedWords.length - a.sharedWords.length)
      || compareStrings(a._accountId, b._accountId)
      || compareStrings(a._workItemId, b._workItemId))
    return hits.slice(0, 3).map(({ _accountId, _workItemId, ...rest }) => rest)
  }

  function countUnusedRelatedMaterials(title, excludeMaterialId) {
    const tokens = tokenizeTitle(title)
    if (!tokens.length) return 0
    const tokenSet = new Set(tokens)
    let count = 0
    for (const m of unusedMaterialsPool) {
      if (excludeMaterialId && m.id === excludeMaterialId) continue
      const mt = tokenizeTitle([m.title, ...m.tags].join(' '))
      if (mt.some((t) => tokenSet.has(t))) count += 1
    }
    return count
  }

  function kindsOrdered(set) {
    return KIND_ORDER.filter((k) => set.has(k))
  }

  const built = []

  function buildCandidateObject({
    key,
    kindsSet,
    title,
    platform: candPlatform,
    url,
    publishedAt,
    domainIds,
    matchedDomains,
    cluster = null,
    evidence,
    evalRes,
    texts,
    scoringPlatforms,
    stats = {},
    bestRank = null,
    latestAt = null,
    firstSeenAt = null,
    workViral = null,
    benchmarkSelf = null,
    excludeMaterialId = null,
  }) {
    const kinds = kindsOrdered(kindsSet)
    const sortedDomainIds = [...new Set(domainIds)].sort(compareStrings)
    const domainsSorted = [...matchedDomains].sort((a, b) => compareStrings(a.domainId, b.domainId))

    const sameKeyword = countSameKeyword(title)
    const sameDomainTopics = countSameDomainTopics(sortedDomainIds)
    const base = scoreTopicV2({
      keywords: tokenizeKeywords(title),
      texts,
      platforms: scoringPlatforms,
      latestAt,
      now: nowMs,
      stats,
      bestRank,
      sameKeyword,
      matchedDomains: domainsSorted,
      sameDomainTopics,
      profilePlatforms,
    })

    let sourceBonus = 0
    if (kindsSet.has('cluster')) {
      const platformCount = cluster?.platformCount ?? 0
      sourceBonus = Math.max(sourceBonus, 5 * Math.min(Math.max(platformCount - 1, 0), 3))
    }
    if (kindsSet.has('rising')) sourceBonus = Math.max(sourceBonus, 5)
    if (kindsSet.has('benchmark') && workViral?.level) {
      sourceBonus = Math.max(sourceBonus, BENCHMARK_LEVEL_BONUS[workViral.level] ?? 0)
    }
    const affinity = Number.isFinite(Number(evalRes?.affinity)) ? Number(evalRes.affinity) : 0
    const total = round1(clamp(base.total + sourceBonus + affinity, 0, 100))

    const reasons = buildReasons({
      matchedDomains: domainsSorted,
      profilePlatforms,
      evidencePlatforms: scoringPlatforms,
      clusters: cluster ? [{ platforms: cluster.platforms, itemCount: cluster.itemCount, clusterKey: cluster.clusterKey }] : [],
      heat: { bestRank, stats, platform: candPlatform },
      benchmark: benchmarkHitsFor(title, benchmarkSelf),
      baseline: null,
      unusedMaterials: countUnusedRelatedMaterials(title, excludeMaterialId),
      firstSeenAt,
      now: nowMs,
      workViral,
    })
    for (const r of asArray(evalRes?.reasons)) {
      if (r === null || r === undefined || String(r).trim() === '') continue
      reasons.push({ type: 'preference', text: String(r), refs: {} })
    }
    const seenReasons = new Set()
    const dedupedReasons = reasons.filter((r) => {
      const k = `${r.type}\u0000${r.text}`
      if (seenReasons.has(k)) return false
      seenReasons.add(k)
      return true
    })

    const out = {
      key,
      kinds,
      title,
      platform: candPlatform ?? null,
      url: url ?? null,
      publishedAt: publishedAt ?? null,
      domainIds: sortedDomainIds,
    }
    if (kindsSet.has('cluster')) {
      out.clusterKey = cluster.clusterKey
      out.platforms = cluster.platforms
      out.platformCount = cluster.platformCount
      out.itemCount = cluster.itemCount
      out.bestRank = cluster.bestRank ?? null
      out.latestAt = cluster.latestAt ?? null
    }
    out.scorePreview = {
      total: base.total,
      breakdown: {
        ...base.breakdown,
        sourceBonus,
        affinity,
      },
    }
    out.total = total
    out.sourceBonus = sourceBonus
    out.preference = { visibility: evalRes?.visibility ?? 'neutral', affinity }
    out.reasons = dedupedReasons
    out.evidence = evidence
    const dup = duplicateOf(title)
    if (dup) out.duplicateOfTopic = dup
    return out
  }

  // ---------- 1. 条目型候选（domain / rising / cluster，按代表条目合并） ----------
  for (const it of eligibleItems) {
    const cluster = clusterByMemberId.get(it.id) ?? null
    const isRep = cluster ? String(cluster.primaryItemId ?? cluster.items?.[0]?.id ?? '') === it.id : false
    if (cluster && !isRep) continue // 簇成员不单独成候选，并入簇候选
    const isRising = risingSet.has(it.id)
    const hasDomainLink = (() => {
      const info = linkInfoByItem.get(it.id)
      if (!info) return false
      for (const did of info.domains.keys()) if (targetDomainIdSet.has(did)) return true
      return false
    })()
    const fallbackHit = fallbackHot && it.bestRank !== null && it.bestRank <= HOT_FALLBACK_MAX_RANK

    if (!cluster) {
      const kindsSet = new Set()
      if (hasDomainLink || fallbackHit) kindsSet.add('domain')
      if (isRising) kindsSet.add('rising')
      if (!kindsSet.size) continue
      if (!includeUsed && isUsedItem(it.id)) continue

      const domains = domainsOfItemIds([it.id])
      const evalRes = itemEval.get(it.id)
      const evidence = { itemId: it.id, quote: it.summary ? String(it.summary).slice(0, 200) : null }
      built.push(buildCandidateObject({
        key: `item:${it.id}`,
        kindsSet,
        title: it.title,
        platform: it.platform,
        url: it.url,
        publishedAt: it.publishedAt ?? it.fetchedAt ?? null,
        domainIds: domains.map((d) => d.domainId),
        matchedDomains: domains,
        evidence,
        evalRes,
        texts: [it.title, it.summary].filter(Boolean),
        scoringPlatforms: it.platform ? [it.platform] : [],
        stats: it.stats,
        bestRank: it.bestRank,
        latestAt: it.publishedAt ?? it.fetchedAt ?? null,
        firstSeenAt: firstSeenOfItemIds([it.id]),
      }))
      continue
    }

    // 簇候选：合并代表与全部非隐藏成员的 kinds / domainIds
    const memberIds = []
    for (const m of cluster.items ?? []) {
      const mid = String(m?.id ?? '')
      if (!mid || !itemMap.has(mid)) continue
      if (itemEval.get(mid)?.visibility === 'hidden') continue
      if (!memberIds.includes(mid)) memberIds.push(mid)
    }
    if (!memberIds.includes(it.id)) memberIds.push(it.id)
    if (!includeUsed && memberIds.some((id) => isUsedItem(id))) continue

    const kindsSet = new Set(['cluster'])
    for (const mid of memberIds) {
      const info = linkInfoByItem.get(mid)
      if (info) {
        for (const did of info.domains.keys()) {
          if (targetDomainIdSet.has(did)) kindsSet.add('domain')
        }
      }
      if (fallbackHot) {
        const memberItem = itemMap.get(mid)
        if (memberItem?.bestRank !== null && memberItem?.bestRank !== undefined && memberItem.bestRank <= HOT_FALLBACK_MAX_RANK) {
          kindsSet.add('domain')
        }
      }
      if (risingSet.has(mid)) kindsSet.add('rising')
    }
    const domains = domainsOfItemIds(memberIds)
    const evalRes = itemEval.get(it.id)
    const evidence = { itemId: it.id, quote: it.summary ? String(it.summary).slice(0, 200) : null }
    built.push(buildCandidateObject({
      key: `item:${it.id}`,
      kindsSet,
      title: cluster.title ?? it.title,
      platform: it.platform,
      url: it.url,
      publishedAt: it.publishedAt ?? it.fetchedAt ?? null,
      domainIds: domains.map((d) => d.domainId),
      matchedDomains: domains,
      cluster: {
        clusterKey: cluster.clusterKey,
        platforms: cluster.platforms,
        platformCount: cluster.platformCount,
        itemCount: cluster.itemCount,
        bestRank: cluster.bestRank,
        latestAt: cluster.latestAt,
      },
      evidence,
      evalRes,
      texts: [it.title, it.summary].filter(Boolean),
      scoringPlatforms: cluster.platforms,
      stats: it.stats,
      bestRank: cluster.bestRank ?? null,
      latestAt: cluster.latestAt ?? it.publishedAt ?? it.fetchedAt ?? null,
      firstSeenAt: firstSeenOfItemIds(memberIds),
    }))
  }

  // ---------- 2. 对标作品 ----------
  for (const b of benchmarkWorks) {
    const w = b.work
    if (!includeUsed && isUsedItem(w.workItemId)) continue
    const accountName = b.accountName ?? w.accountName ?? null
    const evalRes = evalOf('work', `${w.accountId}:${w.workItemId}:${w.workRelation}`, {
      platform: w.platform,
      title: w.title,
      summary: '',
      authorId: w.accountId,
      authorName: accountName,
      tags: [],
    })
    if (evalRes.visibility === 'hidden') continue
    const texts = [w.title].filter(Boolean)
    const matchedDomains = matchDomainsByRule(texts.join(' '), w.platform)
    const publishedAt = w.publishedAt ?? w.fetchedAt ?? null
    built.push(buildCandidateObject({
      key: `work:${w.accountId}:${w.workItemId}:${w.workRelation}`,
      kindsSet: new Set(['benchmark']),
      title: w.title,
      platform: w.platform,
      url: w.url,
      publishedAt,
      domainIds: matchedDomains.map((d) => d.domainId),
      matchedDomains,
      evidence: {
        accountId: w.accountId,
        workItemId: w.workItemId,
        workRelation: w.workRelation,
        quote: w.title ?? null,
      },
      evalRes,
      texts,
      scoringPlatforms: w.platform ? [w.platform] : [],
      stats: w.stats,
      bestRank: null,
      latestAt: publishedAt,
      firstSeenAt: null,
      workViral: { interactions: b.interactions, median: b.median, level: b.level },
      benchmarkSelf: b,
    }))
  }

  // ---------- 3. 未用素材 ----------
  for (const m of materialRows) {
    if (m.origin === 'own_article') continue
    if (!includeUsed && isUsedMaterial(m.id)) continue
    // 素材的底层条目命中已用集合 → 素材候选同样跳过（跨类型查重按底层 item_id 闭合）。
    if (!includeUsed && m.itemId && isUsedItem(m.itemId)) continue
    const evalRes = evalOf('material', m.id, {
      platform: m.platform,
      title: m.title,
      summary: '',
      authorId: null,
      authorName: null,
      tags: m.tags,
    })
    if (evalRes.visibility === 'hidden') continue
    const texts = [m.title, ...m.tags].filter(Boolean)
    const matchedDomains = matchDomainsByRule(texts.join(' '), m.platform)
    const publishedAt = m.publishedAt ?? m.createdAt ?? null
    built.push(buildCandidateObject({
      key: `material:${m.id}`,
      kindsSet: new Set(['material']),
      title: m.title,
      platform: m.platform,
      url: m.sourceUrl,
      publishedAt,
      domainIds: matchedDomains.map((d) => d.domainId),
      matchedDomains,
      evidence: { materialId: m.id, quote: m.title ?? null },
      evalRes,
      texts,
      scoringPlatforms: m.platform ? [m.platform] : [],
      stats: {},
      bestRank: null,
      latestAt: m.createdAt ?? null,
      firstSeenAt: null,
      excludeMaterialId: m.id,
    }))
  }

  // ---------- 平台过滤（可选） ----------
  let candidates = built
  if (platformFilter) {
    candidates = candidates.filter((c) => c.platform === platformFilter
      || (Array.isArray(c.platforms) && c.platforms.includes(platformFilter)))
  }

  // ---------- 排序：total 降序 → sourceBonus 降序 → publishedAt 降序 → key 升序 ----------
  const keyOf = (c) => c.key
  candidates.sort((a, b) => {
    if (b.total !== a.total) return b.total - a.total
    if (b.sourceBonus !== a.sourceBonus) return b.sourceBonus - a.sourceBonus
    return comparePublishedDesc(toMs(a.publishedAt), toMs(b.publishedAt), keyOf(a), keyOf(b))
  })

  const totalCount = candidates.length
  if (Number.isFinite(Number(limit)) && Number(limit) > 0) {
    candidates = candidates.slice(0, Math.trunc(Number(limit)))
  }
  return { candidates, total: totalCount }
}
