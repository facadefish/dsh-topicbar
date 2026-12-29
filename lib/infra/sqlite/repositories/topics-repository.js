// topics / topic_evidence 仓储（M1 基础，M4 扩展）。
import { appendEvent } from './event-helper.js'

export function createTopicRepository(db) {
  return {
    create(t) {
      const now = new Date().toISOString()
      const id = t.id ?? globalThis.crypto.randomUUID()
      db.prepare(`INSERT INTO topics (id, title, angle, audience, platform, score_json, status, rationale, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, t.title ?? '', t.angle ?? null, t.audience ?? null,
          t.platform ?? null, t.score ? JSON.stringify(t.score) : null, t.status ?? 'idea', t.rationale ?? null,
          t.createdAt ?? now, t.updatedAt ?? now)
      appendEvent(db, { type: 'topic.create', entityType: 'topic', entityId: id, payload: { title: t.title ?? '' } })
      return id
    },
    getById(id) { return db.prepare('SELECT * FROM topics WHERE id = ?').get(id) ?? null },
    list({ limit = 50, offset = 0 } = {}) { return db.prepare('SELECT * FROM topics ORDER BY created_at DESC LIMIT ? OFFSET ?').all(limit, offset) },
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
      db.prepare('UPDATE topics SET title = ?, angle = ?, audience = ?, platform = ?, rationale = ?, updated_at = ? WHERE id = ?')
        .run(f.title ?? row.title, f.angle === undefined ? row.angle : f.angle, f.audience === undefined ? row.audience : f.audience,
          f.platform === undefined ? row.platform : f.platform, f.rationale === undefined ? row.rationale : f.rationale,
          new Date().toISOString(), id)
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
  }
}
