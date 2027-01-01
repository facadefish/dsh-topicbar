// IdeationService：组装选题思考上下文（候选/历史/我的文章/重叠/热点空缺/覆盖度诊断），只读、无写库、无事件。
import { assertInput } from '../domain/errors.js'
import { buildIdeationContext } from '../domain/ideation-context.js'
import { cleanExcerpt } from '../domain/markdown-import.js'
import { interactionsOf } from '../domain/scoring.js'

const GAP_TOPIC_WINDOW_DAYS = 30
const HISTORY_LIMIT = 100000

function toMs(value) {
  if (value instanceof Date) return value.getTime()
  if (typeof value === 'number' && Number.isFinite(value)) return value
  const ms = Date.parse(value ?? '')
  return Number.isFinite(ms) ? ms : NaN
}

function parseJson(raw, fallback) {
  if (raw === null || raw === undefined) return fallback
  if (typeof raw !== 'string') return raw
  try { return JSON.parse(raw) } catch { return fallback }
}

function groupTopicDomains(topicIds, topicDomainsRepo) {
  const map = new Map()
  if (!topicDomainsRepo || !topicIds.length) return map
  if (typeof topicDomainsRepo.listByTopics === 'function') {
    for (const d of topicDomainsRepo.listByTopics(topicIds)) {
      if (!map.has(d.topic_id)) map.set(d.topic_id, [])
      map.get(d.topic_id).push(d.domain_id)
    }
    return map
  }
  if (typeof topicDomainsRepo.listByTopic === 'function') {
    for (const id of topicIds) {
      map.set(id, topicDomainsRepo.listByTopic(id).map((d) => d.domain_id))
    }
  }
  return map
}

