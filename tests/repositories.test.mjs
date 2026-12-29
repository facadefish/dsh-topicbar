import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { openDatabase, closeDatabase } from '../lib/infra/sqlite/db.js'
import { migrate } from '../lib/infra/sqlite/migrate.js'
import { createRepositories } from '../lib/infra/sqlite/repositories/index.js'

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-repo-'))
  const dbPath = path.join(dir, 'topicbar.db')
  const db = openDatabase(dbPath)
  migrate(db, { dbPath, backupsDir: path.join(dir, 'backups') })
  const repos = createRepositories(db)
  return { dir, db, repos }
}

const item = (id) => ({
  id, platform: 'weibo', kind: 'post', url: `https://weibo.com/${id}`,
  canonical_url: `https://weibo.com/${id}`, title: `标题${id}`, content_hash: `hash-${id}`,
  fetched_at: '2026-01-01T00:00:00.000Z',
})

test('repositories: 同一条目三来源可查，listHot 只返回 hot 来源（含 category/rank/fetch_run_id）', () => {
  const { dir, db, repos } = setup()
  try {
    const runId = repos.fetchRuns.start({ sourceId: 'weibo.hot', startedAt: '2026-01-01T00:00:00.000Z' })
    repos.sources.upsert({ id: 'weibo.hot', platform: 'weibo', kind: 'hot', category: '综合', name: '微博热搜', auth: 'none', rateProfile: 'weibo' })
    repos.sources.upsert({ id: 'weibo.search', platform: 'weibo', kind: 'search', name: '微博搜索', auth: 'none' })
    repos.sources.upsert({ id: 'weibo.account', platform: 'weibo', kind: 'account', name: '微博账号', auth: 'cookie' })
    repos.items.upsert(item('weibo:1'))
    repos.items.linkSource({ itemId: 'weibo:1', sourceId: 'weibo.hot', fetchRunId: runId, rank: 1, now: '2026-01-01T00:00:00.000Z' })
    repos.items.linkSource({ itemId: 'weibo:1', sourceId: 'weibo.search', now: '2026-01-01T00:00:00.000Z' })
    repos.items.linkSource({ itemId: 'weibo:1', sourceId: 'weibo.account', now: '2026-01-01T00:00:00.000Z' })

    const links = repos.items.listSourceLinks('weibo:1')
    assert.equal(links.length, 3)
    assert.deepEqual(new Set(links.map((x) => x.source_id)), new Set(['weibo.hot', 'weibo.search', 'weibo.account']))
    for (const sourceId of ['weibo.hot', 'weibo.search', 'weibo.account']) assert.equal(repos.items.listBySource(sourceId).length, 1)

    const hot = repos.items.listHot({ limit: 10 })
    assert.equal(hot.length, 1)
    assert.equal(hot[0].source_id, 'weibo.hot')
    assert.equal(hot[0].source_category, '综合')
    assert.equal(hot[0].rank, 1)
    assert.equal(Object.hasOwn(hot[0], 'body_md'), false)
    assert.equal(Object.hasOwn(hot[0], 'raw_json'), false)
    const link = links.find((x) => x.source_id === 'weibo.hot')
    assert.equal(link.fetch_run_id, runId)
    assert.equal(repos.items.listHot({ category: '综合' }).length, 1)
    assert.equal(repos.items.listHot({ category: '科技' }).length, 0)
    assert.equal(repos.items.listHot({ platform: 'weibo' }).length, 1)

    repos.items.upsert({ ...item('weibo:9'), title: '100% 真香_测试' })
    repos.items.linkSource({ itemId: 'weibo:9', sourceId: 'weibo.hot', rank: 2, now: '2026-01-01T00:00:00.000Z' })
    assert.equal(repos.items.listHot({ keyword: '%' }).length, 1)
    assert.equal(repos.items.listHot({ keyword: '_' }).length, 1)
    assert.equal(repos.items.listHot({ keyword: '不存在%' }).length, 0)
  } finally { closeDatabase(db); fs.rmSync(dir, { recursive: true, force: true }) }
})

