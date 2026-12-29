// 素材/选题导出：markdown / json / zip（zip 用自实现 zip.js，内容含清单与附件）。
import { assertInput } from '../domain/errors.js'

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

function topicMarkdown(ts) {
  const lines = ['# TopicBar 选题导出', '', `导出时间：${new Date().toISOString()}`, '', `共 ${ts.length} 条`, '']
  for (const t of ts) {
    lines.push(`## ${t.title}`, '', `- id: ${t.id}`, `- status: ${t.status}`, `- platform: ${t.platform ?? '—'}`, '')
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

export function createExportService({ repos, fileStore = null, createZip = null } = {}) {
  assertInput(repos?.materials, 'repos.materials is required')

  function collect(input = {}) {
    const ids = Array.isArray(input.ids) ? input.ids : Array.isArray(input.materialIds) ? input.materialIds : null
    if (ids) {
      return ids.map((id) => {
        const row = repos.materials.getById(id)
        if (!row) return { missing: id }
        return { ...row, tags: repos.materials.listTags(id).map((t) => t.name), assets: repos.materials.listAssets(id) }
      })
    }
    const rows = repos.materials.list({ limit: 100000, offset: 0, ...(input.filter ?? {}) })
    return rows.map((row) => ({ ...row, tags: repos.materials.listTags(row.id).map((t) => t.name), assets: repos.materials.listAssets(row.id) }))
  }

  function exportMaterials(input = {}) {
    const format = String(input.format ?? 'json').toLowerCase()
    const ms = collect(input)
    const exportedAt = new Date().toISOString()
    if (format === 'json' || format === 'jsonl') {
      const data = JSON.stringify({ version: 1, exportedAt, materials: ms }, null, 2)
      return { format: 'json', mime: 'application/json', filename: 'topicbar-materials.json', data }
    }
    if (format === 'md' || format === 'markdown') {
      return { format: 'markdown', mime: 'text/markdown; charset=utf-8', filename: 'topicbar-materials.md', data: markdownFor(ms) }
    }
    if (format === 'zip') {
      assertInput(typeof createZip === 'function', 'createZip is required')
      const entries = [
        { name: 'manifest.json', data: JSON.stringify({ version: 1, exportedAt, count: ms.length }) },
        { name: 'materials.json', data: JSON.stringify({ version: 1, exportedAt, materials: ms }, null, 2) },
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
    const rows = ids ? ids.map((id) => repos.topics.getById(id)).filter(Boolean) : repos.topics.list({ limit: 100000, offset: 0 })
    return rows.map((t) => ({
      ...t,
      score: safeJson(t.score_json),
      evidence: repos.topics.listEvidence(t.id).map((e) => {
        const material = e.material_id ? repos.materials.getById(e.material_id) : null
        const item = e.item_id ? repos.items.getById(e.item_id) : (material?.item_id ? repos.items.getById(material.item_id) : null)
        return {
          ...e,
          kind: e.item_id ? 'item' : 'material',
          title: item?.title ?? material?.title ?? null,
          url: item?.url ?? material?.source_url ?? null,
          platform: item?.platform ?? null,
        }
      }),
    }))
  }

  function exportTopics(input = {}) {
    assertInput(repos?.topics, 'repos.topics is required')
    const format = String(input.format ?? 'json').toLowerCase()
    const ts = collectTopics(input)
    const exportedAt = new Date().toISOString()
    if (format === 'json' || format === 'jsonl') {
      return { format: 'json', mime: 'application/json', filename: 'topicbar-topics.json', data: JSON.stringify({ version: 1, exportedAt, topics: ts }, null, 2) }
    }
    if (format === 'md' || format === 'markdown') {
      return { format: 'markdown', mime: 'text/markdown; charset=utf-8', filename: 'topicbar-topics.md', data: topicMarkdown(ts) }
    }
    if (format === 'zip') {
      assertInput(typeof createZip === 'function', 'createZip is required')
      const entries = [
        { name: 'manifest.json', data: JSON.stringify({ version: 1, exportedAt, count: ts.length }) },
        { name: 'topics.json', data: JSON.stringify({ version: 1, exportedAt, topics: ts }, null, 2) },
      ]
      for (const t of ts) entries.push({ name: `topics/${t.id}.md`, data: topicMarkdown([t]) })
      return { format: 'zip', mime: 'application/zip', filename: 'topicbar-topics.zip', data: createZip(entries) }
    }
    throw Object.assign(new Error(`unsupported export format: ${format}`), { code: 'INVALID_INPUT' })
  }

  return { exportMaterials, export: exportMaterials, exportTopics }
}
