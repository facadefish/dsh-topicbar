import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createRuntime } from '../lib/index.js'
import { normalizeRawItem } from '../lib/adapters/normalizer.js'
import { createSearchService } from '../lib/app/search-service.js'
import { readMigrations, migrate } from '../lib/infra/sqlite/migrate.js'

function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'tb-m66-')) }
function cleanup(dir) { try { fs.rmSync(dir, { recursive: true, force: true }) } catch { /* ignore */ } }

function upsertPair(rt) {
  const a = normalizeRawItem({ title: '同一篇内容', bodyMd: '同一正文', authorName: '同一作者', url: 'https://a.example/1', publishedAt: '2026-01-01T00:00:00.000Z' }, 'bilibili')
  const b = normalizeRawItem({ title: '同一篇内容', bodyMd: '同一正文', authorName: '同一作者', url: 'https://b.example/1', publishedAt: '2026-01-02T00:00:00.000Z' }, 'v2ex')
  assert.notEqual(a.id, b.id)
  assert.equal(a.dedupe_group, a.content_hash)
  assert.equal(a.dedupe_group, b.dedupe_group)
  rt.repos.items.upsert(a); rt.repos.items.upsert(b)
  return { a, b }
}

test('M6.6 dedupe: normalizer 同内容跨平台同组，详情合并展示', async () => {
  const dir = tmpDir(); const rt = createRuntime({ dataDir: dir })
  try {
    const { a, b } = upsertPair(rt)
    const detailA = rt.services.read.getItem(a.id)
    assert.equal(detailA.mergedItems.length, 1)
    assert.equal(detailA.mergedItems[0].id, b.id)
    assert.equal(detailA.duplicateCount, 1)
    const detailB = rt.services.read.getItem(b.id)
    assert.equal(detailB.mergedItems[0].id, a.id)
  } finally { await rt.dispose(); cleanup(dir) }
})

test('M6.6 dedupe: 搜索跨源同内容折叠为一条并保留重复数', async () => {
  const rows = [{ title: '重复搜索内容', bodyMd: '正文', authorName: '作者', url: 'https://a.example/s', publishedAt: '2026-01-01T00:00:00.000Z' }]
  const adapter = (id, platform) => ({ meta: { id, platform, name: id, auth: 'none' }, search: async () => rows })
  const svc = createSearchService({ searchRegistry: { list: () => [adapter('s1', 'bilibili'), adapter('s2', 'v2ex')] } })
  const res = await svc.search({ query: '重复搜索内容', limit: 10 })
  assert.equal(res.total, 1)
  assert.equal(res.items.length, 1)
  assert.equal(res.items[0].duplicate_count, 1)
})

test('M6.6 dedupe: 收藏折叠到同一素材，列表合计 1 条并合并详情', async () => {
  const dir = tmpDir(); const rt = createRuntime({ dataDir: dir })
  try {
    const { a, b } = upsertPair(rt)
    const fav = rt.services.library.favoriteItem({ itemId: b.id, note: '从重复源收藏' })
    assert.equal(fav.created, true)
    assert.equal(fav.itemId, a.id, '应落到最早主条目')
    const again = rt.services.library.favoriteItem({ itemId: a.id, note: '更新备注' })
    assert.equal(again.created, false)
    assert.equal(again.materialId, fav.materialId)
    rt.repos.materials.create({ itemId: b.id, type: 'link', title: '重复来源素材', sourceUrl: b.canonical_url })
    const list = rt.services.library.list({ limit: 50 })
    assert.equal(list.total, 1)
    assert.equal(list.items[0].duplicateCount, 1)
    assert.equal(list.items[0].mergedMaterials.length, 1)
    assert.equal(list.items[0].note, '更新备注')
  } finally { await rt.dispose(); cleanup(dir) }
})

test('M6.6 dedupe: 热榜重复数按内容条目计，不把同一内容的多个来源链接算作重复', async () => {
  const dir = tmpDir(); const rt = createRuntime({ dataDir: dir })
  try {
    const { a, b } = upsertPair(rt)
    for (const id of ['test.hot.a', 'test.hot.b']) {
      rt.repos.sources.upsert({ id, platform: 'bilibili', kind: 'hot', name: id, auth: 'none', rateProfile: 'hot' })
    }
    const now = new Date().toISOString()
    rt.repos.items.linkSource({ itemId: a.id, sourceId: 'test.hot.a', rank: 1, now })
    rt.repos.items.linkSource({ itemId: a.id, sourceId: 'test.hot.b', rank: 2, now })
    const single = rt.services.hot.list({ platform: 'bilibili', pageSize: 10 })
    assert.equal(single.total, 1)
    assert.equal(single.items[0].duplicate_count, 0)
    rt.repos.items.linkSource({ itemId: b.id, sourceId: 'test.hot.a', rank: 3, now })
    const folded = rt.services.hot.list({ pageSize: 10 })
    assert.equal(folded.total, 1)
    assert.equal(folded.items[0].duplicate_count, 1)
  } finally { await rt.dispose(); cleanup(dir) }
})

