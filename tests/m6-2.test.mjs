import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { createRuntime } from '../lib/index.js'
import { createZip, readZip, assertZipLimits } from '../lib/infra/files/zip.js'
import { createBackupScheduler } from '../lib/infra/backup/backup-scheduler.js'
import { readMigrations } from '../lib/infra/sqlite/migrate.js'

function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'tb-m62-')) }
function cleanup(...dirs) { for (const d of dirs) { try { fs.rmSync(d, { recursive: true, force: true }) } catch { /* ignore */ } } }
const OWNER = { principal: { kind: 'owner' } }
function resObj() {
  return {
    statusCode: 0, body: null, raw: null, headers: null,
    writeHead(s, h) { this.statusCode = s; this.headers = h },
    end(x) {
      if (Buffer.isBuffer(x) || x instanceof Uint8Array) { this.raw = Buffer.from(x); return }
      const text = String(x ?? '')
      try { this.body = JSON.parse(text) } catch { this.body = text }
    },
  }
}
function seed(rt) {
  const material = rt.services.library.createText({ title: '导出素材', text: '可回环的正文', tags: ['验证'] })
  const file = rt.services.library.uploadFile({ name: 'verify.txt', mime: 'text/plain', data: Buffer.from('verify-file-content') })
  const topic = rt.services.topics.create({ title: '导出选题', evidence: [{ materialId: material.id, quote: '可回环的正文' }] })
  rt.services.settings.set({ uiPrefs: { theme: 'dark', density: 'compact' } })
  return { material, file, topic }
}
function entriesOf(zip) {
  return readZip(zip).map((e) => ({ name: e.name, data: e.data }))
}
function repack(zip, mutate) {
  const entries = entriesOf(zip)
  const manifest = JSON.parse(entries.find((e) => e.name === 'manifest.json').data.toString('utf8'))
  const next = mutate({ entries, manifest }) ?? entries
  const index = next.findIndex((e) => e.name === 'manifest.json')
  next[index] = { name: 'manifest.json', data: Buffer.from(JSON.stringify(manifest)) }
  return createZip(next)
}
function sha256(buf) { return createHash('sha256').update(buf).digest('hex') }
// 手工构造 v2 导出（只有 0001+0002 迁移，没有 v3 的 topic_evidence 重建），用于验证旧 schema 导入时在 staging 迁移。
function legacyV2Zip(dir) {
  const dbPath = path.join(dir, 'legacy.db')
  const db = new DatabaseSync(dbPath)
  try {
    db.exec(`CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, checksum TEXT NOT NULL, applied_at TEXT NOT NULL) STRICT;`)
    for (const m of readMigrations().filter((x) => x.version <= 2)) {
      db.exec(m.sql)
      db.prepare('INSERT INTO schema_migrations (version, name, checksum, applied_at) VALUES (?, ?, ?, ?)')
        .run(m.version, m.name, m.checksum, '2026-12-01T00:00:00.000Z')
    }
  } finally { db.close() }
  const snap = fs.readFileSync(dbPath)
  const db2 = new DatabaseSync(dbPath, { readOnly: true })
  const tables = {}
  const data = {}
  const checksums = { 'db/topicbar.db': sha256(snap) }
  const entries = [{ name: 'db/topicbar.db', data: snap }]
  try {
    const names = db2.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name`).all().map((r) => r.name).filter((n) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(n) && !n.startsWith('content_fts') && !n.startsWith('material_fts'))
    for (const table of names) {
      const rows = db2.prepare(`SELECT * FROM "${table}"`).all()
      const text = rows.length ? rows.map((r) => JSON.stringify(r)).join('\n') + '\n' : ''
      const buf = Buffer.from(text, 'utf8')
      const zipPath = `data/${table}.jsonl`
      entries.push({ name: zipPath, data: buf })
      tables[table] = rows.length
      data[table] = { path: zipPath, rows: rows.length, bytes: buf.length, sha256: sha256(buf) }
      checksums[zipPath] = sha256(buf)
    }
  } finally { db2.close() }
  const manifest = {
    format: 'topicbar-export', version: 1, createdAt: '2026-12-01T00:00:00.000Z',
    app: { name: 'dsh-topicbar', version: '1.0.0' }, schemaVersion: 2,
    tables, db: { path: 'db/topicbar.db', bytes: snap.length, sha256: sha256(snap) },
    data, files: [], checksums,
  }
  entries.unshift({ name: 'manifest.json', data: Buffer.from(JSON.stringify(manifest)) })
  return createZip(entries)
}

test('M6.2 备份：手动命名/同日去重/retention 清理/每日自动备份不重复', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir }, { backupRetention: 2, backupInitialDelayMs: 60000 })
  try {
    const list0 = rt.services.data.listBackups()
    assert.equal(list0.retention, 2)
    const b1 = rt.services.data.createBackup()
    const b2 = rt.services.data.createBackup()
    assert.match(b1.name, /^topicbar-\d{8}-\d{6}(?:-\d+)?\.db$/)
    assert.notEqual(b1.name, b2.name)
    assert.equal(b1.kind, 'manual')
    const auto1 = rt.services.data.autoBackup()
    assert.equal(auto1.created, true)
    assert.match(auto1.name, /^topicbar-\d{8}\.db$/)
    const auto2 = rt.services.data.autoBackup()
    assert.equal(auto2.created, false)
    assert.equal(auto2.skipped, true)
    const b3 = rt.services.data.createBackup()
    assert.equal(rt.services.data.listBackups().total, 2)
    assert.equal(b3.removed.length, 1)
    const names = rt.services.data.listBackups().items.map((b) => b.name)
    assert.ok(names.includes(b1.name) === false || names.includes(b2.name) === false)
    assert.throws(() => rt.services.data.restoreBackup(b2.name, {}), (e) => e.code === 'INVALID_INPUT')
  } finally {
    await rt.dispose()
    cleanup(dir)
  }
})

test('M6.2 备份：restore 必须确认，错误名称/不存在文件被拒，成功恢复回到备份点', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  try {
    const keep = rt.services.library.createText({ title: '备份时素材', text: 'old' })
    const backup = rt.services.data.createBackup()
    const later = rt.services.library.createText({ title: '备份后素材', text: 'new' })
    assert.throws(() => rt.services.data.restoreBackup(backup.name), (e) => e.code === 'INVALID_INPUT')
    assert.throws(() => rt.services.data.restoreBackup(backup.name, { confirm: false }), (e) => e.code === 'INVALID_INPUT')
    assert.throws(() => rt.services.data.restoreBackup('../x.db', { confirm: true }), (e) => e.code === 'INVALID_INPUT')
    assert.throws(() => rt.services.data.restoreBackup('missing.db', { confirm: true }), (e) => e.code === 'NOT_FOUND')
    const out = rt.services.data.restoreBackup(backup.name, { confirm: backup.name })
    assert.equal(out.restored, true)
    assert.equal(out.name, backup.name)
    assert.equal(rt.services.library.get(keep.id).title, '备份时素材')
    assert.throws(() => rt.services.library.get(later.id), (e) => e.code === 'NOT_FOUND')
    assert.ok(rt.services.settings.health().ok)
  } finally {
    await rt.dispose()
    cleanup(dir)
  }
})

test('M6.2 备份：相同 mtime + retention=1 仍保留刚创建的备份', async () => {
  const dir = tmpDir()
  const fixed = new Date('2026-12-29T01:02:03.000Z')
  const rt = createRuntime({ dataDir: dir }, {
    backupRetention: 1,
    backupInitialDelayMs: 60000,
    dataManagerOptions: {
      rename(from, to) {
        fs.renameSync(from, to)
        fs.utimesSync(to, fixed, fixed)
      },
    },
  })
  try {
    const b1 = rt.services.data.createBackup()
    const b2 = rt.services.data.createBackup()
    assert.notEqual(b1.name, b2.name)
    assert.equal(rt.services.data.listBackups().total, 1)
    assert.deepEqual(rt.services.data.listBackups().items.map((b) => b.name), [b2.name])
    assert.equal(b2.sha256.length, 64)
    const daily = rt.services.data.autoBackup()
    assert.equal(daily.created, true)
    assert.ok(fs.existsSync(path.join(dir, 'backups', daily.name)))
    assert.deepEqual(rt.services.data.listBackups().items.map((b) => b.name), [daily.name])
    assert.equal(rt.services.data.listBackups().total, 1)
  } finally {
    await rt.dispose()
    cleanup(dir)
  }
})

test('M6.2 备份：restore 原子替换失败会回滚并保持旧库可用', async () => {
  const dir = tmpDir()
  let rt
  try {
    rt = createRuntime({ dataDir: dir })
    const keep1 = rt.services.library.createText({ title: '原数据一', text: 'one' })
    const backup = rt.services.data.createBackup()
    const keep2 = rt.services.library.createText({ title: '原数据二', text: 'two' })
    await rt.dispose()
    let calls = 0
    rt = createRuntime({ dataDir: dir }, {
      dataManagerOptions: {
        rename(from, to) {
          calls++
          if (calls === 2) throw new Error('injected rename failure')
          return fs.renameSync(from, to)
        },
      },
    })
    assert.throws(() => rt.services.data.restoreBackup(backup.name, { confirm: true }), (e) => e.code === 'STORAGE_ERROR')
    assert.equal(rt.services.library.get(keep1.id).title, '原数据一')
    assert.equal(rt.services.library.get(keep2.id).title, '原数据二')
    assert.equal(rt.services.settings.health().ok, true)
    await rt.dispose()
    rt = createRuntime({ dataDir: dir })
    assert.equal(rt.services.library.get(keep1.id).title, '原数据一')
    assert.equal(rt.services.library.get(keep2.id).title, '原数据二')
  } finally {
    try { await rt?.dispose() } catch { /* ignore */ }
    cleanup(dir)
  }
})

test('M6.2 导出：全量 zip 含 manifest/db/JSONL/files，且校验和一致', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  try {
    const { material, file, topic } = seed(rt)
    const out = rt.services.data.exportScope({ scope: 'all', format: 'zip' })
    assert.equal(out.format, 'zip')
    assert.equal(out.mime, 'application/zip')
    assert.match(out.filename, /^topicbar-export-\d{8}-\d{6}\.zip$/)
    const entries = entriesOf(out.data)
    const names = entries.map((e) => e.name)
    assert.ok(names.includes('manifest.json'))
    assert.ok(names.includes('db/topicbar.db'))
    assert.ok(names.includes('data/settings.jsonl'))
    assert.ok(names.includes('data/materials.jsonl'))
    assert.ok(names.some((n) => n.startsWith('files/')))
    const manifest = JSON.parse(entries.find((e) => e.name === 'manifest.json').data.toString('utf8'))
    assert.equal(manifest.format, 'topicbar-export')
    assert.equal(manifest.version, 1)
    assert.equal(manifest.schemaVersion, 5)
    assert.equal(manifest.tables.materials, rt.repos.materials.list({ limit: 100 }).length)
    assert.equal(manifest.tables.topics, 1)
    assert.ok(manifest.tables.topic_evidence >= 1)
    assert.equal(manifest.data.materials.rows, manifest.tables.materials)
    assert.ok(manifest.files.length >= 1)
    assert.equal(manifest.files[0].path.startsWith('files/'), true)
    assert.equal(manifest.checksums['db/topicbar.db'], manifest.db.sha256)
    for (const f of manifest.files) assert.match(manifest.checksums[f.path], /^[0-9a-f]{64}$/)
    // JSONL 内容与真实素材/选题可对应，而不是空壳。
    const materialRows = rt.services.data.exportScope({ scope: 'materials' })
    assert.ok(materialRows.data.includes(material.title))
    assert.ok(rt.services.library.get(file.id).assets.length === 1)
    assert.ok(rt.services.topics.get(topic.id).evidence.length === 1)
  } finally {
    await rt.dispose()
    cleanup(dir)
  }
})

test('M6.2 导入：新 dataDir 回环恢复素材/证据/设置/文件，且可继续运行', async () => {
  const src = tmpDir()
  const dst = tmpDir()
  const a = createRuntime({ dataDir: src })
  let b
  try {
    const { material, file, topic } = seed(a)
    const zip = a.services.data.exportScope({ scope: 'all' }).data
    await a.dispose()
    b = createRuntime({ dataDir: dst })
    const imported = b.services.data.importArchive(zip)
    assert.equal(imported.ok, true)
    assert.equal(imported.files, 1)
    assert.equal(imported.schemaVersion, 5)
    assert.equal(imported.tables.materials, 2) // 文本素材 + 上传文件素材
    assert.equal(b.services.library.get(material.id).title, '导出素材')
    assert.equal(b.services.library.get(file.id).title, 'verify.txt')
    const assets = b.services.library.get(file.id).assets
    assert.equal(assets.length, 1)
    const stored = fs.readFileSync(path.join(dst, 'files', assets[0].path))
    assert.equal(stored.toString('utf8'), 'verify-file-content')
    assert.equal(b.services.topics.get(topic.id).title, '导出选题')
    assert.equal(b.services.topics.get(topic.id).evidence.length, 1)
    assert.deepEqual(b.services.settings.get().uiPrefs, { theme: 'dark', density: 'compact' })
    assert.equal(b.services.settings.health().ok, true)
    // 导入后仍可写入并生成新事件，不能因 holder 替换而坏掉。
    const next = b.services.library.createText({ title: '导入后新增', text: 'after' })
    assert.equal(b.services.library.get(next.id).title, '导入后新增')
    assert.equal(b.services.library.list({ q: '导入后新增' }).total, 1)
  } finally {
    try { await a.dispose() } catch { /* ignore */ }
    try { await b?.dispose() } catch { /* ignore */ }
    cleanup(src, dst)
  }
})

test('M6.2 导入：非空数据库拒绝；失败不改动已有数据', async () => {
  const src = tmpDir(); const dst = tmpDir()
  const a = createRuntime({ dataDir: src })
  let b
  try {
    seed(a)
    const zip = a.services.data.exportScope({ scope: 'all' }).data
    b = createRuntime({ dataDir: dst })
    const keep = b.services.library.createText({ title: '目标已有数据', text: 'keep' })
    assert.throws(() => b.services.data.importArchive(zip), (e) => e.code === 'CONFLICT')
    assert.equal(b.services.library.get(keep.id).title, '目标已有数据')
    assert.equal(b.services.library.list({ q: '导出素材' }).total, 0)
  } finally {
    await a.dispose()
    try { await b?.dispose() } catch { /* ignore */ }
    cleanup(src, dst)
  }
})

test('M6.2 导入：旧 schema v2 在 staging 迁移到 v3，然后才替换运行库', async () => {
  const legacy = tmpDir(); const dst = tmpDir()
  let rt
  try {
    const zip = legacyV2Zip(legacy)
    rt = createRuntime({ dataDir: dst })
    const out = rt.services.data.importArchive(zip)
    assert.equal(out.ok, true)
    assert.equal(out.sourceSchemaVersion, 2)
    assert.equal(out.schemaVersion, 5)
    assert.equal(rt.services.settings.health().ok, true)
    assert.equal(rt.services.settings.health().db.migrations, 5)
    // 迁移后 schema 可用（v3 的 topic_evidence RESTRICT 与新业务写入）
    const m = rt.services.library.createText({ title: '旧库导入后素材', text: 'after-legacy' })
    const t = rt.services.topics.create({ title: '旧库导入后选题', evidence: [{ materialId: m.id, quote: 'after-legacy' }] })
    assert.equal(rt.services.topics.get(t.id).title, '旧库导入后选题')
  } finally {
    try { await rt?.dispose() } catch { /* ignore */ }
    cleanup(legacy, dst)
  }
})

test('M6.2 WAL：未 checkpoint 的 WAL 数据可一致性导出/导入，恢复失败保留 WAL 原库', async () => {
  const src = tmpDir(); const dst = tmpDir()
  let rt; let rt2
  let injected = false; let renameCalls = 0
  const rename = (from, to) => {
    if (injected) {
      renameCalls++
      // restore: 1) db->old, 2) stagedDb->db（失败），3) 回滚 old->db
      if (renameCalls === 2) throw new Error('injected WAL restore failure')
    }
    return fs.renameSync(from, to)
  }
  try {
    rt = createRuntime({ dataDir: src }, { dataManagerOptions: { rename } })
    // 关闭自动 checkpoint，确保快照时正文仍在 -wal 而非主库文件。
    rt.db.exec('PRAGMA wal_autocheckpoint = 0')
    const inWal = rt.services.library.createText({ title: 'WAL 未 checkpoint', text: 'wal-only-body' })
    const walPath = path.join(src, 'topicbar.db-wal')
    assert.ok(fs.existsSync(walPath) && fs.statSync(walPath).size > 0)
    const zip = rt.services.data.exportScope({ scope: 'all' }).data
    rt2 = createRuntime({ dataDir: dst })
    const out = rt2.services.data.importArchive(zip)
    assert.equal(out.ok, true)
    assert.equal(rt2.services.library.get(inWal.id).title, 'WAL 未 checkpoint')
    await rt2.dispose(); rt2 = null

    const backup = rt.services.data.createBackup()
    const afterBackup = rt.services.library.createText({ title: 'WAL 备份后数据', text: 'must-survive-wal-rollback' })
    // 备份后再写一条，确认 restore 失败回滚时既保留备份点之后的 WAL 数据，也不留半新半旧状态。
    injected = true
    assert.throws(() => rt.services.data.restoreBackup(backup.name, { confirm: true }), (e) => e.code === 'STORAGE_ERROR')
    assert.equal(rt.services.library.get(inWal.id).title, 'WAL 未 checkpoint')
    assert.equal(rt.services.library.get(afterBackup.id).title, 'WAL 备份后数据')
  } finally {
    try { await rt2?.dispose() } catch { /* ignore */ }
    try { await rt?.dispose() } catch { /* ignore */ }
    cleanup(src, dst)
  }
})

test('M6.2 导入：manifest/校验和/条目校验错误码', async () => {
  const src = tmpDir(); const dst = tmpDir()
  const a = createRuntime({ dataDir: src })
  let b
  try {
    seed(a)
    const zip = a.services.data.exportScope({ scope: 'all' }).data
    b = createRuntime({ dataDir: dst })
    // 空库非法 ZIP：必须真正进入 ZIP 解析并以 PARSE_ERROR 拒绝，而不是 CONFLICT。
    assert.throws(() => b.services.data.importArchive(Buffer.from('not a zip')), (e) => e.code === 'PARSE_ERROR')
    const tryImport = (bad) => {
      // 每次失败后目标保持空库，可以重试；但 import 失败不会污染用户表。
      assert.throws(() => b.services.data.importArchive(bad), (e) => ['INVALID_INPUT', 'CONFLICT', 'PARSE_ERROR', 'STORAGE_ERROR'].includes(e.code))
    }
    tryImport(repack(zip, ({ manifest }) => { manifest.format = 'other' }))
    tryImport(repack(zip, ({ manifest }) => { manifest.version = 99 }))
    tryImport(repack(zip, ({ manifest }) => { manifest.schemaVersion = 999 }))
    // 篡改 db 数据 → hash mismatch
    tryImport(repack(zip, ({ entries }) => {
      const e = entries.find((x) => x.name === 'db/topicbar.db')
      const copy = Buffer.from(e.data); copy[Math.max(0, copy.length - 1)] ^= 0xff
      e.data = copy
    }))
    // 未声明条目
    tryImport(repack(zip, ({ entries }) => { entries.push({ name: 'data/rogue.jsonl', data: Buffer.from('{}\n') }) }))
    // 缺少文件条目
    tryImport(repack(zip, ({ entries }) => entries.filter((e) => !e.name.startsWith('files/'))))
    // 行数与表不一致
    tryImport(repack(zip, ({ manifest }) => { manifest.tables.events = (manifest.tables.events ?? 0) + 1 }))
    // 重复条目
    const dupEntries = entriesOf(zip); dupEntries.push({ name: 'manifest.json', data: dupEntries.find((e) => e.name === 'manifest.json').data })
    assert.throws(() => b.services.data.importArchive(createZip(dupEntries)), (e) => e.code === 'INVALID_INPUT')
    assert.equal(b.services.library.list({ q: '导出素材' }).total, 0)
  } finally {
    await a.dispose()
    try { await b?.dispose() } catch { /* ignore */ }
    cleanup(src, dst)
  }
})

test('M6.2 导入：非空 files 目录被拒绝且原文件不变', async () => {
  const src = tmpDir(); const dst = tmpDir()
  const a = createRuntime({ dataDir: src })
  let b
  try {
    seed(a)
    const zip = a.services.data.exportScope({ scope: 'all' }).data
    b = createRuntime({ dataDir: dst })
    const keepPath = path.join(dst, 'files', 'keep.txt')
    fs.writeFileSync(keepPath, 'must-not-be-deleted')
    assert.throws(() => b.services.data.importArchive(zip), (e) => e.code === 'CONFLICT')
    assert.equal(fs.readFileSync(keepPath, 'utf8'), 'must-not-be-deleted')
    assert.equal(b.services.library.list({ q: '导出素材' }).total, 0)
    assert.equal(b.services.settings.health().ok, true)
  } finally {
    await a.dispose()
    try { await b?.dispose() } catch { /* ignore */ }
    cleanup(src, dst)
  }
})

test('M6.2 导入：manifest 与 DB 表集合不一致被拒绝', async () => {
  const src = tmpDir(); const dst = tmpDir()
  const a = createRuntime({ dataDir: src })
  let b
  try {
    seed(a)
    // 运行时库中存在一个 manifest 未声明的业务表（extra_note）。
    a.db.exec('CREATE TABLE extra_note (id TEXT PRIMARY KEY, body TEXT) STRICT')
    a.db.prepare('INSERT INTO extra_note (id, body) VALUES (?, ?)').run('n1', 'undeclared')
    const zip = a.services.data.exportScope({ scope: 'all' }).data
    b = createRuntime({ dataDir: dst })

    // manifest 缺表：实际 DB 仍有 events。
    const missing = repack(zip, ({ entries, manifest }) => {
      delete manifest.tables.events
      delete manifest.data.events
      delete manifest.checksums['data/events.jsonl']
      return entries.filter((e) => e.name !== 'data/events.jsonl')
    })
    assert.throws(() => b.services.data.importArchive(missing), (e) => e.code === 'PARSE_ERROR')

    // DB 多表：DB 里存在 extra_note，但 manifest 完全没有声明。
    const undeclared = repack(zip, ({ entries, manifest }) => {
      delete manifest.tables.extra_note
      delete manifest.data.extra_note
      delete manifest.checksums['data/extra_note.jsonl']
      return entries.filter((e) => e.name !== 'data/extra_note.jsonl')
    })
    assert.throws(() => b.services.data.importArchive(undeclared), (e) => e.code === 'PARSE_ERROR')

    // manifest 多表：声明了 DB 中不存在的零行表 ghost。
    const ghost = repack(zip, ({ entries, manifest }) => {
      const empty = Buffer.alloc(0)
      manifest.tables.ghost = 0
      manifest.data.ghost = { path: 'data/ghost.jsonl', rows: 0, bytes: 0, sha256: sha256(empty) }
      manifest.checksums['data/ghost.jsonl'] = sha256(empty)
      entries.push({ name: 'data/ghost.jsonl', data: empty })
      return entries
    })
    assert.throws(() => b.services.data.importArchive(ghost), (e) => e.code === 'PARSE_ERROR')

    assert.equal(b.services.library.list({ q: '导出素材' }).total, 0)
    assert.equal(b.services.settings.health().ok, true)
  } finally {
    await a.dispose()
    try { await b?.dispose() } catch { /* ignore */ }
    cleanup(src, dst)
  }
})

test('M6.2 导入：原子替换失败（files 步骤）回滚，原库仍可继续导入', async () => {
  const src = tmpDir(); const dst = tmpDir()
  const a = createRuntime({ dataDir: src })
  let b
  try {
    seed(a)
    const zip = a.services.data.exportScope({ scope: 'all' }).data
    let calls = 0
    b = createRuntime({ dataDir: dst }, {
      dataManagerOptions: {
        rename(from, to) {
          calls++
          if (calls === 4) throw new Error('injected files rename failure')
          return fs.renameSync(from, to)
        },
      },
    })
    assert.throws(() => b.services.data.importArchive(zip), (e) => e.code === 'STORAGE_ERROR')
    assert.equal(b.services.library.list({ q: '导出素材' }).total, 0)
    assert.equal(b.services.settings.health().ok, true)
    assert.equal(b.services.settings.get().dataDir, dst)
    await b.dispose()
    b = createRuntime({ dataDir: dst })
    assert.equal(b.services.library.list({ q: '导出素材' }).total, 0)
    const imported = b.services.data.importArchive(zip)
    assert.equal(imported.ok, true)
    assert.equal(b.services.library.list({ q: '导出素材' }).total, 1)
  } finally {
    await a.dispose()
    try { await b?.dispose() } catch { /* ignore */ }
    cleanup(src, dst)
  }
})

test('M6.2 ZIP 限额：路径穿越、压缩比、文件数被拒绝', () => {
  assert.throws(() => assertZipLimits([{ name: '../x', size: 1, compressedSize: 1 }]), (e) => e.code === 'INVALID_INPUT')
  assert.throws(() => assertZipLimits([{ name: '/abs', size: 1, compressedSize: 1 }]), (e) => e.code === 'INVALID_INPUT')
  assert.throws(() => assertZipLimits([{ name: 'C:/x', size: 1, compressedSize: 1 }]), (e) => e.code === 'INVALID_INPUT')
  assert.throws(() => assertZipLimits([{ name: 'bomb', size: 100000, compressedSize: 1 }]), (e) => e.code === 'PAYLOAD_TOO_LARGE')
  assert.throws(() => assertZipLimits(Array.from({ length: 20001 }, (_, i) => ({ name: `f${i}`, size: 0, compressedSize: 0 }))), (e) => e.code === 'PAYLOAD_TOO_LARGE')
  const bomb = createZip([{ name: 'bomb.txt', data: Buffer.alloc(200000, 0) }])
  assert.throws(() => readZip(bomb, { limits: { maxFiles: 20000, maxFileSize: 100000, maxTotalSize: 100000, maxCompressionRatio: 100 } }), (e) => e.code === 'PAYLOAD_TOO_LARGE')
})

test('M6.2 备份调度：初始延迟触发、重复 tick 不重叠、stop 后停止', async () => {
  let calls = 0
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const s = createBackupScheduler({
    createDailyBackup: async () => { calls++; await gate; return { name: 'x', created: true } },
    intervalMs: 10, initialDelayMs: 5,
  })
  try {
    s.start()
    await new Promise((r) => setTimeout(r, 30))
    assert.equal(calls, 1)
    assert.equal(s.getStatus().busy, true)
    const p = s.tick()
    assert.equal(await p, null) // 单飞
    release()
    await new Promise((r) => setTimeout(r, 25))
    assert.ok(calls >= 2)
  } finally {
    release()
    await s.stop()
  }
  const after = calls
  await new Promise((r) => setTimeout(r, 30))
  assert.equal(calls, after)
  assert.equal(s.getStatus().running, false)
})

test('M6.2 API：backups/export/import/restore 路由与 owner 鉴权', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  try {
    const { material } = seed(rt)
    let res = resObj()
    await rt.handle({ method: 'POST', url: '/topicbar/api/backups', body: {} }, res, OWNER)
    assert.equal(res.statusCode, 200)
    const backup = res.body.data
    assert.match(backup.name, /^topicbar-/)
    res = resObj()
    await rt.handle({ method: 'GET', url: '/topicbar/api/backups' }, res, OWNER)
    assert.equal(res.statusCode, 200)
    assert.ok(res.body.data.items.some((b) => b.name === backup.name))
    // 非 owner 拒绝
    res = resObj()
    await rt.handle({ method: 'GET', url: '/topicbar/api/backups' }, res, { principal: { kind: 'guest' } })
    assert.equal(res.statusCode, 403)
    // 全量导出原始 zip
    res = resObj()
    await rt.handle({ method: 'POST', url: '/topicbar/api/export', body: { scope: 'all' } }, res, OWNER)
    assert.equal(res.statusCode, 200)
    assert.equal(res.headers['content-type'], 'application/zip')
    assert.ok(Buffer.isBuffer(res.raw) && res.raw.length > 100)
    const zip = res.raw
    // 新增数据后 restore（必须带 confirm）
    rt.services.library.createText({ title: '恢复前新增', text: 'gone' })
    res = resObj()
    await rt.handle({ method: 'POST', url: `/topicbar/api/backups/${encodeURIComponent(backup.name)}/restore`, body: { confirm: true } }, res, OWNER)
    assert.equal(res.statusCode, 200)
    assert.equal(res.body.data.restored, true)
    assert.equal(rt.services.library.list({ q: '恢复前新增' }).total, 0)
    assert.equal(rt.services.library.list({ q: '导出素材' }).total, 1)
    // 导入：新目录 runtime，raw 请求体
    const dst = tmpDir()
    const rb = createRuntime({ dataDir: dst })
    try {
      res = resObj()
      await rb.handle({ method: 'POST', url: '/topicbar/api/import', body: zip }, res, OWNER)
      assert.equal(res.statusCode, 200)
      assert.equal(res.body.data.ok, true)
      assert.equal(rb.services.library.get(material.id).title, '导出素材')
      // 非字节 raw body 报错
      const bad = createRuntime({ dataDir: tmpDir() })
      try {
        res = resObj()
        await bad.handle({ method: 'POST', url: '/topicbar/api/import', body: {} }, res, OWNER)
        assert.equal(res.statusCode, 400)
        assert.equal(res.body.error.code, 'INVALID_INPUT')
      } finally { await bad.dispose() }
    } finally { await rb.dispose(); cleanup(dst) }
  } finally {
    await rt.dispose()
    cleanup(dir)
  }
})

test('M6.2 工具：topicbar_settings 的 backup/backups/restore/export-all/import', async () => {
  const dir = tmpDir(); const dst = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  let rb
  try {
    const { material } = seed(rt)
    const tool = rt.tools.find((t) => t.name === 'topicbar_settings')
    assert.ok(tool)
    const backupOut = await tool.execute({ action: 'backup' }, {})
    assert.equal(backupOut.ok, true)
    const backup = backupOut.data
    const listOut = await tool.execute({ action: 'backups' }, {})
    assert.equal(listOut.ok, true)
    assert.ok(listOut.data.items.some((b) => b.name === backup.name))
    // 新增后无 confirm 恢复必须拒绝；带 confirm 恢复回到备份点
    rt.services.library.createText({ title: '工具恢复前新增', text: 'gone' })
    const bad = await tool.execute({ action: 'restore', name: backup.name }, {})
    assert.equal(bad.ok, false)
    assert.equal(bad.error.code, 'INVALID_INPUT')
    const good = await tool.execute({ action: 'restore', name: backup.name, confirm: true }, {})
    assert.equal(good.ok, true)
    assert.equal(good.data.restored, true)
    assert.equal(rt.services.library.list({ q: '工具恢复前新增' }).total, 0)
    // 全量导出 base64 → 新目录工具导入
    const exportOut = await tool.execute({ action: 'export-all' }, {})
    assert.equal(exportOut.ok, true)
    assert.equal(exportOut.data.format, 'zip')
    const zip = Buffer.from(exportOut.data.base64, 'base64')
    assert.ok(zip.length > 100)
    assert.equal(exportOut.data.bytes, zip.length)
    rb = createRuntime({ dataDir: dst })
    const rbTool = rb.tools.find((t) => t.name === 'topicbar_settings')
    const importOut = await rbTool.execute({ action: 'import', data: zip.toString('base64') }, {})
    assert.equal(importOut.ok, true)
    assert.equal(rb.services.library.get(material.id).title, '导出素材')
    const noData = await rbTool.execute({ action: 'import' }, {})
    assert.equal(noData.ok, false)
    assert.equal(noData.error.code, 'INVALID_INPUT')
  } finally {
    await rt.dispose()
    try { await rb?.dispose() } catch { /* ignore */ }
    cleanup(dir, dst)
  }
})
