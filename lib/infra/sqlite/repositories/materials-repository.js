// materials / material_assets / tags 仓储（M1 基础 CRUD，M4 扩展搜索/筛选/资产引用）。
import { searchMaterials, probeFts } from '../fts.js'
import { escapeLike, quoteFtsMatch, chunkArray } from '../sql-utils.js'
import { appendEvent } from './event-helper.js'

function pick(m, a, b, d = null) { return m[a] !== undefined ? m[a] : (m[b] !== undefined ? m[b] : d) }
const clampInt = (v, f, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, Math.floor(n))) : f }

function materialWhere(db, filter = {}) {
  const where = []
  const params = []
  if (filter.type) { where.push('m.type = ?'); params.push(filter.type) }
  if (filter.tag) {
    where.push('EXISTS (SELECT 1 FROM material_tags mt JOIN tags t ON t.id = mt.tag_id WHERE mt.material_id = m.id AND t.name = ?)')
    params.push(filter.tag)
  }
  if (filter.platform) {
    where.push('EXISTS (SELECT 1 FROM content_items ci WHERE ci.id = m.item_id AND ci.platform = ?)')
    params.push(filter.platform)
  }
  if (filter.origin) { where.push('m.origin = ?'); params.push(String(filter.origin)) }
  if (filter.from) { where.push('m.created_at >= ?'); params.push(String(filter.from)) }
  if (filter.to) { where.push('m.created_at <= ?'); params.push(String(filter.to)) }
  const q = filter.q == null ? '' : String(filter.q).trim()
  if (q) {
    const p = probeFts(db)
    if (p.available && p.trigram && q.length >= 3) {
      where.push(`(
        m.rowid IN (SELECT rowid FROM material_fts WHERE material_fts MATCH ?)
        OR m.item_id IN (
          SELECT ci.id FROM content_fts f JOIN content_items ci ON ci.rowid = f.rowid
          WHERE content_fts MATCH ?
        )
      )`)
      const match = quoteFtsMatch(q)
      params.push(match, match)
    } else {
      const like = `%${escapeLike(q)}%`
      where.push(`(
        m.title LIKE ? ESCAPE '\\' OR m.note LIKE ? ESCAPE '\\' OR m.text_content LIKE ? ESCAPE '\\'
        OR EXISTS (
          SELECT 1 FROM content_items ci
          WHERE ci.id = m.item_id
            AND (ci.title LIKE ? ESCAPE '\\' OR ci.summary LIKE ? ESCAPE '\\' OR ci.body_md LIKE ? ESCAPE '\\')
        )
      )`)
      params.push(like, like, like, like, like, like)
    }
  }
  return { sql: where.length ? where.join(' AND ') : '1=1', params }
}

function orderFor(sort) {
  if (sort === 'oldest') return 'm.created_at ASC, m.id ASC'
  if (sort === 'updated') return 'm.updated_at DESC, m.created_at DESC'
  if (sort === 'title') return 'm.title COLLATE NOCASE ASC, m.created_at DESC'
  return 'm.created_at DESC, m.id DESC'
}

