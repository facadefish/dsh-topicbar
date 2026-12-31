// 领域回填的来源口径（方案 §9 第 4 条 + 迁移 0007）：
// 新写入的 domain_items.origins_json 由实际来源入口取并集（热榜→hot、领域自动搜索→search、阅读→read），
// 无来源关联的旧条目保持 unknown；account 类来源不计入。
import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { openDatabase, closeDatabase } from '../lib/infra/sqlite/db.js'
import { migrate } from '../lib/infra/sqlite/migrate.js'
import { createRepositories } from '../lib/infra/sqlite/repositories/index.js'
import { createDomainService } from '../lib/app/domain-service.js'

const T0 = '2026-03-01T02:00:00.000Z'

function freshDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-domain-backfill-'))
  const dbPath = path.join(dir, 'topicbar.db')
  const db = openDatabase(dbPath)
  migrate(db, { dbPath, backupsDir: path.join(dir, 'backups') })
  const repos = createRepositories(db)
  const cleanup = () => { closeDatabase(db); fs.rmSync(dir, { recursive: true, force: true }) }
  return { db, repos, cleanup }
}

function seedItem(db, { id, title, platform = 'bilibili' }) {
  db.prepare(`INSERT INTO content_items (id, platform, kind, url, canonical_url, title, fetched_at, content_hash)
    VALUES (?, ?, 'video', ?, ?, ?, ?, ?)`)
    .run(id, platform, `https://x.com/${id}`, `https://x.com/${id}`, title, '2026-03-01T00:00:00.000Z', `h-${id}`)
}

// 来源表：hot / search / read / account 四类（与 sources.kind 枚举一致）
function seedSources(repos) {
  repos.sources.upsert({ id: 's-hot', platform: 'bilibili', kind: 'hot', name: '热榜', auth: 'none' })
  repos.sources.upsert({ id: 's-search', platform: 'bilibili', kind: 'search', name: '搜索', auth: 'none' })
  repos.sources.upsert({ id: 's-read', platform: 'bilibili', kind: 'read', name: '阅读', auth: 'none' })
  repos.sources.upsert({ id: 's-acct', platform: 'bilibili', kind: 'account', name: '账号', auth: 'none' })
}

function originsOf(repos, domainId, itemId) {
  const row = repos.domains.getItem(domainId, itemId)
  return row ? JSON.parse(row.origins_json) : null
}

test('domain-service: backfillDomain 按 sources.kind 写入真实来源并集（仅搜索/仅阅读/混合/无来源/仅账号）', () => {
  const { db, repos, cleanup } = freshDb()
  try {
    seedSources(repos)
    seedItem(db, { id: 'b1', title: 'AI 搜索来的内容' })
    seedItem(db, { id: 'b2', title: 'AI 读到的内容' })
    seedItem(db, { id: 'b3', title: 'AI 到处都出现的内容' })
    seedItem(db, { id: 'b4', title: 'AI 没有来源关联的旧内容' })
    seedItem(db, { id: 'b5', title: 'AI 只有账号来源的内容' })
    repos.items.linkSource({ itemId: 'b1', sourceId: 's-search' })
    repos.items.linkSource({ itemId: 'b2', sourceId: 's-read' })
    repos.items.linkSource({ itemId: 'b3', sourceId: 's-hot' })
    repos.items.linkSource({ itemId: 'b3', sourceId: 's-search' })
    repos.items.linkSource({ itemId: 'b3', sourceId: 's-read' })
    repos.items.linkSource({ itemId: 'b5', sourceId: 's-acct' })

    const svc = createDomainService({ repos, settings: { get: () => ({}) }, searchPlatforms: [], clock: () => T0 })
    const d = svc.createDomain({ name: 'AI 领域', rule: 'AI', backfill: true })
    assert.deepEqual(d.backfill, { scanned: 5, matched: 5, skipped: 0 })

    // 仅搜索 / 仅阅读 / 热榜+搜索+阅读混合 / 无来源 / 仅账号（account 不计入）
    assert.deepEqual(originsOf(repos, d.id, 'b1'), ['search'])
    assert.deepEqual(originsOf(repos, d.id, 'b2'), ['read'])
    assert.deepEqual(originsOf(repos, d.id, 'b3'), ['hot', 'read', 'search'])
    assert.deepEqual(originsOf(repos, d.id, 'b4'), ['unknown'])
    assert.deepEqual(originsOf(repos, d.id, 'b5'), ['unknown'])

    // 幂等：重复回填不新增、不改写来源
    const again = svc.backfillDomain(d.id)
    assert.deepEqual(again, { scanned: 5, matched: 0, skipped: 5 })
    assert.deepEqual(originsOf(repos, d.id, 'b3'), ['hot', 'read', 'search'])
    assert.equal(svc.getDomain(d.id).totalHits, 5)
  } finally { cleanup() }
})

test('domain-service: backfillDomain 与迁移 0007 回填口径一致（顺序 hot→read→search、account 不计）', () => {
  const { db, repos, cleanup } = freshDb()
  try {
    seedSources(repos)
    seedItem(db, { id: 'c1', title: 'AI 混合来源' })
    // 关联顺序刻意打乱：回填口径固定 hot → read → search（与迁移 0007 的 SQL 一致）
    repos.items.linkSource({ itemId: 'c1', sourceId: 's-read' })
    repos.items.linkSource({ itemId: 'c1', sourceId: 's-acct' })
    repos.items.linkSource({ itemId: 'c1', sourceId: 's-search' })
    repos.items.linkSource({ itemId: 'c1', sourceId: 's-hot' })
    const svc = createDomainService({ repos, settings: { get: () => ({}) }, searchPlatforms: [], clock: () => T0 })
    const d = svc.createDomain({ name: 'AI 领域', rule: 'AI', backfill: true })
    assert.deepEqual(originsOf(repos, d.id, 'c1'), ['hot', 'read', 'search'])
  } finally { cleanup() }
})

test('domain-service: backfillDomain 不改写既有命中行的来源（与迁移只新建一致）', () => {
  const { db, repos, cleanup } = freshDb()
  try {
    seedSources(repos)
    seedItem(db, { id: 'd1', title: 'AI 自动搜索命中的内容' })
    repos.items.linkSource({ itemId: 'd1', sourceId: 's-search' })
    repos.items.linkSource({ itemId: 'd1', sourceId: 's-hot' })
    const svc = createDomainService({ repos, settings: { get: () => ({}) }, searchPlatforms: [], clock: () => T0 })
    const d = svc.createDomain({ name: 'AI 领域', rule: 'AI', backfill: false })
    // 先按 search 入口命中（自动搜索路径），再回填
    svc.matchItems([{ id: 'd1', platform: 'bilibili', title: 'AI 自动搜索命中的内容' }], { origin: 'search', domainId: d.id })
    assert.deepEqual(originsOf(repos, d.id, 'd1'), ['search'])
    const bf = svc.backfillDomain(d.id)
    assert.deepEqual(bf, { scanned: 1, matched: 0, skipped: 1 })
    // 已存在行不被回填改写（迁移 0007 也只新建，不合并既有行）
    assert.deepEqual(originsOf(repos, d.id, 'd1'), ['search'])
  } finally { cleanup() }
})
