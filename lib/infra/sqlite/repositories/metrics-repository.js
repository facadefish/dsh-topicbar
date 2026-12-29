// metrics_snapshots 表：只追加的指标快照。
import { appendEvent } from './event-helper.js'
import { chunkArray } from '../sql-utils.js'

export function createMetricsRepository(db) {
  return {
    add(itemId, snap = {}) {
      const capturedAt = snap.capturedAt ?? snap.captured_at ?? new Date().toISOString()
      const res = db.prepare(`INSERT INTO metrics_snapshots (item_id, captured_at, views, likes, comments, shares, favorites, danmaku, extra_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(item_id, captured_at) DO NOTHING`)
        .run(itemId, capturedAt, snap.views ?? null, snap.likes ?? null, snap.comments ?? null, snap.shares ?? null,
          snap.favorites ?? null, snap.danmaku ?? null, snap.extra ? JSON.stringify(snap.extra) : null)
      if (res.changes > 0) appendEvent(db, { type: 'metrics.add', entityType: 'content_item', entityId: itemId, payload: { capturedAt } })
      return capturedAt
    },
    listFor(itemId) { return db.prepare('SELECT * FROM metrics_snapshots WHERE item_id = ? ORDER BY captured_at').all(itemId) },
    listForItems(itemIds, { since = null } = {}) {
      const unique = [...new Set((itemIds ?? []).filter(Boolean))]
      const map = new Map()
      if (!unique.length) return map
      for (const chunk of chunkArray(unique)) {
        const ph = chunk.map(() => '?').join(', ')
        const rows = since
          ? db.prepare(`SELECT * FROM metrics_snapshots WHERE item_id IN (${ph}) AND captured_at >= ? ORDER BY item_id, captured_at`).all(...chunk, String(since))
          : db.prepare(`SELECT * FROM metrics_snapshots WHERE item_id IN (${ph}) ORDER BY item_id, captured_at`).all(...chunk)
        for (const r of rows) {
          if (!map.has(r.item_id)) map.set(r.item_id, [])
          map.get(r.item_id).push(r)
        }
      }
      return map
    },
  }
}
