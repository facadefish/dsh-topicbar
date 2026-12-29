// fetch_runs 表：每次抓取一行。
import { appendEvent } from './event-helper.js'

export function createFetchRunRepository(db) {
  return {
    start({ sourceId, startedAt = new Date().toISOString(), status = 'running' }) {
      const r = db.prepare('INSERT INTO fetch_runs (source_id, started_at, status) VALUES (?, ?, ?)').run(sourceId, startedAt, status)
      appendEvent(db, { type: 'fetch_run.start', entityType: 'fetch_run', entityId: String(r.lastInsertRowid), payload: { sourceId } })
      return Number(r.lastInsertRowid)
    },
    finish(id, { status = 'ok', itemsCount = 0, errorCode = null, errorMessage = null, durationMs = null, finishedAt = new Date().toISOString() } = {}) {
      db.prepare(`UPDATE fetch_runs SET finished_at = ?, status = ?, items_count = ?, error_code = ?, error_message = ?, duration_ms = ? WHERE id = ?`)
        .run(finishedAt, status, itemsCount, errorCode, errorMessage, durationMs, id)
      appendEvent(db, { type: 'fetch_run.finish', entityType: 'fetch_run', entityId: String(id), payload: { status, itemsCount } })
      return id
    },
    get(id) { return db.prepare('SELECT * FROM fetch_runs WHERE id = ?').get(id) ?? null },
    listRecent(limit = 50, sourceId = null) {
      if (sourceId !== null && sourceId !== undefined && sourceId !== '') {
        return db.prepare('SELECT * FROM fetch_runs WHERE source_id = ? ORDER BY id DESC LIMIT ?').all(String(sourceId), limit)
      }
      return db.prepare('SELECT * FROM fetch_runs ORDER BY id DESC LIMIT ?').all(limit)
    },
    latestBySource() {
      return db.prepare(`SELECT fr.* FROM fetch_runs fr
        JOIN (SELECT source_id, MAX(id) AS id FROM fetch_runs GROUP BY source_id) latest ON latest.id = fr.id`).all()
    },
  }
}
