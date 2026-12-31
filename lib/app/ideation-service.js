// IdeationService：组装选题思考上下文（候选/历史/我的文章/重叠/热点空缺），只读、无写库、无事件。
// 设计见 docs/TOPIC-CORE-REFACTOR.md 5.7。
import { assertInput } from '../domain/errors.js'
import { buildIdeationContext } from '../domain/ideation-context.js'
import { interactionsOf } from '../domain/scoring.js'

const GAP_TOPIC_WINDOW_DAYS = 30
const OWN_ORIGINS = new Set(['own_article', 'own'])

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

export function createIdeationService({ repos, clock = null, candidateService = null, settings = null } = {}) {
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

  // 历史选题（设计 5.7.2）：全部状态（含 used/archived），不做时间裁剪；
  // 90 天仅是 history.terms 的词频窗口，由领域层 buildIdeationContext 负责。
  function loadHistory() {
    const rows = repos.topics.list?.({ limit: 100000, offset: 0 }) ?? []
    const out = []
    for (const t of rows) {
      const score = parseJson(t.score_json, null)
      let evidenceCount = 0
      try { evidenceCount = Number(repos.topics.countEvidence?.(t.id) ?? 0) || 0 } catch { evidenceCount = 0 }
      const domainIds = repos.topicDomains?.listByTopic ? repos.topicDomains.listByTopic(t.id).map((d) => d.domain_id) : []
      const usedAt = typeof repos.topics.lastStatusEventAt === 'function' ? (repos.topics.lastStatusEventAt(t.id, 'used') ?? null) : null
      out.push({
        topicId: t.id,
        id: t.id,
        title: t.title ?? '',
        angle: t.angle ?? '',
        audience: t.audience ?? '',
        platform: t.platform ?? null,
        status: t.status ?? 'idea',
        domainIds,
        keywords: parseJson(t.keywords_json, []),
        scoreTotal: score?.total ?? score ?? 0,
        evidenceCount,
        createdAt: t.created_at ?? null,
        updatedAt: t.updated_at ?? null,
        usedAt,
      })
    }
    return out
  }

  // 我的历史文章（设计 5.7.2）：账号作品 + origin='own_article' 素材，全部保留；
  // 180 天仅是 ownArticles.terms 的词频窗口，由领域层负责。
  function loadOwnArticles() {
    const accounts = repos.accounts?.list?.({ role: 'my' }) ?? []
    const accountOut = []
    let accountWorkCount = 0
    for (const acc of accounts) {
      const works = repos.accounts?.listWorks?.(acc.id, { relation: 'work' }) ?? []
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
          publishedAt: w.published_at ?? w.fetched_at ?? null,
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
    const materialRows = typeof repos.materials?.listAllLight === 'function'
      ? repos.materials.listAllLight({})
      : (repos.materials?.list?.({ limit: 5000, offset: 0 }) ?? [])
    const recentMaterials = []
    for (const m of materialRows ?? []) {
      if (!OWN_ORIGINS.has(m.origin)) continue
      recentMaterials.push({
        materialId: m.id,
        title: m.title ?? '',
        platform: m.platform ?? null,
        publishedAt: m.published_at ?? m.created_at ?? null,
        sourceUrl: m.source_url ?? null,
      })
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

  // 全部选题的证据集合（used）+ 按选题分组（usedAt 派生自事件）。
  // 归档选题的证据同样参与重叠/查重（设计 5.7.2：历史选题为全部状态）。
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

  function context(params = {}) {
    assertInput(candidateService && typeof candidateService.candidates === 'function', 'candidateService is required')
    const windowHours = Math.max(1, Math.min(720, Number(params.windowHours ?? 72) || 72))
    const nowMs = nowOf(params.now)
    const domainId = params.domainId ?? null

    const pool = candidateService.candidates({ windowHours, domainId, includeUsed: true, platform: null, limit: null, now: nowMs })
    const candidateList = pool?.candidates ?? []
    const candidateTotal = pool?.total ?? candidateList.length

    const domains = repos.domains.list({ enabled: true }) ?? []
    const history = loadHistory()
    const ownArticles = loadOwnArticles()

    // 各启用领域窗口内命中条目数（domain_items 联动窗口内条目）。
    const sinceIso = new Date(nowMs - windowHours * 3600000).toISOString()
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
    const domainHotCounts = {}
    for (const d of domains) domainHotCounts[d.id] = countedByDomain.get(d.id) ?? 0

    // 热点空缺：领域窗口内热点命中 >0 且近 30 天无未归档历史选题。
    const lastTopicRows = repos.topicDomains?.listDomainLastTopicAt ? (repos.topicDomains.listDomainLastTopicAt() ?? []) : []
    const lastTopicByDomain = new Map(lastTopicRows.map((r) => [r.domain_id, r.last_topic_at ?? null]))
    const gaps = []
    const gapSince = new Date(nowMs - GAP_TOPIC_WINDOW_DAYS * 86400000).toISOString()
    for (const d of domains) {
      if (domainId && d.id !== domainId) continue
      const hotCount = domainHotCounts[d.id] ?? 0
      if (hotCount <= 0) continue
      let recentCount = 0
      if (typeof repos.topicDomains?.countRecentTopicsByDomains === 'function') {
        recentCount = Number(repos.topicDomains.countRecentTopicsByDomains([d.id], gapSince, null) ?? 0)
      } else {
        recentCount = history.some((h) => Array.isArray(h.domainIds) && h.domainIds.includes(d.id)) ? 1 : 0
      }
      if (recentCount === 0) gaps.push({ domainId: d.id, name: d.name ?? d.id, hotCount, lastTopicAt: lastTopicByDomain.get(d.id) ?? null })
    }

    const profileRow = repos.profile?.get?.() ?? null
    const profile = {
      positioning: profileRow?.positioning ?? '',
      audience: profileRow?.audience ?? '',
      platforms: parseJson(profileRow?.platforms_json, []),
    }
    const ruleRows = typeof repos.preferences?.listRules === 'function' ? (repos.preferences.listRules() ?? []) : []

    const used = collectUsed()

    return buildIdeationContext({
      now: nowMs,
      windowHours,
      candidateLimit: params.candidateLimit ?? 30,
      historyLimit: params.historyLimit ?? 30,
      ownArticleLimit: params.ownArticleLimit ?? 30,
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
      used,
    })
  }

  return { context }
}

export default createIdeationService
