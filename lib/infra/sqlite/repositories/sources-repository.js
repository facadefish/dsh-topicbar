// sources 表仓储（源状态）。
import { appendEvent } from './event-helper.js'

export function createSourceRepository(db) {
  return {
    upsert(s) {
      db.prepare(`INSERT INTO sources (id, platform, kind, category, name, auth, enabled, rate_profile, config_json, last_success_at, last_error_at, error_count)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET platform=excluded.platform, kind=excluded.kind, category=excluded.category,
          name=excluded.name, auth=excluded.auth, enabled=sources.enabled, rate_profile=excluded.rate_profile,
          config_json=excluded.config_json`).run(
        s.id, s.platform, s.kind, s.category ?? null, s.name, s.auth ?? 'none', s.enabled === false ? 0 : 1,
        s.rate_profile ?? s.rateProfile ?? s.id, s.config_json ?? null, s.last_success_at ?? null,
        s.last_error_at ?? null, s.error_count ?? 0)
      appendEvent(db, { type: 'source.upsert', entityType: 'source', entityId: s.id, payload: { platform: s.platform, kind: s.kind, category: s.category ?? null } })
      return s.id
    },
    getById(id) { return db.prepare('SELECT * FROM sources WHERE id = ?').get(id) ?? null },
    listAll() { return db.prepare('SELECT * FROM sources ORDER BY platform, id').all() },
    markSuccess(id, at = new Date().toISOString()) {
      db.prepare('UPDATE sources SET last_success_at = ?, error_count = 0 WHERE id = ?').run(at, id)
      appendEvent(db, { type: 'source.success', entityType: 'source', entityId: id, payload: { at } })
    },
    markFailure(id, at = new Date().toISOString()) {
      db.prepare('UPDATE sources SET last_error_at = ?, error_count = error_count + 1 WHERE id = ?').run(at, id)
      appendEvent(db, { type: 'source.failure', entityType: 'source', entityId: id, payload: { at } })
    },
  }
}
