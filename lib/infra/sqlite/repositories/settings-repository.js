// settings 表 KV 仓储。
import { appendEvent } from './event-helper.js'

export function createSettingsRepository(db) {
  return {
    get(key) {
      const row = db.prepare('SELECT value_json FROM settings WHERE key = ?').get(key)
      if (!row) return undefined
      try { return JSON.parse(row.value_json) } catch { return undefined }
    },
    getAll() {
      const rows = db.prepare('SELECT key, value_json FROM settings ORDER BY key').all()
      const out = {}
      for (const r of rows) { try { out[r.key] = JSON.parse(r.value_json) } catch { /* skip */ } }
      return out
    },
    set(key, value, now = new Date().toISOString()) {
      db.prepare(`INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`)
        .run(key, JSON.stringify(value), now)
      appendEvent(db, { type: 'settings.set', entityType: 'setting', entityId: key, payload: { value } })
      return value
    },
    // 内部键读写（如 domainSearchBudget）：语义同 get/set 存 JSON 值，不写事件避免内部预算污染审计流。
    getValue(key) {
      const row = db.prepare('SELECT value_json FROM settings WHERE key = ?').get(key)
      if (!row) return undefined
      try { return JSON.parse(row.value_json) } catch { return undefined }
    },
    setValue(key, value, now = new Date().toISOString()) {
      db.prepare(`INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`)
        .run(key, JSON.stringify(value), now)
      return value
    },
    setMany(patch, now = new Date().toISOString()) {
      for (const [k, v] of Object.entries(patch)) this.set(k, v, now)
      return Object.keys(patch).length
    },
    delete(key) {
      const changes = db.prepare('DELETE FROM settings WHERE key = ?').run(key).changes
      if (changes > 0) appendEvent(db, { type: 'settings.delete', entityType: 'setting', entityId: key })
      return changes
    },
  }
}
