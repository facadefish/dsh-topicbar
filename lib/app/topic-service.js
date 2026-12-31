// TopicService（v7）：选题创建/更新/证据三态/评分 v2 快照（reasons/brief）/领域归属/explain/rescore/delete/候选与灵感上下文/方法论。
// 兼容旧 10 方法（list/get/create/update/generate/addEvidence/updateEvidence/removeEvidence/setStatus/stats）；
// 新增 explain/rescore/delete/candidates/context/methods/method。
import { TopicBarError, assertInput } from '../domain/errors.js'
import { TOPIC_STATUSES } from '../domain/value-objects.js'
import { buildEvidenceView, collectEvidenceTags } from '../domain/evidence.js'
import { scoreTopicV2 } from '../domain/scoring.js'
import { buildReasons, buildBrief, assertBriefKeys } from '../domain/reasons.js'
import { parseSubscriptionRule, matchSubscription } from '../domain/signals.js'
import { listSkills, getSkill } from '../skills/register.js'

const WEEK_MS = 7 * 86400000
// 竞争度口径：同领域选题取近 30 天（方案 5.3），与关键词近 7 天窗口分开。
const MONTH_MS = 30 * 24 * 3600 * 1000
const STAT_KEYS = ['views', 'likes', 'comments', 'shares', 'favorites', 'danmaku']

function excerpt(text, n = 100) { return String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, n) || null }

function safeJson(s) { try { return s ? JSON.parse(s) : null } catch { return null } }

function asArray(v) {
  if (Array.isArray(v)) return v
  const parsed = safeJson(v)
  return Array.isArray(parsed) ? parsed : []
}

function tokenize(text) {
  const matches = String(text ?? '').toLowerCase().match(/[\p{L}\p{N}_]+/gu)
  return matches ? [...new Set(matches.filter((x) => x.length >= 2))] : []
}

function normalizeExplicitKeywords(raw) {
  if (raw === undefined) return undefined
  if (raw === null) return []
  const list = Array.isArray(raw)
    ? raw.map((x) => String(x).trim().toLowerCase()).filter(Boolean)
    : (typeof raw === 'string' ? raw.split(/[,，\s]+/).map((x) => x.trim().toLowerCase()).filter(Boolean) : [])
  return [...new Set(list)].slice(0, 30)
}

function parsePersistedKeywords(row) {
  const parsed = safeJson(row?.keywords_json)
  return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string' && x.length > 0) : []
}

function scoringKeywords(explicitKeywords, fallbackTitle) {
  return explicitKeywords?.length ? explicitKeywords : tokenize(fallbackTitle)
}

function parseStats(row) {
  const stats = safeJson(row?.stats_json)
  return stats && typeof stats === 'object' && !Array.isArray(stats) ? stats : {}
}

function combineStats(target, stats) {
  for (const key of STAT_KEYS) {
    const n = Number(stats?.[key])
    if (Number.isFinite(n)) target[key] = (target[key] ?? 0) + n
  }
}

function nowIsoOf(clock) {
  const v = clock?.now ? clock.now() : new Date()
  return (v instanceof Date ? v : new Date(v)).toISOString()
}

function nowMsOf(clock) {
  const v = clock?.now ? clock.now() : new Date()
  return (v instanceof Date ? v : new Date(v)).getTime()
}

function nonEmpty(v) { return typeof v === 'string' && v.trim().length > 0 }

