// topics / topic_evidence 仓储（M1 基础，M4 扩展，0005 增 keywords_json）。
import { appendEvent } from './event-helper.js'
import { chunkArray } from '../sql-utils.js'

export function createTopicRepository(db) {
  return {
    create(t) {
      const now = new Date().toISOString()
      const id = t.id ?? globalThis.crypto.randomUUID()
      const keywordsJson = t.keywords !== undefined
        ? (Array.isArray(t.keywords) ? JSON.stringify(t.keywords) : null)
        : (t.keywords_json ?? null)
      db.prepare(`INSERT INTO topics (id, title, angle, audience, platform, score_json, keywords_json, status, rationale, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, t.title ?? '', t.angle ?? null, t.audience ?? null,
          t.platform ?? null, t.score ? JSON.stringify(t.score) : null, keywordsJson, t.status ?? 'idea', t.rationale ?? null,
          t.createdAt ?? now, t.updatedAt ?? now)
      appendEvent(db, { type: 'topic.create', entityType: 'topic', entityId: id, payload: { title: t.title ?? '' } })
      return id
    },
    getById(id) { return db.prepare('SELECT * FROM topics WHERE id = ?').get(id) ?? null },
    list({ limit = 50, offset = 0, status = null, platform = null, from = null, to = null } = {}) {
      const where = []
      const params = []
      if (status) { where.push('status = ?'); params.push(status) }
      if (platform) { where.push('platform = ?'); params.push(platform) }
      if (from) { where.push('created_at >= ?'); params.push(String(from)) }
      if (to) { where.push('created_at <= ?'); params.push(String(to)) }
      const sql = where.length ? ` WHERE ${where.join(' AND ')}` : ''
      return db.prepare(`SELECT * FROM topics${sql} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`).all(...params, limit, offset)
    },
    count() { return db.prepare('SELECT COUNT(*) AS n FROM topics').get().n },
    updateStatus(id, status) {
      db.prepare('UPDATE topics SET status = ?, updated_at = ? WHERE id = ?').run(status, new Date().toISOString(), id)
      appendEvent(db, { type: 'topic.status', entityType: 'topic', entityId: id, payload: { status } })
    },
    updateScore(id, score) {
      db.prepare('UPDATE topics SET score_json = ?, updated_at = ? WHERE id = ?').run(score ? JSON.stringify(score) : null, new Date().toISOString(), id)
    },
    update(id, f = {}) {
      const row = this.getById(id)
      const keywordsJson = f.keywords !== undefined
        ? (Array.isArray(f.keywords) ? JSON.stringify(f.keywords) : null)
        : (f.keywords_json !== undefined ? f.keywords_json : row.keywords_json)
      db.prepare('UPDATE topics SET title = ?, angle = ?, audience = ?, platform = ?, keywords_json = ?, rationale = ?, updated_at = ? WHERE id = ?')
        .run(f.title ?? row.title, f.angle === undefined ? row.angle : f.angle, f.audience === undefined ? row.audience : f.audience,
          f.platform === undefined ? row.platform : f.platform, keywordsJson ?? null,
          f.rationale === undefined ? row.rationale : f.rationale, new Date().toISOString(), id)
    },
    addEvidence(topicId, e) {
      const r = db.prepare('INSERT INTO topic_evidence (topic_id, item_id, material_id, quote, weight) VALUES (?, ?, ?, ?, ?)')
        .run(topicId, e.itemId ?? null, e.materialId ?? null, e.quote ?? null, e.weight ?? 1.0)
      appendEvent(db, { type: 'topic.evidence', entityType: 'topic', entityId: topicId, payload: { evidenceId: Number(r.lastInsertRowid) } })
      return Number(r.lastInsertRowid)
    },
    countEvidenceByMaterial(materialId) {
      return db.prepare('SELECT COUNT(*) AS n FROM topic_evidence WHERE material_id = ?').get(materialId)?.n ?? 0
    },
    countEvidence(topicId) {
      return db.prepare('SELECT COUNT(*) AS n FROM topic_evidence WHERE topic_id = ?').get(topicId)?.n ?? 0
    },
    getEvidence(topicId, evidenceId) {
      return db.prepare('SELECT * FROM topic_evidence WHERE topic_id = ? AND id = ?').get(topicId, evidenceId) ?? null
    },
    updateEvidence(topicId, evidenceId, patch = {}) {
      const cur = this.getEvidence(topicId, evidenceId)
      if (!cur) return null
      db.prepare('UPDATE topic_evidence SET quote = ?, weight = ? WHERE topic_id = ? AND id = ?')
        .run(patch.quote === undefined ? cur.quote : patch.quote, patch.weight === undefined ? cur.weight : patch.weight, topicId, evidenceId)
      appendEvent(db, { type: 'topic.evidence.update', entityType: 'topic', entityId: topicId, payload: { evidenceId } })
      return this.getEvidence(topicId, evidenceId)
    },
    removeEvidence(topicId, evidenceId) {
      const changes = db.prepare('DELETE FROM topic_evidence WHERE topic_id = ? AND id = ?').run(topicId, evidenceId).changes
      if (changes > 0) appendEvent(db, { type: 'topic.evidence.remove', entityType: 'topic', entityId: topicId, payload: { evidenceId } })
      return changes
    },
    listEvidence(topicId) { return db.prepare('SELECT * FROM topic_evidence WHERE topic_id = ? ORDER BY id').all(topicId) },
    listEvidenceByTopics(topicIds) {
      const ids = [...new Set((topicIds ?? []).filter(Boolean))]
      const map = new Map()
      if (!ids.length) return map
      for (const chunk of chunkArray(ids)) {
        const rows = db.prepare(`SELECT * FROM topic_evidence WHERE topic_id IN (${chunk.map(() => '?').join(', ')}) ORDER BY id`).all(...chunk)
        for (const r of rows) {
          if (!map.has(r.topic_id)) map.set(r.topic_id, [])
          map.get(r.topic_id).push(r)
        }
      }
      return map
    },
  }
}
