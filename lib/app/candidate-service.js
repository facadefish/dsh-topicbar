// CandidateService：把内容条目/领域命中/对标作品/未用素材/已用证据/偏好画像组装成候选池（只读，无写库）。
// 设计见 docs/TOPIC-CORE-REFACTOR.md 5.4：身份键 item:/work:/material:，证据引用即已用，无 TTL、无落库。
import { assertInput } from '../domain/errors.js'
import { buildCandidateList } from '../domain/candidates.js'
import { buildCreatorProfile } from '../domain/preferences.js'

const MAX_ITEMS = 5000
const MAX_WORKS = 2000
const MAX_MATERIALS = 5000

function toMs(value) {
  if (value instanceof Date) return value.getTime()
  if (typeof value === 'number' && Number.isFinite(value)) return value
  const ms = Date.parse(value ?? '')
  return Number.isFinite(ms) ? ms : Date.now()
}

function parseJson(raw, fallback) {
  if (raw === null || raw === undefined) return fallback
  if (typeof raw !== 'string') return raw
  try { return JSON.parse(raw) } catch { return fallback }
}

function profilePlatformsOf(row) {
  const list = parseJson(row?.platforms_json, [])
  return Array.isArray(list) ? list.filter((p) => typeof p === 'string' && p) : []
}

