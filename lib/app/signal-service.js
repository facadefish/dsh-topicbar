// SignalService：跨平台事件聚合、同口径趋势、情报质量报告、创作者反馈/三态偏好规则与附带灵感推荐。
// 硬约束：不自动写选题卡；不从全库 materials/topics 反推偏好；hide 规则硬优先压过 boost。
import { TopicBarError, assertInput } from '../domain/errors.js'
import { clusterEvents, computeMomentum, tokenizeTitle } from '../domain/signals.js'
import {
  PREFERENCE_FACETS,
  PREFERENCE_STANCES,
  CREATOR_SIGNAL_ACTIONS,
  normalizeRuleValue,
  normalizeRuleScope,
  buildCreatorProfile,
  evaluateCandidate,
} from '../domain/preferences.js'

function parseJsonArray(raw) {
  if (!raw) return []
  if (Array.isArray(raw)) return raw
  try {
    const v = JSON.parse(raw)
    return Array.isArray(v) ? v : []
  } catch { return [] }
}

function parseJsonObj(raw) {
  if (!raw) return {}
  if (typeof raw === 'object') return raw
  try {
    const v = JSON.parse(raw)
    return v && typeof v === 'object' ? v : {}
  } catch { return {} }
}

const MAX_TERM_LIST = 50
const MAX_TERM_LEN = 64
const MAX_META_LEN = 120
const MAX_ID_LEN = 200
const MAX_NOTE_LEN = 500

function validateStringList(raw, field) {
  if (raw === undefined || raw === null) return undefined
  assertInput(Array.isArray(raw), `terms.${field} must be an array of strings`)
  assertInput(raw.length <= MAX_TERM_LIST, `terms.${field} allows at most ${MAX_TERM_LIST} items`)
  const out = []
  for (const entry of raw) {
    assertInput(typeof entry === 'string', `terms.${field} entries must be strings`)
    const s = entry.trim()
    assertInput(s.length > 0 && s.length <= MAX_TERM_LEN, `terms.${field} entries must be 1..${MAX_TERM_LEN} characters`)
    out.push(s)
  }
  return [...new Set(out)]
}

function validateOptionalString(raw, field, maxLen = MAX_META_LEN) {
  if (raw === undefined || raw === null) return undefined
  assertInput(typeof raw === 'string', `${field} must be a string`)
  const s = raw.trim()
  if (!s) return undefined
  assertInput(s.length <= maxLen, `${field} must be <= ${maxLen} characters`)
  return s
}

function validateSignalTerms(rawTerms) {
  if (rawTerms === undefined || rawTerms === null) return {}
  assertInput(typeof rawTerms === 'object' && !Array.isArray(rawTerms), 'terms must be a plain object')
  const clean = {}
  const keywords = validateStringList(rawTerms.keywords, 'keywords')
  if (keywords !== undefined && keywords.length) clean.keywords = keywords
  const tags = validateStringList(rawTerms.tags, 'tags')
  if (tags !== undefined && tags.length) clean.tags = tags
  const platform = validateOptionalString(rawTerms.platform, 'terms.platform', MAX_META_LEN)
  if (platform !== undefined) clean.platform = platform
  const authorName = validateOptionalString(rawTerms.authorName, 'terms.authorName', MAX_META_LEN)
  if (authorName !== undefined) clean.authorName = authorName
  const authorKey = validateOptionalString(rawTerms.authorKey, 'terms.authorKey', MAX_META_LEN)
  if (authorKey !== undefined) clean.authorKey = authorKey
  return clean
}

function candidateOf(it) {
  return {
    platform: it.platform,
    title: it.title,
    summary: it.summary ?? null,
    body_md: it.body_md ?? null,
    authorId: it.author_id ?? null,
    authorName: it.author_name ?? null,
    tags: parseJsonArray(it.tags_json),
  }
}

