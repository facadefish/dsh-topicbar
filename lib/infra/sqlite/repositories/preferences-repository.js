// creator_signals & preference_rules 仓储。
import crypto from 'node:crypto'

export function createPreferencesRepository(db) {
  return {
    recordSignal({ dedupeKey = null, itemId = null, materialId = null, topicId = null, action, terms = null, note = null, createdAt = new Date().toISOString() }) {
      const termsJson = terms ? JSON.stringify(terms) : null
      if (dedupeKey) {
        const res = db.prepare(`INSERT INTO creator_signals (dedupe_key, item_id, material_id, topic_id, action, terms_json, note, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING`)
          .run(dedupeKey, itemId, materialId, topicId, action, termsJson, note ? String(note).slice(0, 500) : null, createdAt)
        if (res.changes > 0) return Number(res.lastInsertRowid)
        const existing = db.prepare('SELECT id FROM creator_signals WHERE dedupe_key = ?').get(dedupeKey)
        return existing ? Number(existing.id) : null
      }
      const res = db.prepare(`INSERT INTO creator_signals (dedupe_key, item_id, material_id, topic_id, action, terms_json, note, created_at)
        VALUES (NULL, ?, ?, ?, ?, ?, ?, ?)`)
        .run(itemId, materialId, topicId, action, termsJson, note ? String(note).slice(0, 500) : null, createdAt)
      return Number(res.lastInsertRowid)
    },
    listSignals({ action = null, limit = 100, offset = 0 } = {}) {
      const where = []
      const params = []
      if (action) { where.push('action = ?'); params.push(action) }
      const clause = where.length ? `WHERE ${where.join(' AND ')}` : ''
      return db.prepare(`SELECT * FROM creator_signals ${clause} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`).all(...params, limit, offset)
    },
    listAllSignals() {
      return db.prepare('SELECT * FROM creator_signals ORDER BY created_at DESC, id DESC').all()
    },
    deleteSignal(id) {
      return db.prepare('DELETE FROM creator_signals WHERE id = ?').run(Number(id)).changes
    },
    clearSignals() {
      return db.prepare('DELETE FROM creator_signals').run().changes
    },
    listRules({ scope = null, stance = null } = {}) {
      const where = []
      const params = []
      if (scope) { where.push('scope = ?'); params.push(scope) }
      if (stance) { where.push('stance = ?'); params.push(stance) }
      const clause = where.length ? `WHERE ${where.join(' AND ')}` : ''
      return db.prepare(`SELECT * FROM preference_rules ${clause} ORDER BY updated_at DESC, id ASC`).all(...params)
    },
    getRule(id) {
      return db.prepare('SELECT * FROM preference_rules WHERE id = ?').get(id) ?? null
    },
    upsertRule({ id = null, facet, value, scope = '*', stance, note = null, now = new Date().toISOString() }) {
      const existing = db.prepare('SELECT id FROM preference_rules WHERE facet = ? AND value = ? AND scope = ?').get(facet, value, scope)
      if (existing) {
        db.prepare('UPDATE preference_rules SET stance = ?, note = ?, updated_at = ? WHERE id = ?')
          .run(stance, note ? String(note).slice(0, 300) : null, now, existing.id)
        return existing.id
      }
      const ruleId = id ?? `pr_${crypto.randomUUID().slice(0, 12)}`
      db.prepare(`INSERT INTO preference_rules (id, facet, value, scope, stance, note, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(ruleId, facet, value, scope, stance, note ? String(note).slice(0, 300) : null, now, now)
      return ruleId
    },
    deleteRule(id) {
      return db.prepare('DELETE FROM preference_rules WHERE id = ?').run(id).changes
    },
    clearRules() {
      return db.prepare('DELETE FROM preference_rules').run().changes
    },
  }
}
