import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { apply, createRuntime } from '../lib/index.js'
import { matchRoute } from '../lib/api/router.js'
import { normalizeRawItem } from '../lib/adapters/normalizer.js'

function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'tb-rt-')) }
function resObj() {
  return { statusCode: 0, body: null, writeHead(s) { this.statusCode = s }, end(s) { this.body = JSON.parse(s) } }
}
const OWNER = { principal: { kind: 'owner' } }

test('createRuntime: 完整装配 + 幂等迁移', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  assert.deepEqual(rt.migration.applied, [1, 2, 3, 4, 5, 6, 7])
  assert.equal(rt.services.settings.get().dataDir, dir)
  assert.equal(rt.services.settings.health().ok, true)
  assert.equal(rt.services.settings.health().db.migrations, 7)
  assert.equal(rt.registry.size, 57)
  assert.equal(rt.searchRegistry.size, 17)
  assert.equal(rt.readRegistry.size, 21)
  assert.equal(rt.repos.sources.listAll().length, 95)
  for (const key of ['profile', 'domains', 'capabilities', 'signals', 'subscriptions', 'topics', 'accounts', 'library', 'settings']) {
    assert.ok(rt.services[key], `services 缺少 ${key}`)
  }
  assert.equal(typeof rt.domainSearchScheduler?.start, 'function')
  await rt.dispose()
  const rt2 = createRuntime({ dataDir: dir })
  assert.deepEqual(rt2.migration.applied, [])
  assert.deepEqual(rt2.migration.skipped, [1, 2, 3, 4, 5, 6, 7])
  await rt2.dispose()
  fs.rmSync(dir, { recursive: true, force: true })
})

test('createRuntime: refreshIntervalMin=0 时 start 不启动调度器', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir, refreshIntervalMin: 0 })
  rt.start()
  assert.equal(rt.scheduler.getStatus().running, false)
  await rt.dispose()
  fs.rmSync(dir, { recursive: true, force: true })
})

test('createRuntime: 生产默认超时与 PRD/基准口径一致（10s/21.3s/20s）', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  assert.deepEqual(rt.timeouts, {
    httpTimeoutMs: 10000,
    httpRetries: 1,
    httpRetryDelayMs: 300,
    hotTimeoutMs: 21300,
    detailTimeoutMs: 20000,
  })
  await rt.dispose()
  fs.rmSync(dir, { recursive: true, force: true })
})

test('apply: headless（无 webServer）注册工具后仍会启动调度器', async () => {
  const dir = tmpDir()
  const effects = []
  let registered = 0
  const ctx = {
    tools: { register() { registered++; return () => {} } },
    effect(fn) { effects.push(fn()) },
    inject() { /* headless: 没有 webServer */ },
  }
  const rt = apply(ctx, { dataDir: dir })
  assert.equal(registered, 9)
  assert.equal(rt.scheduler.getStatus().running, true)
  for (const dispose of effects) await dispose()
  fs.rmSync(dir, { recursive: true, force: true })
})

test('M2 API: hot 列表筛选/分页与 sources 元数据', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  const row = normalizeRawItem({ title: 'M2 测试热榜条目', url: 'https://www.bilibili.com/video/BV1m2test', kind: 'video', stats: { views: 123 } }, 'bilibili')
  rt.repos.items.upsert(row)
  rt.repos.items.linkSource({ itemId: row.id, sourceId: 'bilibili.hot', rank: 1, now: new Date().toISOString() })

  let res = resObj()
  await rt.handle({ method: 'GET', url: '/topicbar/api/hot?keyword=M2&category=视频&sort=latest&pageSize=10' }, res, OWNER)
  assert.equal(res.statusCode, 200)
  assert.equal(res.body.data.total, 1)
  assert.equal(res.body.data.items[0].title, 'M2 测试热榜条目')
  assert.equal(res.body.data.sources.length, 57)

  res = resObj()
  await rt.handle({ method: 'GET', url: '/topicbar/api/hot?sort=bogus' }, res, OWNER)
  assert.equal(res.statusCode, 400)
  assert.equal(res.body.error.code, 'INVALID_INPUT')

  res = resObj()
  await rt.handle({ method: 'GET', url: '/topicbar/api/sources' }, res, OWNER)
  assert.equal(res.statusCode, 200)
  assert.equal(res.body.data.sources.length, 57)
  assert.ok(res.body.data.sources.some((s) => s.id === 'bilibili.hot' && s.category === '视频'))
  await rt.dispose()
  fs.rmSync(dir, { recursive: true, force: true })
})

