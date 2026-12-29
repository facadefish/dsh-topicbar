// LibraryService：M2 的「一键收藏为链接卡」+ M4 的素材库（文本/文件、标签、备注、批量、删除保护）。
import { TopicBarError, assertInput } from '../domain/errors.js'
import { pickPrimary } from '../domain/dedupe.js'

const MAX_NOTE = 2000

function normalizeTags(tags) {
  if (tags === null || tags === undefined) return null
  assertInput(Array.isArray(tags), 'tags must be an array')
  const out = [...new Set(tags.map((x) => String(x).trim()).filter(Boolean))].slice(0, 20)
  assertInput(out.every((x) => x.length <= 30), 'tag names must be <= 30 characters')
  return out
}

export function createLibraryService({ repos, fileStore = null, textExtractor = null } = {}) {
  assertInput(repos && repos.materials, 'repos.materials is required')

  function detail(row) {
    if (!row) return null
    const item = row.item_id ? repos.items?.getById?.(row.item_id) : null
    const group = item ? (repos.items?.listDedupeGroup?.(item) ?? []) : []
    const groupMaterials = group.length && repos.materials?.findByItemIds
      ? repos.materials.findByItemIds(group.map((x) => x.id))
      : []
    const mergedMaterials = groupMaterials
      .filter((m) => m.id !== row.id)
      .map((m) => ({ id: m.id, item_id: m.item_id, title: m.title, note: m.note ?? '', created_at: m.created_at }))
    return {
      ...row,
      tags: repos.materials.listTags(row.id).map((x) => x.name),
      assets: repos.materials.listAssets(row.id).map((a) => ({ ...a })),
      mergedMaterials,
      duplicateCount: Math.max(Math.max(0, group.length - 1), mergedMaterials.length),
    }
  }

  function get(id) {
    assertInput(typeof id === 'string' && id.trim(), 'material id is required')
    const row = repos.materials.getById(id)
    if (!row) throw new TopicBarError('NOT_FOUND', 'material not found', { materialId: id })
    return detail(row)
  }

  function list(input = {}) {
    const limit = Math.min(200, Math.max(1, Number(input.limit) || 20))
    const offset = Math.max(0, Number(input.offset) || 0)
    const filter = {
      type: input.type ?? null,
      q: input.q ?? input.query ?? null,
      tag: input.tag ?? null,
      platform: input.platform ?? null,
      from: input.from ?? input.dateFrom ?? null,
      to: input.to ?? input.dateTo ?? null,
    }
    const rows = repos.materials.listAll
      ? repos.materials.listAll({ ...filter, sort: input.sort ?? null })
      : repos.materials.list({ ...filter, sort: input.sort ?? null, limit: 5000, offset: 0 })
    const groups = new Map()
    for (const row of rows) {
      if (!row.item_id) { groups.set(`material:${row.id}`, [row]); continue }
      const item = repos.items?.getById?.(row.item_id)
      const key = item ? `content:${item.dedupe_group || item.content_hash || item.id}` : `item:${row.item_id}`
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(row)
    }
    const orderById = new Map(rows.map((row, index) => [row.id, index]))
    const grouped = []
    for (const groupRows of groups.values()) {
      const items = groupRows.map((row) => repos.items?.getById?.(row.item_id)).filter(Boolean)
      const primaryItem = pickPrimary(items)
      const primaryMaterial = groupRows.find((row) => row.item_id === primaryItem?.id) ?? groupRows[0]
      grouped.push({ primary: primaryMaterial, order: orderById.get(primaryMaterial.id) })
    }
    grouped.sort((a, b) => a.order - b.order)
    const page = grouped.slice(offset, offset + limit).map((x) => detail(x.primary))
    return { items: page, total: grouped.length }
  }

  function createText(input = {}) {
    const text = input.text ?? input.textContent ?? input.content
    assertInput(typeof text === 'string' && text.trim(), 'text is required')
    const title = String(input.title ?? text.trim().slice(0, 60) ?? '文本素材').trim()
    assertInput(title.length > 0 && title.length <= 200, 'title must be 1..200 characters')
    const tags = normalizeTags(input.tags)
    const id = repos.materials.create({ type: 'text', title, textContent: text.trim(), note: input.note ? String(input.note).slice(0, MAX_NOTE) : null, sourceUrl: input.sourceUrl ?? null })
    if (tags !== null) repos.materials.setTags(id, tags)
    return get(id)
  }

  function uploadFile(input = {}) {
    assertInput(fileStore, 'file store is not configured')
    const data = input.data ?? input.buffer
    assertInput(data !== undefined && data !== null, 'file data is required')
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data)
    const name = String(input.name ?? input.filename ?? 'file').replace(/[\\/]/g, '_')
    assertInput(buf.length > 0, 'file is empty')
    let stored
    try { stored = fileStore.put(buf) } catch (e) { throw new TopicBarError(e?.code === 'PAYLOAD_TOO_LARGE' ? 'PAYLOAD_TOO_LARGE' : 'INVALID_INPUT', e?.message ?? 'file store error') }
    const text = textExtractor ? textExtractor(buf, name, input.mime ?? '') : ''
    const title = String(input.title ?? name).slice(0, 200)
    const id = repos.materials.create({
      type: 'file', title, textContent: text || null,
      note: input.note ? String(input.note).slice(0, MAX_NOTE) : null,
    })
    repos.materials.addAsset(id, { path: stored.path, sha256: stored.sha256, bytes: stored.bytes, mime: input.mime ?? null, kind: 'content' })
    const tags = normalizeTags(input.tags); if (tags !== null) repos.materials.setTags(id, tags)
    return { ...get(id), stored: { sha256: stored.sha256, bytes: stored.bytes, path: stored.path, deduped: stored.deduped } }
  }

  function attachFile(materialId, input = {}) {
    assertInput(fileStore, 'file store is not configured')
    get(materialId)
    const data = input.data ?? input.buffer
    assertInput(data !== undefined && data !== null, 'file data is required')
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data)
    const name = String(input.name ?? 'file').replace(/[\\/]/g, '_')
    const stored = fileStore.put(buf)
    repos.materials.addAsset(materialId, { path: stored.path, sha256: stored.sha256, bytes: stored.bytes, mime: input.mime ?? null, kind: input.kind ?? 'attachment' })
    const text = textExtractor ? textExtractor(buf, name, input.mime ?? '') : ''
    if (text) { const cur = repos.materials.getById(materialId); repos.materials.update(materialId, { text_content: cur.text_content ? `${cur.text_content}\n\n${text}` : text }) }
    return get(materialId)
  }

  function update(id, patch = {}) {
    get(id)
    const allowed = {}
    for (const k of ['title', 'note', 'text_content', 'textContent', 'source_url', 'sourceUrl', 'type']) if (patch[k] !== undefined) allowed[k] = patch[k]
    if (patch.tags !== undefined) { const t = normalizeTags(patch.tags); if (t !== null) repos.materials.setTags(id, t) }
    if (Object.keys(allowed).length) repos.materials.update(id, allowed)
    return get(id)
  }

  function remove(id, { cascade = false } = {}) {
    get(id)
    const assets = [...new Set(repos.materials.listAssets(id).map((a) => a.path))]
    const refsByPath = new Map(assets.map((p) => [p, Number(repos.materials.countAssetRefs(p))]))
    const evidenceRefs = Number(repos.topics?.countEvidenceByMaterial?.(id) ?? 0)
    if (evidenceRefs > 0) {
      throw new TopicBarError('CONFLICT', 'material is referenced by topic evidence', { materialId: id, evidenceCount: evidenceRefs })
    }
    try {
      repos.materials.remove(id)
    } catch (error) {
      if (String(error?.code ?? '').includes('SQLITE_CONSTRAINT') || /FOREIGN KEY/i.test(String(error?.message ?? ''))) {
        throw new TopicBarError('CONFLICT', 'material is referenced by topic evidence', { materialId: id })
      }
      throw error
    }
    const removedFiles = []
    const keptFiles = []
    const protectedFiles = []
    for (const p of assets) {
      try {
        const refs = refsByPath.get(p) ?? 0
        if (refs > 1) { protectedFiles.push(p); keptFiles.push(p); continue }
        if (cascade === true) { fileStore?.remove(p); removedFiles.push(p) } else keptFiles.push(p)
      } catch { keptFiles.push(p) }
    }
    return {
      deleted: true,
      id,
      removedFiles,
      keptFiles,
      protectedFiles,
    }
  }

  function bulk(input = {}) {
    const ids = Array.isArray(input.ids) ? input.ids : []
    assertInput(ids.length > 0 && ids.length <= 500, 'ids must be a non-empty array (<=500)')
    const action = String(input.action ?? '')
    let affected = 0
    const skipped = []
    if (action === 'delete') {
      for (const id of ids) {
        try { remove(id, { cascade: input.cascade === true }); affected++ }
        catch (error) { skipped.push({ id, code: error?.code ?? 'ERROR', message: String(error?.message ?? error) }) }
      }
      return { affected, skipped }
    }
    if (action === 'tag' || action === 'addTags' || action === 'add_tags') {
      const add = normalizeTags(input.tags) ?? []
      for (const id of ids) { const cur = repos.materials.listTags(id).map((x) => x.name); repos.materials.setTags(id, [...new Set([...cur, ...add])]); affected++ }
      return { affected }
    }
    if (action === 'removeTags' || action === 'remove_tags') {
      const rm = new Set(normalizeTags(input.tags) ?? [])
      for (const id of ids) { const cur = repos.materials.listTags(id).map((x) => x.name).filter((x) => !rm.has(x)); repos.materials.setTags(id, cur); affected++ }
      return { affected }
    }
    if (action === 'setType' || action === 'set_type') {
      assertInput(typeof input.type === 'string' && input.type, 'type is required')
      for (const id of ids) { repos.materials.update(id, { type: input.type }); affected++ }
      return { affected }
    }
    throw new TopicBarError('INVALID_INPUT', `unknown bulk action: ${action}`)
  }

  return {
    favoriteItem({ itemId, note = null, tags = null } = {}) {
      assertInput(typeof itemId === 'string' && itemId.trim(), 'itemId is required')
      assertInput(note === null || typeof note === 'string', 'note must be a string')
      const tagNames = normalizeTags(tags)
      const item = repos.items.getById(itemId)
      if (!item) throw new TopicBarError('NOT_FOUND', 'content item not found', { itemId })
      const primary = repos.items.primaryFor?.(item) ?? item
      const group = repos.items.listDedupeGroup?.(item) ?? [item]
      const existingMaterials = repos.materials.findByItemIds?.(group.map((x) => x.id)) ?? []
      const existing = existingMaterials.find((m) => m.item_id === primary.id)
        ?? existingMaterials[0]
        ?? repos.materials.findByItemId(primary.id)
      if (existing) {
        // 同一去重组内已有素材时，收藏结果必须归到最早主条目，而不是继续挂在重复来源上。
        if (existing.item_id !== primary.id) {
          assertInput(repos.materials.moveToItem, 'materials.moveToItem is required')
          repos.materials.moveToItem(existing.id, primary.id)
        }
        if (note !== null) repos.materials.update(existing.id, { note: note ? note.slice(0, MAX_NOTE) : null })
        if (tagNames !== null) repos.materials.setTags(existing.id, tagNames)
        return { materialId: existing.id, created: false, itemId: primary.id, tags: repos.materials.listTags(existing.id).map((x) => x.name) }
      }
      const materialId = repos.materials.create({
        itemId: primary.id, type: 'link', title: primary.title, sourceUrl: primary.canonical_url || primary.url, note: note ? note.slice(0, MAX_NOTE) : null,
      })
      if (tagNames !== null) repos.materials.setTags(materialId, tagNames)
      return { materialId, created: true, itemId: primary.id, tags: repos.materials.listTags(materialId).map((x) => x.name) }
    },
    get, list, createText, uploadFile, attachFile, update, remove, bulk,
    listTags() { return repos.materials.listAllTags() },
    stats() { return repos.materials.stats() },
  }
}
