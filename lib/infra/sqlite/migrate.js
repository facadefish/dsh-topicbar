// 迁移执行器：读 schema_migrations → 逐条事务执行 → 迁移前备份 → 记录 checksum。
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const MIGRATIONS_DIR = path.join(HERE, 'migrations')

const BOOTSTRAP = `CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  checksum TEXT NOT NULL,
  applied_at TEXT NOT NULL
) STRICT;`

export function readMigrations(migrationsDir = MIGRATIONS_DIR) {
  const files = fs.readdirSync(migrationsDir).filter((f) => /^\d+_.*\.sql$/.test(f)).sort()
  return files.map((file) => {
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8')
    const m = /^(\d+)_(.*)\.sql$/.exec(file)
    return {
      version: Number(m[1]),
      name: m[2],
      file,
      sql,
      checksum: createHash('sha256').update(sql).digest('hex'),
    }
  })
}

function quoteSqlString(s) {
  return "'" + String(s).replaceAll("'", "''") + "'"
}

function backupStamp(now) {
  const d = new Date(now)
  if (Number.isNaN(d.getTime())) throw new Error(`invalid migration backup timestamp: ${now}`)
  return d.toISOString().replaceAll(':', '-').replaceAll('.', '-')
}

function nextBackupPath(backupsDir, baseName) {
  let candidate = path.join(backupsDir, baseName)
  let seq = 1
  while (fs.existsSync(candidate)) candidate = path.join(backupsDir, baseName.replace(/\.db$/, `-${seq++}.db`))
  return candidate
}

// 写唯一临时快照 → 大小/可打开/quick_check 校验 → 原子改名。绝不预先删除旧备份。
function backupBefore(db, dbPath, backupsDir, fromVersion, toVersion, now) {
  if (!dbPath || !backupsDir) {
    throw new Error(`migration backup required for version ${toVersion}: dbPath and backupsDir are required`)
  }
  fs.mkdirSync(backupsDir, { recursive: true })
  const baseName = `pre-migrate-${fromVersion}-to-${toVersion}-${backupStamp(now)}.db`
  const target = nextBackupPath(backupsDir, baseName)
  const temp = `${target}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  try {
    db.exec(`VACUUM INTO ${quoteSqlString(temp)}`)
    const size = fs.statSync(temp).size
    if (size === 0) throw new Error(`migration backup missing or empty: ${target}`)
    let checkDb
    try {
      checkDb = new DatabaseSync(temp, { readOnly: true })
      const row = checkDb.prepare('PRAGMA quick_check').get()
      if (String(Object.values(row)[0]).toLowerCase() !== 'ok') throw new Error('quick_check not ok')
    } finally {
      try { checkDb?.close() } catch { /* ignore */ }
    }
    fs.renameSync(temp, target)
  } catch (error) {
    try { fs.rmSync(temp, { force: true }) } catch { /* ignore */ }
    throw new Error(`migration backup failed for version ${toVersion}: ${error.message}`, { cause: error })
  }
  return target
}

/**
 * 执行全部未应用的迁移（幂等）。
 * @returns {{applied:number[], skipped:number[], currentVersion:number}}
 */
export function migrate(db, options = {}) {
  const migrationsDir = options.migrationsDir ?? MIGRATIONS_DIR
  const backupsDir = options.backupsDir
  const dbPath = options.dbPath
  const now = options.now ?? new Date().toISOString()

  db.exec(BOOTSTRAP)
  const migrations = readMigrations(migrationsDir)
  const rows = db.prepare('SELECT version, checksum FROM schema_migrations ORDER BY version').all()
  const applied = new Map(rows.map((r) => [Number(r.version), r.checksum]))
  const appliedNow = []
  const skipped = []
  let lastVersion = rows.reduce((max, r) => Math.max(max, Number(r.version)), 0)

  for (const m of migrations) {
    if (applied.has(m.version)) {
      if (applied.get(m.version) !== m.checksum) {
        throw new Error(`migration checksum mismatch for version ${m.version} (${m.file})`)
      }
      skipped.push(m.version)
      continue
    }
    let backupPath = null
    // 只有对已有数据的数据库做升级才需要迁移前备份；全新库一次跑完 0001+0002 无需备份。
    if (applied.size > 0) backupPath = backupBefore(db, dbPath, backupsDir, lastVersion, m.version, now)
    db.exec('BEGIN IMMEDIATE')
    try {
      db.exec(m.sql)
      db.prepare('INSERT INTO schema_migrations (version, name, checksum, applied_at) VALUES (?, ?, ?, ?)')
        .run(m.version, m.name, m.checksum, now)
      db.exec('COMMIT')
    } catch (error) {
      let rollbackOk = true
      try { db.exec('ROLLBACK') } catch { rollbackOk = false }
      if (rollbackOk) {
        throw new Error(`migration ${m.version} (${m.file}) failed and was rolled back${backupPath ? ` (backup: ${backupPath})` : ''}: ${error.message}`, { cause: error })
      }
      if (!backupPath) throw new Error(`migration ${m.version} (${m.file}) failed and rollback failed: ${error.message}`, { cause: error })
      // 提交结果不确定且事务已不在：关闭连接，从已验证备份恢复数据库文件。
      try {
        try { db.close() } catch { /* ignore */ }
        for (const suffix of ['-wal', '-shm']) fs.rmSync(dbPath + suffix, { force: true })
        fs.copyFileSync(backupPath, dbPath)
      } catch (restoreError) {
        throw new Error(`migration ${m.version} (${m.file}) failed; restore from backup ${backupPath} failed: ${restoreError.message}`, { cause: restoreError })
      }
      throw new Error(`migration ${m.version} (${m.file}) failed; restored database from backup ${backupPath}: ${error.message}`, { cause: error })
    }
    appliedNow.push(m.version)
    lastVersion = m.version
  }
  const currentVersion = db.prepare('SELECT COALESCE(MAX(version), 0) AS v FROM schema_migrations').get().v
  return { applied: appliedNow, skipped, currentVersion: Number(currentVersion) }
}

export function migrationStatus(db) {
  try {
    const row = db.prepare('SELECT COALESCE(MAX(version), 0) AS v, COUNT(*) AS n FROM schema_migrations').get()
    return { version: Number(row.v), count: Number(row.n) }
  } catch {
    return { version: 0, count: 0 }
  }
}