test('M2 API: /topicbar/api/hot/refresh 逐源结果与 topicbar_hot 全参数', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  const row = normalizeRawItem({ title: 'M2 全参数热榜', summary: '摘要', url: 'https://www.bilibili.com/video/BV1m2full', kind: 'video', stats: { views: 9 } }, 'bilibili')
  rt.repos.items.upsert(row)
  rt.repos.items.linkSource({ itemId: row.id, sourceId: 'bilibili.hot', rank: 1, now: new Date().toISOString() })

  let captured = null
  rt.services.hot.refresh = async (input) => {
    captured = input
    return { results: [{ sourceId: 'bilibili.hot', status: 'ok', count: 1 }], at: '2026-01-01T00:00:00.000Z' }
  }
  let res = resObj()
  await rt.handle({ method: 'POST', url: '/topicbar/api/hot/refresh', body: { source: 'bilibili.hot' } }, res, OWNER)
  assert.equal(res.statusCode, 200)
  assert.equal(res.body.data.results[0].status, 'ok')
  assert.deepEqual(captured, { platform: null, source: 'bilibili.hot', force: true })

  captured = null
  const hotTool = rt.tools.find((t) => t.name === 'topicbar_hot')
  const out = await hotTool.execute({ platform: 'bilibili', source: 'bilibili.hot', category: '视频', keyword: 'M2', sort: 'latest', page: 1, pageSize: 10, refresh: true }, {})
  assert.equal(out.ok, true)
  assert.deepEqual(captured, { platform: 'bilibili', source: 'bilibili.hot', force: true })
  assert.equal(out.data.pageSize, 10)
  assert.equal(out.data.total, 1)
  assert.equal(out.data.items[0].title, 'M2 全参数热榜')
  assert.equal(out.data.items[0].body_md, undefined)
  assert.equal(out.data.items[0].raw_json, undefined)
  assert.equal(out.data.refreshResults[0].status, 'ok')

  await rt.dispose()
  fs.rmSync(dir, { recursive: true, force: true })
})

test('M2 API: 热榜条目一键收藏为链接卡且重复收藏幂等', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  const row = normalizeRawItem({ title: '可收藏热榜条目', url: 'https://www.bilibili.com/video/BV1favtest', kind: 'video' }, 'bilibili')
  rt.repos.items.upsert(row)

  let res = resObj()
  await rt.handle({ method: 'POST', url: '/topicbar/api/materials/favorite', body: { itemId: row.id, tags: ['AI', '测试'] } }, res, OWNER)
  assert.equal(res.statusCode, 200)
  assert.equal(res.body.ok, true)
  assert.equal(res.body.data.created, true)
  assert.deepEqual(res.body.data.tags, ['AI', '测试'])
  const firstId = res.body.data.materialId
  const materials = rt.repos.materials.list()
  assert.equal(materials.length, 1)
  assert.equal(materials[0].type, 'link')
  assert.equal(materials[0].item_id, row.id)
  assert.equal(materials[0].source_url, 'https://www.bilibili.com/video/BV1favtest')

  res = resObj()
  await rt.handle({ method: 'POST', url: '/topicbar/api/materials/favorite', body: { itemId: row.id } }, res, OWNER)
  assert.equal(res.statusCode, 200)
  assert.equal(res.body.data.created, false)
  assert.equal(res.body.data.materialId, firstId)
  assert.equal(rt.repos.materials.count(), 1)

  res = resObj()
  await rt.handle({ method: 'POST', url: '/topicbar/api/materials/favorite', body: { itemId: row.id, note: '新笔记' } }, res, OWNER)
  assert.equal(res.statusCode, 200)
  assert.equal(res.body.data.created, false)
  assert.equal(rt.repos.materials.list()[0].note, '新笔记')

  res = resObj()
  await rt.handle({ method: 'POST', url: '/topicbar/api/materials/favorite', body: { itemId: row.id, tags: ['新标签'] } }, res, OWNER)
  assert.equal(res.statusCode, 200)
  assert.deepEqual(res.body.data.tags, ['新标签'])
  assert.deepEqual(rt.repos.materials.listTags(firstId).map((x) => x.name), ['新标签'])

  res = resObj()
  await rt.handle({ method: 'POST', url: '/topicbar/api/materials/favorite', body: { itemId: 'missing' } }, res, OWNER)
  assert.equal(res.statusCode, 404)
  assert.equal(res.body.error.code, 'NOT_FOUND')
  await rt.dispose()
  fs.rmSync(dir, { recursive: true, force: true })
})

