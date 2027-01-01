// LibraryService：M2 的「一键收藏为链接卡」+ M4 的素材库（文本/文件、标签、备注、批量、删除保护）。
import { sha256Hex } from '../domain/hash.js'
import { TopicBarError, assertInput } from '../domain/errors.js'
import { MATERIAL_TYPES } from '../domain/value-objects.js'
import { pickPrimary } from '../domain/dedupe.js'
import { validateLibraryMeta } from '../domain/profile.js'
import {
  MAX_BATCH_FILES,
  MAX_BATCH_FILE_BYTES,
  MAX_BATCH_TOTAL_BYTES,
  hasLoneSurrogate,
  isAllowedImportExtension,
  isBinaryLike,
  normalizeMarkdownText,
  normalizeTextForHash,
  parseLimitedFrontmatter,
  extractMarkdownTitle,
  resolveImportDate,
  resolveImportPlatform,
  sanitizeDisplayFilename,
} from '../domain/markdown-import.js'

const MAX_NOTE = 2000
const MAX_TITLE = 200

export function validateMaterialNote(note) {
  if (note === null || note === undefined) return null
  assertInput(typeof note === 'string', 'note must be a string')
  return note ? note.slice(0, MAX_NOTE) : null
}

export function validateMaterialTags(tags) {
  if (tags === null || tags === undefined) return null
  assertInput(Array.isArray(tags), 'tags must be an array')
  const out = [...new Set(tags.map((x) => String(x).trim()).filter(Boolean))].slice(0, 20)
  assertInput(out.every((x) => x.length <= 30), 'tag names must be <= 30 characters')
  return out
}

function normalizeTags(tags) { return validateMaterialTags(tags) }

function validateTitle(title) {
  const s = String(title ?? '').trim()
  assertInput(s.length > 0 && s.length <= MAX_TITLE, `title must be 1..${MAX_TITLE} characters`)
  return s
}

function validateNote(note) { return validateMaterialNote(note) }

function validateType(type) {
  assertInput(typeof type === 'string' && MATERIAL_TYPES.includes(type), `invalid material type: ${type}`)
  return type
}

const LIBRARY_META_KEYS = ['origin', 'platform', 'publishedAt', 'published_at']

function hasMetaFields(input) {
  return LIBRARY_META_KEYS.some((k) => input?.[k] !== undefined)
}

function assertRawOriginValid(input) {
  if (input && Object.hasOwn(input, 'origin') && (input.origin === null || input.origin === '')) {
    throw new TopicBarError('INVALID_INPUT', "origin must be 'general' or 'own_article'")
  }
}

/**
 * 从输入抽取并校验素材元信息（origin/platform/publishedAt）。
 * 返回只包含「输入里实际出现」的字段，避免 update 时把未传字段重置为默认值。
 */
function pickLibraryMeta(input, { defaults = false } = {}) {
  assertRawOriginValid(input)
  const picked = {}
  for (const k of LIBRARY_META_KEYS) {
    if (input?.[k] !== undefined) picked[k] = input[k]
  }
  if (!Object.keys(picked).length) {
    if (!defaults) return {}
    return { origin: 'general', platform: null, publishedAt: null }
  }
  const meta = validateLibraryMeta(picked)
  const out = {}
  if (picked.origin !== undefined) out.origin = meta.origin
  if (picked.platform !== undefined) out.platform = meta.platform
  if (picked.publishedAt !== undefined || picked.published_at !== undefined) out.publishedAt = meta.publishedAt
  return out
}

function groupKeyOf(item, fallbackId) {
  return item ? `content:${item.dedupe_group || item.content_hash || item.id}` : `item:${fallbackId}`
}