export function createTopicService({
  repos, clock = null, onCreatorSignal = null, settings = null, capabilities = null,
  candidateService = null, ideationService = null,
} = {}) {
  assertInput(repos?.topics, 'repos.topics is required')

  function nowMs() { return nowMsOf(clock) }
  function nowIso() { return nowIsoOf(clock) }

  function minRankFor(itemId) {
    if (!itemId) return null
    try {
      const ranks = repos.items.listSourceLinks(itemId).map((l) => Number(l.rank)).filter((n) => Number.isFinite(n) && n > 0)
      return ranks.length ? Math.min(...ranks) : null
    } catch { return null }
  }

  // 证据事实抽取：item / material / work 三态统一为 {kind,item,material,account,date,stats,rank,text,tags,platform}
  function factFor(ev) {
    const itemId = ev.item_id ?? ev.itemId ?? null
    const materialId = ev.material_id ?? ev.materialId ?? null
    const workItemId = ev.work_item_id ?? ev.workItemId ?? null
    const accountId = ev.account_id ?? ev.accountId ?? null
    const workRelation = ev.work_relation ?? ev.workRelation ?? null
    if (workItemId) {
      const item = repos.items?.getById?.(workItemId) ?? null
      const account = accountId ? (repos.accounts?.getById?.(accountId) ?? null) : null
      if (!item && !account) return null
      const tags = collectEvidenceTags({ item })
      return {
        kind: 'work', item, material: null, account,
        date: item?.published_at ?? item?.fetched_at ?? null, stats: parseStats(item), rank: minRankFor(item?.id),
        text: [account?.display_name, account?.handle, item?.title, item?.summary, item?.body_md, ...tags].filter(Boolean).join(' '),
        tags, platform: item?.platform ?? null,
      }
    }
    if (itemId) {
      const item = repos.items?.getById?.(itemId)
      if (!item) return null
      const tags = collectEvidenceTags({ item })
      return {
        kind: 'item', item, material: null, account: null,
        date: item.published_at ?? item.fetched_at ?? null, stats: parseStats(item), rank: minRankFor(item.id),
        text: [item.title, item.summary, item.body_md, ...tags].filter(Boolean).join(' '),
        tags, platform: item.platform ?? null,
      }
    }
    if (materialId) {
      const material = repos.materials?.getById?.(materialId)
      if (!material) return null
      const item = material.item_id ? repos.items?.getById?.(material.item_id) : null
      const tags = collectEvidenceTags({ item, material, materialTags: repos.materials.listTags?.(material.id) ?? [] })
      return {
        kind: 'material', item, material, account: null,
        date: item?.published_at ?? item?.fetched_at ?? material.published_at ?? material.created_at ?? null,
        stats: parseStats(item), rank: minRankFor(item?.id),
        text: [material.title, material.text_content, material.note, ...tags, item?.title, item?.summary, item?.body_md].filter(Boolean).join(' '),
        tags, platform: item?.platform ?? material.platform ?? null,
      }
    }
    return null
  }

  function evidenceView(ev) {
    const fact = factFor(ev)
    if (!fact) return buildEvidenceView(ev, null, null)
    if (fact.kind === 'work') {
      return {
        ...ev,
        kind: 'work',
        title: fact.item?.title ?? null,
        url: fact.item?.url ?? null,
        platform: fact.item?.platform ?? null,
        published_at: fact.item?.published_at ?? fact.item?.fetched_at ?? null,
        account_name: fact.account?.display_name ?? fact.account?.handle ?? null,
        ...(fact.tags?.length ? { tags: fact.tags } : {}),
      }
    }
    return buildEvidenceView(ev, fact.item, fact.material, fact.tags)
  }

  function profilePlatforms() {
    try {
      const row = repos.profile?.get?.()
      const raw = row?.platforms_json ?? row?.platforms ?? null
      const list = Array.isArray(raw) ? raw : safeJson(raw)
      return asArray(list).map((x) => String(x).toLowerCase()).filter(Boolean)
    } catch { return [] }
  }

  function allDomains() { return repos.domains?.list?.({}) ?? [] }
  function enabledDomains() { return repos.domains?.list?.({ enabled: true }) ?? [] }

  function domainNameMap() {
    const map = new Map()
    for (const d of allDomains()) map.set(d.id, d.name ?? d.id)
    return map
  }

  // 领域规则匹配（只读）：用 text（标题+关键词+证据文本）与平台集合匹配启用领域的 rule，
  // 返回命中的领域 [{domainId, name, matchedTerms}]；matchedTerms 取自规则命中的词（parseSubscriptionRule/matchSubscription）。
  function matchEnabledDomains(text, platforms = []) {
    const out = []
    const hay = String(text ?? '')
    if (!hay.trim()) return out
    const platformCandidates = [...new Set(platforms.filter(Boolean))]
    if (!platformCandidates.length) platformCandidates.push(null)
    for (const d of enabledDomains()) {
      if (!d.rule) continue
      let parsed = null
      try { parsed = parseSubscriptionRule(d.rule) } catch { continue }
      let hit = null
      for (const p of platformCandidates) {
        try {
          const res = matchSubscription(
            { title: hay, summary: '', platform: p ?? '' },
            { rule: parsed, platforms_json: d.platforms_json ?? null, enabled: true },
          )
          if (res) { hit = res; break }
        } catch { /* ignore */ }
      }
      if (hit) out.push({ domainId: d.id, name: d.name ?? d.id, matchedTerms: hit.matchedTerms ?? [] })
    }
    out.sort((a, b) => (a.domainId < b.domainId ? -1 : a.domainId > b.domainId ? 1 : 0))
    return out
  }

  // 自动归属命中的领域 id（当前启用规则口径）。
  function matchAutoDomainIds(text, platforms = []) {
    return matchEnabledDomains(text, platforms).map((d) => d.domainId).sort()
  }

  function resolveManualDomainIds(domainIds) {
    if (!Array.isArray(domainIds)) throw new TopicBarError('INVALID_INPUT', 'domainIds must be an array')
    const ids = [...new Set(domainIds.map((x) => String(x ?? '').trim()).filter(Boolean))]
    for (const id of ids) {
      if (!repos.domains?.getById?.(id)) throw new TopicBarError('NOT_FOUND', `domain not found: ${id}`, { domainId: id })
    }
    return ids
  }

  function parseJsonOr(v, fallback) {
    if (v === null || v === undefined) return fallback
    try { return JSON.parse(v) } catch { return fallback }
  }

  function mapTopic(row, evidence, domains) {
    const labels = domainNameMap()
    const domRows = domains ?? (repos.topicDomains?.listByTopic?.(row.id) ?? [])
    const brief = parseJsonOr(row.brief_json, null)
    if (brief && typeof brief === 'object') { try { assertBriefKeys(brief) } catch { /* 容忍旧快照 */ } }
    return {
      ...row,
      score: safeJson(row.score_json),
      keywords: parsePersistedKeywords(row),
      evidence,
      domains: domRows.map((d) => ({ id: d.domain_id, name: labels.get(d.domain_id) ?? d.domain_id, source: d.source })),
      reasons: parseJsonOr(row.reasons_json, []),
      brief,
      scoreVersion: row.score_version ?? null,
      origin: parseJsonOr(row.origin_json, null),
    }
  }

  function detail(row) {
    if (!row) return null
    const evidence = repos.topics.listEvidence(row.id).map((ev) => evidenceView(ev))
    return mapTopic(row, evidence)
  }

  function get(id) {
    assertInput(typeof id === 'string' && id, 'topic id is required')
    const row = repos.topics.getById(id)
    if (!row) throw new TopicBarError('NOT_FOUND', 'topic not found', { topicId: id })
    return detail(row)
  }

  function validateEvidence(e = {}) {
    const itemId = nonEmpty(e.itemId) ? e.itemId : (nonEmpty(e.item_id) ? e.item_id : null)
    const materialId = nonEmpty(e.materialId) ? e.materialId : (nonEmpty(e.material_id) ? e.material_id : null)
    const accountId = nonEmpty(e.accountId) ? e.accountId : (nonEmpty(e.account_id) ? e.account_id : null)
    const workItemId = nonEmpty(e.workItemId) ? e.workItemId : (nonEmpty(e.work_item_id) ? e.work_item_id : null)
    const workRelationRaw = e.workRelation ?? e.work_relation ?? null
    const workRelation = workRelationRaw === null || workRelationRaw === undefined ? 'work' : String(workRelationRaw).trim()
    const hasWork = Boolean(accountId || workItemId)
    assertInput(Number(Boolean(itemId)) + Number(Boolean(materialId)) + Number(hasWork) === 1,
      'evidence must have exactly one of itemId, materialId or accountId+workItemId')
    if (itemId && !repos.items?.getById?.(itemId)) throw new TopicBarError('NOT_FOUND', 'evidence item not found', { itemId })
    if (materialId && !repos.materials?.getById?.(materialId)) throw new TopicBarError('NOT_FOUND', 'evidence material not found', { materialId })
    if (hasWork) {
      assertInput(Boolean(accountId) && Boolean(workItemId), 'work evidence requires accountId and workItemId')
      assertInput(Boolean(workRelation), 'work evidence requires workRelation')
      if (!repos.accounts?.getById?.(accountId)) throw new TopicBarError('NOT_FOUND', 'evidence account not found', { accountId })
      const works = repos.accounts?.listWorks?.(accountId, { relation: workRelation }) ?? []
      if (!works.some((w) => w.id === workItemId)) {
        throw new TopicBarError('NOT_FOUND', 'evidence work not found', { accountId, workItemId, workRelation })
      }
      if (!repos.items?.getById?.(workItemId)) throw new TopicBarError('NOT_FOUND', 'evidence work item not found', { workItemId })
    }
    const quote = e.quote === undefined || e.quote === null ? '' : String(e.quote).trim()
    assertInput(quote.length > 0, 'evidence quote is required')
    const weight = e.weight === undefined || e.weight === null ? 1.0 : Number(e.weight)
    assertInput(Number.isFinite(weight), 'evidence weight must be a number')
    return {
      itemId: itemId ?? null,
      materialId: materialId ?? null,
      accountId: hasWork ? accountId : null,
      workItemId: hasWork ? workItemId : null,
      workRelation: hasWork ? workRelation : null,
      quote: quote.slice(0, 2000),
      weight,
    }
  }

  function evidenceRowsForScore(specs) {
    return (specs ?? []).map((e) => ({
      item_id: e.itemId ?? e.item_id ?? null,
      material_id: e.materialId ?? e.material_id ?? null,
      account_id: e.accountId ?? e.account_id ?? null,
      work_item_id: e.workItemId ?? e.work_item_id ?? null,
      work_relation: e.workRelation ?? e.work_relation ?? null,
      quote: e.quote ?? null, weight: e.weight ?? 1,
    }))
  }

  // 基准/对标事实：对标账号近 30 天作品共享词 + 我的账号作品基线。
  function benchmarkFacts(keywords, text) {
    const kws = [...new Set((keywords ?? []).map((k) => String(k).toLowerCase()).filter(Boolean))]
    const benchmark = []
    if (!kws.length || !repos.accounts?.list) return { benchmark, baseline: null }
    const since = new Date(nowMs() - 30 * 86400000).toISOString()
    try {
      for (const acc of repos.accounts.list({ role: 'benchmark' })) {
        const works = repos.accounts.listWorks(acc.id, { relation: 'work' }) ?? []
        const recent = works.filter((w) => { const t = Date.parse(w.published_at ?? w.fetched_at ?? ''); return !Number.isFinite(t) || t >= Date.parse(since) })
        for (const w of recent) {
          const title = String(w.title ?? '').toLowerCase()
          const shared = kws.filter((k) => title.includes(k))
          if (shared.length) benchmark.push({ accountName: acc.display_name ?? acc.handle ?? acc.id, term: shared[0], sharedWords: shared })
        }
      }
    } catch { /* ignore */ }
    let baseline = null
    try {
      const own = repos.accounts.list({ role: 'my' }) ?? []
      if (repos.accounts.list({ role: 'benchmark' }).length || own.length || text) {
        const ownWorks = []
        for (const acc of own) for (const w of repos.accounts.listWorks(acc.id, { relation: 'work' }) ?? []) ownWorks.push(w)
        const shared = new Set()
        let lastWorkAt = null
        for (const w of ownWorks) {
          const title = String(w.title ?? '').toLowerCase()
          for (const k of kws) if (title.includes(k)) shared.add(k)
          const at = w.published_at ?? w.fetched_at ?? null
          if (at && (!lastWorkAt || String(at) > String(lastWorkAt))) lastWorkAt = at
        }
        if (ownWorks.length || benchmark.length) {
          baseline = { sharedWords: [...shared], recentCount: ownWorks.length, lastWorkAt }
        }
      }
    } catch { /* ignore */ }
    return { benchmark: benchmark.slice(0, 5), baseline }
  }

  function unusedMaterialCount(text) {
    try {
      const rows = typeof repos.materials?.listUnused === 'function'
        ? repos.materials.listUnused({ limit: 500 })
        : []
      const hay = String(text ?? '').toLowerCase()
      const kws = tokenize(hay).filter((t) => t.length >= 2).slice(0, 12)
      if (!kws.length) return rows.length
      let n = 0
      for (const m of rows) {
        const t = `${m.title ?? ''} ${m.note ?? ''}`.toLowerCase()
        if (kws.some((k) => t.includes(k))) n++
      }
      return n
    } catch { return 0 }
  }

  // 计算评分/理由/简报快照（不写库）。evidenceRows 缺省时读库。
  function snapshot(row, evidenceRows = null) {
    const evidence = evidenceRows ?? repos.topics.listEvidence(row.id)
    const explicitKeywords = parsePersistedKeywords(row)
    const keywords = scoringKeywords(explicitKeywords, row.title)
    const texts = []
    const platforms = []
    const stats = {}
    let latest = null
    let bestRank = null
    let firstSeen = null
    const facts = []
    for (const ev of evidence) {
      const fact = factFor(ev)
      if (!fact) continue
      facts.push(fact)
      if (fact.text) texts.push(fact.text)
      if (fact.platform) platforms.push(fact.platform)
      combineStats(stats, fact.stats)
      if (fact.rank !== null && fact.rank !== undefined) bestRank = bestRank === null ? fact.rank : Math.min(bestRank, fact.rank)
      const t = Date.parse(fact.date)
      if (Number.isFinite(t) && (latest === null || t > latest)) latest = t
      const seen = Date.parse(fact.item?.fetched_at ?? fact.date)
      if (Number.isFinite(seen) && (firstSeen === null || seen < firstSeen)) firstSeen = seen
    }
    const uniqPlatforms = [...new Set(platforms)]
    const labels = domainNameMap()
    const domRows = repos.topicDomains?.listByTopic?.(row.id) ?? []
    // 历史归属快照（topic_domains 行，含 manual/auto）：竞争度与 breakdown 用，不随规则变更漂移。
    const matchedDomains = domRows.map((d) => ({ domainId: d.domain_id, name: labels.get(d.domain_id) ?? d.domain_id, matchedTerms: [] }))
    // 当前启用领域规则命中（只读重算）：评分 fitBonus.domainHit 与 domain 理由用它，随规则变更漂移。
    const autoText = [row.title, ...keywords, ...texts].filter(Boolean).join(' ')
    const autoPlatforms = [...uniqPlatforms, row.platform].filter(Boolean)
    const hitDomains = matchEnabledDomains(autoText, autoPlatforms)
    const primary = keywords[0] ?? null
    let sameKeyword = 0
    if (primary && typeof repos.items?.countRecentByKeyword === 'function') {
      sameKeyword = repos.items.countRecentByKeyword(primary, new Date(nowMs() - WEEK_MS).toISOString())
    }
    const sameDomainTopics = repos.topicDomains?.countRecentTopicsByDomains
      ? repos.topicDomains.countRecentTopicsByDomains(matchedDomains.map((d) => d.domainId), new Date(nowMs() - MONTH_MS).toISOString(), row.id)
      : 0
    const pPlatforms = profilePlatforms()
    const score = scoreTopicV2({
      keywords, texts, platforms: uniqPlatforms, latestAt: latest === null ? null : new Date(latest).toISOString(),
      now: nowMs(), stats, bestRank, sameKeyword, matchedDomains, sameDomainTopics, profilePlatforms: pPlatforms,
      domainHit: hitDomains.length > 0,
    })
    const { benchmark, baseline } = benchmarkFacts(keywords, texts.join(' '))
    const reasons = buildReasons({
      matchedDomains: hitDomains, profilePlatforms: pPlatforms, evidencePlatforms: uniqPlatforms,
      clusters: [], heat: { bestRank, stats, platform: uniqPlatforms[0] ?? null },
      benchmark, baseline, unusedMaterials: unusedMaterialCount(texts.join(' ')),
      firstSeenAt: firstSeen === null ? null : new Date(firstSeen).toISOString(), now: nowMs(), workViral: null,
    })
    const hasBenchmarkEvidence = evidence.some((ev) => Boolean(ev.work_item_id ?? ev.workItemId)) || benchmark.length > 0
    const brief = buildBrief({ evidenceCount: evidence.length, platforms: uniqPlatforms, hasBenchmarkEvidence, duplicate: false })
    assertBriefKeys(brief)
    return { score, reasons, brief, autoText, autoPlatforms }
  }

  // 重算并写库：自动领域归属（人工保留）+ 评分/reasons/brief 快照。
  function recomputeAndPersist(topicId, rowOverride = null) {
    const row = rowOverride ?? repos.topics.getById(topicId)
    if (!row) throw new TopicBarError('NOT_FOUND', 'topic not found', { topicId })
    const evidence = repos.topics.listEvidence(topicId)
    // 先算 auto 领域（用文本与平台），写归属后再算评分（matchedDomains 取决于归属）。
    const pre = snapshot(row, evidence)
    if (repos.topicDomains?.replaceAuto) {
      const autoIds = matchAutoDomainIds(pre.autoText, pre.autoPlatforms)
      repos.topicDomains.replaceAuto(topicId, autoIds, nowIso())
    }
    const snap = snapshot(row, evidence)
    repos.topics.updateScore(topicId, snap.score, { reasons: snap.reasons, brief: snap.brief, scoreVersion: 2 })
    return snap
  }

  function catchUnique(error, topicId) {
    if (/UNIQUE constraint failed: topic_evidence/i.test(String(error?.message ?? ''))) {
      throw new TopicBarError('CONFLICT', 'evidence already exists', { topicId })
    }
    throw error
  }

  function batchEvidenceMap(rows) {
    const ids = rows.map((r) => r.id)
    if (repos.topics.listEvidenceByTopics) return repos.topics.listEvidenceByTopics(ids)
    const map = new Map()
    for (const r of rows) map.set(r.id, repos.topics.listEvidence(r.id))
    return map
  }

  function topicRows(input = {}) {
    let rows = repos.topics.list({
      limit: 100000, offset: 0,
      status: input.status ?? null, platform: input.platform ?? null,
      from: input.from ?? null, to: input.to ?? null,
    })
    if (input.status) rows = rows.filter((t) => t.status === input.status)
    if (input.platform) rows = rows.filter((t) => t.platform === input.platform)
    if (input.from) rows = rows.filter((t) => String(t.created_at) >= String(input.from))
    if (input.to) rows = rows.filter((t) => String(t.created_at) <= String(input.to))
    if (input.tag) {
      const materialIds = new Set(repos.materials.listIds({ tag: String(input.tag) }))
      const evMap = batchEvidenceMap(rows)
      rows = rows.filter((t) => (evMap.get(t.id) ?? []).some((e) => e.material_id && materialIds.has(e.material_id)))
    }
    return rows
  }

  function detailBatch(rows) {
    if (!rows.length) return []
    const evMap = batchEvidenceMap(rows)
    const domMap = new Map()
    if (repos.topicDomains?.listByTopics) {
      for (const d of repos.topicDomains.listByTopics(rows.map((r) => r.id)) ?? []) {
        if (!domMap.has(d.topic_id)) domMap.set(d.topic_id, [])
        domMap.get(d.topic_id).push(d)
      }
    }
    const allEv = []
    for (const r of rows) allEv.push(...(evMap.get(r.id) ?? []))
    const matIds = [...new Set(allEv.map((e) => e.material_id).filter(Boolean))]
    const matById = new Map()
    if (matIds.length && repos.materials) {
      const mats = repos.materials.getByIds ? repos.materials.getByIds(matIds) : matIds.map((id) => repos.materials.getById?.(id)).filter(Boolean)
      for (const m of mats) matById.set(m.id, m)
    }
    const tagsByMat = repos.materials?.listTagsByIds ? repos.materials.listTagsByIds(matIds) : null
    const workIds = allEv.map((e) => e.work_item_id).filter(Boolean)
    const itemIds = [...new Set([
      ...allEv.map((e) => e.item_id).filter(Boolean),
      ...workIds,
      ...[...matById.values()].map((m) => m.item_id).filter(Boolean),
    ])]
    const itemById = new Map()
    if (itemIds.length && repos.items) {
      const items = repos.items.getByIds ? repos.items.getByIds(itemIds, { light: true }) : itemIds.map((id) => repos.items.getById?.(id)).filter(Boolean)
      for (const it of items) itemById.set(it.id, it)
    }
    const accIds = [...new Set(allEv.map((e) => e.account_id).filter(Boolean))]
    const accById = new Map()
    if (accIds.length && repos.accounts?.getById) {
      for (const id of accIds) { const a = repos.accounts.getById(id); if (a) accById.set(id, a) }
    }
    return rows.map((row) => {
      const evs = evMap.get(row.id) ?? []
      const evidence = evs.map((ev) => {
        if (ev.work_item_id) {
          const item = itemById.get(ev.work_item_id) ?? null
          const account = accById.get(ev.account_id) ?? null
          const tags = collectEvidenceTags({ item })
          return {
            ...ev, kind: 'work',
            title: item?.title ?? null, url: item?.url ?? null, platform: item?.platform ?? null,
            published_at: item?.published_at ?? item?.fetched_at ?? null,
            account_name: account?.display_name ?? account?.handle ?? null,
            ...(tags.length ? { tags } : {}),
          }
        }
        if (ev.item_id) {
          const item = itemById.get(ev.item_id) ?? null
          const tags = collectEvidenceTags({ item })
          return buildEvidenceView(ev, item, null, tags)
        }
        const material = ev.material_id ? (matById.get(ev.material_id) ?? null) : null
        const item = material?.item_id ? (itemById.get(material.item_id) ?? null) : null
        const matTags = material ? (tagsByMat ? (tagsByMat.get(material.id) ?? []) : (repos.materials.listTags?.(material.id) ?? [])) : []
        const tags = collectEvidenceTags({ item, material, materialTags: matTags })
        return buildEvidenceView(ev, item, material, tags)
      })
      return mapTopic(row, evidence, domMap.get(row.id))
    })
  }

  function list(input = {}) {
    const rows = topicRows(input)
    const limit = Math.max(1, Math.min(500, Number(input.limit ?? 50) || 50))
    const offset = Math.max(0, Number(input.offset ?? 0) || 0)
    return { items: detailBatch(rows.slice(offset, offset + limit)), total: rows.length }
  }

  function stats(input = {}) {
    const all = topicRows(input)
    const byStatus = {}; for (const s of TOPIC_STATUSES) byStatus[s] = 0
    const byPlatform = {}
    const byOrigin = {}
    let evidence = 0
    const referenced = new Set()
    const evMap = batchEvidenceMap(all)
    for (const t of all) {
      byStatus[t.status] = (byStatus[t.status] ?? 0) + 1
      byPlatform[t.platform ?? 'all'] = (byPlatform[t.platform ?? 'all'] ?? 0) + 1
      const origin = parseJsonOr(t.origin_json, null)?.mode ?? 'manual'
      byOrigin[origin] = (byOrigin[origin] ?? 0) + 1
      const rows = evMap.get(t.id) ?? []
      evidence += rows.length
      for (const e of rows) if (e.material_id) referenced.add(e.material_id)
    }
    const scopeIds = repos.materials.listIds({
      platform: input.platform ?? null,
      tag: input.tag ?? null,
      from: input.from ?? null,
      to: input.to ?? null,
    })
    const materialsTotal = scopeIds.length
    const used = scopeIds.filter((id) => referenced.has(id)).length
    return {
      total: all.length, byStatus, byPlatform, byOrigin, evidence,
      materialsTotal, materialsReferenced: used,
      coverage: materialsTotal ? Math.round((used / materialsTotal) * 1000) / 10 : 0,
    }
  }

  function useCreatorSignal(payload) {
    if (typeof onCreatorSignal !== 'function') return
    try { onCreatorSignal(payload) } catch { /* ignore hook errors */ }
  }

  function create(input = {}) {
    const title = String(input.title ?? '').trim()
    assertInput(title.length > 0 && title.length <= 200, 'topic title is required (<=200 chars)')
    if (input.status !== undefined) assertInput(TOPIC_STATUSES.includes(input.status), `invalid topic status: ${input.status}`)
    const specs = (input.evidence ?? []).map(validateEvidence)
    assertInput(specs.length >= 1, 'at least one evidence is required')
    const explicitKeywords = normalizeExplicitKeywords(input.keywords ?? input.keyword) ?? []
    const manualIds = input.domainIds === undefined ? [] : resolveManualDomainIds(input.domainIds)
    const originInput = input.origin ?? { mode: input.mode ?? 'manual', domainIds: manualIds }
    const id = repos.transaction(() => {
      const topicId = repos.topics.create({
        title, angle: input.angle ?? null, audience: input.audience ?? null, platform: input.platform ?? null,
        keywords: explicitKeywords, status: input.status ?? 'idea', rationale: input.rationale ?? null,
        origin: originInput, scoreVersion: 2,
      })
      if (manualIds.length && repos.topicDomains?.setManual) repos.topicDomains.setManual(topicId, manualIds, nowIso())
      for (const ev of specs) {
        try { repos.topics.addEvidence(topicId, ev) } catch (error) { catchUnique(error, topicId) }
      }
      recomputeAndPersist(topicId)
      return topicId
    })
    useCreatorSignal({
      dedupeKey: `adopt:${id}`,
      topicId: id,
      itemId: specs.find((e) => e.itemId)?.itemId ?? null,
      action: 'adopt',
      terms: { keywords: explicitKeywords.length ? explicitKeywords : tokenize(title).slice(0, 8), platform: input.platform ?? null },
    })
    return get(id)
  }

  function update(id, patch = {}) {
    const row = repos.topics.getById(id)
    if (!row) throw new TopicBarError('NOT_FOUND', 'topic not found', { topicId: id })
    const nextTitle = patch.title === undefined ? row.title : String(patch.title).trim()
    assertInput(nextTitle.length > 0 && nextTitle.length <= 200, 'topic title is required (<=200 chars)')
    if (patch.status !== undefined) assertInput(TOPIC_STATUSES.includes(patch.status), `invalid topic status: ${patch.status}`)
    const hasKeywordsPatch = Object.hasOwn(patch, 'keywords') || Object.hasOwn(patch, 'keyword')
    const nextKeywords = hasKeywordsPatch
      ? normalizeExplicitKeywords(patch.keywords !== undefined ? patch.keywords : patch.keyword)
      : undefined
    const hasDomainPatch = Object.hasOwn(patch, 'domainIds')
    const manualIds = hasDomainPatch ? resolveManualDomainIds(patch.domainIds) : null
    const evidenceSpecs = patch.evidence
      ? (Array.isArray(patch.evidence) ? patch.evidence : [patch.evidence]).map(validateEvidence)
      : []
    const fields = {
      title: nextTitle,
      angle: patch.angle === undefined ? row.angle : patch.angle,
      audience: patch.audience === undefined ? row.audience : patch.audience,
      platform: patch.platform === undefined ? row.platform : patch.platform,
      rationale: patch.rationale === undefined ? row.rationale : patch.rationale,
      ...(hasKeywordsPatch ? { keywords: nextKeywords } : {}),
    }
    try {
      repos.transaction(() => {
        repos.topics.update(id, fields)
        if (patch.status !== undefined) repos.topics.updateStatus(id, patch.status)
        if (hasDomainPatch && repos.topicDomains?.setManual) repos.topicDomains.setManual(id, manualIds, nowIso())
        for (const spec of evidenceSpecs) {
          try { repos.topics.addEvidence(id, spec) } catch (error) { catchUnique(error, id) }
        }
        recomputeAndPersist(id)
      })
    } catch (error) {
      catchUnique(error, id)
    }
    repos.events?.add?.('topic.update', 'topic', id, { fields: Object.keys(patch) }, nowIso())
    const editedFields = patch.title !== undefined || patch.angle !== undefined || patch.audience !== undefined
      || patch.rationale !== undefined || hasKeywordsPatch || hasDomainPatch
    const kws = nextKeywords !== undefined ? nextKeywords : parsePersistedKeywords(row)
    if (editedFields) {
      useCreatorSignal({
        dedupeKey: `edit:${id}`, topicId: id, action: 'edit',
        terms: { keywords: kws.length ? kws : tokenize(nextTitle).slice(0, 8), platform: fields.platform ?? null },
      })
    }
    if (patch.status === 'used') {
      useCreatorSignal({
        dedupeKey: `mark_used:${id}`, topicId: id, action: 'mark_used',
        terms: { keywords: kws.length ? kws : tokenize(nextTitle).slice(0, 8), platform: fields.platform ?? null },
      })
    }
    return get(id)
  }

  // 旧契约：返回新增证据的 id（{id, topicId}），不返回整个选题；评分仍在同一事务内重算。
  function addEvidence(topicId, e = {}) {
    get(topicId)
    const spec = validateEvidence(e)
    try {
      const id = repos.transaction(() => {
        const evidenceId = repos.topics.addEvidence(topicId, spec)
        recomputeAndPersist(topicId)
        return evidenceId
      })
      return { id, topicId }
    } catch (error) {
      catchUnique(error, topicId)
    }
  }

  function updateEvidence(topicId, evidenceId, patch = {}) {
    get(topicId)
    const id = Number(evidenceId)
    assertInput(Number.isInteger(id) && id > 0, 'evidence id is required')
    if (!repos.topics.getEvidence(topicId, id)) throw new TopicBarError('NOT_FOUND', 'evidence not found', { topicId, evidenceId: id })
    const quote = patch.quote === undefined ? undefined : String(patch.quote).trim()
    if (quote !== undefined) assertInput(quote.length > 0, 'evidence quote is required')
    const weight = patch.weight === undefined ? undefined : Number(patch.weight)
    if (weight !== undefined) assertInput(Number.isFinite(weight), 'evidence weight must be a number')
    repos.transaction(() => {
      repos.topics.updateEvidence(topicId, id, { quote, weight })
      recomputeAndPersist(topicId)
    })
    return get(topicId)
  }

  function removeEvidence(topicId, evidenceId) {
    get(topicId)
    const id = Number(evidenceId)
    assertInput(Number.isInteger(id) && id > 0, 'evidence id is required')
    repos.transaction(() => {
      if (repos.topics.countEvidence(topicId) <= 1) {
        throw new TopicBarError('CONFLICT', 'topic must keep at least one evidence', { topicId })
      }
      const changes = repos.topics.removeEvidence(topicId, id)
      if (!changes) throw new TopicBarError('NOT_FOUND', 'evidence not found', { topicId, evidenceId: id })
      recomputeAndPersist(topicId)
    })
    return { topicId, evidenceId: id, deleted: true }
  }

  function setStatus(id, status) {
    get(id)
    assertInput(TOPIC_STATUSES.includes(status), `invalid topic status: ${status}`)
    repos.topics.updateStatus(id, status)
    return get(id)
  }

  function deleteTopic(id) {
    assertInput(typeof id === 'string' && id, 'topic id is required')
    const row = repos.topics.getById(id)
    if (!row) throw new TopicBarError('NOT_FOUND', 'topic not found', { topicId: id })
    const deleted = repos.topics.delete(id)
    if (!deleted) throw new TopicBarError('NOT_FOUND', 'topic not found', { topicId: id })
    return { id, deleted: true }
  }

  // 候选生成路径：按 candidateKeys 重算候选池，缺失键抛 STALE_CANDIDATE。
  function generateFromCandidates(input) {
    assertInput(candidateService && typeof candidateService.candidates === 'function', 'candidateService is not configured')
    const keys = Array.isArray(input.candidateKeys) ? input.candidateKeys.filter((k) => nonEmpty(k)) : []
    assertInput(keys.length > 0, 'candidateKeys is required')
    const pool = candidateService.candidates({
      windowHours: input.windowHours ?? 72, domainId: input.domainId ?? null,
      includeUsed: Boolean(input.includeUsed), platform: input.platform ?? null, limit: null,
    })
    const byKey = new Map((pool.candidates ?? []).map((c) => [c.key, c]))
    const missing = keys.filter((k) => !byKey.has(k))
    if (missing.length) {
      throw new TopicBarError('STALE_CANDIDATE', `candidate keys not found: ${missing.join(', ')}`, { missingKeys: missing })
    }
    const out = []
    for (const key of keys) {
      const cand = byKey.get(key)
      // 候选的 evidence 是单个对象（{itemId|materialId|accountId+workItemId+workRelation, quote}），兼容数组形态。
      const evidenceList = Array.isArray(cand.evidence)
        ? cand.evidence
        : (cand.evidence && typeof cand.evidence === 'object' ? [cand.evidence] : [])
      const specs = evidenceList.map((ev) => ({
        itemId: ev.itemId ?? null, materialId: ev.materialId ?? null,
        accountId: ev.accountId ?? null, workItemId: ev.workItemId ?? null,
        workRelation: ev.workRelation ?? null,
        quote: String(ev.quote ?? ev.title ?? cand.title ?? '').trim() || '候选证据',
      }))
      let evidenceSpecs = specs
      if (!evidenceSpecs.length) {
        if (cand.kind === 'item' || cand.itemId) evidenceSpecs = [{ itemId: cand.itemId ?? cand.key.replace(/^item:/, ''), quote: String(cand.title ?? '').trim() || '候选证据' }]
        else if (cand.kind === 'material' || cand.materialId) evidenceSpecs = [{ materialId: cand.materialId ?? cand.key.replace(/^material:/, ''), quote: String(cand.title ?? '').trim() || '候选证据' }]
      }
      assertInput(evidenceSpecs.length >= 1, 'no evidence found for candidate generation')
      const title = String(input.title ?? cand.title ?? '').trim().slice(0, 200)
      assertInput(title.length > 0, 'topic title is required (<=200 chars)')
      const keywords = normalizeExplicitKeywords(input.keywords ?? cand.keywords ?? []) ?? []
      const manualIds = input.domainIds !== undefined ? resolveManualDomainIds(input.domainIds) : (cand.domainIds ?? [])
      const origin = { mode: 'candidates', domainIds: manualIds, candidateKeys: [key] }
      const topicId = repos.transaction(() => {
        const id = repos.topics.create({
          title, angle: input.angle ?? null, audience: input.audience ?? null, platform: input.platform ?? cand.platform ?? null,
          keywords, status: 'idea', rationale: null, origin, scoreVersion: 2,
        })
        if (manualIds.length && repos.topicDomains?.setManual) repos.topicDomains.setManual(id, manualIds, nowIso())
        for (const spec of evidenceSpecs) {
          const v = validateEvidence(spec)
          try { repos.topics.addEvidence(id, v) } catch (error) { catchUnique(error, id) }
        }
        recomputeAndPersist(id)
        return id
      })
      out.push(get(topicId))
    }
    return { generated: out.length, topics: out }
  }

  function generate(input = {}) {
    const mode = input.mode ?? (input.candidateKeys ? 'candidates' : null)
    if (mode === 'candidates' || input.source === 'candidates') return generateFromCandidates(input)
    const explicitKeywords = normalizeExplicitKeywords(input.keywords ?? input.keyword) ?? []
    const manualIds = input.domainIds === undefined ? [] : resolveManualDomainIds(input.domainIds)
    // evidence / manual 单卡路径
    if (mode === 'evidence' || mode === 'manual') {
      const refs = []
      for (const id of asArray(input.materialIds)) refs.push({ materialId: String(id), quote: input.quote ?? '素材证据' })
      for (const id of asArray(input.itemIds)) refs.push({ itemId: String(id), quote: input.quote ?? '内容证据' })
      for (const ref of asArray(input.accountWorkRefs)) refs.push({ ...ref, quote: ref.quote ?? input.quote ?? '对标作品证据' })
      // 引用缺省 quote 时取引用对象标题/摘要作为摘录
      for (const ref of refs) {
        if (ref.quote && ref.quote !== '素材证据' && ref.quote !== '内容证据' && ref.quote !== '对标作品证据') continue
        let t = null
        if (ref.materialId) { const m = repos.materials.getById(ref.materialId); t = m ? excerpt(m.text_content || m.note || m.title, 160) : null }
        else if (ref.itemId) { const it = repos.items.getById(ref.itemId); t = it ? excerpt(it.title || it.summary, 160) : null }
        else if (ref.workItemId) { const it = repos.items.getById(ref.workItemId ?? ref.work_item_id); t = it ? excerpt(it.title || it.summary, 160) : null }
        if (t) ref.quote = t
      }
      if (mode === 'evidence') assertInput(refs.length >= 1, 'no evidence found for topic generation')
      let title = String(input.title ?? '').trim()
      if (!title) {
        const first = refs[0]
        if (first?.materialId) title = repos.materials.getById(first.materialId)?.title ?? ''
        else if (first?.itemId) title = repos.items.getById(first.itemId)?.title ?? ''
        else if (first?.workItemId ?? first?.work_item_id) title = repos.items.getById(first.workItemId ?? first.work_item_id)?.title ?? ''
      }
      title = title.slice(0, 200)
      assertInput(title.length > 0, 'topic title is required (<=200 chars)')
      const specs = refs.map(validateEvidence)
      const origin = { mode, domainIds: manualIds }
      const topicId = repos.transaction(() => {
        const id = repos.topics.create({
          title, angle: input.angle ?? null, audience: input.audience ?? null, platform: input.platform ?? null,
          keywords: explicitKeywords, status: 'idea', rationale: null, origin, scoreVersion: 2,
        })
        if (manualIds.length && repos.topicDomains?.setManual) repos.topicDomains.setManual(id, manualIds, nowIso())
        for (const spec of specs) {
          try { repos.topics.addEvidence(id, spec) } catch (error) { catchUnique(error, id) }
        }
        recomputeAndPersist(id)
        return id
      })
      return { generated: 1, topics: [get(topicId)] }
    }
    // 旧素材路径（materialIds / 过滤条件，count 张卡）；rationale 入参忽略，写固定模板（保持旧行为）。
    const count = Math.max(1, Math.min(20, Number(input.count ?? input.limit ?? 3) || 3))
    let mats
    if (Array.isArray(input.materialIds) && input.materialIds.length) {
      mats = input.materialIds.map((id) => repos.materials.getById(id)).filter(Boolean)
      assertInput(mats.length > 0, 'no materials found for topic generation')
    } else {
      mats = repos.materials.list({ limit: 1000, offset: 0, q: input.q ?? null, tag: input.tag ?? null, type: input.type ?? null, platform: input.platform ?? null, from: input.from ?? null, to: input.to ?? null })
    }
    assertInput(mats.length > 0, 'no materials available for topic generation')
    const out = []
    for (const m of mats.slice(0, count)) {
      const title = (input.titlePrefix ? `${input.titlePrefix}${m.title}` : (m.title || '未命名选题')).slice(0, 200)
      const spec = { materialId: m.id, quote: excerpt(m.text_content || m.note || m.title, 160) || '素材证据', weight: 1.0 }
      const origin = { mode: 'materials', domainIds: manualIds }
      const id = repos.transaction(() => {
        const topicId = repos.topics.create({
          title, angle: input.angle ?? null, audience: input.audience ?? null, platform: input.platform ?? null,
          keywords: explicitKeywords, status: 'idea', origin, scoreVersion: 2,
          rationale: `由素材「${m.title}」生成；四维加权：0.35×相关度 + 0.25×新鲜度 + 0.25×热度 + 0.15×(100−竞争度)`,
        })
        if (manualIds.length && repos.topicDomains?.setManual) repos.topicDomains.setManual(topicId, manualIds, nowIso())
        try { repos.topics.addEvidence(topicId, validateEvidence(spec)) } catch (error) { catchUnique(error, topicId) }
        recomputeAndPersist(topicId)
        return topicId
      })
      out.push(get(id))
    }
    return { generated: out.length, topics: out }
  }

  // explain：只读，不写库不写事件。stale = 快照（评分/理由/简报/版本）与当前重算不一致。
  function explain(id) {
    assertInput(typeof id === 'string' && id, 'topic id is required')
    const row = repos.topics.getById(id)
    if (!row) throw new TopicBarError('NOT_FOUND', 'topic not found', { topicId: id })
    const snap = snapshot(row)
    const storedReasons = parseJsonOr(row.reasons_json, null)
    const storedBrief = parseJsonOr(row.brief_json, null)
    const storedScore = safeJson(row.score_json)
    const stale = (row.score_version ?? 1) !== 2
      || JSON.stringify(storedScore) !== JSON.stringify(snap.score)
      || JSON.stringify(storedReasons) !== JSON.stringify(snap.reasons)
      || JSON.stringify(storedBrief) !== JSON.stringify(snap.brief)
    return {
      stored: {
        score: storedScore, scoreVersion: row.score_version ?? null, reasons: storedReasons,
        brief: storedBrief, updatedAt: row.updated_at ?? null,
      },
      fresh: { score: snap.score, reasons: snap.reasons, brief: snap.brief },
      stale,
      reasons: snap.reasons,
      reasonsSnapshot: storedReasons,
    }
  }

  function rescore(input = {}) {
    const ids = Array.isArray(input.ids) && input.ids.length ? input.ids.filter((x) => nonEmpty(x)) : (repos.topics.listAllIds?.() ?? [])
    const done = []
    for (const id of ids) {
      const row = repos.topics.getById(id)
      if (!row) continue
      repos.transaction(() => {
        recomputeAndPersist(id)
      })
      done.push(id)
    }
    return { rescored: done.length, ids: done }
  }

  function candidates(params = {}) {
    if (!candidateService || typeof candidateService.candidates !== 'function') {
      throw new TopicBarError('INVALID_INPUT', 'candidateService is not configured')
    }
    return candidateService.candidates(params)
  }

  function context(params = {}) {
    if (!ideationService || typeof ideationService.context !== 'function') {
      throw new TopicBarError('INVALID_INPUT', 'ideationService is not configured')
    }
    return ideationService.context(params)
  }

  function methods() {
    return listSkills().map((s) => ({ name: s.name, description: s.description }))
  }

  function method(name) {
    assertInput(typeof name === 'string' && name.length > 0, 'method name is required')
    const skill = getSkill(name)
    if (!skill) throw new TopicBarError('NOT_FOUND', `method not found: ${name}`, { name })
    return skill
  }

  return {
    list, get, create, update, generate, addEvidence, updateEvidence, removeEvidence, setStatus, stats,
    explain, rescore, delete: deleteTopic, candidates, context, methods, method,
  }
}
