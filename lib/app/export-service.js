// 素材/选题导出：markdown / json / zip（zip 用自实现 zip.js，内容含清单与附件）。
import { assertInput } from '../domain/errors.js'
import { buildEvidenceView, collectEvidenceTags } from '../domain/evidence.js'

const EXPORT_PAGE_SIZE = 1000

function textOfMaterial(m) {
  return m.text_content || m.note || ''
}

function markdownFor(ms) {
  const lines = ['# TopicBar 素材导出', '', `导出时间：${new Date().toISOString()}`, '', `共 ${ms.length} 条`, '']
  for (const m of ms) {
    lines.push(`## ${m.title}`, '', `- id: ${m.id}`, `- type: ${m.type}`, `- tags: ${(m.tags ?? []).join(', ') || '—'}`, '')
    if (m.note) lines.push(`> 备注：${m.note}`, '')
    if (m.source_url) lines.push(`来源：${m.source_url}`, '')
    if (textOfMaterial(m)) lines.push(textOfMaterial(m), '')
    lines.push('')
  }
  return lines.join('\n')
}

function safeJson(s) { try { return s ? JSON.parse(s) : null } catch { return null } }

function parseKeywordsJson(raw) {
  const parsed = safeJson(raw)
  return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string' && x.length > 0) : []
}

function topicMarkdown(ts) {
  const lines = ['# TopicBar 选题导出', '', `导出时间：${new Date().toISOString()}`, '', `共 ${ts.length} 条`, '']
  for (const t of ts) {
    lines.push(`## ${t.title}`, '', `- id: ${t.id}`, `- status: ${t.status}`, `- platform: ${t.platform ?? '—'}`, '')
    if (t.keywords?.length) lines.push(`关键词：${t.keywords.join(', ')}`, '')
    if (t.angle) lines.push(`角度：${t.angle}`, '')
    if (t.rationale) lines.push(`理由：${t.rationale}`, '')
    if (t.score) lines.push(`评分：相关度 ${t.score.relevance} / 新鲜度 ${t.score.freshness} / 热度 ${t.score.heat} / 竞争度 ${t.score.competition}（总分 ${t.score.total}）`, '')
    lines.push('证据：')
    for (const e of t.evidence ?? []) {
      const label = e.title ?? e.item_id ?? e.material_id ?? '证据'
      const quote = e.quote ? `：${e.quote}` : ''
      const link = e.url ? ` — ${e.url}` : ''
      lines.push(`- [${e.kind ?? (e.item_id ? 'item' : 'material')}] ${label}${quote}${link}`)
    }
    lines.push('')
  }
  return lines.join('\n')
}

function fetchAllMaterials(repo, filter = {}) {
  if (typeof repo.listAll === 'function') return repo.listAll(filter)
  const out = []
  let offset = 0
  while (true) {
    const batch = repo.list({ ...filter, limit: EXPORT_PAGE_SIZE, offset })
    if (!batch.length) break
    out.push(...batch)
    if (batch.length < EXPORT_PAGE_SIZE) break
    offset += batch.length
  }
  return out
}

function fetchAllTopics(repo) {
  const out = []
  let offset = 0
  while (true) {
    const batch = repo.list({ limit: EXPORT_PAGE_SIZE, offset })
    if (!batch.length) break
    out.push(...batch)
    if (batch.length < EXPORT_PAGE_SIZE) break
    offset += batch.length
  }
  return out
}

