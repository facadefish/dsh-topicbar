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
  }
}
