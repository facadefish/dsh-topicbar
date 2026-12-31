import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { createRuntime } from '../lib/index.js'
import { createRegistry } from '../lib/adapters/registry.js'
import { createSearchService } from '../lib/app/search-service.js'
import { createReadService } from '../lib/app/read-service.js'

function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'tb-m3-')) }
function resObj() { return { statusCode: 0, body: null, writeHead(s) { this.statusCode = s }, end(s) { this.body = JSON.parse(s) } } }
const OWNER = { principal: { kind: 'owner' } }

function fakeSearch(overrides = {}) {
  return {
    meta: { id: 'web.search', platform: 'web', kind: 'search', name: '假搜索', auth: 'none', rateProfile: 'search', capabilities: ['search'] },
    async search() { return [{ title: 'M3 搜索结果一', url: 'https://example.com/a', kind: 'page' }] },
    ...overrides,
  }
}

function fakeRead() {
  return {
    meta: { id: 'web.read', platform: 'web', kind: 'read', name: '假阅读', auth: 'none', rateProfile: 'read', capabilities: ['read'] },
    canHandle(url) { return /example\.com\/read/.test(url) },
    async read(ref) { return { nativeId: ref, url: ref, kind: 'article', title: 'M3 阅读文章', bodyMd: '正文内容 M3', authorName: '作者' } },
  }
}

test('M3/M5.3 适配器注册：17 个搜索源（10 公开+7 登录）+ 21 个阅读源（12 公开+9 登录）已装配', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  assert.equal(rt.searchRegistry.size, 17)
  assert.equal(rt.readRegistry.size, 21)
  assert.equal(rt.repos.sources.listAll().length, 95)
  await rt.dispose()
  fs.rmSync(dir, { recursive: true, force: true })
})

test('M3 search-service：聚合、状态、缓存与分页', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  const reg = createRegistry([fakeSearch()])
  const svc = createSearchService({ searchRegistry: reg, repos: rt.repos, http: null, nowMs: () => Date.now() })
  const first = await svc.search({ query: 'M3', limit: 10 })
  assert.equal(first.total, 1)
  assert.equal(first.items[0].title, 'M3 搜索结果一')
  assert.equal(first.statuses[0].status, 'ok')
  const second = await svc.search({ query: 'M3', limit: 10 })
  assert.equal(second.statuses[0].status, 'cached')
  assert.equal(second.statuses[0].cached, true)
  await assert.rejects(() => svc.search({ query: '' }), (e) => e.code === 'INVALID_INPUT')
  await assert.rejects(() => svc.search({ query: 'M3', sort: 'bogus' }), (e) => e.code === 'INVALID_INPUT')
  await rt.dispose()
  fs.rmSync(dir, { recursive: true, force: true })
})

test('M3 search-service：一个源失败不影响其他源（partial）', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  rt.repos.sources.upsert({ id: 'demo.search', platform: 'web', kind: 'search', name: '演示搜索', auth: 'none', rate_profile: 'search' })
  const good = fakeSearch()
  const bad = { meta: { id: 'demo.search', platform: 'web', kind: 'search', name: '坏源', auth: 'none', rateProfile: 'search', capabilities: [] }, async search() { throw Object.assign(new Error('boom'), { code: 'SOURCE_DOWN' }) } }
  const svc = createSearchService({ searchRegistry: createRegistry([good, bad]), repos: rt.repos, http: null })
  const res = await svc.search({ query: 'M3' })
  assert.equal(res.partial, true)
  assert.equal(res.statuses.length, 2)
  assert.equal(res.statuses.find((s) => s.sourceId === 'demo.search').status, 'error')
  await rt.dispose()
  fs.rmSync(dir, { recursive: true, force: true })
})

test('M3 read-service：URL 读取入库、详情、收藏与 getItem', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  const svc = createReadService({ readRegistry: createRegistry([fakeRead()]), repos: rt.repos, http: null })
  const got = await svc.read({ url: 'https://example.com/read/1', save: true })
  assert.equal(got.title, 'M3 阅读文章')
  assert.equal(got.content, '正文内容 M3')
  assert.equal(got.saved, true)
  assert.ok(got.materialId)
  const byId = svc.getItem(got.id)
  assert.equal(byId.title, 'M3 阅读文章')
  await assert.rejects(() => svc.read({ url: 'https://example.com/read/1', itemId: 'x' }), (e) => e.code === 'INVALID_INPUT')
  await rt.dispose()
  fs.rmSync(dir, { recursive: true, force: true })
})

test('M3 API 与工具：search/read/item detail 路由和 topicbar_search/topicbar_read', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  assert.deepEqual(rt.tools.map((t) => t.name), ['topicbar_settings', 'topicbar_profile', 'topicbar_hot', 'topicbar_search', 'topicbar_read', 'topicbar_library', 'topicbar_topics', 'topicbar_accounts', 'topicbar_signals'])
  let res = resObj()
  await rt.handle({ method: 'GET', url: '/topicbar/api/search' }, res, OWNER)
  assert.equal(res.statusCode, 400)
  assert.equal(res.body.error.code, 'INVALID_INPUT')
  const originalSearch = rt.services.search.search
  rt.services.search.search = async (input) => ({ query: input.query, total: 0, items: [], statuses: [], partial: false, page: 1, pageSize: 10, hasMore: false })
  res = resObj()
  await rt.handle({ method: 'GET', url: '/topicbar/api/search?query=M3&sort=latest&limit=5' }, res, OWNER)
  assert.equal(res.statusCode, 200)
  assert.equal(res.body.data.query, 'M3')
  rt.services.search.search = originalSearch
  await rt.dispose()
  fs.rmSync(dir, { recursive: true, force: true })
})
