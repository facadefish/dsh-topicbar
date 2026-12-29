// metrics_snapshots 表：只追加的指标快照。
import { appendEvent } from './event-helper.js'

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
  }
}
