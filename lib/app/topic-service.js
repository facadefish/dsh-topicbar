// TopicService：素材/内容 → 选题候选（每条 ≥1 证据）→ 四维评分 → 状态流转 → 统计。
// 0005：keywords_json 显式持久化；更新与追加证据单事务原子执行；批量加载消除 N+1。
import { TopicBarError, assertInput } from '../domain/errors.js'
import { TOPIC_STATUSES } from '../domain/value-objects.js'
import { buildEvidenceView, collectEvidenceTags } from '../domain/evidence.js'
import { relevanceScore, freshnessScore, heatScore, competitionScore, scoreTopic } from '../domain/scoring.js'

const WEEK_MS = 7 * 86400000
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

function minRankFor(repos, itemId) {
  if (!itemId) return null
  try {
    const ranks = repos.items.listSourceLinks(itemId).map((l) => Number(l.rank)).filter((n) => Number.isFinite(n) && n > 0)
    return ranks.length ? Math.min(...ranks) : null
  } catch { return null }
}

function factFor(repos, ev) {
  const itemId = ev.item_id ?? ev.itemId ?? null
  const materialId = ev.material_id ?? ev.materialId ?? null
  if (itemId) {
    const item = repos.items?.getById?.(itemId)
    if (!item) return null
    const tags = collectEvidenceTags({ item })
    return {
      kind: 'item', item, material: null,
      date: item.published_at ?? item.fetched_at ?? null, stats: parseStats(item), rank: minRankFor(repos, item.id),
      text: [item.title, item.summary, item.body_md, ...tags].filter(Boolean).join(' '),
      tags,
    }
  }
  if (materialId) {
    const material = repos.materials?.getById?.(materialId)
    if (!material) return null
    const item = material.item_id ? repos.items?.getById?.(material.item_id) : null
    const tags = collectEvidenceTags({ item, material, materialTags: repos.materials.listTags(material.id) ?? [] })
    return {
      kind: 'material', item, material,
      date: item?.published_at ?? item?.fetched_at ?? material.created_at ?? null, stats: parseStats(item), rank: minRankFor(repos, item?.id),
      text: [material.title, material.text_content, material.note, ...tags, item?.title, item?.summary, item?.body_md].filter(Boolean).join(' '),
      tags,
    }
  }
  return null
}

function evidenceView(repos, ev) {
  const fact = factFor(repos, ev)
  if (!fact) return buildEvidenceView(ev, null, null)
  return buildEvidenceView(ev, fact.item, fact.material, fact.tags)
}