test('M6.6 dedupe: 收藏时既有重复素材迁移到最早主条目', async () => {
  const dir = tmpDir(); const rt = createRuntime({ dataDir: dir })
  try {
    const { a, b } = upsertPair(rt)
    const duplicateMaterialId = rt.repos.materials.create({ itemId: b.id, type: 'link', title: '已在重复来源收藏的素材', sourceUrl: b.canonical_url, note: '旧备注' })
    const fav = rt.services.library.favoriteItem({ itemId: b.id, note: '从重复源更新', tags: ['迁移'] })
    assert.equal(fav.created, false)
    assert.equal(fav.itemId, a.id)
    assert.equal(fav.materialId, duplicateMaterialId)
    assert.equal(rt.repos.materials.getById(duplicateMaterialId).item_id, a.id, '既有素材应迁移到最早主条目')
    const list = rt.services.library.list({ limit: 50 })
    assert.equal(list.total, 1)
    assert.equal(list.items[0].item_id, a.id)
    assert.equal(list.items[0].note, '从重复源更新')
    assert.deepEqual(list.items[0].tags, ['迁移'])
    assert.equal(list.items[0].duplicateCount, 1)
  } finally { await rt.dispose(); cleanup(dir) }
})

test('M6.6 library: 素材超过 5000 条时总数与最后一页仍完整', async () => {
  const dir = tmpDir(); const rt = createRuntime({ dataDir: dir })
  try {
    for (let i = 0; i < 5001; i++) {
      rt.repos.materials.create({ type: 'text', title: `素材 ${i}`, textContent: '内容' })
    }
    const all = rt.services.library.list({ limit: 2, offset: 0 })
    const last = rt.services.library.list({ limit: 1, offset: 5000 })
    assert.equal(all.total, 5001)
    assert.equal(all.items.length, 2)
    assert.equal(last.total, 5001)
    assert.equal(last.items.length, 1)
  } finally { await rt.dispose(); cleanup(dir) }
})

test('M6.6 migration 0004: 历史 content_hash 回填 dedupe_group', () => {
  const dir = tmpDir(); const dbPath = path.join(dir, 'legacy.db'); const db = new DatabaseSync(dbPath)
  try {
    db.exec('CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, checksum TEXT NOT NULL, applied_at TEXT NOT NULL) STRICT;')
    for (const m of readMigrations().filter((x) => x.version <= 3)) {
      db.exec(m.sql)
      db.prepare('INSERT INTO schema_migrations (version, name, checksum, applied_at) VALUES (?, ?, ?, ?)').run(m.version, m.name, m.checksum, '2026-01-01T00:00:00.000Z')
    }
    db.prepare(`INSERT INTO content_items (id, platform, kind, url, canonical_url, title, fetched_at, content_hash, dedupe_group)
      VALUES ('legacy:1', 'bilibili', 'article', 'https://a.example/old', 'https://a.example/old', '旧条目一', '2026-01-01T00:00:00.000Z', 'h-old', NULL)`).run()
    db.prepare(`INSERT INTO content_items (id, platform, kind, url, canonical_url, title, fetched_at, content_hash, dedupe_group)
      VALUES ('legacy:2', 'v2ex', 'article', 'https://b.example/old', 'https://b.example/old', '旧条目二', '2026-01-01T00:00:00.000Z', 'h-old', NULL)`).run()
    const res = migrate(db, { dbPath, backupsDir: path.join(dir, 'backups') })
    assert.deepEqual(res.applied, [4, 5, 6, 7])
    const rows = db.prepare('SELECT id, dedupe_group FROM content_items ORDER BY id').all()
    assert.deepEqual(rows.map((r) => r.dedupe_group), ['h-old', 'h-old'])
  } finally { try { db.close() } catch { /* ignore */ } cleanup(dir) }
})