export function createLibraryService({ repos, fileStore = null, textExtractor = null, onCreatorSignal = null } = {}) {
  assertInput(repos && repos.materials, 'repos.materials is required')

  function tx(fn) {
    return typeof repos.transaction === 'function' ? repos.transaction(fn) : fn()
  }

  function safeRemoveUnreferencedFile(path, deduped) {
    if (!path || deduped || !fileStore?.remove) return
    try {
      const refs = Number(repos.materials.countAssetRefs?.(path) ?? 0)
      if (refs === 0) fileStore.remove(path)
    } catch { /* 补偿清理失败不影响原始错误抛出 */ }
  }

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
      origin: input.origin === undefined || input.origin === null || input.origin === ''
        ? null
        : validateLibraryMeta({ origin: input.origin }).origin,
      from: input.from ?? input.dateFrom ?? null,
      to: input.to ?? input.dateTo ?? null,
    }
    const rows = repos.materials.listAllLight
      ? repos.materials.listAllLight({ ...filter, sort: input.sort ?? null })
      : (repos.materials.listAll
        ? repos.materials.listAll({ ...filter, sort: input.sort ?? null })
        : repos.materials.list({ ...filter, sort: input.sort ?? null, limit: 5000, offset: 0 }))

    // 批量加载全部关联内容条目的轻量字段，彻底消除 2×N 次 point query。
    const referencedItemIds = [...new Set(rows.map((r) => r.item_id).filter(Boolean))]
    const itemById = new Map()
    if (referencedItemIds.length && repos.items) {
      const items = repos.items.getByIds
        ? repos.items.getByIds(referencedItemIds, { light: true })
        : referencedItemIds.map((id) => repos.items.getById?.(id)).filter(Boolean)
      for (const it of items) itemById.set(it.id, it)
    }

    const groups = new Map()
    for (const row of rows) {
      if (!row.item_id) { groups.set(`material:${row.id}`, [row]); continue }
      const item = itemById.get(row.item_id) ?? null
      const key = groupKeyOf(item, row.item_id)
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(row)
    }
    const orderById = new Map(rows.map((row, index) => [row.id, index]))
    const grouped = []
    for (const groupRows of groups.values()) {
      const items = groupRows.map((row) => itemById.get(row.item_id)).filter(Boolean)
      const primaryItem = pickPrimary(items)
      const primaryMaterial = groupRows.find((row) => row.item_id === primaryItem?.id) ?? groupRows[0]
      grouped.push({ primary: primaryMaterial, order: orderById.get(primaryMaterial.id) })
    }
    grouped.sort((a, b) => a.order - b.order)
    const slice = grouped.slice(offset, offset + limit).map((x) => x.primary)

    // 仅对当页（默认 20 条）批量补齐 tags / assets / 去重组计数。
    const pageIds = slice.map((r) => r.id)
    const tagsMap = repos.materials.listTagsByIds ? repos.materials.listTagsByIds(pageIds) : null
    const assetsMap = repos.materials.listAssetsByIds ? repos.materials.listAssetsByIds(pageIds) : null
    const pageGroupKeys = [...new Set(slice
      .map((r) => (r.item_id ? (itemById.get(r.item_id)?.dedupe_group || itemById.get(r.item_id)?.content_hash) : null))
      .filter(Boolean))]
    const hasGroupLookup = !pageGroupKeys.length || typeof repos.items?.listDedupeGroupLight === 'function'
    const groupItemsAll = pageGroupKeys.length && repos.items?.listDedupeGroupLight
      ? repos.items.listDedupeGroupLight(pageGroupKeys)
      : (hasGroupLookup ? [] : null)
    const groupItemsByKey = new Map()
    if (groupItemsAll) {
      for (const it of groupItemsAll) {
        const k = it.dedupe_group || it.content_hash
        if (!k) continue
        if (!groupItemsByKey.has(k)) groupItemsByKey.set(k, [])
        groupItemsByKey.get(k).push(it)
      }
    }
    const groupItemIds = groupItemsAll ? [...new Set(groupItemsAll.map((it) => it.id))] : []
    const groupMatsAll = groupItemIds.length && repos.materials.findByItemIds
      ? repos.materials.findByItemIds(groupItemIds)
      : null
    const matsByItemId = new Map()
    if (groupMatsAll) {
      for (const m of groupMatsAll) {
        if (!matsByItemId.has(m.item_id)) matsByItemId.set(m.item_id, [])
        matsByItemId.get(m.item_id).push(m)
      }
    }

    const page = slice.map((row) => {
      if (!groupItemsAll) return detail(row)
      const item = row.item_id ? (itemById.get(row.item_id) ?? null) : null
      const k = item ? (item.dedupe_group || item.content_hash) : null
      const group = k ? (groupItemsByKey.get(k) ?? (item ? [item] : [])) : (item ? [item] : [])
      const mergedMaterials = []
      const seenMat = new Set()
      for (const gi of group) {
        for (const m of matsByItemId.get(gi.id) ?? []) {
          if (m.id === row.id || seenMat.has(m.id)) continue
          seenMat.add(m.id)
          mergedMaterials.push({ id: m.id, item_id: m.item_id, title: m.title, note: m.note ?? '', created_at: m.created_at })
        }
      }
      return {
        ...row,
        tags: (tagsMap ? (tagsMap.get(row.id) ?? []) : repos.materials.listTags(row.id)).map((x) => x.name),
        assets: (assetsMap ? (assetsMap.get(row.id) ?? []) : repos.materials.listAssets(row.id)).map((a) => ({ ...a })),
        mergedMaterials,
        duplicateCount: Math.max(Math.max(0, group.length - 1), mergedMaterials.length),
      }
    })
    return { items: page, total: grouped.length }
  }

  function createText(input = {}) {
    const text = input.text ?? input.textContent ?? input.content
    assertInput(typeof text === 'string' && text.trim(), 'text is required')
    const title = validateTitle(input.title ?? text.trim().slice(0, 60) ?? '文本素材')
    const note = validateNote(input.note)
    const tags = normalizeTags(input.tags)
    const meta = pickLibraryMeta(input, { defaults: true })
    const id = tx(() => {
      const materialId = repos.materials.create({
        type: 'text', title, textContent: text.trim(), note, sourceUrl: input.sourceUrl ?? null,
        origin: meta.origin ?? 'general', platform: meta.platform ?? null, publishedAt: meta.publishedAt ?? null,
      })
      if (tags !== null) repos.materials.setTags(materialId, tags)
      return materialId
    })
    return get(id)
  }

  function putFile(buf) {
    try {
      return fileStore.put(buf)
    } catch (e) {
      throw new TopicBarError(e?.code === 'PAYLOAD_TOO_LARGE' ? 'PAYLOAD_TOO_LARGE' : 'INVALID_INPUT', e?.message ?? 'file store error')
    }
  }

  function uploadFile(input = {}) {
    assertInput(fileStore, 'file store is not configured')
    const data = input.data ?? input.buffer
    assertInput(data !== undefined && data !== null, 'file data is required')
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data)
    const name = String(input.name ?? input.filename ?? 'file').replace(/[\\/]/g, '_')
    assertInput(buf.length > 0, 'file is empty')
    const title = validateTitle(input.title ?? name)
    const note = validateNote(input.note)
    const tags = normalizeTags(input.tags)
    const meta = pickLibraryMeta(input, { defaults: true })
    const text = textExtractor ? textExtractor(buf, name, input.mime ?? '') : ''
    const stored = putFile(buf)
    let id
    try {
      id = tx(() => {
        const materialId = repos.materials.create({
          type: 'file', title, textContent: text || null, note,
          origin: meta.origin ?? 'general', platform: meta.platform ?? null, publishedAt: meta.publishedAt ?? null,
        })
        repos.materials.addAsset(materialId, { path: stored.path, sha256: stored.sha256, bytes: stored.bytes, mime: input.mime ?? null, kind: 'content' })
        if (tags !== null) repos.materials.setTags(materialId, tags)
        return materialId
      })
    } catch (error) {
      safeRemoveUnreferencedFile(stored.path, stored.deduped)
      throw error
    }
    return { ...get(id), stored: { sha256: stored.sha256, bytes: stored.bytes, path: stored.path, deduped: stored.deduped } }
  }

  function attachFile(materialId, input = {}) {
    assertInput(fileStore, 'file store is not configured')
    get(materialId)
    const data = input.data ?? input.buffer
    assertInput(data !== undefined && data !== null, 'file data is required')
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data)
    assertInput(buf.length > 0, 'file is empty')
    const name = String(input.name ?? 'file').replace(/[\\/]/g, '_')
    const text = textExtractor ? textExtractor(buf, name, input.mime ?? '') : ''
    const stored = putFile(buf)
    try {
      tx(() => {
        repos.materials.addAsset(materialId, { path: stored.path, sha256: stored.sha256, bytes: stored.bytes, mime: input.mime ?? null, kind: input.kind ?? 'attachment' })
        if (text) {
          const cur = repos.materials.getById(materialId)
          repos.materials.update(materialId, { text_content: cur.text_content ? `${cur.text_content}\n\n${text}` : text })
        }
      })
    } catch (error) {
      safeRemoveUnreferencedFile(stored.path, stored.deduped)
      throw error
    }
    return get(materialId)
  }

  function update(id, patch = {}) {
    get(id)
    const allowed = {}
    if (patch.title !== undefined) allowed.title = validateTitle(patch.title)
    if (patch.note !== undefined) allowed.note = validateNote(patch.note)
    if (patch.type !== undefined) allowed.type = validateType(patch.type)
    for (const k of ['text_content', 'textContent', 'source_url', 'sourceUrl']) {
      if (patch[k] !== undefined) allowed[k] = patch[k]
    }
    const meta = pickLibraryMeta(patch)
    if (meta.origin !== undefined) allowed.origin = meta.origin
    if (meta.platform !== undefined) allowed.platform = meta.platform
    if (meta.publishedAt !== undefined) allowed.published_at = meta.publishedAt
    const tags = patch.tags !== undefined ? normalizeTags(patch.tags) : null
    tx(() => {
      if (tags !== null) repos.materials.setTags(id, tags)
      if (Object.keys(allowed).length) repos.materials.update(id, allowed)
    })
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
    // 级联删文件在数据库删除提交后执行，避免事务回滚时文件已丢失。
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
      tx(() => {
        for (const id of ids) {
          if (!repos.materials.getById(id)) { skipped.push({ id, code: 'NOT_FOUND', message: 'material not found' }); continue }
          const cur = repos.materials.listTags(id).map((x) => x.name)
          repos.materials.setTags(id, [...new Set([...cur, ...add])])
          affected++
        }
      })
      return { affected, skipped }
    }
    if (action === 'removeTags' || action === 'remove_tags') {
      const rm = new Set(normalizeTags(input.tags) ?? [])
      tx(() => {
        for (const id of ids) {
          if (!repos.materials.getById(id)) { skipped.push({ id, code: 'NOT_FOUND', message: 'material not found' }); continue }
          const cur = repos.materials.listTags(id).map((x) => x.name).filter((x) => !rm.has(x))
          repos.materials.setTags(id, cur)
          affected++
        }
      })
      return { affected, skipped }
    }
    if (action === 'setType' || action === 'set_type') {
      const type = validateType(input.type)
      tx(() => {
        for (const id of ids) {
          if (!repos.materials.getById(id)) { skipped.push({ id, code: 'NOT_FOUND', message: 'material not found' }); continue }
          repos.materials.update(id, { type })
          affected++
        }
      })
      return { affected, skipped }
    }
    if (action === 'set_origin' || action === 'setOrigin') {
      const rawOrigin = input.origin ?? input.value
      assertInput(rawOrigin !== undefined && rawOrigin !== null, 'origin is required for set_origin')
      const origin = validateLibraryMeta({ origin: rawOrigin }).origin
      tx(() => {
        for (const id of ids) {
          if (!repos.materials.getById(id)) { skipped.push({ id, code: 'NOT_FOUND', message: 'material not found' }); continue }
          repos.materials.update(id, { origin })
          affected++
        }
      })
      return { affected, skipped }
    }
    throw new TopicBarError('INVALID_INPUT', `unknown bulk action: ${action}`)
  }

  function sha256OfText(raw) {
    const norm = normalizeTextForHash(raw)
    if (!norm) return null
    return sha256Hex(norm)
  }

  function materialBodyForHash(row, itemsById) {
    if (typeof row.text_content === 'string' && row.text_content.trim()) return row.text_content
    if (row.item_id) {
      const ci = itemsById.get(row.item_id) ?? repos.items?.getById?.(row.item_id) ?? null
      if (ci && !ci.deleted_at) {
        if (typeof ci.body_md === 'string' && ci.body_md.trim()) return ci.body_md
        if (typeof ci.summary === 'string' && ci.summary.trim()) return ci.summary
      }
    }
    return null
  }

  function buildDualHashMap() {
    const map = new Map()
    const allRows = typeof repos.materials.listAll === 'function'
      ? repos.materials.listAll({})
      : (repos.materials.list?.({ limit: 50000, offset: 0 }) ?? [])
    const itemIds = [...new Set(allRows.map((r) => r.item_id).filter(Boolean))]
    const itemsById = new Map()
    if (itemIds.length && typeof repos.items?.getByIds === 'function') {
      for (const ci of repos.items.getByIds(itemIds, { light: false })) itemsById.set(ci.id, ci)
    }
    for (const row of allRows) {
      const body = materialBodyForHash(row, itemsById)
      const h = sha256OfText(body)
      if (!h) continue
      const existing = map.get(h)
      // 同哈希双重命中时 own_article 优先
      if (!existing || (existing.origin !== 'own_article' && row.origin === 'own_article')) {
        map.set(h, { origin: row.origin === 'own_article' ? 'own_article' : 'general', id: row.id })
      }
    }
    return map
  }

  function bulkImportMarkdown(input = {}) {
    if (input.origin !== undefined && input.origin !== 'own_article') {
      throw new TopicBarError('INVALID_INPUT', "import-batch origin must be 'own_article'")
    }
    const files = Array.isArray(input.files) ? input.files : null
    assertInput(files && files.length >= 1 && files.length <= MAX_BATCH_FILES, `files must be an array of 1..${MAX_BATCH_FILES} entries`)
    const defaultPlatformCheck = resolveImportPlatform({}, input.defaultPlatform ?? null)
    assertInput(defaultPlatformCheck.ok, `invalid defaultPlatform: ${defaultPlatformCheck.reason ?? ''}`)
    const defaultTags = normalizeTags(input.defaultTags ?? []) ?? []

    // 批级总字节前置校验（超限整批拒绝，零写入）
    let totalBytes = 0
    for (let i = 0; i < files.length; i++) {
      const f = files[i]
      assertInput(f && typeof f === 'object' && typeof f.content === 'string', `file[${i}] content must be a string`)
      const fileBytes = Buffer.byteLength(f.content, 'utf8')
      if (fileBytes > MAX_BATCH_FILE_BYTES) {
        throw new TopicBarError('PAYLOAD_TOO_LARGE', `file[${i}] exceeds 1MB UTF-8 limit`)
      }
      totalBytes += fileBytes
      if (totalBytes > MAX_BATCH_TOTAL_BYTES) {
        throw new TopicBarError('PAYLOAD_TOO_LARGE', 'batch decoded UTF-8 content exceeds 10MB limit')
      }
    }

    // 在外层写锁事务（BEGIN IMMEDIATE）内建立双源权威哈希集，逐件使用嵌套 SAVEPOINT 隔离失败；
    // 仅在单件 SAVEPOINT 释放成功后更新批内哈希集，避免竞态写入与脏状态污染。
    let created = 0
    let skippedDuplicate = 0
    let skippedConflictGeneral = 0
    const conflicts = []
    const dateHints = []
    const failed = []

    tx(() => {
      const hashMap = buildDualHashMap()
      for (let i = 0; i < files.length; i++) {
        const f = files[i]
        const index = Number.isInteger(f.index) && f.index >= 0 ? f.index : i
        const rawName = String(f.name ?? f.filename ?? '')
        if (hasLoneSurrogate(rawName)) {
          failed.push({ index, reason: 'invalid_utf8_surrogate' })
          continue
        }
        const safeName = sanitizeDisplayFilename(rawName)
        if (!isAllowedImportExtension(safeName)) {
          failed.push({ index, reason: 'unsupported_extension' })
          continue
        }
        if (hasLoneSurrogate(f.content)) {
          failed.push({ index, reason: 'invalid_utf8_surrogate' })
          continue
        }
        const normRaw = normalizeMarkdownText(f.content)
        if (!normRaw.trim()) {
          failed.push({ index, reason: 'empty_content' })
          continue
        }
        if (isBinaryLike(normRaw)) {
          failed.push({ index, reason: 'binary_content' })
          continue
        }
        const fmRes = parseLimitedFrontmatter(normRaw)
        if (!fmRes.ok) {
          failed.push({ index, reason: fmRes.reason })
          continue
        }
        const body = fmRes.body.trim()
        if (!body) {
          failed.push({ index, reason: 'empty_body' })
          continue
        }
        const dateRes = resolveImportDate(fmRes.frontmatter, f.lastModified)
        if (!dateRes.ok) {
          failed.push({ index, reason: dateRes.reason })
          continue
        }
        const platRes = resolveImportPlatform(fmRes.frontmatter, defaultPlatformCheck.platform)
        if (!platRes.ok) {
          failed.push({ index, reason: platRes.reason })
          continue
        }
        const hash = sha256OfText(body)
        if (!hash) {
          failed.push({ index, reason: 'empty_body' })
          continue
        }

        const rawTitle = fmRes.frontmatter.title
          ? String(fmRes.frontmatter.title).trim().slice(0, MAX_TITLE)
          : extractMarkdownTitle(body, safeName)
        const mergedTags = [...new Set([...defaultTags, ...(fmRes.frontmatter.tags ?? [])])].slice(0, 20)
        let validTags = []
        try {
          validTags = normalizeTags(mergedTags) ?? []
        } catch {
          failed.push({ index, reason: 'invalid_tags' })
          continue
        }

        let outcome = null
        try {
          outcome = tx(() => {
            const hit = hashMap.get(hash)
            if (hit) {
              if (hit.origin === 'own_article') return { kind: 'dup' }
              return { kind: 'conflict_general', existingMaterialId: hit.id }
            }
            const materialId = repos.materials.create({
              type: 'text',
              title: rawTitle || '未命名历史文章',
              textContent: body,
              note: null,
              sourceUrl: null,
              origin: 'own_article',
              platform: platRes.platform,
              publishedAt: dateRes.publishedAt,
            })
            if (validTags.length) repos.materials.setTags(materialId, validTags)
            return { kind: 'created', materialId }
          })
        } catch {
          failed.push({ index, reason: 'write_failed' })
          continue
        }

        if (outcome.kind === 'dup') {
          skippedDuplicate += 1
        } else if (outcome.kind === 'conflict_general') {
          skippedConflictGeneral += 1
          conflicts.push({ index, existingMaterialId: outcome.existingMaterialId })
        } else if (outcome.kind === 'created') {
          // 仅在内层 SAVEPOINT 释放成功后更新批内哈希集
          hashMap.set(hash, { origin: 'own_article', id: outcome.materialId })
          created += 1
          if (dateRes.dateHint) {
            dateHints.push({ index, ...dateRes.dateHint })
          }
        }
      }
    })

    return {
      created,
      skippedDuplicate,
      skippedConflictGeneral,
      conflicts,
      dateHints,
      failed,
    }
  }

  return {
    favoriteItem(input = {}) {
      const { itemId, note = null, tags = null, signalTerms = null, throwOnSignalError = false } = input
      assertInput(typeof itemId === 'string' && itemId.trim(), 'itemId is required')
      const cleanNote = validateNote(note)
      const tagNames = normalizeTags(tags)
      const meta = pickLibraryMeta(input)
      const item = repos.items.getById(itemId)
      if (!item) throw new TopicBarError('NOT_FOUND', 'content item not found', { itemId })
      const out = tx(() => {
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
          const patch = {}
          if (note !== null) patch.note = cleanNote
          if (meta.origin !== undefined) patch.origin = meta.origin
          if (meta.platform !== undefined) patch.platform = meta.platform
          if (meta.publishedAt !== undefined) patch.published_at = meta.publishedAt
          if (Object.keys(patch).length) repos.materials.update(existing.id, patch)
          if (tagNames !== null) repos.materials.setTags(existing.id, tagNames)
          return { materialId: existing.id, created: false, itemId: primary.id, tags: repos.materials.listTags(existing.id).map((x) => x.name) }
        }
        const materialId = repos.materials.create({
          itemId: primary.id, type: 'link', title: primary.title, sourceUrl: primary.canonical_url || primary.url, note: cleanNote,
          origin: meta.origin ?? 'general',
          ...(meta.platform !== undefined ? { platform: meta.platform } : {}),
          ...(meta.publishedAt !== undefined ? { publishedAt: meta.publishedAt } : {}),
        })
        if (tagNames !== null) repos.materials.setTags(materialId, tagNames)
        return { materialId, created: true, itemId: primary.id, tags: repos.materials.listTags(materialId).map((x) => x.name) }
      })
      if (typeof onCreatorSignal === 'function') {
        try {
          const safeList = (arr) => [...new Set((arr ?? [])
            .filter((x) => typeof x === 'string')
            .map((x) => x.trim())
            .filter((x) => x.length > 0 && x.length <= 64)
            .slice(0, 50))]
          const terms = {}
          if (signalTerms && typeof signalTerms === 'object' && !Array.isArray(signalTerms)) {
            const kws = safeList(signalTerms.keywords)
            if (kws.length) terms.keywords = kws
            const tgs = safeList(signalTerms.tags)
            if (tgs.length) terms.tags = tgs
          }
          const outTags = safeList(out.tags)
          if (outTags.length) terms.tags = outTags
          onCreatorSignal({
            dedupeKey: `save:${out.itemId}`,
            itemId: out.itemId,
            materialId: out.materialId,
            action: 'save',
            terms: Object.keys(terms).length ? terms : null,
          })
        } catch (err) {
          if (throwOnSignalError) throw err
        }
      }
      return out
    },
    get, list, createText, uploadFile, attachFile, update, remove, bulk, bulkImportMarkdown,
    findByExactUrl(rawUrl) {
      if (typeof repos.materials.findByExactUrl !== 'function') return null
      return repos.materials.findByExactUrl(rawUrl)
    },
    listTags() { return repos.materials.listAllTags() },
    stats() {
      const base = repos.materials.stats()
      const countOrigin = (origin) => {
        try {
          if (typeof repos.materials.count === 'function') return Number(repos.materials.count({ origin }) ?? 0)
        } catch { /* ignore */ }
        return 0
      }
      return { ...base, byOrigin: { general: countOrigin('general'), own_article: countOrigin('own_article') } }
    },
  }
}
