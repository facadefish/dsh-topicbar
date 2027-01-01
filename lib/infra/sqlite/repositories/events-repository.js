// events 表：只追加的事件日志。
export function createEventRepository(db) {
  return {
    add(typeOrEvent, entityType, entityId = null, payload = null, createdAt = new Date().toISOString()) {
      const e = typeof typeOrEvent === 'object' && typeOrEvent !== null
        ? typeOrEvent : { type: typeOrEvent, entityType, entityId, payload, createdAt }
      const r = db.prepare('INSERT INTO events (type, entity_type, entity_id, payload_json, created_at) VALUES (?, ?, ?, ?, ?)')
        .run(e.type, e.entityType, e.entityId ?? null, e.payload === undefined || e.payload === null ? null : JSON.stringify(e.payload), e.createdAt ?? createdAt)
      return Number(r.lastInsertRowid)
    },
    list({ limit = 50 } = {}) {
      return db.prepare('SELECT * FROM events ORDER BY id DESC LIMIT ?').all(limit)
    },
    count() { return db.prepare('SELECT COUNT(*) AS n FROM events').get().n },
    countSourceFailuresSince(sinceIso, sourceIds = []) {
      const ids = [...new Set((sourceIds ?? []).filter(Boolean))]
      if (!ids.length) return { eventsCount: 0, distinctSourcesCount: 0 }
      const placeholders = ids.map(() => '?').join(', ')
      const row = db.prepare(`SELECT COUNT(*) AS events_count, COUNT(DISTINCT entity_id) AS sources_count
        FROM events
        WHERE type = 'source.failure'
          AND created_at >= ?
          AND entity_id IN (${placeholders})`).get(String(sinceIso), ...ids)
      return {
        eventsCount: Number(row?.events_count) || 0,
        distinctSourcesCount: Number(row?.sources_count) || 0,
      }
    },
  }
}
