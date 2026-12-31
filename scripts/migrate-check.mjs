#!/usr/bin/env node
// 迁移门禁：空库建表、幂等、失败回滚（checksum 与备份用例见 tests/migration.test.mjs）。
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { openDatabase, closeDatabase, tableCount } from '../lib/infra/sqlite/db.js'
import { migrate, migrationStatus } from '../lib/infra/sqlite/migrate.js'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'topicbar-migrate-check-'))
let fail = 0
const ok = (name, cond) => { console.log(`${cond ? '  ok ' : 'FAIL '} ${name}`); if (!cond) fail++ }

try {
  const db = openDatabase(path.join(dir, 'topicbar.db'))
  const first = migrate(db, { dbPath: path.join(dir, 'topicbar.db'), backupsDir: path.join(dir, 'backups') })
  ok('first apply [1,2,3,4,5,6,7]', JSON.stringify(first.applied) === '[1,2,3,4,5,6,7]')
  ok('tableCount >= 17', tableCount(db) >= 17)
  const second = migrate(db, { dbPath: path.join(dir, 'topicbar.db'), backupsDir: path.join(dir, 'backups') })
  ok('idempotent skip', second.applied.length === 0 && second.skipped.includes(1) && second.skipped.includes(2) && second.skipped.includes(3) && second.skipped.includes(4) && second.skipped.includes(5) && second.skipped.includes(6) && second.skipped.includes(7))
  ok('status v7', migrationStatus(db).version === 7)
  closeDatabase(db)

  // 失败回滚：造一个抛错的迁移目录
  const badDir = path.join(dir, 'badmigrations'); fs.mkdirSync(badDir)
  fs.writeFileSync(path.join(badDir, '0002_bad.sql'), 'CREATE TABLE broken (;')
  const db2 = openDatabase(path.join(dir, 'bad.db'))
  let threw = false
  try { migrate(db2, { migrationsDir: badDir, dbPath: path.join(dir, 'bad.db') }) } catch { threw = true }
  ok('bad migration throws', threw)
  ok('bad migration rolled back', migrationStatus(db2).version === 0)
  closeDatabase(db2)
} finally {
  fs.rmSync(dir, { recursive: true, force: true })
}
if (fail) { console.error('migrate-check FAILED'); process.exit(1) }
console.log('migrate-check OK')
