// 全量导出/导入、每日备份与原子替换（M6.2）。
// 结构：ZIP = manifest.json + db/topicbar.db（VACUUM INTO 快照，恢复真源）
//            + data/<table>.jsonl（仅供开放读取/校验）+ files/<内容寻址文件>。
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { openDatabase, closeDatabase } from '../sqlite/db.js'
import { migrate, migrationStatus, readMigrations, MIGRATIONS_DIR } from '../sqlite/migrate.js'
import { createZip, readZip, ZIP_LIMITS } from '../files/zip.js'
import { VERSION, PLUGIN_NAME } from '../../version.js'

export const EXPORT_FORMAT = 'topicbar-export'
export const EXPORT_VERSION = 1
export const DEFAULT_RETENTION = 7
export const DEFAULT_MAX_IMPORT_BYTES = 512 * 1024 * 1024

function fail(code, message, cause) {
  const e = new Error(message)
  e.code = code
  if (cause) e.cause = cause
  return e
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex')
}

function sqlString(value) {
  return "'" + String(value).replaceAll("'", "''") + "'"
}

function quoteIdent(name) {
  return '"' + String(name).replaceAll('"', '""') + '"'
}

function stampFor(date) {
  const d = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(d.getTime())) throw fail('INVALID_INPUT', 'invalid timestamp')
  const p = (n, w = 2) => String(n).padStart(w, '0')
  return `${p(d.getFullYear(), 4)}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

function dateStampFor(date) {
  return stampFor(date).slice(0, 8)
}

function listTableNames(db) {
  return db.prepare(
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'content_fts%' AND name NOT LIKE 'material_fts%' ORDER BY name",
  ).all().map((r) => String(r.name))
}

function tableCount(db, table) {
  return Number(db.prepare(`SELECT COUNT(*) AS n FROM ${quoteIdent(table)}`).get().n)
}

function tableCounts(db, tables) {
  const out = {}
  for (const table of tables) out[table] = tableCount(db, table)
  return out
}

function assertHealthy(db, label) {
  const integrity = db.prepare('PRAGMA integrity_check').all()
  if (integrity.length !== 1 || String(Object.values(integrity[0])[0]).toLowerCase() !== 'ok') {
    throw fail('PARSE_ERROR', `${label}: integrity_check failed`)
  }
  const fk = db.prepare('PRAGMA foreign_key_check').all()
  if (fk.length > 0) throw fail('PARSE_ERROR', `${label}: foreign_key_check found ${fk.length} violation(s)`)
}

function safeTableName(name) {
  return typeof name === 'string' && /^[A-Za-z_][A-Za-z0-9_]*$/.test(name)
}

function safeZipPath(name) {
  if (typeof name !== 'string' || !name || name.startsWith('/') || /^[a-zA-Z]:/.test(name) || name.includes('\\')) return false
  return !name.split('/').some((s) => s === '..' || s === '' || s === '.')
}

function normalizeManifestFileEntry(f) {
  if (!f || typeof f !== 'object') throw fail('INVALID_INPUT', 'invalid manifest.files entry')
  const rel = String(f.path ?? '')
  if (!safeZipPath(rel) || !rel.startsWith('files/')) throw fail('INVALID_INPUT', `invalid manifest file path: ${rel}`)
  if (typeof f.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(f.sha256)) throw fail('INVALID_INPUT', `invalid manifest file hash: ${rel}`)
  if (!Number.isSafeInteger(f.bytes) || f.bytes < 0) throw fail('INVALID_INPUT', `invalid manifest file size: ${rel}`)
  return { path: rel, sha256: f.sha256, bytes: f.bytes }
}

export function createDataManager({
  holder,
  paths,
  migrationsDir = MIGRATIONS_DIR,
  maxImportBytes = DEFAULT_MAX_IMPORT_BYTES,
  retention = DEFAULT_RETENTION,
  now = () => new Date(),
  rename = fs.renameSync,
  migrateDb = migrate,
  openDb = openDatabase,
  closeDb = closeDatabase,
  createZipFn = createZip,
  version = VERSION,
  pluginName = PLUGIN_NAME,
  browserProfileDir = null,
} = {}) {
  if (!holder || typeof holder.close !== 'function' || typeof holder.setCurrent !== 'function') {
    throw fail('INVALID_INPUT', 'data manager requires a database holder')
  }
  if (!paths || !paths.dbPath || !paths.filesDir || !paths.backupsDir || !paths.runtimeDir) {
    throw fail('INVALID_INPUT', 'data manager requires paths (db/files/backups/runtime)')
  }
  fs.mkdirSync(paths.backupsDir, { recursive: true })
  fs.mkdirSync(paths.runtimeDir, { recursive: true })
  const latestVersion = Math.max(0, ...readMigrations(migrationsDir).map((m) => m.version))

  function fileMetaLookupForDir(rootDir) {
    return (rel) => {
      const abs = path.join(rootDir, ...rel.split('/'))
      if (!fs.existsSync(abs)) return null
      const stat = fs.statSync(abs)
      if (!stat.isFile()) return null
      const buf = fs.readFileSync(abs)
      return { path: `files/${rel}`, bytes: buf.length, sha256: sha256(buf) }
    }
  }

  function assertAssetsMatchFiles(db, lookupFile, label, knownTables = null) {
    const tables = knownTables ?? listTableNames(db)
    if (!tables.includes('material_assets')) return
    const assetRows = db.prepare('SELECT material_id, path, sha256, bytes FROM material_assets').all()
    for (const asset of assetRows) {
      const rel = String(asset.path ?? '').replaceAll('\\', '/')
      if (!safeZipPath(rel)) throw fail('STORAGE_ERROR', `unsafe material_assets path (${label}): ${rel}`)
      const actual = lookupFile(rel)
      if (!actual) throw fail('STORAGE_ERROR', `missing asset file for ${label}: ${rel}`)
      if (asset.sha256 && actual.sha256 !== asset.sha256) throw fail('PARSE_ERROR', `asset hash mismatch for ${label}: ${rel}`)
      if (asset.bytes !== null && asset.bytes !== undefined && Number.isFinite(Number(asset.bytes)) && Number(asset.bytes) >= 0 && actual.bytes !== Number(asset.bytes)) {
        throw fail('PARSE_ERROR', `asset size mismatch for ${label}: ${rel}`)
      }
    }
  }

  function stagingDir(prefix) {
    return path.join(paths.runtimeDir, `${prefix}-${process.pid}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`)
  }

  function sidecars(p) {
    for (const suffix of ['-wal', '-shm']) {
      try { fs.rmSync(p + suffix, { force: true }) } catch { /* ignore */ }
    }
  }

  function makeSnapshot(targetPath) {
    const db = holder.current
    if (!db) throw fail('CONFLICT', 'database is not open')
    fs.mkdirSync(path.dirname(targetPath), { recursive: true })
    try { fs.rmSync(targetPath, { force: true }) } catch { /* ignore */ }
    db.exec(`VACUUM INTO ${sqlString(targetPath)}`)
    const size = fs.statSync(targetPath).size
    if (!size) throw fail('STORAGE_ERROR', 'SQLite snapshot is empty')
    let check
    try {
      check = new DatabaseSync(targetPath, { readOnly: true })
      assertHealthy(check, 'backup snapshot')
    } finally {
      try { check?.close() } catch { /* ignore */ }
    }
    return { sizeBytes: size, sha256: sha256(fs.readFileSync(targetPath)) }
  }

  function listBackups() {
    let files = []
    try { files = fs.readdirSync(paths.backupsDir, { withFileTypes: true }) } catch { files = [] }
    const items = []
    for (const entry of files) {
      if (!entry.isFile() || !entry.name.endsWith('.db')) continue
      const stat = fs.statSync(path.join(paths.backupsDir, entry.name))
      const kind = entry.name.startsWith('pre-migrate-') ? 'migration'
        : /^topicbar-\d{8}\.db$/.test(entry.name) ? 'daily' : 'manual'
      items.push({
        name: entry.name,
        kind,
        sizeBytes: stat.size,
        mtime: stat.mtimeMs,
        createdAt: new Date(stat.mtimeMs).toISOString(),
      })
    }
    items.sort((a, b) => (b.mtime - a.mtime) || b.name.localeCompare(a.name))
    return items
  }

  function pruneBackups(protectedName = null) {
    const generated = listBackups().filter((b) => /^topicbar-\d{8}(?:-\d{6}(?:-\d+)?)?\.db$/.test(b.name))
    if (generated.length <= retention) return []
    const removed = []
    // 以 mtime 保留最新 retention 份；同一毫秒内再按名称稳定排序。
    // 本次刚创建的备份必须显式保护：mtime 并列/同秒多备份时，
    // 不能依赖名称或 mtime 推断哪一份是新的，否则会误删刚创建的文件。
    const sorted = [...generated].sort((a, b) => (b.mtime - a.mtime) || b.name.localeCompare(a.name))
    const keep = new Set()
    if (protectedName) keep.add(protectedName)
    for (const item of sorted) {
      if (keep.size >= retention) break
      keep.add(item.name)
    }
    for (const old of sorted) {
      if (keep.has(old.name)) continue
      try { fs.rmSync(path.join(paths.backupsDir, old.name), { force: true }); removed.push(old.name) } catch { /* ignore */ }
    }
    return removed
  }

  function createBackup({ at = now() } = {}) {
    const base = `topicbar-${stampFor(at)}`
    let name = `${base}.db`
    let seq = 1
    while (fs.existsSync(path.join(paths.backupsDir, name))) name = `${base}-${seq++}.db`
    const target = path.join(paths.backupsDir, name)
    const temp = `${target}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`
    try {
      makeSnapshot(temp)
      rename(temp, target)
    } catch (e) {
      try { fs.rmSync(temp, { force: true }) } catch { /* ignore */ }
      if (e?.code === 'INVALID_INPUT' || e?.code === 'CONFLICT' || e?.code === 'STORAGE_ERROR' || e?.code === 'PARSE_ERROR') throw e
      throw fail('STORAGE_ERROR', `backup failed: ${e.message}`, e)
    }
    const stat = fs.statSync(target)
    const removed = pruneBackups(name)
    return {
      name, kind: 'manual', sizeBytes: stat.size, createdAt: new Date(stat.mtimeMs).toISOString(),
      sha256: sha256(fs.readFileSync(target)), removed,
    }
  }

  function createDailyBackup({ at = now() } = {}) {
    const name = `topicbar-${dateStampFor(at)}.db`
    const target = path.join(paths.backupsDir, name)
    if (fs.existsSync(target)) {
      const stat = fs.statSync(target)
      return { name, kind: 'daily', skipped: true, created: false, sizeBytes: stat.size, createdAt: new Date(stat.mtimeMs).toISOString(), removed: [] }
    }
    const temp = `${target}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`
    try {
      makeSnapshot(temp)
      rename(temp, target)
    } catch (e) {
      try { fs.rmSync(temp, { force: true }) } catch { /* ignore */ }
      if (e?.code === 'INVALID_INPUT' || e?.code === 'CONFLICT' || e?.code === 'STORAGE_ERROR' || e?.code === 'PARSE_ERROR') throw e
      throw fail('STORAGE_ERROR', `daily backup failed: ${e.message}`, e)
    }
    const stat = fs.statSync(target)
    const removed = pruneBackups(name)
    return {
      name, kind: 'daily', skipped: false, created: true, sizeBytes: stat.size,
      createdAt: new Date(stat.mtimeMs).toISOString(), sha256: sha256(fs.readFileSync(target)), removed,
    }
  }

  function assertEmptyCurrent() {
    const db = holder.current
    if (!db) throw fail('CONFLICT', 'database is not open')
    // 新建 runtime 会自动 seed sources、写入 source 初始化事件、创建默认账号画像；它们不代表用户数据。
    const skip = new Set(['schema_migrations', 'sources', 'events', 'creator_profile'])
    for (const table of listTableNames(db)) {
      if (skip.has(table)) continue
      if (tableCount(db, table) > 0) {
        throw fail('CONFLICT', 'import requires an empty database or a new data directory')
      }
    }
    // 导入成功后会用归档 files 目录替换现有 files 目录；非空目录直接视为用户数据，
    // 必须在读取 ZIP、创建 staging 或替换数据库之前拒绝。
    if (fs.existsSync(paths.filesDir)) {
      let entries
      try { entries = fs.readdirSync(paths.filesDir) } catch (e) {
        throw fail('STORAGE_ERROR', `cannot inspect files directory: ${e.message}`, e)
      }
      if (entries.length > 0) throw fail('CONFLICT', 'import requires an empty files directory')
    }
  }

  // 共享缓存可清理条件：只包含早于 before 且未被素材、选题证据、账号作品、订阅/领域命中引用的 content_items。
  function cacheCleanupWhereClause(db) {
    const hasSubHits = Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='subscription_hits'").get())
    const subGuard = hasSubHits
      ? '\n        AND NOT EXISTS (SELECT 1 FROM subscription_hits h WHERE h.item_id = content_items.id)'
      : ''
    const hasDomainItems = Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='domain_items'").get())
    const domainGuard = hasDomainItems
      ? '\n        AND NOT EXISTS (SELECT 1 FROM domain_items di WHERE di.item_id = content_items.id)'
      : ''
    return `WHERE fetched_at < ?
        AND NOT EXISTS (SELECT 1 FROM materials m WHERE m.item_id = content_items.id)
        AND NOT EXISTS (SELECT 1 FROM topic_evidence te WHERE te.item_id = content_items.id)
        AND NOT EXISTS (SELECT 1 FROM account_works aw WHERE aw.item_id = content_items.id)${subGuard}${domainGuard}`
  }

  // 清理抓取缓存（content_items）：只删除早于 before 且未被素材、选题证据、账号作品、订阅命中引用的条目。
  // 素材/选题本身、账号、快照、订阅命中/忽略墓碑与备份均不删除。
  function cleanupCache({ before = now() } = {}) {
    const db = holder.current
    if (!db) throw fail('CONFLICT', 'database is not open')
    const at = typeof before === 'string' ? before : new Date(before).toISOString()
    if (!Number.isFinite(Date.parse(at))) throw fail('INVALID_INPUT', 'before must be an ISO timestamp')
    const whereSql = cacheCleanupWhereClause(db)
    const result = db.prepare(`DELETE FROM content_items\n      ${whereSql}`).run(at)
    return { deleted: Math.max(0, Number(result.changes ?? 0)), before: at, at: now() }
  }

  // 只读目录统计：仅统计已知根目录内的普通文件大小与数量；不跟随符号链接/联接点，不读文件内容，不返回路径/文件名/原始错误。
  function inspectDirStats(dir) {
    if (!dir || typeof dir !== 'string') return { status: 'missing', files: 0, bytes: 0 }
    let rootStat
    try {
      rootStat = fs.lstatSync(dir)
    } catch (e) {
      if (e && e.code === 'ENOENT') return { status: 'missing', files: 0, bytes: 0 }
      return { status: 'unavailable', files: null, bytes: null }
    }
    if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
      return { status: 'unavailable', files: null, bytes: null }
    }
    let files = 0
    let bytes = 0
    let partial = false
    const stack = [dir]
    while (stack.length > 0) {
      const current = stack.pop()
      let entries
      try {
        entries = fs.readdirSync(current, { withFileTypes: true })
      } catch {
        partial = true
        continue
      }
      for (const entry of entries) {
        if (entry.isSymbolicLink()) continue
        const full = path.join(current, entry.name)
        let st
        try {
          st = fs.lstatSync(full)
        } catch {
          partial = true
          continue
        }
        if (st.isSymbolicLink()) continue
        if (st.isDirectory()) {
          stack.push(full)
        } else if (st.isFile()) {
          files += 1
          bytes += Number(st.size) || 0
        }
      }
    }
    return { status: partial ? 'partial' : 'ok', files, bytes }
  }

  // 分层只读存储统计：cache 仅报可清行数（数据库删除不等于磁盘释放，bytes 置 null）。
  function storageStats({ before = now() } = {}) {
    const db = holder.current
    const atIso = typeof before === 'string' ? before : new Date(before).toISOString()
    let cache
    if (!db || !Number.isFinite(Date.parse(atIso))) {
      cache = { status: 'unavailable', rows: null, bytes: null, bytesUnknown: true, cleanable: true }
    } else {
      try {
        const whereSql = cacheCleanupWhereClause(db)
        const row = db.prepare(`SELECT COUNT(*) AS n FROM content_items\n          ${whereSql}`).get(atIso)
        cache = {
          status: 'ok',
          rows: Math.max(0, Number(row?.n ?? 0)),
          bytes: null,
          bytesUnknown: true,
          cleanable: true,
        }
      } catch {
        cache = { status: 'unavailable', rows: null, bytes: null, bytesUnknown: true, cleanable: true }
      }
    }
    const logs = { ...inspectDirStats(paths.logsDir ?? null), cleanable: true }
    const backups = { ...inspectDirStats(paths.backupsDir ?? null), cleanable: false }
    const browserProfile = { ...inspectDirStats(browserProfileDir ?? null), cleanable: false }
    return {
      cache,
      logs,
      backups,
      browserProfile,
      protectedCategories: ['materials', 'topics', 'evidence', 'history', 'accounts', 'snapshots', 'domain_hits'],
      at: new Date(now()).toISOString(),
    }
  }

  function swapDatabase({ stagedDbPath, stagedFilesDir = null }) {
    const dbPath = paths.dbPath
    const filesDir = paths.filesDir
    if (!fs.existsSync(stagedDbPath)) throw fail('STORAGE_ERROR', 'staged database is missing')
    if (stagedFilesDir !== null && !fs.existsSync(stagedFilesDir)) throw fail('STORAGE_ERROR', 'staged files directory is missing')
    if (!holder.current) throw fail('CONFLICT', 'database is not open')
    const stamp = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`
    const oldDb = `${dbPath}.swap-old-${stamp}`
    const oldFiles = `${filesDir}.swap-old-${stamp}`
    const failedFiles = `${filesDir}.swap-failed-${stamp}`
    let oldDbMoved = false
    let oldFilesMoved = false
    let newDbInstalled = false
    let newFilesInstalled = false
    try {
      holder.close()
      sidecars(dbPath)
      if (fs.existsSync(dbPath)) { rename(dbPath, oldDb); oldDbMoved = true }
      rename(stagedDbPath, dbPath); newDbInstalled = true
      if (stagedFilesDir !== null) {
        if (fs.existsSync(filesDir)) { rename(filesDir, oldFiles); oldFilesMoved = true }
        rename(stagedFilesDir, filesDir); newFilesInstalled = true
      }
      const next = openDb(dbPath)
      try {
        assertHealthy(next, 'restored database')
      } catch (e) {
        try { closeDb(next) } catch { /* ignore */ }
        throw e
      }
      holder.setCurrent(next)
      try { if (oldDbMoved) { fs.rmSync(oldDb, { force: true }); sidecars(oldDb) } } catch { /* ignore */ }
      try { if (oldFilesMoved) fs.rmSync(oldFiles, { recursive: true, force: true }) } catch { /* ignore */ }
      return next
    } catch (error) {
      // 尽力回滚：先撤掉新文件，再恢复旧 DB，最后重新打开旧连接。
      try {
        if (newFilesInstalled) {
          try { rename(filesDir, failedFiles) } catch { /* ignore */ }
          if (oldFilesMoved) { rename(oldFiles, filesDir); oldFilesMoved = false }
          try { fs.rmSync(failedFiles, { recursive: true, force: true }) } catch { /* ignore */ }
        } else if (oldFilesMoved) {
          rename(oldFiles, filesDir); oldFilesMoved = false
        }
        if (newDbInstalled) {
          sidecars(dbPath)
          try { fs.rmSync(dbPath, { force: true }) } catch { /* ignore */ }
          newDbInstalled = false
        }
        if (oldDbMoved) { rename(oldDb, dbPath); oldDbMoved = false }
        sidecars(dbPath)
        const restored = openDb(dbPath)
        holder.setCurrent(restored)
      } catch (rollbackError) {
        throw fail('STORAGE_ERROR', `database swap failed and rollback failed: ${rollbackError.message}`, error)
      }
      if (error?.code === 'PARSE_ERROR' || error?.code === 'STORAGE_ERROR') {
        throw fail(error.code, `${error.message}; original database restored`, error)
      }
      throw fail('STORAGE_ERROR', `database swap failed, original restored: ${error.message}`, error)
    }
  }

  function exportAll({ at = now() } = {}) {
    const stage = stagingDir('export')
    fs.mkdirSync(stage, { recursive: true })
    try {
      const snapshotPath = path.join(stage, 'topicbar.db')
      const snap = makeSnapshot(snapshotPath)
      const dbBuf = fs.readFileSync(snapshotPath)
      let snapDb
      try {
        snapDb = new DatabaseSync(snapshotPath, { readOnly: true })
        const schemaVersion = migrationStatus(snapDb).version
        const tables = listTableNames(snapDb)
        const dataEntries = []
        const dataInfo = {}
        const counts = {}
        const checksums = { 'db/topicbar.db': snap.sha256 }
        for (const table of tables) {
          if (!safeTableName(table)) throw fail('STORAGE_ERROR', `unsafe table name: ${table}`)
          const rows = snapDb.prepare(`SELECT * FROM ${quoteIdent(table)}`).all()
          counts[table] = rows.length
          const lines = rows.map((row) => JSON.stringify(row, (_k, v) => (v instanceof Uint8Array ? Buffer.from(v).toString('base64') : v)))
          const buf = Buffer.from(lines.length ? lines.join('\n') + '\n' : '', 'utf8')
          const zipPath = `data/${table}.jsonl`
          dataEntries.push({ name: zipPath, data: buf })
          const hash = sha256(buf)
          checksums[zipPath] = hash
          dataInfo[table] = { path: zipPath, rows: rows.length, bytes: buf.length, sha256: hash }
        }
        const files = []
        const fileEntries = []
        const fileByPath = new Map()
        let totalBytes = dbBuf.length + dataEntries.reduce((n, e) => n + e.data.length, 0)
        const filesRootReal = fs.existsSync(paths.filesDir) ? fs.realpathSync(paths.filesDir) : path.resolve(paths.filesDir)
        const browserRootReal = browserProfileDir && fs.existsSync(browserProfileDir)
          ? fs.realpathSync(browserProfileDir)
          : (browserProfileDir ? path.resolve(browserProfileDir) : null)
        const isWithin = (parent, child) => {
          const rel = path.relative(parent, child)
          return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
        }
        const overlapsBrowser = (targetReal) => {
          if (!browserRootReal) return false
          return isWithin(browserRootReal, targetReal) || isWithin(targetReal, browserRootReal)
        }
        if (browserRootReal && overlapsBrowser(filesRootReal)) {
          throw fail('CONFLICT', 'filesDir must not overlap with browserProfileDir')
        }
        if (fs.existsSync(paths.filesDir)) {
          const walk = (dir) => {
            for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
              if (d.isSymbolicLink()) continue
              const abs = path.join(dir, d.name)
              const realAbs = fs.realpathSync(abs)
              if (overlapsBrowser(realAbs)) continue
              if (d.isDirectory()) { walk(abs); continue }
              if (!d.isFile() || d.name.includes('.tmp-')) continue
              const rel = path.relative(paths.filesDir, abs).split(path.sep).join('/')
              if (!safeZipPath(rel)) throw fail('STORAGE_ERROR', `unsafe file path: ${rel}`)
              const buf = fs.readFileSync(abs)
              if (buf.length > ZIP_LIMITS.maxFileSize) throw fail('PAYLOAD_TOO_LARGE', `file too large for export: ${rel}`)
              const zipPath = `files/${rel}`
              const hash = sha256(buf)
              fileEntries.push({ name: zipPath, data: buf })
              const meta = { path: zipPath, sha256: hash, bytes: buf.length }
              files.push(meta)
              fileByPath.set(rel, meta)
              checksums[zipPath] = hash
              totalBytes += buf.length
              if (totalBytes > ZIP_LIMITS.maxTotalSize) throw fail('PAYLOAD_TOO_LARGE', 'export exceeds ZIP size limit')
            }
          }
          walk(paths.filesDir)
        }
        // 交叉核对 material_assets：防止导出包遗漏已记录的附件或携带损坏文件。
        assertAssetsMatchFiles(snapDb, (rel) => fileByPath.get(rel) ?? null, 'export', tables)
        files.sort((a, b) => a.path.localeCompare(b.path))
        const manifest = {
          format: EXPORT_FORMAT,
          version: EXPORT_VERSION,
          createdAt: new Date(at).toISOString(),
          app: { name: pluginName, version },
          schemaVersion,
          tables: counts,
          db: { path: 'db/topicbar.db', bytes: dbBuf.length, sha256: snap.sha256 },
          data: dataInfo,
          files,
          checksums,
        }
        const entries = [
          { name: 'manifest.json', data: Buffer.from(JSON.stringify(manifest, null, 2), 'utf8') },
          { name: 'db/topicbar.db', data: dbBuf },
          ...dataEntries,
          ...fileEntries,
        ]
        const zip = createZipFn(entries)
        if (zip.length > maxImportBytes) {
          throw fail('PAYLOAD_TOO_LARGE', `export zip exceeds ${maxImportBytes} byte archive limit`)
        }
        return {
          format: 'zip',
          mime: 'application/zip',
          filename: `topicbar-export-${stampFor(at)}.zip`,
          data: zip,
          manifest,
        }
      } finally {
        try { snapDb?.close() } catch { /* ignore */ }
      }
    } finally {
      try { fs.rmSync(stage, { recursive: true, force: true }) } catch { /* ignore */ }
    }
  }

  function readEntryMap(zipBuffer) {
    const list = readZip(zipBuffer)
    const map = new Map()
    for (const entry of list) {
      if (!safeZipPath(entry.name)) throw fail('INVALID_INPUT', `unsafe archive path: ${entry.name}`)
      if (map.has(entry.name)) throw fail('INVALID_INPUT', `duplicate archive entry: ${entry.name}`)
      map.set(entry.name, entry.data)
    }
    return map
  }

  function validateManifest(manifest) {
    if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) throw fail('INVALID_INPUT', 'manifest.json must be an object')
    if (manifest.format !== EXPORT_FORMAT) throw fail('INVALID_INPUT', `unsupported export format: ${manifest.format}`)
    if (manifest.version !== EXPORT_VERSION) throw fail('CONFLICT', `unsupported export version: ${manifest.version}`)
    if (!Number.isInteger(manifest.schemaVersion) || manifest.schemaVersion < 0) throw fail('INVALID_INPUT', 'invalid manifest.schemaVersion')
    if (manifest.schemaVersion > latestVersion) throw fail('CONFLICT', `export schemaVersion ${manifest.schemaVersion} is newer than supported ${latestVersion}`)
    if (!manifest.tables || typeof manifest.tables !== 'object' || Array.isArray(manifest.tables)) throw fail('INVALID_INPUT', 'invalid manifest.tables')
    for (const [table, rows] of Object.entries(manifest.tables)) {
      if (!safeTableName(table) || !Number.isSafeInteger(rows) || rows < 0) throw fail('INVALID_INPUT', `invalid manifest table count: ${table}`)
    }
    const db = manifest.db
    if (!db || db.path !== 'db/topicbar.db' || typeof db.sha256 !== 'string' || !Number.isSafeInteger(db.bytes)) throw fail('INVALID_INPUT', 'invalid manifest.db')
    if (!manifest.data || typeof manifest.data !== 'object' || Array.isArray(manifest.data)) throw fail('INVALID_INPUT', 'invalid manifest.data')
    if (!Array.isArray(manifest.files)) throw fail('INVALID_INPUT', 'invalid manifest.files')
    const files = manifest.files.map((f) => normalizeManifestFileEntry(f))
    const checksums = manifest.checksums
    if (!checksums || typeof checksums !== 'object' || Array.isArray(checksums)) throw fail('INVALID_INPUT', 'invalid manifest.checksums')
    return { ...manifest, files }
  }

  function importArchive(zipBuffer) {
    if (zipBuffer === null || zipBuffer === undefined) throw fail('INVALID_INPUT', 'import body is required')
    const buf = Buffer.isBuffer(zipBuffer) ? zipBuffer : zipBuffer instanceof Uint8Array ? Buffer.from(zipBuffer) : null
    if (!buf) throw fail('INVALID_INPUT', 'import body must be zip bytes')
    if (buf.length > maxImportBytes) throw fail('PAYLOAD_TOO_LARGE', `export zip exceeds ${maxImportBytes} byte import limit`)
    assertEmptyCurrent()
    const entries = readEntryMap(buf)
    const manifestBuf = entries.get('manifest.json')
    if (!manifestBuf) throw fail('PARSE_ERROR', 'manifest.json is missing')
    let manifest
    try { manifest = validateManifest(JSON.parse(manifestBuf.toString('utf8'))) } catch (e) {
      if (e?.code) throw e
      throw fail('PARSE_ERROR', 'manifest.json is not valid JSON', e)
    }
    const take = (zipPath, expected, label) => {
      const data = entries.get(zipPath)
      if (!data) throw fail('PARSE_ERROR', `${label}: missing archive entry ${zipPath}`)
      if (data.length !== expected.bytes) throw fail('PARSE_ERROR', `${label}: byte size mismatch for ${zipPath}`)
      if (sha256(data) !== expected.sha256) throw fail('PARSE_ERROR', `${label}: hash mismatch for ${zipPath}`)
      return data
    }
    const checksums = manifest.checksums
    for (const [p, expected] of Object.entries(checksums)) {
      if (!safeZipPath(p) || typeof expected !== 'string' || !/^[0-9a-f]{64}$/.test(expected)) throw fail('INVALID_INPUT', `invalid manifest checksum: ${p}`)
    }
    const dbBuf = take('db/topicbar.db', manifest.db, 'database')
    if (checksums['db/topicbar.db'] !== manifest.db.sha256) throw fail('INVALID_INPUT', 'manifest database checksum mismatch')
    for (const [table, info] of Object.entries(manifest.data)) {
      if (!safeTableName(table) || !info || info.path !== `data/${table}.jsonl` || typeof info.sha256 !== 'string' || !Number.isSafeInteger(info.bytes) || !Number.isSafeInteger(info.rows)) {
        throw fail('INVALID_INPUT', `invalid manifest data entry: ${table}`)
      }
      if (checksums[info.path] !== info.sha256) throw fail('INVALID_INPUT', `manifest data checksum mismatch: ${table}`)
      if (manifest.tables[table] !== info.rows) throw fail('PARSE_ERROR', `manifest row count mismatch for ${table}`)
    }
    if (Object.keys(manifest.tables).length !== Object.keys(manifest.data).length) {
      throw fail('PARSE_ERROR', 'manifest.tables and manifest.data are inconsistent')
    }
    for (const f of manifest.files) {
      if (checksums[f.path] !== f.sha256) throw fail('INVALID_INPUT', `manifest file checksum mismatch: ${f.path}`)
    }
    const expectedPaths = new Set(['db/topicbar.db'])
    for (const info of Object.values(manifest.data)) expectedPaths.add(info.path)
    for (const f of manifest.files) expectedPaths.add(f.path)
    for (const p of expectedPaths) {
      if (checksums[p] === undefined) throw fail('PARSE_ERROR', `manifest checksums missing ${p}`)
    }
    if (Object.keys(checksums).length !== expectedPaths.size) throw fail('PARSE_ERROR', 'manifest contains undefined checksum entries')
    const declared = new Set(['manifest.json', ...expectedPaths])
    for (const p of entries.keys()) {
      if (!declared.has(p)) throw fail('INVALID_INPUT', `unexpected archive entry: ${p}`)
    }
    // JSONL 行数校验（开放读取载体，不是恢复真源）。
    for (const [table, info] of Object.entries(manifest.data)) {
      const data = take(info.path, info, 'data')
      const text = data.toString('utf8')
      let rows = 0
      if (text.length) {
        const lines = text.endsWith('\n') ? text.slice(0, -1).split('\n') : text.split('\n')
        for (const line of lines) {
          if (!line.trim()) throw fail('PARSE_ERROR', `blank JSONL row in ${info.path}`)
          try { JSON.parse(line) } catch { throw fail('PARSE_ERROR', `invalid JSONL row in ${info.path}`) }
          rows++
        }
      }
      if (rows !== info.rows) throw fail('PARSE_ERROR', `JSONL row count mismatch for ${table}: ${rows} != ${info.rows}`)
    }

    const stage = stagingDir('import')
    fs.mkdirSync(stage, { recursive: true })
    const stagedDb = path.join(stage, 'topicbar.db')
    const stagedFiles = path.join(stage, 'files')
    fs.mkdirSync(stagedFiles, { recursive: true })
    let stageDb
    try {
      fs.writeFileSync(stagedDb, dbBuf)
      for (const f of manifest.files) {
        const data = take(f.path, f, 'file')
        if (!f.path.startsWith('files/')) throw fail('INVALID_INPUT', `manifest file path must be under files/: ${f.path}`)
        const rel = f.path.slice('files/'.length)
        if (!safeZipPath(rel)) throw fail('INVALID_INPUT', `unsafe staged file path: ${rel}`)
        const target = path.join(stagedFiles, ...rel.split('/'))
        fs.mkdirSync(path.dirname(target), { recursive: true })
        fs.writeFileSync(target, data)
      }
      stageDb = openDb(stagedDb)
      const status = migrationStatus(stageDb)
      if (status.version > latestVersion) throw fail('CONFLICT', `database schemaVersion ${status.version} is newer than supported ${latestVersion}`)
      // manifest 描述的是导出时的库状态；先按导出快照校验，再迁移，迁移可能改变行数（如去重合并）。
      const stageTables = listTableNames(stageDb)
      const manifestTables = new Set(Object.keys(manifest.tables))
      const undeclared = stageTables.filter((table) => !manifestTables.has(table))
      if (undeclared.length > 0) throw fail('PARSE_ERROR', `database contains undeclared tables: ${undeclared.join(', ')}`)
      for (const [table, expectedRows] of Object.entries(manifest.tables)) {
        if (!stageTables.includes(table)) throw fail('PARSE_ERROR', `database is missing table ${table}`)
        const actual = tableCount(stageDb, table)
        if (actual !== expectedRows) throw fail('PARSE_ERROR', `table row count mismatch for ${table}: ${actual} != ${expectedRows}`)
      }
      assertHealthy(stageDb, 'staged import')
      migrateDb(stageDb, { migrationsDir, dbPath: stagedDb, backupsDir: path.join(stage, 'backups'), now: new Date(now()).toISOString() })
      assertHealthy(stageDb, 'migrated staging import')
      assertAssetsMatchFiles(stageDb, fileMetaLookupForDir(stagedFiles), 'import')
      try { closeDb(stageDb); stageDb = null } catch { /* ignore */ }
      assertEmptyCurrent()
      swapDatabase({ stagedDbPath: stagedDb, stagedFilesDir: stagedFiles })
      const finalTables = tableCounts(holder.current, listTableNames(holder.current))
      return {
        ok: true,
        schemaVersion: migrationStatus(holder.current).version,
        sourceSchemaVersion: manifest.schemaVersion,
        tables: finalTables,
        files: manifest.files.length,
        bytes: manifest.db.bytes + manifest.files.reduce((n, f) => n + f.bytes, 0),
        createdAt: manifest.createdAt,
      }
    } finally {
      try { closeDb(stageDb) } catch { /* ignore */ }
      try { fs.rmSync(stage, { recursive: true, force: true }) } catch { /* ignore */ }
    }
  }

  function restoreBackup(name) {
    if (typeof name !== 'string' || path.basename(name) !== name || !/^[A-Za-z0-9._-]+\.db$/.test(name)) {
      throw fail('INVALID_INPUT', 'invalid backup name')
    }
    const backupPath = path.join(paths.backupsDir, name)
    if (!fs.existsSync(backupPath)) throw fail('NOT_FOUND', `backup not found: ${name}`)
    const stage = stagingDir('restore')
    fs.mkdirSync(stage, { recursive: true })
    const stagedDb = path.join(stage, 'topicbar.db')
    let stageDb
    try {
      fs.copyFileSync(backupPath, stagedDb)
      stageDb = openDb(stagedDb)
      const status = migrationStatus(stageDb)
      if (status.version > latestVersion) throw fail('CONFLICT', `backup schemaVersion ${status.version} is newer than supported ${latestVersion}`)
      assertHealthy(stageDb, 'backup staging')
      migrateDb(stageDb, { migrationsDir, dbPath: stagedDb, backupsDir: path.join(stage, 'backups'), now: new Date(now()).toISOString() })
      assertHealthy(stageDb, 'migrated backup staging')
      assertAssetsMatchFiles(stageDb, fileMetaLookupForDir(paths.filesDir), 'restore')
      try { closeDb(stageDb); stageDb = null } catch { /* ignore */ }
      swapDatabase({ stagedDbPath: stagedDb, stagedFilesDir: null })
      return {
        restored: true, name, schemaVersion: migrationStatus(holder.current).version,
        sourceSchemaVersion: status.version, sizeBytes: fs.statSync(backupPath).size,
      }
    } finally {
      try { closeDb(stageDb) } catch { /* ignore */ }
      try { fs.rmSync(stage, { recursive: true, force: true }) } catch { /* ignore */ }
    }
  }

  return {
    latestVersion,
    listBackups,
    createBackup,
    createDailyBackup,
    pruneBackups,
    cleanupCache,
    storageStats,
    exportAll,
    importArchive,
    restoreBackup,
    assertEmptyCurrent,
  }
}