export function createTopicService({ repos, clock = null, nowMs = () => (clock?.now ? clock.now().getTime() : Date.now()), onCreatorSignal = null } = {}) {
  assertInput(repos?.topics, 'repos.topics is required')

  function mapTopic(row, evidence) {
    return {
      ...row,
      score: safeJson(row.score_json),
      keywords: parsePersistedKeywords(row),
      evidence,
    }
  }

  function detail(row) {
    if (!row) return null
    const evidence = repos.topics.listEvidence(row.id).map((ev) => evidenceView(repos, ev))
    return mapTopic(row, evidence)
  }

  function get(id) {
    assertInput(typeof id === 'string' && id, 'topic id is required')
    const row = repos.topics.getById(id)
    if (!row) throw new TopicBarError('NOT_FOUND', 'topic not found', { topicId: id })
    return detail(row)
  }

  function validateEvidence(e = {}) {
    const hasItem = typeof e.itemId === 'string' && e.itemId.length > 0
    const hasMaterial = typeof e.materialId === 'string' && e.materialId.length > 0
    assertInput(hasItem !== hasMaterial, 'exactly one of itemId or materialId is required')
    if (hasItem && !repos.items?.getById?.(e.itemId)) throw new TopicBarError('NOT_FOUND', 'evidence item not found')
    if (hasMaterial && !repos.materials?.getById?.(e.materialId)) throw new TopicBarError('NOT_FOUND', 'evidence material not found')
    const quote = e.quote === undefined || e.quote === null ? '' : String(e.quote).trim()
    assertInput(quote.length > 0, 'evidence quote is required')
    return {
      itemId: hasItem ? e.itemId : null,
      materialId: hasMaterial ? e.materialId : null,
      quote: quote.slice(0, 2000),
      weight: Number.isFinite(Number(e.weight)) ? Number(e.weight) : 1.0,
    }
  }

  function evidenceRowsForScore(specs) {
    return (specs ?? []).map((e) => ({ item_id: e.itemId ?? null, material_id: e.materialId ?? null, quote: e.quote ?? null, weight: e.weight ?? 1 }))
  }

  function computeScore(title, explicitKeywords, evidenceRows = []) {
    const now = nowMs()
    const keywords = scoringKeywords(explicitKeywords, title)
    const texts = []
    const platforms = new Set()
    const stats = {}
    let latest = null
    let bestRank = null
    for (const ev of evidenceRows) {
      const fact = factFor(repos, ev)
      if (!fact) continue
      if (fact.text) texts.push(fact.text)
      if (fact.item?.platform) platforms.add(fact.item.platform)
      combineStats(stats, fact.stats)
      if (fact.rank !== null && fact.rank !== undefined) bestRank = bestRank === null ? fact.rank : Math.min(bestRank, fact.rank)
      const t = Date.parse(fact.date)
      if (Number.isFinite(t) && (latest === null || t > latest)) latest = t
    }
    const keywordHits = keywords.length ? relevanceScore(keywords, texts.join(' ')) : 0
    const diversity = Math.min(20, Math.max(0, platforms.size - 1) * 10)
    const relevance = Math.min(100, keywordHits + diversity)
    const freshness = latest === null ? 0 : freshnessScore(new Date(latest).toISOString(), now)
    const heat = heatScore(stats, bestRank ?? undefined)
    const primary = keywords[0] ?? null
    let sameKeyword = 0
    if (primary && typeof repos.items?.countRecentByKeyword === 'function') {
      sameKeyword = repos.items.countRecentByKeyword(primary, new Date(now - WEEK_MS).toISOString())
    }
    const competition = competitionScore(Math.max(0, sameKeyword - 1))
    return scoreTopic({ relevance, freshness, heat, competition })
  }

  function rescore(topicId, overrideKeywords = undefined) {
    const row = repos.topics.getById(topicId)
    if (!row) throw new TopicBarError('NOT_FOUND', 'topic not found', { topicId })
    const explicit = overrideKeywords !== undefined ? overrideKeywords : parsePersistedKeywords(row)
    const score = computeScore(row.title, explicit, repos.topics.listEvidence(topicId))
    repos.topics.updateScore(topicId, score)
    return score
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
    const allEv = []
    for (const r of rows) allEv.push(...(evMap.get(r.id) ?? []))
    const matIds = [...new Set(allEv.map((e) => e.material_id).filter(Boolean))]
    const matById = new Map()
    if (matIds.length && repos.materials) {
      const mats = repos.materials.getByIds ? repos.materials.getByIds(matIds) : matIds.map((id) => repos.materials.getById?.(id)).filter(Boolean)
      for (const m of mats) matById.set(m.id, m)
    }
    const tagsByMat = repos.materials?.listTagsByIds ? repos.materials.listTagsByIds(matIds) : null
    const itemIds = [...new Set([
      ...allEv.map((e) => e.item_id).filter(Boolean),
      ...[...matById.values()].map((m) => m.item_id).filter(Boolean),
    ])]
    const itemById = new Map()
    if (itemIds.length && repos.items) {
      const items = repos.items.getByIds ? repos.items.getByIds(itemIds, { light: true }) : itemIds.map((id) => repos.items.getById?.(id)).filter(Boolean)
      for (const it of items) itemById.set(it.id, it)
    }
    return rows.map((row) => {
      const evs = evMap.get(row.id) ?? []
      const evidence = evs.map((ev) => {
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
      return mapTopic(row, evidence)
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
    let evidence = 0
    const referenced = new Set()
    const evMap = batchEvidenceMap(all)
    for (const t of all) {
      byStatus[t.status] = (byStatus[t.status] ?? 0) + 1
      byPlatform[t.platform ?? 'all'] = (byPlatform[t.platform ?? 'all'] ?? 0) + 1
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
      total: all.length, byStatus, byPlatform, evidence,
      materialsTotal, materialsReferenced: used,
      coverage: materialsTotal ? Math.round((used / materialsTotal) * 1000) / 10 : 0,
    }
  }

  function create(input = {}) {
    const title = String(input.title ?? '').trim()
    assertInput(title.length > 0 && title.length <= 200, 'topic title is required (<=200 chars)')
    const specs = (input.evidence ?? []).map(validateEvidence)
    assertInput(specs.length >= 1, 'at least one evidence is required')
    const explicitKeywords = normalizeExplicitKeywords(input.keywords ?? input.keyword) ?? []
    const score = computeScore(title, explicitKeywords, evidenceRowsForScore(specs))
    const id = repos.transaction(() => {
      const topicId = repos.topics.create({
        title, angle: input.angle ?? null, audience: input.audience ?? null, platform: input.platform ?? null,
        score, keywords: explicitKeywords, status: input.status ?? 'idea', rationale: input.rationale ?? null,
      })
      for (const ev of specs) repos.topics.addEvidence(topicId, ev)
      return topicId
    })
    if (typeof onCreatorSignal === 'function') {
      try {
        onCreatorSignal({
          dedupeKey: `adopt:${id}`,
          topicId: id,
          itemId: specs.find((e) => e.itemId)?.itemId ?? null,
          action: 'adopt',
          terms: {
            keywords: explicitKeywords.length ? explicitKeywords : tokenize(title).slice(0, 8),
            platform: input.platform ?? null,
          },
        })
      } catch { /* ignore hook errors */ }
    }
    return get(id)
  }

  function update(id, patch = {}) {
    const row = repos.topics.getById(id)
    if (!row) throw new TopicBarError('NOT_FOUND', 'topic not found', { topicId: id })
    const nextTitle = patch.title === undefined ? row.title : String(patch.title).trim()
    assertInput(nextTitle.length > 0 && nextTitle.length <= 200, 'topic title is required (<=200 chars)')
    if (patch.status !== undefined) assertInput(TOPIC_STATUSES.includes(patch.status), `invalid topic status: ${patch.status}`)
    // 先校验所有待追加证据，再开启单事务原子写入，避免非法字段导致脏证据残留。
    const hasKeywordsPatch = Object.hasOwn(patch, 'keywords') || Object.hasOwn(patch, 'keyword')
    const nextKeywords = hasKeywordsPatch
      ? normalizeExplicitKeywords(patch.keywords !== undefined ? patch.keywords : patch.keyword)
      : undefined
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
    const needsRescore = patch.title !== undefined || hasKeywordsPatch || evidenceSpecs.length > 0
    try {
      repos.transaction(() => {
        repos.topics.update(id, fields)
        if (patch.status !== undefined) repos.topics.updateStatus(id, patch.status)
        for (const spec of evidenceSpecs) repos.topics.addEvidence(id, spec)
        if (needsRescore) rescore(id, nextKeywords)
      })
    } catch (error) {
      if (/UNIQUE constraint failed: topic_evidence/i.test(String(error?.message ?? ''))) {
        throw new TopicBarError('CONFLICT', 'evidence already exists', { topicId: id })
      }
      throw error
    }
    if (typeof onCreatorSignal === 'function') {
      const editedFields = patch.title !== undefined || patch.angle !== undefined || patch.audience !== undefined || patch.rationale !== undefined || hasKeywordsPatch
      const kws = nextKeywords !== undefined ? nextKeywords : parsePersistedKeywords(row)
      if (editedFields) {
        try {
          onCreatorSignal({
            dedupeKey: `edit:${id}`,
            topicId: id,
            action: 'edit',
            terms: { keywords: kws.length ? kws : tokenize(nextTitle).slice(0, 8), platform: fields.platform ?? null },
          })
        } catch { /* ignore hook errors */ }
      }
      if (patch.status === 'used') {
        try {
          onCreatorSignal({
            dedupeKey: `mark_used:${id}`,
            topicId: id,
            action: 'mark_used',
            terms: { keywords: kws.length ? kws : tokenize(nextTitle).slice(0, 8), platform: fields.platform ?? null },
          })
        } catch { /* ignore hook errors */ }
      }
    }
    return get(id)
  }

  function addEvidence(topicId, e = {}) {
    get(topicId)
    const spec = validateEvidence(e)
    try {
      const id = repos.transaction(() => {
        const evidenceId = repos.topics.addEvidence(topicId, spec)
        rescore(topicId)
        return evidenceId
      })
      return { id, topicId }
    } catch (error) {
      if (/UNIQUE constraint failed: topic_evidence/i.test(String(error?.message ?? ''))) {
        throw new TopicBarError('CONFLICT', 'evidence already exists', { topicId })
      }
      throw error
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
      rescore(topicId)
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
      rescore(topicId)
    })
    return { topicId, evidenceId: id, deleted: true }
  }

  function setStatus(id, status) {
    get(id); assertInput(TOPIC_STATUSES.includes(status), `invalid topic status: ${status}`)
    repos.topics.updateStatus(id, status); return get(id)
  }

  function generate(input = {}) {
    const count = Math.max(1, Math.min(20, Number(input.count ?? input.limit ?? 3) || 3))
    let mats
    if (Array.isArray(input.materialIds) && input.materialIds.length) {
      mats = input.materialIds.map((id) => repos.materials.getById(id)).filter(Boolean)
      assertInput(mats.length > 0, 'no materials found for topic generation')
    } else {
      mats = repos.materials.list({ limit: 1000, offset: 0, q: input.q ?? null, tag: input.tag ?? null, type: input.type ?? null, platform: input.platform ?? null, from: input.from ?? null, to: input.to ?? null })
    }
    assertInput(mats.length > 0, 'no materials available for topic generation')
    const explicitKeywords = normalizeExplicitKeywords(input.keywords ?? input.keyword) ?? []
    const out = []
    for (const m of mats.slice(0, count)) {
      const title = input.titlePrefix ? `${input.titlePrefix}${m.title}` : (m.title || '未命名选题')
      const specs = [{ itemId: null, materialId: m.id, quote: excerpt(m.text_content || m.note || m.title, 160), weight: 1.0 }]
      const score = computeScore(title, explicitKeywords, evidenceRowsForScore(specs))
      const id = repos.transaction(() => {
        const topicId = repos.topics.create({
          title, angle: input.angle ?? null, audience: input.audience ?? null, platform: input.platform ?? null,
          score, keywords: explicitKeywords, status: 'idea',
          rationale: `由素材「${m.title}」生成；四维加权：0.35×相关度 + 0.25×新鲜度 + 0.25×热度 + 0.15×(100−竞争度)`,
        })
        repos.topics.addEvidence(topicId, specs[0])
        return topicId
      })
      out.push(get(id))
    }
    return { generated: out.length, topics: out }
  }

  return { list, get, create, update, generate, addEvidence, updateEvidence, removeEvidence, setStatus, stats }
}
