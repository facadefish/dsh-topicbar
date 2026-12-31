// DomainService：关注领域（domains/domain_items）的 CRUD、命中流、回填、跨来源匹配与自动搜索调度。
// 合并来源规则：hot / search / read / account / material；domain_items 作为领域流的唯一事实来源。
import { TopicBarError, assertInput } from '../domain/errors.js'
import { validateDomainInput, deriveDomainKeywords } from '../domain/profile.js'
import { parseSubscriptionRule, matchSubscription } from '../domain/signals.js'
import { domainSearchBudgetOf } from '../domain/settings.js'

export const HIT_STATES = Object.freeze(['unread', 'read', 'saved', 'dismissed'])
export const MATCH_ORIGINS = Object.freeze(['hot', 'search', 'read', 'account', 'material', 'unknown'])

const AUTO_SEARCH_INTERVAL_MS = 6 * 3600 * 1000
const AUTO_SEARCH_MAX_DOMAINS = 3
const AUTO_SEARCH_MAX_PLATFORMS = 6
const AUTO_SEARCH_DEFAULT_PLATFORMS = 6
const AUTO_SEARCH_QUERY_MAX = 180
const BUDGET_KEY = 'domainSearchBudget'
const DEFAULT_DAILY_BUDGET = 60
const DEFAULT_FEED_LIMIT = 30
const MAX_FEED_LIMIT = 100
const CREATE_BACKFILL_DEFAULT = 300
const BACKFILL_DEFAULT = 500
const BACKFILL_MAX = 5000
const MAX_SIGNAL_TERM_LEN = 64
const MAX_SIGNAL_TERMS = 50
// 回填写入 domain_items 的来源口径：与迁移 0007（origins_json 按 sources.kind 回填）一致——
// hot → read → search 的固定顺序去重并集；account 类来源不计入；无来源关联的旧条目记 unknown。
const BACKFILL_ORIGIN_KINDS = Object.freeze(['hot', 'read', 'search'])

function parseJsonArray(raw) {
  if (!raw) return []
  if (Array.isArray(raw)) return raw
  try {
    const v = JSON.parse(raw)
    return Array.isArray(v) ? v : []
  } catch { return [] }
}

function parseJsonObject(raw) {
  if (!raw) return {}
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw
  try {
    const v = JSON.parse(raw)
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {}
  } catch { return {} }
}

/** 规整命中词（与旧 subscription markHit 一致的信号账本契约：1..64 字符、最多 50 项、去重）。 */
function sanitizeSignalKeywords(terms) {
  const out = []
  for (const raw of terms ?? []) {
    if (typeof raw !== 'string') continue
    const s = raw.trim()
    if (s.length > 0 && s.length <= MAX_SIGNAL_TERM_LEN) out.push(s)
    if (out.length >= MAX_SIGNAL_TERMS) break
  }
  return [...new Set(out)]
}

function isoNow(clock) {
  if (typeof clock === 'function') {
    const v = clock()
    return v instanceof Date ? v.toISOString() : String(v)
  }
  if (clock && typeof clock.nowIso === 'function') return clock.nowIso()
  if (clock && typeof clock.now === 'function') {
    const v = clock.now()
    return v instanceof Date ? v.toISOString() : String(v)
  }
  return new Date().toISOString()
}

function toMs(now) {
  if (now === undefined || now === null) return Date.now()
  if (now instanceof Date) return now.getTime()
  if (typeof now === 'number') return now
  return Date.parse(String(now))
}