export function createCandidateService({ repos, clock = null, settings = null, profile = null, signals = null } = {}) {
  assertInput(repos?.items, 'repos.items is required')
  assertInput(repos?.topics, 'repos.topics is required')
  assertInput(repos?.domains, 'repos.domains is required')

  function nowOf(explicit) {
    if (explicit !== undefined && explicit !== null) return toMs(explicit)
    if (clock && typeof clock.now === 'function') {
      const v = clock.now()
      return v instanceof Date ? v.getTime() : toMs(v)
    }
    if (typeof clock === 'function') return toMs(clock())
    return Date.now()
  }

  // 已用集合严格按设计 5.4：被任意选题（含已归档）证据引用的 item / work / material。
  // 跨类型闭合：被 material 证据引用的素材，其底层 item_id 同样计入已用（materials.item_id）。
  function collectUsed() {
    const itemIds = new Set()
    const workItemIds = new Set()
    const materialIds = new Set()
    const rows = typeof repos.topics.listAllEvidence === 'function' ? repos.topics.listAllEvidence() : []
    for (const ev of rows ?? []) {
      if (ev.item_id) itemIds.add(ev.item_id)
      if (ev.work_item_id) workItemIds.add(ev.work_item_id)
      if (ev.material_id) materialIds.add(ev.material_id)
    }
    for (const m of loadMaterialRows([...materialIds])) {
      const itemId = m?.item_id ?? m?.itemId ?? null
      if (itemId) itemIds.add(String(itemId))
    }
    return { itemIds, workItemIds, materialIds }
  }

  // 按 id 批量读取素材行（用于查重时取素材的底层 item_id）。
  function loadMaterialRows(ids) {
    const list = [...new Set((ids ?? []).filter(Boolean))]
    if (!list.length) return []
    try {
      if (typeof repos.materials?.getByIds === 'function') return repos.materials.getByIds(list) ?? []
      if (typeof repos.materials?.getById === 'function') {
        const out = []
        for (const id of list) {
          const row = repos.materials.getById(id)
          if (row) out.push(row)
        }
        return out
      }
    } catch { /* 素材读取失败不阻断候选池 */ }
    return []
  }

  function loadItems({ since, platform }) {
    if (typeof repos.items.listRecent === 'function') {
      return repos.items.listRecent({ since: new Date(since).toISOString(), platform, limit: MAX_ITEMS }) ?? []
    }
    // 兼容旧仓储：退回热榜信号查询。
    return repos.items.listHotForSignals?.({ since: new Date(since).toISOString(), platform, limit: MAX_ITEMS }) ?? []
  }

  function loadWorks(accounts) {
    const out = []
    if (!accounts.length) return out
    if (typeof repos.accounts?.listWorksByAccounts === 'function') {
      const byId = new Map(accounts.map((a) => [a.id, a]))
      const rows = repos.accounts.listWorksByAccounts(accounts.map((a) => a.id), { relation: 'work', light: true }) ?? []
      for (const w of rows) {
        const acc = byId.get(w.account_id) ?? {}
        out.push({
          accountId: w.account_id ?? acc.id,
          accountName: acc.display_name ?? acc.handle ?? null,
          workItemId: w.id ?? w.item_id,
          workRelation: w.relation ?? 'work',
          platform: w.platform ?? acc.platform ?? null,
          title: w.title ?? '',
          url: w.url ?? w.canonical_url ?? null,
          publishedAt: w.published_at ?? null,
          fetchedAt: w.fetched_at ?? null,
          stats: parseJson(w.stats_json, {}),
        })
        if (out.length >= MAX_WORKS) return out
      }
      return out
    }
    for (const acc of accounts) {
      const rows = repos.accounts?.listWorks?.(acc.id, { relation: 'work' }) ?? []
      for (const w of rows) {
        out.push({
          accountId: acc.id,
          accountName: acc.display_name ?? acc.handle ?? null,
          workItemId: w.id ?? w.item_id,
          workRelation: w.relation ?? 'work',
          platform: w.platform ?? acc.platform ?? null,
          title: w.title ?? '',
          url: w.url ?? w.canonical_url ?? null,
          publishedAt: w.published_at ?? null,
          fetchedAt: w.fetched_at ?? null,
          stats: parseJson(w.stats_json, {}),
        })
        if (out.length >= MAX_WORKS) return out
      }
    }
    return out
  }

  function loadMaterials() {
    const rows = typeof repos.materials?.listAllLight === 'function'
      ? repos.materials.listAllLight({ origin: 'general' })
      : (repos.materials?.list?.({ origin: 'general', limit: MAX_MATERIALS, offset: 0 }) ?? [])
    return (rows ?? []).map((m) => ({
      id: m.id,
      title: m.title ?? '',
      platform: m.platform ?? null,
      tags: parseJson(m.tags_json, []),
      createdAt: m.created_at ?? null,
      publishedAt: m.published_at ?? null,
      sourceUrl: m.source_url ?? null,
      origin: m.origin ?? 'general',
      // 素材的底层条目关联（跨类型查重：按底层 item_id 闭合）。
      itemId: m.item_id ?? m.itemId ?? null,
    }))
  }

  // 升温信号（设计 5.4 kind='rising'）：指标仓储快照 → computeMomentum（signals.js）判定。
  function loadSnapshots(items, since, diag) {
    if (typeof repos.metrics?.listForItems !== 'function') return null
    const ids = (items ?? []).map((it) => it?.id).filter(Boolean)
    if (!ids.length) return null
    try {
      return repos.metrics.listForItems(ids, { since: new Date(since).toISOString() })
    } catch {
      diag.unavailableSections.add('signalsSnapshot')
      return null
    }
  }

  // 复用 SignalService.rising() 的升温条目（同一 computeMomentum 口径，作为快照路径的补充）。
  function loadRisingItemIds(windowHours, diag) {
    if (!signals || typeof signals.rising !== 'function') return []
    try {
      const res = signals.rising({ windowHours, limit: 100 })
      const ids = new Set()
      const byMetric = res?.byMetric ?? []
      const byRank = res?.byRank ?? []
      if (byMetric.length >= 100 || byRank.length >= 100) diag.truncatedSections.add('signalsRisingCap100')
      for (const row of [...byMetric, ...byRank]) {
        if (row?.itemId) ids.add(String(row.itemId))
      }
      return [...ids]
    } catch {
      diag.unavailableSections.add('signalsRising')
      return []
    }
  }

  function loadPreferenceProfile(diag) {
    // 偏好画像：规则 + 隐式信号（若仓储支持），缺省为空画像。
    try {
      const rules = typeof repos.preferences?.listRules === 'function' ? (repos.preferences.listRules() ?? []) : []
      const signalRows = typeof repos.preferences?.listAllSignals === 'function'
        ? repos.preferences.listAllSignals()
        : (typeof repos.preferences?.listSignals === 'function' ? repos.preferences.listSignals({ limit: 1000 }) : [])
      return buildCreatorProfile({ rules, signals: signalRows ?? [] })
    } catch {
      diag.unavailableSections.add('preferences')
      return null
    }
  }

  function candidates(params = {}) {
    const windowHours = Math.max(1, Math.min(720, Number(params.windowHours ?? 72) || 72))
    const now = nowOf(params.now)
    const since = now - windowHours * 3600000
    const domainId = params.domainId ?? null
    const includeUsed = params.includeUsed === true
    const platform = params.platform ?? null
    const limit = params.limit === null || params.limit === undefined ? null : Math.max(1, Math.floor(Number(params.limit) || 1))
    const diag = { unavailableSections: new Set(), truncatedSections: new Set() }

    let profilePlatforms = []
    if (profile && typeof profile.get === 'function') {
      profilePlatforms = profilePlatformsOf(profile.get()?.profile ?? profile.get() ?? null)
    } else if (profile && typeof profile === 'object') {
      profilePlatforms = Array.isArray(profile.platforms) ? profile.platforms.filter((p) => typeof p === 'string' && p) : profilePlatformsOf(profile)
    } else {
      profilePlatforms = profilePlatformsOf(repos.profile?.get?.() ?? null)
    }
    const domains = repos.domains.list({ enabled: true }) ?? []
    const enabledIds = new Set(domains.map((d) => d.id))
    const domainLinks = (repos.domains.listLinks?.({}) ?? []).filter((l) => enabledIds.has(l.domain_id))
    const accounts = repos.accounts?.list?.() ?? []
    const works = loadWorks(accounts.filter((a) => !a.is_self && a.role !== 'self'))
    if (works.length >= MAX_WORKS) diag.truncatedSections.add('candidatesWorksPool')
    const materials = loadMaterials()
    const used = params.sharedUsed ?? collectUsed()
    const topicRows = Array.isArray(params.sharedTopicRows)
      ? params.sharedTopicRows
      : (repos.topics.list?.({ limit: 100000, offset: 0 }) ?? [])
    if (topicRows.length >= 100000) diag.truncatedSections.add('historyQueryLimit')
    const unarchivedRows = topicRows.filter((t) => t.status !== 'archived')
    let domainsByTopic = params.sharedTopicDomainsMap instanceof Map ? params.sharedTopicDomainsMap : null
    if (!domainsByTopic) {
      domainsByTopic = new Map()
      const topicIds = unarchivedRows.map((t) => t.id).filter(Boolean)
      if (topicIds.length && typeof repos.topicDomains?.listByTopics === 'function') {
        for (const d of repos.topicDomains.listByTopics(topicIds)) {
          if (!domainsByTopic.has(d.topic_id)) domainsByTopic.set(d.topic_id, [])
          domainsByTopic.get(d.topic_id).push(d.domain_id)
        }
      } else if (typeof repos.topicDomains?.listByTopic === 'function') {
        for (const t of unarchivedRows) {
          domainsByTopic.set(t.id, repos.topicDomains.listByTopic(t.id).map((d) => d.domain_id))
        }
      }
    }
    const topics = unarchivedRows.map((t) => ({
      id: t.id,
      title: t.title ?? '',
      keywords: parseJson(t.keywords_json, []),
      status: t.status,
      createdAt: t.created_at ?? null,
      domainIds: domainsByTopic.get(t.id) ?? [],
    }))
    const items = loadItems({ since, platform })
    if (items.length >= MAX_ITEMS) diag.truncatedSections.add('candidatesItemsPool')
    if (items.length > 1500) diag.truncatedSections.add('candidatesClustersLimit')
    // signalsHotPool600 仅按真实热榜信号池（listHotForSignals，不含 search/read）判断
    if (typeof repos.items?.listHotForSignals === 'function') {
      try {
        const hotPool = repos.items.listHotForSignals({ since: new Date(since).toISOString(), platform, limit: 600 }) ?? []
        if (hotPool.length >= 600) diag.truncatedSections.add('signalsHotPool600')
      } catch {
        diag.unavailableSections.add('signalsHotPool')
      }
    }

    const result = buildCandidateList({
      now,
      windowHours,
      domainId,
      includeUsed,
      platform,
      limit,
      profile: { platforms: profilePlatforms ?? [] },
      preferenceProfile: loadPreferenceProfile(diag),
      items,
      domains,
      domainLinks,
      works,
      materials,
      used,
      topics,
      accounts,
      snapshots: loadSnapshots(items, since, diag),
      risingItemIds: loadRisingItemIds(windowHours, diag),
    })
    return {
      candidates: result.candidates ?? [],
      total: result.total ?? (result.candidates?.length ?? 0),
      windowHours,
      diagnostics: {
        unavailableSections: [...diag.unavailableSections],
        truncatedSections: [...diag.truncatedSections],
      },
    }
  }

  return { candidates }
}

export default createCandidateService
