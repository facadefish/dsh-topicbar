// creator_signals & preference_rules 仓储。
import crypto from 'node:crypto'
import { withTransaction } from '../db.js'
import { appendEvent } from './event-helper.js'

export function createPreferencesRepository(db) {
  return {
    recordSignal({ dedupeKey = null, itemId = null, materialId = null, topicId = null, action, terms = null, note = null, createdAt = new Date().toISOString() }) {
      const termsJson = terms ? JSON.stringify(terms) : null
      const noteVal = note ? String(note).slice(0, 500) : null
      const logCreated = (id) => {
        // 审计留痕仅记动作类型与关联存在标志，不写入原词/备注，防止撤回或清空后从事件日志复活。
        appendEvent(db, {
          type: 'creator_signal.record', entityType: 'creator_signal', entityId: String(id),
          payload: { action, hasItem: Boolean(itemId), hasMaterial: Boolean(materialId), hasTopic: Boolean(topicId) },
          createdAt,
        })
      }
      return withTransaction(db, () => {
        if (dedupeKey) {
          const res = db.prepare(`INSERT INTO creator_signals (dedupe_key, item_id, material_id, topic_id, action, terms_json, note, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING`)
            .run(dedupeKey, itemId, materialId, topicId, action, termsJson, noteVal, createdAt)
          if (res.changes > 0) {
            const id = Number(res.lastInsertRowid)
            logCreated(id)
            return id
          }
          const existing = db.prepare('SELECT id FROM creator_signals WHERE dedupe_key = ?').get(dedupeKey)
          return existing ? Number(existing.id) : null
        }
        const res = db.prepare(`INSERT INTO creator_signals (dedupe_key, item_id, material_id, topic_id, action, terms_json, note, created_at)
          VALUES (NULL, ?, ?, ?, ?, ?, ?, ?)`)
          .run(itemId, materialId, topicId, action, termsJson, noteVal, createdAt)
        const id = Number(res.lastInsertRowid)
        logCreated(id)
        return id
      })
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
      return withTransaction(db, () => {
        const changes = db.prepare('DELETE FROM creator_signals WHERE id = ?').run(Number(id)).changes
        if (changes > 0) {
          appendEvent(db, { type: 'creator_signal.delete', entityType: 'creator_signal', entityId: String(id), payload: null })
        }
        return changes
      })
    },
    clearSignals() {
      return withTransaction(db, () => {
        const changes = db.prepare('DELETE FROM creator_signals').run().changes
        if (changes > 0) {
          appendEvent(db, { type: 'creator_signal.clear', entityType: 'creator_signal', entityId: null, payload: { deleted: changes } })
        }
        return changes
      })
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
      const noteVal = note ? String(note).slice(0, 300) : null
      return withTransaction(db, () => {
        const existing = db.prepare('SELECT id, stance, note FROM preference_rules WHERE facet = ? AND value = ? AND scope = ?').get(facet, value, scope)
        if (existing) {
          const changed = existing.stance !== stance || (existing.note ?? null) !== noteVal
          if (changed) {
            db.prepare('UPDATE preference_rules SET stance = ?, note = ?, updated_at = ? WHERE id = ?')
              .run(stance, noteVal, now, existing.id)
            appendEvent(db, {
              type: 'preference_rule.update', entityType: 'preference_rule', entityId: existing.id,
              payload: { facet, scope, stance },
              createdAt: now,
            })
          }
          return existing.id
        }
        const ruleId = id ?? `pr_${crypto.randomUUID().slice(0, 12)}`
        db.prepare(`INSERT INTO preference_rules (id, facet, value, scope, stance, note, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
          .run(ruleId, facet, value, scope, stance, noteVal, now, now)
        appendEvent(db, {
          type: 'preference_rule.create', entityType: 'preference_rule', entityId: ruleId,
          payload: { facet, scope, stance },
          createdAt: now,
        })
        return ruleId
      })
    },
    deleteRule(id) {
      return withTransaction(db, () => {
        const changes = db.prepare('DELETE FROM preference_rules WHERE id = ?').run(id).changes
        if (changes > 0) {
          appendEvent(db, { type: 'preference_rule.delete', entityType: 'preference_rule', entityId: id, payload: null })
        }
        return changes
      })
    },
    clearRules() {
      return withTransaction(db, () => {
        const changes = db.prepare('DELETE FROM preference_rules').run().changes
        if (changes > 0) {
          appendEvent(db, { type: 'preference_rule.clear', entityType: 'preference_rule', entityId: null, payload: { deleted: changes } })
        }
        return changes
      })
    },
  }
}