export function createMaterialRepository(db) {
  const repo = {
    create(m) {
      const now = new Date().toISOString()
      const row = {
        id: m.id ?? globalThis.crypto.randomUUID(),
        item_id: pick(m, 'item_id', 'itemId', null), type: m.type ?? 'text', title: m.title ?? '',
        text_content: pick(m, 'text_content', 'textContent', null), note: m.note ?? null,
        source_url: pick(m, 'source_url', 'sourceUrl', null),
        origin: m.origin ?? 'general',
        platform: m.platform ?? null,
        published_at: pick(m, 'published_at', 'publishedAt', null),
        created_at: pick(m, 'created_at', 'createdAt', now), updated_at: pick(m, 'updated_at', 'updatedAt', now),
      }
      db.prepare(`INSERT INTO materials (id, item_id, type, title, text_content, note, source_url, origin, platform, published_at, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(row.id, row.item_id, row.type, row.title, row.text_content,
          row.note, row.source_url, row.origin, row.platform, row.published_at, row.created_at, row.updated_at)
      appendEvent(db, { type: 'material.create', entityType: 'material', entityId: row.id, payload: { type: row.type, title: row.title } })
      return row.id
    },
    getById(id) { return db.prepare('SELECT * FROM materials WHERE id = ?').get(id) ?? null },
    getByIds(ids) {
      const unique = [...new Set((ids ?? []).filter(Boolean))]
      if (!unique.length) return []
      const out = []
      for (const chunk of chunkArray(unique)) {
        out.push(...db.prepare(`SELECT * FROM materials WHERE id IN (${chunk.map(() => '?').join(', ')})`).all(...chunk))
      }
      return out
    },
    findByItemId(itemId) {
      return db.prepare('SELECT * FROM materials WHERE item_id = ? ORDER BY created_at ASC LIMIT 1').get(itemId) ?? null
    },
    findByItemIds(itemIds) {
      const ids = [...new Set((itemIds ?? []).filter(Boolean))]
      if (!ids.length) return []
      const out = []
      for (const chunk of chunkArray(ids)) {
        out.push(...db.prepare(`SELECT * FROM materials WHERE item_id IN (${chunk.map(() => '?').join(', ')})
          ORDER BY created_at ASC, id ASC`).all(...chunk))
      }
      return out
    },
    list(filter = {}) {
      const limit = clampInt(filter.limit, 20, 1, 5000)
      const offset = clampInt(filter.offset, 0, 0, 1000000)
      const { sql, params } = materialWhere(db, filter)
      return db.prepare(`SELECT m.* FROM materials m WHERE ${sql} ORDER BY ${orderFor(filter.sort)} LIMIT ? OFFSET ?`)
        .all(...params, limit, offset)
    },
    // 素材列表先去重分组再分页，需要完整筛选结果，不能沿用单页的 5000 上限。
    listAll(filter = {}) {
      const { sql, params } = materialWhere(db, filter)
      return db.prepare(`SELECT m.* FROM materials m WHERE ${sql} ORDER BY ${orderFor(filter.sort)}`)
        .all(...params)
    },
    listAllLight(filter = {}) {
      const { sql, params } = materialWhere(db, filter)
      return db.prepare(`SELECT m.id, m.item_id, m.type, m.title, m.note, m.source_url, m.origin, m.platform, m.published_at, m.created_at, m.updated_at FROM materials m WHERE ${sql} ORDER BY ${orderFor(filter.sort)}`)
        .all(...params)
    },
    // 未用素材（候选池 material 类）：未被任何选题证据引用且 origin='general'（排除我的历史文章）。
    listUnused({ limit = 20 } = {}) {
      const n = clampInt(limit, 20, 1, 5000)
      return db.prepare(`SELECT m.* FROM materials m
        WHERE m.origin = 'general'
          AND NOT EXISTS (SELECT 1 FROM topic_evidence te WHERE te.material_id = m.id)
        ORDER BY m.created_at DESC, m.id DESC LIMIT ?`).all(n)
    },
    count(filter = {}) {
      const { sql, params } = materialWhere(db, filter)
      return db.prepare(`SELECT COUNT(*) AS n FROM materials m WHERE ${sql}`).get(...params).n
    },
    listIds(filter = {}) {
      const { sql, params } = materialWhere(db, filter)
      return db.prepare(`SELECT m.id FROM materials m WHERE ${sql} ORDER BY ${orderFor(filter.sort)}`).all(...params).map((r) => r.id)
    },
    update(id, patch = {}) {
      const cur = this.getById(id)
      if (!cur) return null
      const next = { ...cur, ...patch, updated_at: new Date().toISOString() }
      const text = pick(next, 'text_content', 'textContent', cur.text_content)
      const source = pick(next, 'source_url', 'sourceUrl', cur.source_url)
      const origin = patch.origin === undefined ? cur.origin : patch.origin
      const platform = patch.platform === undefined ? cur.platform : patch.platform
      const publishedAt = patch.published_at !== undefined ? patch.published_at
        : (patch.publishedAt !== undefined ? patch.publishedAt : cur.published_at)
      db.prepare('UPDATE materials SET title=?, text_content=?, note=?, source_url=?, type=?, origin=?, platform=?, published_at=?, updated_at=? WHERE id=?')
        .run(next.title, text, next.note, source, next.type, origin, platform, publishedAt, next.updated_at, id)
      appendEvent(db, { type: 'material.update', entityType: 'material', entityId: id, payload: { fields: Object.keys(patch) } })
      return this.getById(id)
    },
    moveToItem(id, itemId) {
      const now = new Date().toISOString()
      const changes = db.prepare('UPDATE materials SET item_id = ?, updated_at = ? WHERE id = ?').run(itemId, now, id).changes
      if (changes > 0) appendEvent(db, { type: 'material.move', entityType: 'material', entityId: id, payload: { itemId } })
      return changes
    },
    remove(id) {
      const changes = db.prepare('DELETE FROM materials WHERE id = ?').run(id).changes
      if (changes > 0) appendEvent(db, { type: 'material.remove', entityType: 'material', entityId: id })
      return changes
    },
    addAsset(materialId, asset) {
      db.prepare('INSERT OR REPLACE INTO material_assets (material_id, path, sha256, mime, bytes, kind) VALUES (?, ?, ?, ?, ?, ?)')
        .run(materialId, asset.path, asset.sha256, asset.mime ?? null, asset.bytes ?? null, asset.kind ?? 'attachment')
      appendEvent(db, { type: 'material.asset', entityType: 'material', entityId: materialId, payload: { path: asset.path } })
      return true
    },
    listAssets(materialId) { return db.prepare('SELECT * FROM material_assets WHERE material_id = ? ORDER BY path').all(materialId) },
    listAssetsByIds(materialIds) {
      const ids = [...new Set((materialIds ?? []).filter(Boolean))]
      const map = new Map()
      if (!ids.length) return map
      for (const chunk of chunkArray(ids)) {
        const rows = db.prepare(`SELECT * FROM material_assets WHERE material_id IN (${chunk.map(() => '?').join(', ')}) ORDER BY path`).all(...chunk)
        for (const r of rows) {
          if (!map.has(r.material_id)) map.set(r.material_id, [])
          map.get(r.material_id).push(r)
        }
      }
      return map
    },
    getAsset(materialId, path) { return db.prepare('SELECT * FROM material_assets WHERE material_id = ? AND path = ?').get(materialId, path) ?? null },
    countAssetRefs(path) {
      const a = db.prepare('SELECT COUNT(*) AS n FROM material_assets WHERE path = ?').get(path)?.n ?? 0
      const b = db.prepare('SELECT COUNT(*) AS n FROM content_items WHERE cover_path = ?').get(path)?.n ?? 0
      return Number(a) + Number(b)
    },
    removeAsset(materialId, path) {
      return db.prepare('DELETE FROM material_assets WHERE material_id = ? AND path = ?').run(materialId, path).changes
    },
    search(query, limit = 20) { return searchMaterials(db, query, limit) },
    listTags(materialId) {
      return db.prepare(`SELECT t.id, t.name, t.color FROM tags t JOIN material_tags mt ON mt.tag_id = t.id
        WHERE mt.material_id = ? ORDER BY t.name COLLATE NOCASE`).all(materialId)
    },
    listTagsByIds(materialIds) {
      const ids = [...new Set((materialIds ?? []).filter(Boolean))]
      const map = new Map()
      if (!ids.length) return map
      for (const chunk of chunkArray(ids)) {
        const rows = db.prepare(`SELECT mt.material_id, t.id, t.name, t.color FROM tags t JOIN material_tags mt ON mt.tag_id = t.id
          WHERE mt.material_id IN (${chunk.map(() => '?').join(', ')}) ORDER BY t.name COLLATE NOCASE`).all(...chunk)
        for (const r of rows) {
          if (!map.has(r.material_id)) map.set(r.material_id, [])
          map.get(r.material_id).push({ id: r.id, name: r.name, color: r.color })
        }
      }
      return map
    },
    listAllTags() { return db.prepare('SELECT t.id, t.name, t.color, COUNT(mt.material_id) AS count FROM tags t LEFT JOIN material_tags mt ON mt.tag_id = t.id GROUP BY t.id ORDER BY t.name COLLATE NOCASE').all() },
    setTags(materialId, names = []) {
      db.prepare('DELETE FROM material_tags WHERE material_id = ?').run(materialId)
      for (const name of names) {
        db.prepare('INSERT OR IGNORE INTO tags (name) VALUES (?)').run(name)
        const tag = db.prepare('SELECT id FROM tags WHERE name = ?').get(name)
        db.prepare('INSERT OR IGNORE INTO material_tags (material_id, tag_id) VALUES (?, ?)').run(materialId, tag.id)
      }
      appendEvent(db, { type: 'material.tags', entityType: 'material', entityId: materialId, payload: { tags: names } })
      return db.prepare(`SELECT t.id, t.name, t.color FROM tags t JOIN material_tags mt ON mt.tag_id = t.id
        WHERE mt.material_id = ? ORDER BY t.name COLLATE NOCASE`).all(materialId)
    },
    stats() {
      const byType = db.prepare('SELECT type, COUNT(*) AS n FROM materials GROUP BY type ORDER BY type').all()
      const withText = db.prepare('SELECT COUNT(*) AS n FROM materials WHERE text_content IS NOT NULL AND text_content <> \'\'').get().n
      return { total: repo.count(), byType, withText }
    },
    findByExactUrl(rawUrl) {
      const u = typeof rawUrl === 'string' ? rawUrl.trim() : ''
      if (!u) return null
      const noSlash = u.replace(/\/+$/, '') || u
      const withSlash = `${noSlash}/`
      return db.prepare(`SELECT m.id, m.title, m.origin, m.source_url, m.item_id
        FROM materials m
        LEFT JOIN content_items ci ON ci.id = m.item_id AND ci.deleted_at IS NULL
        WHERE m.source_url IN (?, ?, ?)
           OR ci.url IN (?, ?, ?)
           OR ci.canonical_url IN (?, ?, ?)
        ORDER BY m.created_at DESC, m.id DESC
        LIMIT 1`).get(u, noSlash, withSlash, u, noSlash, withSlash, u, noSlash, withSlash) ?? null
    },
  }
  return repo
}