export function createIdeationService({ repos, clock = null, candidateService = null, settings = null, hotRegistry = null } = {}) {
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

  // 历史选题（批量聚合，消除 N+1）：保留全部状态（含 used/archived）。
  function loadHistoryShared() {
    const rows = repos.topics.list?.({ limit: HISTORY_LIMIT, offset: 0 }) ?? []
    const topicIds = rows.map((t) => t.id).filter(Boolean)
    const domainsMap = groupTopicDomains(topicIds, repos.topicDomains)
    let evidenceCountMap = null
    if (typeof repos.topics.countEvidenceByTopics === 'function') {
      evidenceCountMap = repos.topics.countEvidenceByTopics(null)
    }
    let usedAtMap = null
    if (typeof repos.topics.lastStatusEventAtByTopics === 'function') {
      usedAtMap = repos.topics.lastStatusEventAtByTopics('used', null)
    }
    const history = rows.map((t) => {
      const score = parseJson(t.score_json, null)
      let evidenceCount = 0
      if (evidenceCountMap) {
        evidenceCount = Number(evidenceCountMap[t.id] ?? 0) || 0
      } else {
        try { evidenceCount = Number(repos.topics.countEvidence?.(t.id) ?? 0) || 0 } catch { evidenceCount = 0 }
      }
      const usedAt = usedAtMap
        ? (usedAtMap[t.id] ?? null)
        : (typeof repos.topics.lastStatusEventAt === 'function' ? (repos.topics.lastStatusEventAt(t.id, 'used') ?? null) : null)
      return {
        topicId: t.id,
        id: t.id,
        title: t.title ?? '',
        angle: t.angle ?? '',
        audience: t.audience ?? '',
        platform: t.platform ?? null,
        status: t.status ?? 'idea',
        domainIds: domainsMap.get(t.id) ?? [],
        keywords: parseJson(t.keywords_json, []),
        scoreTotal: score?.total ?? score ?? 0,
        evidenceCount,
        createdAt: t.created_at ?? null,
        updatedAt: t.updated_at ?? null,
        usedAt,
      }
    })
    return { rows, domainsMap, history, hitLimit: rows.length >= HISTORY_LIMIT }
  }

  function loadOwnArticles({ includeExcerpt = false, ownArticleLimit = 30 } = {}) {
    const accounts = repos.accounts?.list?.({ role: 'my' }) ?? []
    const accountOut = []
    let accountWorkCount = 0
    if (accounts.length) {
      const worksByAcc = new Map(accounts.map((a) => [a.id, []]))
      if (typeof repos.accounts?.listWorksByAccounts === 'function') {
        const allWorks = repos.accounts.listWorksByAccounts(accounts.map((a) => a.id), { relation: 'work', light: true }) ?? []
        for (const w of allWorks) {
          const aid = w.account_id
          if (!worksByAcc.has(aid)) worksByAcc.set(aid, [])
          worksByAcc.get(aid).push(w)
        }
      } else {
        for (const acc of accounts) {
          worksByAcc.set(acc.id, repos.accounts?.listWorks?.(acc.id, { relation: 'work' }) ?? [])
        }
      }
      for (const acc of accounts) {
        const works = worksByAcc.get(acc.id) ?? []
        const recent = []
        let count = 0
        for (const w of works) {
          count += 1
          const stats = parseJson(w.stats_json, {})
          recent.push({
            itemId: w.id ?? w.item_id,
            accountId: acc.id,
            title: w.title ?? '',
            platform: w.platform ?? acc.platform ?? null,
            publishedAt: w.published_at ?? null,
            sortAt: w.published_at ?? w.fetched_at ?? null,
            interactions: interactionsOf(stats),
            url: w.url ?? w.canonical_url ?? null,
          })
        }
        accountWorkCount += count
        if (count > 0) {
          accountOut.push({
            accountId: acc.id,
            platform: acc.platform ?? null,
            name: acc.display_name ?? acc.handle ?? null,
            count,
            recent,
          })
        }
      }
    }
    const materialRows = typeof repos.materials?.listAllLight === 'function'
      ? repos.materials.listAllLight({ origin: 'own_article' })
      : (repos.materials?.list?.({ origin: 'own_article', limit: 5000, offset: 0 }) ?? [])
    const recentMaterials = []
    for (const m of materialRows ?? []) {
      if (m.origin !== 'own_article') continue
      recentMaterials.push({
        materialId: m.id,
        title: m.title ?? '',
        platform: m.platform ?? null,
        publishedAt: m.published_at ?? null,
        sortAt: m.published_at ?? m.created_at ?? null,
        sourceUrl: m.source_url ?? null,
      })
    }

    // 仅在 includeExcerpt=true 时，先按合并全局上限裁剪出入选 materialId 再批量读取标签与正文。
    if (includeExcerpt && recentMaterials.length > 0) {
      const mergedForPick = [
        ...accountOut.flatMap((a) => a.recent.map((w) => ({ src: 'w', sortAt: w.sortAt ?? w.publishedAt, id: w.itemId }))),
        ...recentMaterials.map((m) => ({ src: 'm', sortAt: m.sortAt ?? m.publishedAt, id: m.materialId })),
      ].sort((a, b) => {
        const am = toMs(a.sortAt)
        const bm = toMs(b.sortAt)
        const av = Number.isFinite(am) ? am : -Infinity
        const bv = Number.isFinite(bm) ? bm : -Infinity
        if (av !== bv) return bv - av
        return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0)
      })
      const pickedIds = mergedForPick.slice(0, Math.max(1, Math.min(100, ownArticleLimit)))
        .filter((x) => x.src === 'm')
        .map((x) => x.id)
      if (pickedIds.length) {
        const fullRows = typeof repos.materials?.getByIds === 'function'
          ? (repos.materials.getByIds(pickedIds) ?? [])
          : pickedIds.map((id) => repos.materials?.getById?.(id)).filter(Boolean)
        const fullById = new Map(fullRows.map((r) => [r.id, r]))
        const tagsMap = typeof repos.materials?.listTagsByIds === 'function'
          ? repos.materials.listTagsByIds(pickedIds)
          : new Map()
        const linkedItemIds = [...new Set(fullRows
          .filter((r) => !(typeof r.text_content === 'string' && r.text_content.trim()) && r.item_id)
          .map((r) => r.item_id))]
        const linkedItems = new Map()
        if (linkedItemIds.length && typeof repos.items?.getByIds === 'function') {
          for (const ci of repos.items.getByIds(linkedItemIds, { light: false })) linkedItems.set(ci.id, ci)
        }
        for (const entry of recentMaterials) {
          if (!pickedIds.includes(entry.materialId)) continue
          const full = fullById.get(entry.materialId)
          const tagRows = tagsMap instanceof Map ? (tagsMap.get(entry.materialId) ?? []) : []
          entry.tags = tagRows.map((t) => (typeof t === 'string' ? t : t?.name)).filter(Boolean)
          if (full && typeof full.text_content === 'string' && full.text_content.trim()) {
            entry.excerpt = cleanExcerpt(full.text_content, 160)
            entry.excerptSource = entry.excerpt ? 'text_content' : 'unavailable'
          } else if (full?.item_id) {
            const ci = linkedItems.get(full.item_id) ?? repos.items?.getById?.(full.item_id) ?? null
            if (ci && !ci.deleted_at && typeof ci.body_md === 'string' && ci.body_md.trim()) {
              entry.excerpt = cleanExcerpt(ci.body_md, 160)
              entry.excerptSource = entry.excerpt ? 'body_md' : 'unavailable'
            } else if (ci && !ci.deleted_at && typeof ci.summary === 'string' && ci.summary.trim()) {
              entry.excerpt = cleanExcerpt(ci.summary, 160)
              entry.excerptSource = entry.excerpt ? 'summary' : 'unavailable'
            } else {
              entry.excerpt = null
              entry.excerptSource = 'unavailable'
            }
          } else {
            entry.excerpt = null
            entry.excerptSource = 'unavailable'
          }
        }
      }
    }

    const total = accountWorkCount + recentMaterials.length
    if (total === 0) {
      return {
        fromAccounts: { count: 0, accounts: [] },
        fromMaterials: { count: 0, recent: [] },
        total: 0,
        hasOwnArticles: false,
      }
    }
    return {
      fromAccounts: { count: accountWorkCount, accounts: accountOut },
      fromMaterials: { count: recentMaterials.length, recent: recentMaterials },
      total,
      hasOwnArticles: true,
    }
  }

  function collectUsed() {
    const rows = typeof repos.topics.listAllEvidence === 'function' ? (repos.topics.listAllEvidence() ?? []) : []
    const itemIds = new Set()
    const workItemIds = new Set()
    const materialIds = new Set()
    const byTopicMap = new Map()
    for (const ev of rows) {
      if (!ev.topic_id) continue
      if (!byTopicMap.has(ev.topic_id)) byTopicMap.set(ev.topic_id, { topicId: ev.topic_id, itemIds: [], workItemIds: [], materialIds: [] })
      const bucket = byTopicMap.get(ev.topic_id)
      if (ev.item_id) { itemIds.add(ev.item_id); bucket.itemIds.push(ev.item_id) }
      if (ev.work_item_id) { workItemIds.add(ev.work_item_id); bucket.workItemIds.push(ev.work_item_id) }
      if (ev.material_id) { materialIds.add(ev.material_id); bucket.materialIds.push(ev.material_id) }
    }
    return { itemIds, workItemIds, materialIds, byTopic: [...byTopicMap.values()] }
  }

  function buildSourceHealth(nowMs) {
    if (!hotRegistry || typeof hotRegistry.all !== 'function') {
      return { totalEnabledHotSources: null, currentlyFailing: null, failedEvents24h: null, failedSources24h: null }
    }
    const disabled = new Set(settings?.get?.().disabledSources ?? [])
    const stateMap = new Map((repos.sources?.listAll?.() ?? []).map((s) => [s.id, s]))
    const enabledHotIds = []
    let currentlyFailing = 0
    for (const a of hotRegistry.all()) {
      const id = a?.meta?.id
      if (!id) continue
      const s = stateMap.get(id)
      const isEnabled = s ? Boolean(s.enabled) && !disabled.has(id) : !disabled.has(id)
      if (!isEnabled) continue
      enabledHotIds.push(id)
      if ((Number(s?.error_count) || 0) > 0) currentlyFailing += 1
    }
    let failedEvents24h = null
    let failedSources24h = null
    if (typeof repos.events?.countSourceFailuresSince === 'function') {
      const since24h = new Date(nowMs - 24 * 3600 * 1000).toISOString()
      const counts = repos.events.countSourceFailuresSince(since24h, enabledHotIds)
      failedEvents24h = counts.eventsCount
      failedSources24h = counts.distinctSourcesCount
    }
    return {
      totalEnabledHotSources: enabledHotIds.length,
      currentlyFailing,
      failedEvents24h,
      failedSources24h,
    }
  }

  function context(params = {}) {
    assertInput(candidateService && typeof candidateService.candidates === 'function', 'candidateService is required')
    const windowHours = Math.max(1, Math.min(720, Number(params.windowHours ?? 72) || 72))
    const nowMs = nowOf(params.now)
    const domainId = params.domainId ?? null
    const includeExcerpt = params.includeExcerpt === true
    const compact = params.compact === true
    const candidateOffset = Math.max(0, Math.trunc(Number(params.candidateOffset ?? 0) || 0))
    const ownArticleLimit = Math.max(1, Math.min(100, Math.trunc(Number(params.ownArticleLimit ?? 30) || 30)))

    const { rows: sharedTopicRows, domainsMap: sharedTopicDomainsMap, history, hitLimit: historyLimitHit } = loadHistoryShared()
    const sharedUsed = collectUsed()
    const pool = candidateService.candidates({
      windowHours,
      domainId,
      includeUsed: true,
      platform: null,
      limit: null,
      now: nowMs,
      sharedTopicRows,
      sharedTopicDomainsMap,
      sharedUsed,
    })
    const candidateList = pool?.candidates ?? []
    const candidateTotal = pool?.total ?? candidateList.length

    const domains = repos.domains.list({ enabled: true }) ?? []
    const ownArticles = loadOwnArticles({ includeExcerpt: includeExcerpt && !compact, ownArticleLimit })

    // 各启用领域窗口内命中条目数（优先 SQL 聚合 countItemsInWindow，彻底消除 5000 截断）。
    // 若传 domainId 过滤，仅返回筛选集合的命中数，不给其他领域补零。
    const sinceIso = new Date(nowMs - windowHours * 3600000).toISOString()
    const targetDomains = domainId ? domains.filter((d) => d.id === domainId) : domains
    const targetIds = domainId ? [domainId] : domains.map((d) => d.id)
    let domainHotCounts = {}
    if (typeof repos.domains.countItemsInWindow === 'function') {
      const counts = repos.domains.countItemsInWindow(sinceIso, targetIds)
      for (const id of targetIds) domainHotCounts[id] = Number(counts[id] ?? 0)
    } else {
      const recentItems = typeof repos.items?.listRecent === 'function'
        ? (repos.items.listRecent({ since: sinceIso, platform: null, limit: 5000 }) ?? [])
        : []
      const windowItemIds = new Set(recentItems.map((i) => i.id))
      const countedByDomain = new Map()
      const seenPair = new Set()
      for (const link of repos.domains.listLinks?.({}) ?? []) {
        if (!windowItemIds.has(link.item_id)) continue
        const pair = `${link.domain_id}\u0000${link.item_id}`
        if (seenPair.has(pair)) continue
        seenPair.add(pair)
        countedByDomain.set(link.domain_id, (countedByDomain.get(link.domain_id) ?? 0) + 1)
      }
      for (const d of targetDomains) domainHotCounts[d.id] = countedByDomain.get(d.id) ?? 0
    }

    // 热点空缺：复用 listDomainLastTopicAt 比较 30 天窗口，去掉逐领域查询。
    const lastTopicRows = repos.topicDomains?.listDomainLastTopicAt ? (repos.topicDomains.listDomainLastTopicAt() ?? []) : []
    const lastTopicByDomain = new Map(lastTopicRows.map((r) => [r.domain_id, r.last_topic_at ?? null]))
    const gaps = []
    const gapSinceMs = nowMs - GAP_TOPIC_WINDOW_DAYS * 86400000
    const emptyDomains = []
    for (const d of targetDomains) {
      const hotCount = domainHotCounts[d.id] ?? 0
      if (hotCount <= 0) {
        emptyDomains.push({ domainId: d.id, name: d.name ?? d.id })
        continue
      }
      const lastTopicAt = lastTopicByDomain.get(d.id) ?? null
      const lastMs = toMs(lastTopicAt)
      const hasRecent = Number.isFinite(lastMs) && lastMs >= gapSinceMs
      if (!hasRecent) {
        gaps.push({ domainId: d.id, name: d.name ?? d.id, hotCount, lastTopicAt })
      }
    }

    const benchmarkAccounts = repos.accounts?.list?.({ role: 'benchmark' }) ?? []
    let benchmarkWorksCount = 0
    if (benchmarkAccounts.length) {
      if (typeof repos.accounts?.countWorksByAccounts === 'function') {
        const countsMap = repos.accounts.countWorksByAccounts(benchmarkAccounts.map((a) => a.id), { relation: 'work' })
        for (const v of countsMap.values()) benchmarkWorksCount += v
      } else {
        for (const acc of benchmarkAccounts) {
          benchmarkWorksCount += (repos.accounts?.listWorks?.(acc.id, { relation: 'work' }) ?? []).length
        }
      }
    }

    const profileRow = repos.profile?.get?.() ?? null
    const profile = {
      positioning: profileRow?.positioning ?? '',
      audience: profileRow?.audience ?? '',
      platforms: parseJson(profileRow?.platforms_json, []),
      notes: profileRow?.notes ?? '',
    }
    const poolTrunc = pool?.diagnostics?.truncatedSections ?? []
    const poolUnavailSet = new Set(pool?.diagnostics?.unavailableSections ?? [])
    let ruleRows = []
    if (typeof repos.preferences?.listRules === 'function') {
      try {
        ruleRows = repos.preferences.listRules() ?? []
      } catch {
        poolUnavailSet.add('preferences')
      }
    }
    const poolUnavail = [...poolUnavailSet]
    const truncatedSections = [...new Set([...poolTrunc, ...(historyLimitHit ? ['historyQueryLimit'] : [])])]
    const coverage = {
      windowHitCounts: domainHotCounts,
      emptyDomains,
      benchmarkBreakdown: { accounts: benchmarkAccounts.length, syncedWorks: benchmarkWorksCount },
      ownBreakdown: { accountWorks: ownArticles.fromAccounts.count, materialArticles: ownArticles.fromMaterials.count },
      truncatedSections,
      upstreamTruncated: truncatedSections.length > 0,
      unavailableSections: poolUnavail,
      sourceHealth: buildSourceHealth(nowMs),
    }

    return buildIdeationContext({
      now: nowMs,
      windowHours,
      candidateLimit: params.candidateLimit ?? 30,
      candidateOffset,
      historyLimit: params.historyLimit ?? 30,
      ownArticleLimit,
      compact,
      domainId,
      profile,
      domainCount: domains.length,
      ruleCount: ruleRows.length,
      candidates: { candidates: candidateList, total: candidateTotal },
      candidateTotal,
      history,
      ownArticles,
      domains,
      domainHotCounts,
      gaps,
      used: sharedUsed,
      coverage,
    })
  }

  return { context }
}

export default createIdeationService