test('repositories: metrics 只追加不覆盖，source 重发现保留 enabled，所有写路径写 Event', () => {
  const { dir, db, repos } = setup()
  try {
    repos.sources.upsert({ id: 's1', platform: 'weibo', kind: 'hot', name: '测试源', auth: 'none', enabled: false })
    assert.equal(repos.sources.getById('s1').enabled, 0)
    repos.sources.upsert({ id: 's1', platform: 'weibo', kind: 'hot', name: '测试源', auth: 'none', enabled: true })
    assert.equal(repos.sources.getById('s1').enabled, 0)

    repos.items.upsert(item('weibo:2'))
    repos.metrics.add('weibo:2', { capturedAt: '2026-01-01T01:00:00.000Z', views: 1 })
    repos.metrics.add('weibo:2', { capturedAt: '2026-01-01T01:00:00.000Z', views: 2 })
    let snaps = repos.metrics.listFor('weibo:2')
    assert.equal(snaps.length, 1)
    assert.equal(snaps[0].views, 1)
    repos.metrics.add('weibo:2', { capturedAt: '2026-01-01T02:00:00.000Z', views: 3 })
    assert.equal(repos.metrics.listFor('weibo:2').length, 2)

    const before = repos.events.count()
    repos.settings.set('uiPrefs', { theme: 'dark' })
    const materialId = repos.materials.create({ title: '素材', type: 'text', textContent: '正文' })
    const topicId = repos.topics.create({ title: '选题' })
    repos.topics.addEvidence(topicId, { itemId: 'weibo:2', quote: 'q' })
    repos.accounts.create({ platform: 'weibo', nativeId: '42' })
    const runId = repos.fetchRuns.start({ sourceId: 's1' })
    repos.fetchRuns.finish(runId, { status: 'ok', itemsCount: 1 })
    assert.ok(repos.events.count() >= before + 7)
    const types = new Set(repos.events.list({ limit: 500 }).map((e) => e.type))
    for (const t of ['settings.set', 'material.create', 'topic.create', 'topic.evidence', 'account.upsert', 'fetch_run.start', 'fetch_run.finish', 'item.upsert']) assert.ok(types.has(t), t)
    assert.ok(materialId && topicId)
  } finally { closeDatabase(db); fs.rmSync(dir, { recursive: true, force: true }) }
})

test('repositories: CRUD、分页与事务回滚', () => {
  const { dir, db, repos } = setup()
  try {
    for (let i = 1; i <= 3; i++) repos.items.upsert(item(`weibo:${i}`))
    assert.equal(repos.items.count(), 3)
    assert.equal(repos.items.list({ limit: 2 }).length, 2)
    assert.equal(repos.items.list({ limit: 2, offset: 2 }).length, 1)

    const m = repos.materials.create({ title: '文本素材', type: 'text', textContent: '这是纯文本内容' })
    assert.equal(repos.materials.count(), 1)
    assert.equal(repos.materials.list({ limit: 1 }).length, 1)
    assert.equal(repos.materials.update(m, { note: '备注' }).note, '备注')
    assert.equal(repos.materials.remove(m), 1)
    assert.equal(repos.materials.getById(m), null)

    const t = repos.topics.create({ title: '测试选题', status: 'idea' })
    repos.topics.updateStatus(t, 'ready')
    assert.equal(repos.topics.getById(t).status, 'ready')
    assert.equal(repos.topics.list().length, 1)

    assert.throws(() => repos.transaction(() => {
      repos.settings.set('rolled', { x: 1 })
      throw new Error('boom')
    }), /boom/)
    assert.equal(repos.settings.get('rolled'), undefined)
    assert.equal(repos.events.list({ limit: 500 }).filter((e) => e.entity_id === 'rolled').length, 0)
  } finally { closeDatabase(db); fs.rmSync(dir, { recursive: true, force: true }) }
})
