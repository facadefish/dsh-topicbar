// 仓储写入路径统一写 events 的小工具（只追加）。
export function appendEvent(db, { type, entityType, entityId = null, payload = null, createdAt = new Date().toISOString() }) {
  const r = db.prepare('INSERT INTO events (type, entity_type, entity_id, payload_json, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(type, entityType, entityId, payload === null || payload === undefined ? null : JSON.stringify(payload), createdAt)
  return Number(r.lastInsertRowid)
}
