// SQLite 连接与事务（node:sqlite，零依赖）。
import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import path from 'node:path'

export function openDatabase(dbPath) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true })
  const db = new DatabaseSync(dbPath)
  db.exec('PRAGMA journal_mode = WAL')
  db.exec('PRAGMA foreign_keys = ON')
  db.exec('PRAGMA busy_timeout = 5000')
  return db
}

export function closeDatabase(db) {
  try { db.close() } catch { /* already closed */ }
}

export function withTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  } catch (error) {
    try { db.exec('ROLLBACK') } catch { /* ignore rollback failure */ }
    throw error
  }
}

export function tableCount(db) {
  return db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'content_fts%' AND name NOT LIKE 'material_fts%'").get().n
}

export function integrityOk(db) {
  try {
    const rows = db.prepare('PRAGMA quick_check').all()
    return rows.length > 0 && String(Object.values(rows[0])[0]).toLowerCase() === 'ok'
  } catch {
    return false
  }
}

/**
 * 运行期数据库句柄：服务/仓储只持有这个转发对象，
 * M6.2 的导入/恢复在独占锁下关闭旧连接、替换 DB 文件并换入新连接，
 * 无需重建整个 services 图。
 */
export function createDatabaseHolder(db) {
  let current = db
  const closed = () => Object.assign(new Error('database is closed'), { code: 'CONFLICT' })
  const facade = {
    prepare(sql) {
      if (!current) throw closed()
      return current.prepare(sql)
    },
    exec(sql) {
      if (!current) throw closed()
      return current.exec(sql)
    },
    close() {
      if (!current) return
      closeDatabase(current)
      current = null
    },
  }
  return {
    db: facade,
    get current() { return current },
    setCurrent(next) { current = next },
    close() { facade.close() },
  }
}