test('API: health / settings GET / PUT (owner) 正常，非 owner 403', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  let res = resObj()
  await rt.handle({ method: 'GET', url: '/topicbar/api/health' }, res, OWNER)
  assert.equal(res.statusCode, 200)
  assert.equal(res.body.ok, true)
  assert.equal(res.body.data.plugin, 'dsh-topicbar')

  res = resObj()
  await rt.handle({ method: 'GET', url: '/topicbar/api/settings' }, res, OWNER)
  assert.equal(res.body.data.locale, 'zh')

  res = resObj()
  await rt.handle({ method: 'PUT', url: '/topicbar/api/settings', body: { uiPrefs: { theme: 'dark' } } }, res, OWNER)
  assert.equal(res.statusCode, 200)
  assert.equal(res.body.data.uiPrefs.theme, 'dark')

  res = resObj()
  await rt.handle({ method: 'PUT', url: '/topicbar/api/settings', body: { refreshIntervalMin: 45 } }, res, OWNER)
  assert.equal(res.statusCode, 400)
  assert.equal(res.body.error.code, 'INVALID_INPUT')

  res = resObj()
  await rt.handle({ method: 'GET', url: '/topicbar/api/health' }, res, { principal: { kind: 'guest' } })
  assert.equal(res.statusCode, 403)
  assert.equal(res.body.error.code, 'FORBIDDEN')

  res = resObj()
  await rt.handle({ method: 'GET', url: '/topicbar/api/nope' }, res, OWNER)
  assert.equal(res.statusCode, 404)

  res = resObj()
  await rt.handle({ method: 'POST', url: '/topicbar/api/health' }, res, OWNER)
  assert.equal(res.statusCode, 405)

  res = resObj()
  await rt.handle({ method: 'PUT', url: '/topicbar/api/settings', body: { refreshIntervalMin: -1 } }, res, OWNER)
  assert.equal(res.statusCode, 400)
  assert.equal(res.body.error.code, 'INVALID_INPUT')
  await rt.dispose()
  fs.rmSync(dir, { recursive: true, force: true })
})

test('matchRoute: 静态路由优先于动态 :id', async () => {
  const routes = [
    { method: 'GET', pattern: '/topicbar/api/items/:id' },
    { method: 'GET', pattern: '/topicbar/api/items/special' },
  ]
  assert.equal(matchRoute(routes, 'GET', '/topicbar/api/items/special').pattern, '/topicbar/api/items/special')
  assert.equal(matchRoute(routes, 'GET', '/topicbar/api/items/abc').pattern, '/topicbar/api/items/:id')
  assert.equal(matchRoute(routes, 'GET', '/topicbar/api/other'), null)
})

test('tools: topicbar_settings 的 get/set/health 与 topicbar_hot 缓存空列表', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  const [settingsTool, , hotTool] = rt.tools
  assert.deepEqual(rt.tools.map((t) => t.name), ['topicbar_settings', 'topicbar_profile', 'topicbar_hot', 'topicbar_search', 'topicbar_read', 'topicbar_library', 'topicbar_topics', 'topicbar_accounts', 'topicbar_signals'])
  let r = await settingsTool.execute({ action: 'get' }, {})
  assert.equal(r.ok, true)
  r = await settingsTool.execute({ action: 'set', patch: { uiPrefs: { theme: 'dark' } } }, {})
  assert.equal(r.data.uiPrefs.theme, 'dark')
  r = await settingsTool.execute({ action: 'health' }, {})
  assert.equal(r.ok, true)
  assert.equal(r.data.ok, true)
  r = await settingsTool.execute({ action: 'bogus' }, {})
  assert.equal(r.ok, false)
  assert.equal(r.error.code, 'INVALID_INPUT')
  const h = await hotTool.execute({ limit: 5 }, {})
  assert.equal(h.ok, true)
  assert.equal(h.data.total, 0)
  assert.ok(Array.isArray(h.data.items))
  await rt.dispose()
  fs.rmSync(dir, { recursive: true, force: true })
})

test('API: 字符串 body 共享 1MB 限制与 JSON 错误映射', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  let res = resObj()
  await rt.handle({ method: 'PUT', url: '/topicbar/api/settings', body: '{bad json' }, res, OWNER)
  assert.equal(res.statusCode, 400)
  assert.equal(res.body.error.code, 'INVALID_INPUT')

  res = resObj()
  await rt.handle({ method: 'PUT', url: '/topicbar/api/settings', body: 'x'.repeat(1024 * 1024 + 1) }, res, OWNER)
  assert.equal(res.statusCode, 413)
  assert.equal(res.body.error.code, 'PAYLOAD_TOO_LARGE')

  res = resObj()
  await rt.handle({ method: 'PUT', url: '/topicbar/api/settings', body: JSON.stringify({ uiPrefs: { theme: 'light' } }) }, res, OWNER)
  assert.equal(res.statusCode, 200)
  assert.equal(res.body.data.uiPrefs.theme, 'light')
  await rt.dispose()
  fs.rmSync(dir, { recursive: true, force: true })
})
