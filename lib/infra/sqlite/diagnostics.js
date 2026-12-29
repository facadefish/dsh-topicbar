// DiagnosticsPort 的 SQLite 实现。
import fs from 'node:fs'
import { integrityOk } from './db.js'
import { probeFts } from './fts.js'
import { migrationStatus } from './migrate.js'

export function createSqliteDiagnostics({ db, dbPath }) {
  return {
    dbPath,
    integrityOk: () => integrityOk(db),
    probeFts: () => probeFts(db),
    migrationStatus: () => migrationStatus(db),
    databaseSizeBytes: () => {
      // WAL 模式下未 checkpoint 的数据在 -wal/-shm 中；只量主文件会低估真实占用。
      let total = 0
      for (const p of [dbPath, `${dbPath}-wal`, `${dbPath}-shm`]) {
        try { total += fs.statSync(p).size } catch { /* 文件可能尚未创建 */ }
      }
      return total
    },
  }
}