function localDateKey(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function itemTagsText(item) {
  const raw = item.tags !== undefined && item.tags !== null ? item.tags : item.tags_json
  if (Array.isArray(raw)) return raw.filter((x) => typeof x === 'string').join(' ')
  const arr = parseJsonArray(raw)
  if (arr.length) return arr.filter((x) => typeof x === 'string').join(' ')
  return typeof raw === 'string' ? raw : ''
}

/**
 * 领域行 → DTO。字段与设计 5.4 / 附录 B.1 对齐；keywords_json 为空时由规则派生展示词。
 */
export function formatDomainRow(row, counts = {}) {
  const rule = row.rule ?? ''
  let keywords = parseJsonArray(row.keywords_json)
  if (!keywords.length && rule) {
    try { keywords = deriveDomainKeywords(rule) } catch { keywords = [] }
  }
  return {
    id: row.id,
    name: row.name ?? null,
    rule,
    platforms: parseJsonArray(row.platforms_json),
    keywords,
    enabled: Boolean(row.enabled),
    autoSearch: Boolean(row.auto_search),
    maxHitsPerRun: row.max_hits_per_run ?? null,
    lastMatchedAt: row.last_matched_at ?? null,
    lastAttemptAt: row.last_attempt_at ?? null,
    lastSearchStatus: row.last_search_status ?? null,
    lastSearchedAt: row.last_searched_at ?? null,
    unreadCount: counts.unreadCount ?? 0,
    totalHits: counts.totalHits ?? 0,
    createdAt: row.created_at ?? null,
    updatedAt: row.updated_at ?? null,
  }
}

export function createDomainService({
  repos,
  clock = null,
  tx = null,
  settings = null,
  profile = null,
  library = null,
  onCreatorSignal = null,
  searchService = null,
  searchPlatforms = null,
  runSearch = null,
} = {}) {
  assertInput(repos?.domains, 'repos.domains is required')
  void profile

  const nowIso = () => isoNow(clock)
  const withTx = (fn) => {
    if (typeof tx === 'function') return tx(fn)
    if (typeof repos.transaction === 'function') return repos.transaction(fn)
    return fn()
  }
  const addEvent = (type, domainId, payload, at) => {
    if (typeof repos.events?.add !== 'function') return
    repos.events.add(type, 'domain', domainId ?? null, payload ?? null, at ?? nowIso())
  }

  function countsOf(domainId) {
    return {
      unreadCount: repos.domains.countUnread(domainId),
      totalHits: repos.domains.countItems(domainId),
    }
  }

  function formatDomain(row, counts = null) {
    return formatDomainRow(row, counts ?? countsOf(row.id))
  }

  function requireDomainRow(id) {
    assertInput(typeof id === 'string' && id.trim(), 'domain id is required')
    const row = repos.domains.getById(id)
    if (!row) throw new TopicBarError('NOT_FOUND', 'domain not found', { domainId: id })
    return row
  }

  function listDomains({ enabled } = {}) {
    const rows = repos.domains.list(enabled === undefined || enabled === null ? {} : { enabled: Boolean(enabled) })
    const items = rows.map((row) => formatDomain(row))
    return {
      items,
      total: items.length,
      unreadTotal: repos.domains.countUnread(),
    }
  }

  function getDomain(id) {
    return formatDomain(requireDomainRow(id))
  }

  function createDomain(input = {}) {
    const v = validateDomainInput(input)
    const at = nowIso()
    return withTx(() => {
      const id = repos.domains.create({
        name: v.name,
        rule: v.rule,
        keywords: v.keywords,
        platforms: v.platforms,
        autoSearch: v.autoSearch ?? false,
        enabled: v.enabled ?? true,
        maxHitsPerRun: v.maxHitsPerRun ?? null,
        createdAt: at,
        updatedAt: at,
      })
      if (v.backfill !== false) {
        const backfill = backfillDomain(id, { limit: v.backfillLimit ?? CREATE_BACKFILL_DEFAULT })
        return { ...getDomain(id), backfill }
      }
      return getDomain(id)
    })
  }

  function updateDomain(id, patch = {}) {
    const cur = reqRow(id)
    const v = validateDomainInput(patch, { partial: true })
    const repoPatch = {}
    let changed = false
    if (v.name !== undefined) {
      repoPatch.name = v.name
      if (v.name !== (cur.name ?? null)) changed = true
    }
    if (v.rule !== undefined) {
      repoPatch.rule = v.rule
      if (v.rule !== cur.rule) changed = true
    }
    if (v.keywords !== undefined) {
      const curKeywords = keywordListOf(cur)
      if (JSON.stringify(v.keywords) !== JSON.stringify(curKeywords)) {
        repoPatch.keywords = v.keywords
        changed = true
      }
    }
    if (v.platforms !== undefined) {
      const curPlatforms = parseJsonArray(cur.platforms_json)
      if (JSON.stringify(v.platforms) !== JSON.stringify(curPlatforms)) {
        repoPatch.platforms = v.platforms
        changed = true
      }
    }
    if (v.enabled !== undefined) {
      repoPatch.enabled = v.enabled
      if (Boolean(v.enabled) !== Boolean(cur.enabled)) changed = true
    }
    if (v.autoSearch !== undefined) {
      repoPatch.auto_search = Boolean(v.autoSearch)
      if (Boolean(v.autoSearch) !== Boolean(cur.auto_search)) changed = true
    }
    if (v.maxHitsPerRun !== undefined) {
      repoPatch.max_hits_per_run = v.maxHitsPerRun
      if ((v.maxHitsPerRun ?? null) !== (cur.max_hits_per_run ?? null)) changed = true
    }
    // 无实际变化时跳过仓储写入（避免空操作事件与 updated_at 抖动）
    if (!changed) return formatDomain(cur)
    repoPatch.updated_at = nowIso()
    withTx(() => { repos.domains.update(id, repoPatch) })
    return getDomain(id)
  }

  function deleteDomain(id) {
    requireDomainRow(id)
    const changes = withTx(() => repos.domains.remove(id))
    // 领域删除后其 domain_items 由外键级联清理；素材与条目本身保留。
    return { id, deleted: changes > 0 }
  }

  // ---- 匹配 ----

  function normalizeMatchItem(item) {
    if (!item || typeof item !== 'object') return null
    const id = item.id ?? item.itemId ?? null
    if (!id) return null
    const tags = itemTagsText(item)
    const summary = [item.summary ?? '', tags].filter(Boolean).join(' ')
    return {
      id,
      item_uid: item.id ?? null,
      deleted_at: item.deleted_at ?? null,
      platform: item.platform ?? null,
      title: item.title ?? '',
      summary,
      body_md: item.body_md ?? '',
      author_name: item.author_name ?? item.authorName ?? '',
      published_at: item.published_at ?? item.publishedAt ?? null,
      fetched_at: item.fetched_at ?? item.fetchedAt ?? null,
    }
  }

  function sortMatchItems(items) {
    return [...items].filter((it) => it && (it.id ?? it.itemId) && !it.deleted_at)
      .sort((a, b) => String(b.published_at ?? b.publishedAt ?? b.fetched_at ?? b.fetchedAt ?? '')
        .localeCompare(String(a.published_at ?? a.publishedAt ?? a.fetched_at ?? a.fetchedAt ?? ''))
        || String(a.id ?? a.itemId).localeCompare(String(b.id ?? b.itemId)))
  }

  function matchOne(item, parsedRule, domainRow) {
    try {
      return matchSubscription(item, {
        rule: parsedRule,
        platforms_json: domainRow.platforms_json ?? null,
        enabled: true,
      })
    } catch {
      return null
    }
  }

  /**
   * 对已落库条目做跨来源匹配：命中的领域写入 domain_items（合并 origins 并集）并推进 last_matched_at。
   * origin ∈ hot|search|read|account|material。返回 {matched, skipped, perDomain:[{domainId,matched}]}。
   */
  function matchItems(items, originOrOptions = 'hot') {
    assertInput(Array.isArray(items), 'items must be an array')
    let origin = 'hot'
    let domainId = null
    if (typeof originOrOptions === 'string') {
      origin = originOrOptions
    } else if (originOrOptions && typeof originOrOptions === 'object') {
      origin = originOrOptions.origin ?? 'hot'
      domainId = originOrOptions.domainId ?? originOrOptions.subscriptionId ?? null
    } else if (originOrOptions !== undefined && originOrOptions !== null) {
      throw new TopicBarError('INVALID_INPUT', 'origin must be a string')
    }
    assertInput(MATCH_ORIGINS.includes(origin), `invalid match origin: ${origin}`)
    if (!items.length) return { matched: 0, skipped: 0, perDomain: [] }
    let domains = repos.domains.list({ enabled: true })
    if (domainId) domains = domains.filter((d) => d.id === domainId)
    if (!domains.length) return { matched: 0, skipped: 0, perDomain: [] }

    const sorted = sortMatchItems(items)
    if (!sorted.length) return { matched: 0, skipped: 0, perDomain: [] }
    const normalized = sorted.map((it) => normalizeMatchItem(it)).filter(Boolean)
    const matchedByPlanId = new Map()
    const at = nowIso()
    let totalMatched = 0
    let totalSkipped = 0
    const perDomain = []

    for (const domain of domains) {
      let parsed
      try { parsed = parseSubscriptionRule(domain.rule) } catch { parsed = null }
      if (!parsed) {
        perDomain.push({ domainId: domain.id, matched: 0 })
        continue
      }
      const cap = domain.max_hits_per_run ? Number(domain.max_hits_per_run) : Infinity
      let added = 0
      let dup = 0
      for (const item of normalized) {
        if (added >= cap) break
        const hit = matchOne(item, parsed, domain)
        if (!hit) continue
        const existed = repos.domains.getItem(domain.id, item.id)
        if (existed) {
          dup++
          repos.domains.addItem(domain.id, item.id, { origin, matchedTerms: hit.matchedTerms })
        } else {
          repos.domains.addItem(domain.id, item.id, { origin, firstSeenAt: at, matchedTerms: hit.matchedTerms })
          added++
          totalMatched++
        }
      }
      if (added > 0) repos.domains.setLastMatched(domain.id, at)
      totalSkipped += dup
      perDomain.push({ domainId: domain.id, matched: added, skipped: dup })
    }
    void matchedByPlanId
    return { matched: totalMatched, skipped: totalSkipped, perDomain }
  }

  // ---- 回填 ----

  function candidateItems(limit) {
    const cap = Math.max(1, Math.min(Number(limit) || BACKFILL_DEFAULT, BACKFILL_MAX))
    const out = []
    const seen = new Set()
    // 热榜条目优先（listHotForSignals 仅返回热榜来源；缺失时退回 items.list）
    if (typeof repos.items?.listHotForSignals === 'function') {
      let hot = []
      try { hot = repos.items.listHotForSignals({ since: null, limit: cap }) ?? [] } catch { hot = [] }
      for (const row of hot) {
        if (row?.id && !seen.has(row.id)) { seen.add(row.id); out.push(row) }
      }
    }
    // 补充其余已落库条目（搜索/阅读/账号来源），保持旧订阅回填对全部 content_items 的覆盖。
    if (out.length < cap && typeof repos.items?.list === 'function') {
      let others = []
      try { others = repos.items.list({ limit: cap, offset: 0 }) ?? [] } catch { others = [] }
      for (const row of others) {
        if (row?.id && !seen.has(row.id)) {
          seen.add(row.id)
          out.push(row)
          if (out.length >= cap) break
        }
      }
    }
    return out.slice(0, cap)
  }

  /**
   * 来源 id → kind 映射（sources.kind 枚举：hot/search/read/account）。
   * 来源表缺失或读取失败时退化为空表：条目来源只能落到 unknown，不臆造 hot。
   */
  function sourceKindMap() {
    const map = new Map()
    let rows = []
    try { rows = repos.sources?.listAll?.() ?? [] } catch { rows = [] }
    for (const row of rows) {
      if (row?.id && row.kind) map.set(row.id, row.kind)
    }
    return map
  }

  /**
   * 推导条目的真实来源集合（迁移 0007 口径）：按 content_item_sources → sources.kind 取并集，
   * account 类来源不计入；无来源关联的旧条目保持 unknown。返回顺序固定 hot → read → search。
   */
  function originsOfItem(itemId, kindMap) {
    let links = []
    try { links = repos.items?.listSourceLinks?.(itemId) ?? [] } catch { links = [] }
    const kinds = new Set()
    for (const link of links) {
      const kind = kindMap.get(link?.source_id ?? link?.sourceId ?? '')
      if (kind && BACKFILL_ORIGIN_KINDS.includes(kind)) kinds.add(kind)
    }
    if (!kinds.size) return ['unknown']
    return BACKFILL_ORIGIN_KINDS.filter((k) => kinds.has(k))
  }

  function backfillDomain(id, { limit } = {}) {
    const row = requireDomainRow(id)
    let parsed
    try { parsed = parseSubscriptionRule(row.rule) } catch (e) {
      throw new TopicBarError('INVALID_INPUT', `invalid domain rule: ${e?.message ?? row.rule}`)
    }
    const rows = candidateItems(limit)
    const normalized = rows.map((it) => normalizeMatchItem(it)).filter(Boolean)
    const at = nowIso()
    const kindMap = sourceKindMap()
    let matched = 0
    let skipped = 0
    const run = () => {
      for (const item of normalized) {
        const hit = matchOne(item, parsed, row)
        if (!hit) continue
        const existed = repos.domains.getItem(row.id, item.id)
        if (existed) { skipped++; continue }
        // 来源按实际入口取并集（热榜刷新→hot、领域自动搜索→search、阅读→read；无来源关联→unknown），
        // 逐个来源并入即可由仓储合并 origins（与迁移回填同一口径）。
        for (const origin of originsOfItem(item.id, kindMap)) {
          repos.domains.addItem(row.id, item.id, { origin, firstSeenAt: at, matchedTerms: hit.matchedTerms })
        }
        matched++
      }
      if (matched > 0) repos.domains.setLastMatched(row.id, at)
    }
    if (typeof repos.transaction === 'function') repos.transaction(run)
    else run()
    return { scanned: rows.length, matched, skipped }
  }

  // ---- 收件箱 / 命中流 ----

  function normalizeFeedState(state) {
    if (state === null || state === undefined || state === '') return null
    assertInput(HIT_STATES.includes(state), `invalid item state: ${state}`)
    return state
  }

  function mapFeedRow(row, content = null) {
    const src = content ?? row
    return {
      itemId: row.item_id ?? row.itemId,
      domainId: row.domain_id ?? row.domainId ?? null,
      domainName: row.domain_name ?? row.domainName ?? null,
      domainRule: row.domain_rule ?? row.domainRule ?? null,
      platform: src.platform ?? null,
      title: src.title ?? null,
      summary: src.summary ?? null,
      url: src.url ?? null,
      canonicalUrl: src.canonical_url ?? src.canonicalUrl ?? null,
      authorId: src.author_id ?? src.authorId ?? null,
      authorName: src.author_name ?? src.authorName ?? null,
      tags: parseJsonArray(src.tags_json ?? src.tags),
      stats: parseJsonObject(src.stats_json ?? src.stats),
      publishedAt: src.published_at ?? src.publishedAt ?? null,
      fetchedAt: src.fetched_at ?? src.fetchedAt ?? null,
      state: row.state ?? 'unread',
      note: src.note ?? null,
      matchedAt: row.matched_at ?? row.first_seen_at ?? row.matchedAt ?? null,
      origins: parseJsonArray(row.origins_json ?? row.origins),
      matchedTerms: parseJsonArray(row.matched_terms_json ?? row.matchedTerms),
    }
  }

  function listFeed({ domainId = null, state = null, limit = DEFAULT_FEED_LIMIT, offset = 0 } = {}) {
    const cleanState = normalizeFeedState(state)
    const n = Math.max(1, Math.min(MAX_FEED_LIMIT, Number(limit) || DEFAULT_FEED_LIMIT))
    const off = Math.max(0, Number(offset) || 0)
    const did = domainId || null
    if (did !== null) assertInput(typeof did === 'string' && did.trim(), 'domainId must be a non-empty string')
    let items = []
    let total = 0
    if (did) {
      const row = repos.domains.getById(did)
      if (row) {
        const rows = repos.domains.listItems(did, { state: cleanState, limit: n, offset: off })
        total = repos.domains.countItems(did, { state: cleanState })
        items = rows.map((r) => mapFeedRow(r, r))
      }
    } else {
      const links = repos.domains.listLinks({ states: cleanState ? [cleanState] : null })
      total = links.length
      const page = links.slice(off, off + n)
      const ids = [...new Set(page.map((l) => l.item_id))]
      let contentById = new Map()
      if (ids.length && typeof repos.items?.getByIds === 'function') {
        try {
          const rows = repos.items.getByIds(ids)
          contentById = new Map(rows.map((r) => [r.id, r]))
        } catch { contentById = new Map() }
      }
      items = page.map((l) => mapFeedRow(l, contentById.get(l.item_id) ?? null))
    }
    return {
      items,
      total,
      unreadTotal: repos.domains.countUnread(),
      limit: n,
      offset: off,
      hasMore: off + items.length < total,
    }
  }

  function unread(domainId = null) {
    if (domainId !== null && domainId !== undefined && domainId !== '') {
      assertInput(typeof domainId === 'string' && domainId.trim(), 'domainId must be a non-empty string')
    }
    return { unreadTotal: repos.domains.countUnread(domainId || null) }
  }

  function markItem({ domainId, itemId, state, note = null } = {}) {
    assertInput(typeof domainId === 'string' && domainId.trim(), 'domainId is required')
    assertInput(typeof itemId === 'string' && itemId.trim(), 'itemId is required')
    assertInput(HIT_STATES.includes(state), `invalid item state: ${state}`)
    const existing = repos.domains.getItem(domainId, itemId)
    if (!existing) throw new TopicBarError('NOT_FOUND', 'domain item not found', { domainId, itemId })
    // 同状态重放直接返回：防止重试 saved/dismissed 复活已被用户清空的偏好信号。
    if (existing.state === state) {
      return { domainId, itemId, state, unchanged: true, unreadTotal: repos.domains.countUnread() }
    }
    // read 不覆盖已收藏/已忽略状态（防止自动标已读冲掉用户的明确决定）
    if (state === 'read' && (existing.state === 'saved' || existing.state === 'dismissed')) {
      return { domainId, itemId, state: existing.state, unchanged: true, unreadTotal: repos.domains.countUnread() }
    }
    const item = repos.items?.getById?.(itemId) ?? null
    const primary = item && repos.items?.primaryFor ? (repos.items.primaryFor(item) ?? item) : item
    const primaryId = primary?.id ?? itemId
    const matchedTerms = parseJsonArray(existing.matched_terms_json)
    const signalKeywords = sanitizeSignalKeywords(matchedTerms)
    let materialId = null
    const run = () => {
      const hasLibraryFav = state === 'saved' && typeof library?.favoriteItem === 'function'
      if (hasLibraryFav) {
        // 收藏信号由 library.favoriteItem 作为单一发射点（统一归到主条目 ID）；失败则整次操作回滚。
        const fav = library.favoriteItem({
          itemId,
          note: note ?? null,
          signalTerms: signalKeywords.length ? { keywords: signalKeywords } : null,
          throwOnSignalError: true,
        })
        materialId = fav?.materialId ?? fav?.id ?? null
      }
      repos.domains.setItemState(domainId, itemId, state)
      if ((state === 'dismissed' || (state === 'saved' && !hasLibraryFav)) && typeof onCreatorSignal === 'function' && item) {
        const action = state === 'saved' ? 'save' : 'dismiss'
        onCreatorSignal({
          dedupeKey: `${action}:${primaryId}`,
          itemId: primaryId,
          materialId,
          action,
          terms: signalKeywords.length ? { keywords: signalKeywords } : null,
          note: note ?? null,
        })
      }
    }
    if (typeof repos.transaction === 'function') repos.transaction(run)
    else run()
    return {
      domainId,
      itemId,
      state,
      ...(materialId ? { materialId } : {}),
      unreadTotal: repos.domains.countUnread(),
    }
  }

  // ---- 自动搜索 ----

  function currentSettings() {
    try {
      if (typeof settings === 'function') return settings() ?? {}
      if (settings && typeof settings.get === 'function') return settings.get() ?? {}
      if (settings && typeof settings === 'object') return settings
    } catch { /* ignore */ }
    return {}
  }

  /**
   * 读取当日预算计数。读不到计数 = 预算不可知 → 抛错由调用方 fail-closed（本轮不发起搜索）；
   * 仅在未配置 settings 仓储（无 getValue）时退化为 0，不算故障。
   */
  function readBudget(dateKey) {
    const getter = repos.settings?.getValue
    if (typeof getter !== 'function') return { date: dateKey, used: 0 }
    let stored
    try {
      stored = getter.call(repos.settings, BUDGET_KEY)
    } catch (e) {
      throw new TopicBarError('STORAGE_ERROR', `failed to read domain search budget: ${e?.message ?? e}`, undefined, { cause: e })
    }
    if (stored && typeof stored === 'object' && stored.date === dateKey) {
      const used = Number.isInteger(stored.used) && stored.used > 0 ? stored.used : 0
      return { date: dateKey, used }
    }
    // 日期变化（或首次）：重置为 0（写库推迟到第一次实际请求前，避免空轮污染）
    return { date: dateKey, used: 0 }
  }

  /**
   * 落盘当日预算计数。写入失败必须 fail-closed：异常上抛给调用方，由其不发起搜索、
   * 不把该次请求记成已用并中止本轮（预算被绕过比少搜一轮更危险）。
   */
  function writeBudget(budget, at) {
    const setter = repos.settings?.setValue
    if (typeof setter !== 'function') {
      throw new TopicBarError('STORAGE_ERROR', 'settings.setValue is required to persist domain search budget')
    }
    return setter.call(repos.settings, BUDGET_KEY, budget, at)
  }

  function searchablePlatforms() {
    let raw = searchPlatforms
    try { if (typeof raw === 'function') raw = raw() } catch { raw = [] }
    let entries = []
    if (Array.isArray(raw)) entries = raw
    else if (raw instanceof Set) entries = [...raw]
    else if (raw && typeof raw === 'object') {
      if (Array.isArray(raw.platforms)) entries = raw.platforms
      else entries = Object.keys(raw).filter((k) => raw[k]).map((k) => ({ platform: k }))
    }
    const disabled = new Set(currentSettings().disabledSources ?? [])
    const out = []
    const seen = new Set()
    for (const e of entries) {
      let platform = null
      let sourceId = null
      let kind = null
      if (typeof e === 'string') platform = e.trim()
      else if (e && typeof e === 'object') {
        platform = String(e.platform ?? e.id ?? '').trim()
        sourceId = e.sourceId ?? e.source_id ?? e.id ?? null
        kind = e.kind ?? null
      }
      if (!platform) continue
      if (kind && kind !== 'search') continue
      if (platform.includes('.') && (sourceId === null)) {
        // 允许直接传注册表 sourceId（如 xiaohongshu.search）
        sourceId = platform
        platform = platform.split('.')[0]
      }
      const sid = sourceId ?? `${platform}.search`
      if (disabled.has(sid) || disabled.has(platform)) continue
      if (seen.has(platform)) continue
      seen.add(platform)
      out.push(platform)
    }
    return out
  }

  function domainQuery(row, keywordList) {
    let terms = parseJsonArray(row.keywords_json)
    if (!terms.length) terms = keywordList ?? []
    if (!terms.length) {
      try {
        const parsed = parseSubscriptionRule(row.rule)
        terms = [...parsed.must, ...parsed.any]
      } catch { terms = [] }
    }
    const parts = []
    let len = 0
    for (const t of terms) {
      const s = String(t ?? '').trim()
      if (!s) continue
      const add = s.length + (parts.length ? 1 : 0)
      if (len + add > AUTO_SEARCH_QUERY_MAX) break
      parts.push(s)
      len += add
    }
    return parts.join(' ').trim()
  }

  function interpretSearchResult(result, platform) {
    const items = []
    if (Array.isArray(result)) {
      items.push(...result)
      return { status: items.length ? 'ok' : 'empty', errorCode: null, items }
    }
    const r = result && typeof result === 'object' ? result : {}
    if (Array.isArray(r.items)) items.push(...r.items)
    let entry = null
    if (Array.isArray(r.statuses)) {
      entry = r.statuses.find((s) => s && s.platform === platform) ?? r.statuses[0] ?? null
    }
    let raw = entry?.status ?? r.status ?? null
    const errCode = entry?.error?.code ?? r.error?.code ?? r.errorCode ?? null
    const count = entry && Number.isFinite(entry.count) ? entry.count : null
    if (raw === 'cached') raw = 'ok'
    let status
    if (raw === 'ok') {
      status = (count !== null ? count === 0 : (Array.isArray(r.items) && r.items.length === 0)) ? 'empty' : 'ok'
    } else if (raw === 'empty') status = 'empty'
    else if (raw === 'cooling' || raw === 'skipped_cooling' || raw === 'skipped_cooldown') status = 'cooling'
    else if (raw === 'skipped') status = errCode === 'NOT_LOGGED_IN' ? 'not_logged_in' : (errCode === 'RATE_LIMITED' ? 'cooling' : 'failed')
    else if (raw === 'not_logged_in' || raw === 'skipped_not_logged_in') status = 'not_logged_in'
    else if (raw === 'unsupported' || raw === 'disabled' || raw === 'skipped_disabled') status = 'unsupported'
    else if (raw === 'failed' || raw === 'error') status = errCode === 'NOT_LOGGED_IN' ? 'not_logged_in' : 'failed'
    else if (errCode === 'NOT_LOGGED_IN') status = 'not_logged_in'
    else if (errCode === 'RATE_LIMITED') status = 'cooling'
    else if (raw === null) status = r.ok === true ? (items.length ? 'ok' : 'empty') : 'failed'
    else status = 'failed' // 未知状态按 failed
    return { status, errorCode: errCode, items }
  }

  function aggregateDomainStatus(platformStatuses) {
    const statuses = platformStatuses.map((p) => p.status)
    if (!statuses.length) return 'skipped_disabled'
    if (statuses.some((s) => s === 'ok' || s === 'empty')) return 'ok'
    if (statuses.includes('cooling')) return 'skipped_cooldown'
    if (statuses.includes('not_logged_in')) return 'skipped_not_logged_in'
    if (statuses.includes('failed')) return 'failed'
    return 'skipped_disabled'
  }

  async function invokeSearch({ query, platform, domain, limit }) {
    if (typeof runSearch === 'function') {
      return runSearch({ query, platform, platforms: [platform], domainId: domain.id, limit })
    }
    if (searchService && typeof searchService.search === 'function') {
      return searchService.search({ query, platforms: [platform], limit })
    }
    throw Object.assign(new Error('no search backend injected'), { code: 'UNSUPPORTED' })
  }

  /**
   * 自动搜索一轮（设计 5.6）：串行、到期 6h、公平调度（last_attempt_at 升序 + id）、单轮 ≤3 领域、
   * 每领域 ≤min(maxHitsPerRun??6, 6) 平台、每平台一次查询；全局自然日预算持久化在内部键 domainSearchBudget。
   */
  async function runAutoSearch({ now } = {}) {
    const nowMs = toMs(now)
    if (!Number.isFinite(nowMs)) throw new TopicBarError('INVALID_INPUT', 'invalid now')
    const date = new Date(nowMs)
    const nowIsoStr = date.toISOString()
    const dateKey = localDateKey(date)
    const cfg = currentSettings()
    let dailyBudget = DEFAULT_DAILY_BUDGET
    try { dailyBudget = domainSearchBudgetOf(cfg).dailyBudget } catch { dailyBudget = cfg?.domainSearch?.dailyBudget }
    dailyBudget = Number.isInteger(dailyBudget) && dailyBudget >= 1 ? dailyBudget : DEFAULT_DAILY_BUDGET
    let budget
    try {
      budget = readBudget(dateKey)
    } catch (e) {
      // 读不到当日计数 = 预算不可知 → fail-closed：本轮不发起任何搜索
      const code = e?.code ?? 'STORAGE_ERROR'
      addEvent('domain.search', null, {
        domainId: null, status: 'budget_read_failed', errorCode: code,
        message: String(e?.message ?? e), matched: 0, platforms: [], used: 0,
      }, nowIsoStr)
      return {
        searched: [], used: 0, budget: dailyBudget, stopped: 'budget_read_failed',
        error: { code, message: String(e?.message ?? e) },
      }
    }
    let stopped = null
    let error = null
    const searched = []
    const due = repos.domains.dueForAutoSearch(nowIsoStr, AUTO_SEARCH_INTERVAL_MS, AUTO_SEARCH_MAX_DOMAINS)
    const emitSkippedBudget = (domainId) => {
      addEvent('domain.search', domainId ?? null, {
        domainId: domainId ?? null, status: 'skipped_budget', matched: 0, platforms: [], used: budget.used,
      }, nowIsoStr)
    }
    const hasBackend = typeof runSearch === 'function' || (searchService && typeof searchService.search === 'function')

    for (let idx = 0; idx < due.length; idx++) {
      const domain = due[idx]
      // 预算耗尽：本轮不再选择新领域，不写 last_attempt_at/status，只记一条 skipped_budget 事件
      if (budget.used >= dailyBudget) {
        stopped = 'budget_exhausted'
        emitSkippedBudget(domain.id)
        break
      }
      const allPlatforms = searchablePlatforms()
      const configured = parseJsonArray(domain.platforms_json)
      const matchedPlatforms = configured.length
        ? configured.filter((p) => allPlatforms.includes(p))
        : allPlatforms
      const maxPlatforms = Math.max(1, Math.min(
        Number.isInteger(domain.max_hits_per_run) && domain.max_hits_per_run > 0 ? domain.max_hits_per_run : AUTO_SEARCH_DEFAULT_PLATFORMS,
        AUTO_SEARCH_MAX_PLATFORMS,
      ))
      const targets = matchedPlatforms.slice(0, maxPlatforms)

      // 无可搜平台 / 注入搜索后端缺失 / 关键字无法组成查询：视为停用（不耗预算，不写 searchedAt）
      let skipStatus = null
      let query = ''
      if (!targets.length || !hasBackend) skipStatus = 'skipped_disabled'
      else {
        query = domainQuery(domain)
        if (!query) skipStatus = 'skipped_disabled'
      }
      if (skipStatus) {
        repos.domains.recordAttempt(domain.id, { at: nowIsoStr, status: skipStatus })
        addEvent('domain.search', domain.id, {
          domainId: domain.id, status: skipStatus, matched: 0, platforms: [], used: budget.used,
        }, nowIsoStr)
        searched.push({ domainId: domain.id, status: skipStatus, matched: 0, platforms: [] })
        continue
      }

      const platformStatuses = []
      let domainMatched = 0
      let success = false
      let budgetHit = false
      let persistError = null
      const limit = Math.max(5, Math.min(10, maxPlatforms))
      for (const platform of targets) {
        if (budget.used >= dailyBudget) { budgetHit = true; break }
        // 检查通过后先落盘计数再调用搜索：重启/崩溃不丢当日预算。
        // 落盘失败 → fail-closed：不发起搜索、不把该次请求记成已用、中止本轮。
        const next = { date: dateKey, used: budget.used + 1 }
        try {
          writeBudget(next, nowIsoStr)
        } catch (e) {
          persistError = { code: e?.code ?? 'STORAGE_ERROR', message: String(e?.message ?? e) }
          break
        }
        budget = next
        let parsed
        try {
          const result = await invokeSearch({ query, platform, domain, limit })
          parsed = interpretSearchResult(result, platform)
        } catch (e) {
          parsed = { status: e?.code === 'NOT_LOGGED_IN' ? 'not_logged_in' : (e?.code === 'RATE_LIMITED' ? 'cooling' : 'failed'), errorCode: e?.code ?? 'INTERNAL', items: [] }
        }
        const entry = { platform, status: parsed.status }
        if (parsed.errorCode) entry.errorCode = parsed.errorCode
        platformStatuses.push(entry)
        if (parsed.status === 'ok' || parsed.status === 'empty') success = true
        if (parsed.items.length) {
          try {
            const res = matchItems(parsed.items, { origin: 'search', domainId: domain.id })
            domainMatched += res.matched ?? 0
          } catch { /* 入库匹配失败不影响本轮状态记录 */ }
        }
      }

      if (persistError && !platformStatuses.length) {
        // 本领域未发起任何请求：预算计数未能落盘 → fail-closed。
        // 不计已用、不写 last_attempt_at/status（不因系统级存储故障不公平地跳过该领域），中止本轮。
        stopped = 'budget_persist_failed'
        error = persistError
        addEvent('domain.search', domain.id, {
          domainId: domain.id, status: 'budget_persist_failed', errorCode: persistError.code,
          message: persistError.message, matched: 0, platforms: [], used: budget.used,
        }, nowIsoStr)
        break
      }

      if (!platformStatuses.length) {
        // 理论上不会发生（循环前已检查预算）；保守处理：不写 last_attempt_at
        stopped = 'budget_exhausted'
        emitSkippedBudget(domain.id)
        break
      }
      const domainStatus = aggregateDomainStatus(platformStatuses)
      repos.domains.recordAttempt(domain.id, {
        at: nowIsoStr,
        status: domainStatus,
        searchedAt: success ? nowIsoStr : null,
      })
      const platformIds = platformStatuses.map((s) => s.platform)
      addEvent('domain.search', domain.id, {
        domainId: domain.id,
        status: domainStatus,
        matched: domainMatched,
        platforms: platformIds,
        platformStatuses,
        used: budget.used,
      }, nowIsoStr)
      searched.push({ domainId: domain.id, status: domainStatus, matched: domainMatched, platforms: platformIds, platformStatuses })
      if (persistError) {
        // 已发出部分请求后落盘失败：已发请求的计数已落盘（计数正确），记录错误并中止本轮
        stopped = 'budget_persist_failed'
        error = persistError
        addEvent('domain.search', domain.id, {
          domainId: domain.id, status: 'budget_persist_failed', errorCode: persistError.code,
          message: persistError.message, matched: domainMatched, platforms: platformIds, used: budget.used,
        }, nowIsoStr)
        break
      }
      if (budgetHit) {
        stopped = 'budget_exhausted'
        const next = due[idx + 1]
        emitSkippedBudget(next?.id ?? null)
        break
      }
    }
    return { searched, used: budget.used, budget: dailyBudget, stopped, ...(error ? { error } : {}) }
  }

  // 小工具：供 updateDomain 比较关键词用（keywords_json 为空时按规则派生，与 formatDomainRow 一致）
  function keywordListOf(row) {
    let keywords = parseJsonArray(row.keywords_json)
    if (!keywords.length && row.rule) {
      try { keywords = deriveDomainKeywords(row.rule) } catch { keywords = [] }
    }
    return keywords
  }

  function reqRow(id) {
    return requireDomainRow(id)
  }

  return {
    createDomain,
    listDomains,
    getDomain,
    updateDomain,
    deleteDomain,
    backfillDomain,
    listFeed,
    unread,
    markItem,
    matchItems,
    runAutoSearch,
  }
}