export function createExportService({ repos, fileStore = null, createZip = null } = {}) {
  assertInput(repos?.materials, 'repos.materials is required')

  function enrichMaterials(rows) {
    const ids = rows.map((r) => r.id)
    const tagsMap = repos.materials.listTagsByIds ? repos.materials.listTagsByIds(ids) : null
    const assetsMap = repos.materials.listAssetsByIds ? repos.materials.listAssetsByIds(ids) : null
    return rows.map((row) => ({
      ...row,
      tags: (tagsMap ? (tagsMap.get(row.id) ?? []) : repos.materials.listTags(row.id)).map((t) => t.name),
      assets: assetsMap ? (assetsMap.get(row.id) ?? []) : repos.materials.listAssets(row.id),
    }))
  }

  function collect(input = {}) {
    const ids = Array.isArray(input.ids) ? input.ids : Array.isArray(input.materialIds) ? input.materialIds : null
    if (ids) {
      const byId = repos.materials.getByIds
        ? new Map(repos.materials.getByIds(ids).map((r) => [r.id, r]))
        : null
      const present = []
      for (const id of ids) {
        const row = byId ? byId.get(id) : repos.materials.getById(id)
        if (row) present.push(row)
      }
      const enriched = new Map(enrichMaterials(present).map((r) => [r.id, r]))
      return ids.map((id) => enriched.get(id) ?? { missing: id })
    }
    const rows = fetchAllMaterials(repos.materials, input.filter ?? {})
    return enrichMaterials(rows)
  }

  function exportMaterials(input = {}) {
    const format = String(input.format ?? 'json').toLowerCase()
    const ms = collect(input)
    const exportedAt = new Date().toISOString()
    if (format === 'json' || format === 'jsonl') {
      const data = JSON.stringify({ version: 1, exportedAt, count: ms.length, materials: ms }, null, 2)
      return { format: 'json', mime: 'application/json', filename: 'topicbar-materials.json', data }
    }
    if (format === 'md' || format === 'markdown') {
      return { format: 'markdown', mime: 'text/markdown; charset=utf-8', filename: 'topicbar-materials.md', data: markdownFor(ms) }
    }
    if (format === 'zip') {
      assertInput(typeof createZip === 'function', 'createZip is required')
      const entries = [
        { name: 'manifest.json', data: JSON.stringify({ version: 1, exportedAt, count: ms.length }) },
        { name: 'materials.json', data: JSON.stringify({ version: 1, exportedAt, count: ms.length, materials: ms }, null, 2) },
      ]
      for (const m of ms) {
        entries.push({ name: `materials/${m.id}.md`, data: markdownFor([m]) })
        for (const a of m.assets ?? []) {
          if (!a.path) continue
          const buf = fileStore?.get?.(a.path) ?? null
          if (buf) entries.push({ name: `assets/${a.sha256 || a.path.split('/').pop()}`, data: buf })
        }
      }
      return { format: 'zip', mime: 'application/zip', filename: 'topicbar-materials.zip', data: createZip(entries) }
    }
    throw Object.assign(new Error(`unsupported export format: ${format}`), { code: 'INVALID_INPUT' })
  }

  function collectTopics(input = {}) {
    const ids = Array.isArray(input.ids) ? input.ids : Array.isArray(input.topicIds) ? input.topicIds : null
    const rows = ids ? ids.map((id) => repos.topics.getById(id)).filter(Boolean) : fetchAllTopics(repos.topics)
    const topicIds = rows.map((t) => t.id)
    const evMap = repos.topics.listEvidenceByTopics ? repos.topics.listEvidenceByTopics(topicIds) : null
    const allEv = []
    for (const t of rows) {
      const evs = evMap ? (evMap.get(t.id) ?? []) : repos.topics.listEvidence(t.id)
      allEv.push(...evs)
    }
    const matIds = [...new Set(allEv.map((e) => e.material_id).filter(Boolean))]
    const matById = new Map()
    if (matIds.length) {
      const mats = repos.materials.getByIds ? repos.materials.getByIds(matIds) : matIds.map((id) => repos.materials.getById(id)).filter(Boolean)
      for (const m of mats) matById.set(m.id, m)
    }
    const matTagsById = matIds.length && repos.materials.listTagsByIds
      ? repos.materials.listTagsByIds(matIds)
      : null
    const itemIds = [...new Set([
      ...allEv.map((e) => e.item_id).filter(Boolean),
      ...[...matById.values()].map((m) => m.item_id).filter(Boolean),
    ])]
    const itemById = new Map()
    if (itemIds.length && repos.items) {
      const items = repos.items.getByIds ? repos.items.getByIds(itemIds, { light: true }) : itemIds.map((id) => repos.items.getById(id)).filter(Boolean)
      for (const it of items) itemById.set(it.id, it)
    }
    return rows.map((t) => {
      const evs = evMap ? (evMap.get(t.id) ?? []) : repos.topics.listEvidence(t.id)
      return {
        ...t,
        score: safeJson(t.score_json),
        keywords: parseKeywordsJson(t.keywords_json),
        evidence: evs.map((e) => {
          const material = e.material_id ? (matById.get(e.material_id) ?? null) : null
          const item = e.item_id ? (itemById.get(e.item_id) ?? null) : (material?.item_id ? (itemById.get(material.item_id) ?? null) : null)
          const matTags = material
            ? (matTagsById ? (matTagsById.get(material.id) ?? []) : (repos.materials.listTags?.(material.id) ?? []))
            : []
          const tags = collectEvidenceTags({ item, material, materialTags: matTags })
          return buildEvidenceView(e, item, material, tags)
        }),
      }
    })
  }

  function exportTopics(input = {}) {
    assertInput(repos?.topics, 'repos.topics is required')
    const format = String(input.format ?? 'json').toLowerCase()
    const ts = collectTopics(input)
    const exportedAt = new Date().toISOString()
    if (format === 'json' || format === 'jsonl') {
      return { format: 'json', mime: 'application/json', filename: 'topicbar-topics.json', data: JSON.stringify({ version: 1, exportedAt, count: ts.length, topics: ts }, null, 2) }
    }
    if (format === 'md' || format === 'markdown') {
      return { format: 'markdown', mime: 'text/markdown; charset=utf-8', filename: 'topicbar-topics.md', data: topicMarkdown(ts) }
    }
    if (format === 'zip') {
      assertInput(typeof createZip === 'function', 'createZip is required')
      const entries = [
        { name: 'manifest.json', data: JSON.stringify({ version: 1, exportedAt, count: ts.length }) },
        { name: 'topics.json', data: JSON.stringify({ version: 1, exportedAt, count: ts.length, topics: ts }, null, 2) },
      ]
      for (const t of ts) entries.push({ name: `topics/${t.id}.md`, data: topicMarkdown([t]) })
      return { format: 'zip', mime: 'application/zip', filename: 'topicbar-topics.zip', data: createZip(entries) }
    }
    throw Object.assign(new Error(`unsupported export format: ${format}`), { code: 'INVALID_INPUT' })
  }

  return { exportMaterials, export: exportMaterials, exportTopics }
}