export function createSignalService({ repos, registry = null, settings = null, cooldown = null, clock = null, domainService = null } = {}) {
  assertInput(repos?.items, 'repos.items is required')
  assertInput(repos?.preferences, 'repos.preferences is required')
  const nowIso = () => (clock?.nowIso ? clock.nowIso() : new Date().toISOString())
  const nowMs = () => (clock?.now ? clock.now().getTime() : Date.now())

  function currentProfile() {
    const signals = repos.preferences.listAllSignals()
    const rules = repos.preferences.listRules()
    return buildCreatorProfile({ signals, rules })
  }

  function recentHotPool({ windowHours = 72, limit = 1000, platform = null, category = null } = {}) {
    const safeWindow = Math.max(1, Number(windowHours) || 72)
    const safeLimit = Math.max(1, Math.min(1500, Number(limit) || 1000))
    const cutoffMs = nowMs() - safeWindow * 3600 * 1000
    const sinceIso = new Date(cutoffMs).toISOString()
    if (typeof repos.items.listHotForSignals === 'function') {
      return repos.items.listHotForSignals({ since: sinceIso, platform, category, limit: safeLimit })
    }
    const rows = repos.items.listHot({ platform, category, sort: 'latest', limit: safeLimit, offset: 0 })
    return rows.filter((r) => {
      const t = Date.parse(r.published_at ?? r.last_seen_at ?? r.fetched_at ?? '')
      return !Number.isFinite(t) || t >= cutoffMs
    })
  }

  function computeClusters({ windowHours = 72, minPlatforms = 1, platform = null, category = null, threshold = 0.45, limit = 30, includeHidden = false } = {}) {
    const safeWindow = Math.max(1, Number(windowHours) || 72)
    const pool = recentHotPool({ windowHours: safeWindow, platform, category })
    const prof = currentProfile()
    // 聚簇前先逐条评估并过滤硬屏蔽（包含仅正文命中 hide 的条目），避免隐藏条目污染或伪造跨平台簇。
    const evalById = new Map()
    const eligible = []
    for (const it of pool) {
      const ev = evaluateCandidate(candidateOf(it), prof)
      evalById.set(it.id, ev)
      if (!includeHidden && ev.visibility === 'hidden') continue
      eligible.push(it)
    }
    const raw = clusterEvents(eligible, { threshold: Number(threshold) || 0.45, maxWindowHours: safeWindow })
    const minP = Math.max(1, Number(minPlatforms) || 1)
    const repsByKey = new Map()
    const out = []
    for (const cl of raw) {
      if (cl.platformCount < minP) continue
      const rep = cl.items[0]
      const evalRes = evalById.get(rep.id) ?? evaluateCandidate(candidateOf(rep), prof)
      if (!includeHidden && evalRes.visibility === 'hidden') continue
      repsByKey.set(cl.clusterKey, rep)
      out.push({
        clusterKey: cl.clusterKey,
        title: cl.title,
        primaryItemId: cl.primaryItemId,
        platforms: cl.platforms,
        platformCount: cl.platformCount,
        itemCount: cl.itemCount,
        bestRank: cl.bestRank,
        latestAt: cl.latestAt,
        earliestAt: cl.earliestAt,
        visibility: evalRes.visibility,
        reasons: evalRes.reasons,
        items: cl.items.slice(0, 8).map((it) => ({
          id: it.id, platform: it.platform, sourceId: it.source_id ?? null,
          title: it.title, url: it.url, rank: it.rank ?? null,
          publishedAt: it.published_at ?? null, fetchedAt: it.fetched_at ?? null,
        })),
      })
    }
    out.sort((a, b) => (b.platformCount - a.platformCount) || (b.itemCount - a.itemCount) || String(b.latestAt ?? '').localeCompare(String(a.latestAt ?? '')))
    const max = Math.max(1, Math.min(100, Number(limit) || 30))
    return { items: out.slice(0, max), total: out.length, windowHours: safeWindow, repsByKey, prof }
  }

  function clusters(opts = {}) {
    const { items, total, windowHours } = computeClusters(opts)
    return { items, total, windowHours }
  }

  function rising({ windowHours = 72, limit = 30, includeHidden = false } = {}) {
    const safeWindow = Math.max(1, Number(windowHours) || 72)
    const pool = recentHotPool({ windowHours: safeWindow, limit: 600 })
    const since = new Date(nowMs() - safeWindow * 3600 * 1000).toISOString()
    const snapsMap = repos.metrics?.listForItems
      ? repos.metrics.listForItems(pool.map((r) => r.id), { since })
      : new Map()
    const prof = currentProfile()
    const countItems = []
    const rankItems = []
    for (const it of pool) {
      const snaps = snapsMap.get(it.id) ?? []
      const m = computeMomentum(snaps)
      const countRising = m.byMetric?.trend === 'rising'
      const rankRising = m.byRank?.trend === 'rising'
      if (!countRising && !rankRising) continue
      const evalRes = evaluateCandidate(candidateOf(it), prof)
      if (!includeHidden && evalRes.visibility === 'hidden') continue
      const base = {
        itemId: it.id,
        platform: it.platform,
        title: it.title,
        url: it.url,
        authorName: it.author_name ?? null,
        publishedAt: it.published_at ?? null,
        fetchedAt: it.fetched_at ?? null,
        visibility: evalRes.visibility,
        reasons: evalRes.reasons,
      }
      if (countRising) countItems.push({ ...base, momentum: m.byMetric })
      if (rankRising) rankItems.push({ ...base, momentum: m.byRank })
    }
    countItems.sort((a, b) => (b.momentum.velocityPerHour ?? 0) - (a.momentum.velocityPerHour ?? 0))
    rankItems.sort((a, b) => (b.momentum.delta ?? 0) - (a.momentum.delta ?? 0))
    const max = Math.max(1, Math.min(100, Number(limit) || 30))
    return {
      byMetric: countItems.slice(0, max),
      byRank: rankItems.slice(0, max),
      total: countItems.length + rankItems.length,
      windowHours: safeWindow,
      note: '计数速率与名次跃升分榜计算，不跨平台混加不同口径原始数值；历史无 sourceId 的快照标为 unknown。',
    }
  }

  function qualityReport() {
    const states = new Map((repos.sources?.listAll?.() ?? []).map((s) => [s.id, s]))
    const disabled = new Set(settings?.get?.().disabledSources ?? [])
    const adapters = registry ? registry.all() : []
    const sourceRows = adapters.length ? adapters.map((a) => {
      const s = states.get(a.meta.id)
      const isEnabled = s ? Boolean(s.enabled) && !disabled.has(a.meta.id) : !disabled.has(a.meta.id)
      const cooling = Boolean(cooldown?.isCooling?.(a.meta.platform))
      return {
        id: a.meta.id, platform: a.meta.platform, name: a.meta.name,
        enabled: isEnabled, cooling,
        lastSuccessAt: s?.last_success_at ?? null,
        lastErrorAt: s?.last_error_at ?? null,
        errorCount: Number(s?.error_count ?? 0),
      }
    }) : [...states.values()].map((s) => ({
      id: s.id, platform: s.platform, name: s.name,
      enabled: Boolean(s.enabled) && !disabled.has(s.id),
      cooling: Boolean(cooldown?.isCooling?.(s.platform)),
      lastSuccessAt: s.last_success_at ?? null,
      lastErrorAt: s.last_error_at ?? null,
      errorCount: Number(s.error_count ?? 0),
    }))

    const enabledSources = sourceRows.filter((s) => s.enabled)
    const healthySources = enabledSources.filter((s) => s.lastSuccessAt && s.errorCount === 0 && !s.cooling)
    const failingSources = enabledSources.filter((s) => s.errorCount > 0)
    const coolingSources = enabledSources.filter((s) => s.cooling)
    const unrunSources = enabledSources.filter((s) => !s.lastSuccessAt && s.errorCount === 0)

    const since24h = new Date(nowMs() - 24 * 3600 * 1000).toISOString()
    const recentItems = repos.items.list({ limit: 2000, offset: 0 })
    const hasFirstSeen = typeof repos.items.countFirstSeenSince === 'function'
    const fetchedLast24h = hasFirstSeen
      ? repos.items.countFirstSeenSince(since24h)
      : recentItems.filter((it) => String(it.fetched_at ?? '') >= since24h).length
    const withBody = recentItems.filter((it) => typeof it.body_md === 'string' && it.body_md.trim().length > 0).length
    const bodyRate = recentItems.length ? Math.round((withBody / recentItems.length) * 1000) / 10 : null

    const snapsMap = repos.metrics?.listForItems
      ? repos.metrics.listForItems(recentItems.slice(0, 500).map((r) => r.id))
      : new Map()
    const sampleDenom = Math.min(recentItems.length, 500)
    let multiSnapCount = 0
    for (const snaps of snapsMap.values()) {
      const m = computeMomentum(snaps)
      if (m.seenCount >= 2 && m.sourceId && m.trend !== 'unknown') multiSnapCount++
    }
    const multiSnapRate = sampleDenom ? Math.round((multiSnapCount / sampleDenom) * 1000) / 10 : null

    return {
      at: nowIso(),
      sources: {
        total: sourceRows.length,
        enabled: enabledSources.length,
        disabled: sourceRows.length - enabledSources.length,
        healthy: healthySources.length,
        failing: failingSources.length,
        cooling: coolingSources.length,
        unrun: unrunSources.length,
        topFailing: [...failingSources].sort((a, b) => b.errorCount - a.errorCount).slice(0, 10),
      },
      content: {
        totalItems: Number(repos.items.count?.() ?? recentItems.length),
        fetchedLast24h,
        fetchedBasis: hasFirstSeen ? 'first_seen_at' : 'fetched_at',
        sampleSize: recentItems.length,
        bodyCoveragePercent: bodyRate,
        multiSnapshotSampleSize: sampleDenom,
        multiSnapshotCoveragePercent: multiSnapRate,
      },
    }
  }

  function recordSignal({ dedupeKey = null, itemId = null, materialId = null, topicId = null, action, terms = null, note = null } = {}) {
    assertInput(CREATOR_SIGNAL_ACTIONS.includes(action), `invalid signal action: ${action}`)
    const cleanDedupeKey = validateOptionalString(dedupeKey, 'dedupeKey', MAX_ID_LEN) ?? null
    const cleanItemId = validateOptionalString(itemId, 'itemId', MAX_ID_LEN) ?? null
    const cleanMaterialId = validateOptionalString(materialId, 'materialId', MAX_ID_LEN) ?? null
    const cleanTopicId = validateOptionalString(topicId, 'topicId', MAX_ID_LEN) ?? null
    let cleanNote = null
    if (note !== undefined && note !== null) {
      assertInput(typeof note === 'string', 'note must be a string')
      assertInput(note.length <= MAX_NOTE_LEN, `note must be <= ${MAX_NOTE_LEN} characters`)
      cleanNote = note
    }
    const enrichedTerms = validateSignalTerms(terms)
    assertInput(
      Boolean(cleanItemId || cleanMaterialId || cleanTopicId || Object.keys(enrichedTerms).length > 0),
      'signal requires target id or valid terms',
    )
    if (cleanItemId && repos.items?.getById) {
      const it = repos.items.getById(cleanItemId)
      if (!it) throw new TopicBarError('NOT_FOUND', 'content item not found', { itemId: cleanItemId })
      if (!enrichedTerms.platform && typeof it.platform === 'string' && it.platform.trim()) {
        enrichedTerms.platform = it.platform.trim().slice(0, MAX_META_LEN)
      }
      if (!enrichedTerms.authorName && typeof it.author_name === 'string' && it.author_name.trim()) {
        enrichedTerms.authorName = it.author_name.trim().slice(0, MAX_META_LEN)
      }
      if (!enrichedTerms.authorKey && it.author_id && it.platform) {
        enrichedTerms.authorKey = `${it.platform}:${it.author_id}`.slice(0, MAX_META_LEN)
      }
      if (!enrichedTerms.tags) {
        const itemTags = parseJsonArray(it.tags_json)
          .filter((t) => typeof t === 'string' && t.trim().length > 0)
          .map((t) => t.trim().slice(0, MAX_TERM_LEN))
          .slice(0, MAX_TERM_LIST)
        if (itemTags.length) enrichedTerms.tags = itemTags
      }
      if (!enrichedTerms.keywords) {
        const kws = tokenizeTitle(it.title)
          .map((t) => String(t).trim().slice(0, MAX_TERM_LEN))
          .filter(Boolean)
          .slice(0, 8)
        if (kws.length) enrichedTerms.keywords = kws
      }
    }
    if (cleanMaterialId && repos.materials?.getById && !repos.materials.getById(cleanMaterialId)) {
      throw new TopicBarError('NOT_FOUND', 'material not found', { materialId: cleanMaterialId })
    }
    if (cleanTopicId && repos.topics?.getById && !repos.topics.getById(cleanTopicId)) {
      throw new TopicBarError('NOT_FOUND', 'topic not found', { topicId: cleanTopicId })
    }
    const id = repos.preferences.recordSignal({
      dedupeKey: cleanDedupeKey,
      itemId: cleanItemId,
      materialId: cleanMaterialId,
      topicId: cleanTopicId,
      action,
      terms: Object.keys(enrichedTerms).length ? enrichedTerms : null,
      note: cleanNote,
      createdAt: nowIso(),
    })
    return { id, action, itemId: cleanItemId, materialId: cleanMaterialId, topicId: cleanTopicId }
  }

  function listSignals({ action = null, limit = 50, offset = 0 } = {}) {
    if (action) assertInput(CREATOR_SIGNAL_ACTIONS.includes(action), `invalid signal action: ${action}`)
    const rows = repos.preferences.listSignals({ action, limit: Math.min(200, Math.max(1, Number(limit) || 50)), offset: Math.max(0, Number(offset) || 0) })
    return {
      items: rows.map((r) => ({
        id: r.id, itemId: r.item_id, materialId: r.material_id, topicId: r.topic_id,
        action: r.action, terms: parseJsonObj(r.terms_json), note: r.note, createdAt: r.created_at,
      })),
      total: rows.length,
    }
  }

  function deleteSignal(id) {
    const numId = Number(id)
    assertInput(Number.isInteger(numId) && numId > 0, 'signal id is required')
    const changes = repos.preferences.deleteSignal(numId)
    if (!changes) throw new TopicBarError('NOT_FOUND', 'signal not found', { id: numId })
    return { id: numId, deleted: true }
  }

  function clearSignals() {
    const deleted = repos.preferences.clearSignals()
    return { deleted }
  }

  function listRules({ scope = null, stance = null } = {}) {
    if (stance) assertInput(PREFERENCE_STANCES.includes(stance), `invalid stance: ${stance}`)
    const rows = repos.preferences.listRules({ scope: scope ? normalizeRuleScope(scope) : null, stance })
    return { items: rows, total: rows.length }
  }

  function upsertRule({ facet, value, scope = '*', stance, note = null } = {}) {
    assertInput(PREFERENCE_FACETS.includes(facet), `invalid facet: ${facet}`)
    assertInput(PREFERENCE_STANCES.includes(stance), `invalid stance: ${stance}`)
    const normValue = normalizeRuleValue(facet, value)
    const normScope = normalizeRuleScope(scope)
    const id = repos.preferences.upsertRule({
      facet, value: normValue, scope: normScope, stance, note: note ?? null, now: nowIso(),
    })
    return repos.preferences.getRule(id)
  }

  function deleteRule(id) {
    assertInput(typeof id === 'string' && id.trim(), 'rule id is required')
    const changes = repos.preferences.deleteRule(id)
    if (!changes) throw new TopicBarError('NOT_FOUND', 'preference rule not found', { id })
    return { id, deleted: true }
  }

  function profile() {
    const prof = currentProfile()
    // 启用领域摘要（v7）：供个人中心/选题入口快速判断当前关注范围
    let domains = []
    if (repos.domains?.list) {
      for (const d of repos.domains.list({ enabled: true })) {
        domains.push({
          id: d.id,
          name: d.name,
          rule: d.rule,
          platforms: parseJsonArray(d.platforms_json ?? d.platforms),
          autoSearch: Boolean(d.auto_search ?? d.autoSearch),
          unreadCount: repos.domains.countUnread ? repos.domains.countUnread(d.id) : 0,
        })
      }
    }
    return { ...prof.summary, rules: prof.rules, domains, domainCount: domains.length }
  }

  /**
   * 条目入库后的领域匹配入口（v7）：仅当组合根注入 domainService 时生效；
   * 未注入时返回零判定（由 index 的 onItemsIngested / subscription 别名负责触发）。
   */
  function matchItems(items = [], origin = 'hot') {
    if (!domainService || typeof domainService.matchItems !== 'function') return { matched: 0, skipped: 0, perDomain: [] }
    return domainService.matchItems(items, origin)
  }

  /**
   * 附带的个性化灵感推荐（不自动创建选题卡，不输出伪装客观的统一总分）：
   * 综合跨平台共振簇 + 升温信号 + 创作者偏好，过滤 hide 硬屏蔽，明示每条依据。
   */
  function suggestions({ windowHours = 72, limit = 12 } = {}) {
    const clusterRes = computeClusters({ windowHours, minPlatforms: 1, limit: 60, includeHidden: false })
    const prof = clusterRes.prof
    const risingRes = rising({ windowHours, limit: 40, includeHidden: false })
    const risingMap = new Map()
    for (const r of [...risingRes.byMetric, ...risingRes.byRank]) {
      const prev = risingMap.get(r.itemId)
      if (!prev || (prev.momentum.unit === 'rank' && r.momentum.unit !== 'rank')) risingMap.set(r.itemId, r)
    }

    const out = []
    for (const cl of clusterRes.items) {
      const rep = clusterRes.repsByKey.get(cl.clusterKey) ?? cl.items[0]
      if (!rep) continue
      const rise = risingMap.get(rep.id)
      const evalRes = evaluateCandidate(candidateOf(rep), prof)
      if (evalRes.visibility === 'hidden') continue
      const reasons = [...evalRes.reasons]
      let signalBoost = 0
      if (cl.platformCount >= 2) {
        signalBoost += cl.platformCount * 2
        reasons.unshift(`${cl.platformCount} 个平台同时讨论`)
      }
      if (rise) {
        signalBoost += 2.5
        reasons.unshift(rise.momentum.unit === 'rank'
          ? `排名上升 ${rise.momentum.delta} 位`
          : `${rise.momentum.metric} 升温中`)
      }
      if (cl.bestRank !== null && cl.bestRank <= 10) {
        signalBoost += 1
        reasons.push(`最高榜位 #${cl.bestRank}`)
      }
      if (!reasons.length && cl.platformCount === 1 && !rise) continue
      out.push({
        itemId: rep.id,
        clusterKey: cl.clusterKey,
        title: cl.title,
        url: rep.url,
        platform: rep.platform,
        platforms: cl.platforms,
        platformCount: cl.platformCount,
        itemCount: cl.itemCount,
        bestRank: cl.bestRank,
        latestAt: cl.latestAt,
        visibility: evalRes.visibility,
        reasons: [...new Set(reasons)],
        _sortScore: evalRes.affinity + signalBoost,
      })
    }
    out.sort((a, b) => (b._sortScore - a._sortScore) || (b.platformCount - a.platformCount) || String(b.latestAt ?? '').localeCompare(String(a.latestAt ?? '')))
    const max = Math.max(1, Math.min(30, Number(limit) || 12))
    return {
      items: out.slice(0, max).map(({ _sortScore, ...rest }) => rest),
      total: out.length,
      profileSummary: {
        ruleCount: prof.summary.ruleCount,
        hideCount: prof.summary.hideCount,
        signalCount: prof.summary.signalCount,
      },
      note: '仅为附带灵感参考，不替代创作者决策；点击「填入草稿」后须由创作者确认才创建选题卡。',
    }
  }

  return {
    clusters,
    rising,
    qualityReport,
    recordSignal,
    listSignals,
    deleteSignal,
    clearSignals,
    listRules,
    upsertRule,
    deleteRule,
    profile,
    suggestions,
    matchItems,
  }
}
