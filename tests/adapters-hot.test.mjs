import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { normalizeRawItems } from '../lib/adapters/normalizer.js'
import { num } from '../lib/adapters/sources/common.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(root, 'fixtures', rel), 'utf8'))
const source = async (id) => import(`../lib/adapters/sources/${id}/index.js`)
const NOW = '2026-01-01T00:00:00.000Z'
const fieldPick = (r) => ({
  id: r.id, platform: r.platform, native_id: r.native_id, kind: r.kind, url: r.url,
  canonical_url: r.canonical_url, title: r.title, summary: r.summary, author_name: r.author_name,
  stats_json: r.stats_json, published_at: r.published_at, fetched_at: r.fetched_at, content_hash: r.content_hash,
})

async function runFixture(id, makeHttp) {
  const mod = await source(id)
  return mod.hot({ http: makeHttp() })
}

const simple = [
  ['bilibili', 'bilibili.hot', 'response.json', 'BV1xx411c7mD', 'B站热门视频一'],
  ['zhihu', 'zhihu.hot', 'response.json', '700000000001', '知乎问题一'],
  ['weibo', 'weibo.hot', 'response.json', '微博热搜一', '微博热搜一'],
  ['tieba', 'tieba.hot', 'response.json', '1001', '贴吧话题一'],
  ['toutiao', 'toutiao.hot', 'response.json', '2001', '头条热榜一'],
  ['juejin', 'juejin.hot', 'response.json', '7300000000000000001', '掘金热文一'],
  ['v2ex', 'v2ex.hot', 'response.json', '100001', 'V2EX 热门一'],
  ['hackernews', 'hackernews.hot', 'response.json', '39000001', 'HN Story One'],
]

for (const [dir, id, file, nativeId, title] of simple) {
  test(`hot fixture: ${id}`, async () => {
    const fixture = readJson(`${id}/${file}`)
    const raw = await runFixture(dir, () => ({ get: async () => ({ json: fixture }) }))
    assert.equal(raw.length, 2)
    assert.equal(raw[0].nativeId, nativeId)
    assert.equal(raw[0].title, title)
    assert.ok(raw[0].url)
    const rows = normalizeRawItems(raw, dir, NOW).map(fieldPick)
    assert.equal(rows.length, 2)
    assert.deepEqual(rows, readJson(`${id}/expected.json`))
  })
}

test('hot fixture: douyin.hot（登录 cookie + 热榜两次 GET）', async () => {
  const login = readJson('douyin.hot/login.json')
  const hot = readJson('douyin.hot/hot.json')
  let calls = 0
  const raw = await runFixture('douyin', () => ({
    get: async (url) => {
      calls++
      if (url.includes('login_guiding_strategy')) return { json: login, headers: { 'set-cookie': 'passport_csrf_token=fixture; Path=/' } }
      return { json: hot }
    },
  }))
  assert.equal(calls, 2)
  assert.equal(raw.length, 2)
  assert.equal(raw[0].nativeId, '2836818')
  assert.equal(raw[0].title, '抖音热搜一')
  assert.equal(raw[0].url, 'https://www.douyin.com/search/%E6%8A%96%E9%9F%B3%E7%83%AD%E6%90%9C%E4%B8%80')
  assert.deepEqual(normalizeRawItems(raw, 'douyin', NOW).map(fieldPick), readJson('douyin.hot/expected.json'))
})

test('hot fixture: kuaishou.hot（APOLLO_STATE 嵌入解析）', async () => {
  const html = fs.readFileSync(path.join(root, 'fixtures', 'kuaishou.hot', 'page.html'), 'utf8')
  const raw = await runFixture('kuaishou', () => ({ get: async () => ({ text: html }) }))
  assert.equal(raw.length, 2)
  assert.equal(raw[0].nativeId, '3xabc123')
  assert.equal(raw[0].title, '快手热榜一')
  assert.equal(raw[0].stats.views, 12345000)
  assert.deepEqual(normalizeRawItems(raw, 'kuaishou', NOW).map(fieldPick), readJson('kuaishou.hot/expected.json'))
})

test('全部热榜 fixture 均能归一化为可入库行', async () => {
  const rows = []
  for (const [dir, id, file] of simple) {
    const fixture = readJson(`${id}/${file}`)
    rows.push(...normalizeRawItems(await runFixture(dir, () => ({ get: async () => ({ json: fixture }) })), dir, NOW))
  }
  assert.equal(rows.length, 16)
  assert.ok(rows.every((r) => r.title && r.url && r.id && r.content_hash))
})

test('num: 支持中文 万/亿 单位与普通数字', () => {
  assert.equal(num('1.2万'), 12000)
  assert.equal(num('123 万热度'), 1230000)
  assert.equal(num('1.5亿'), 150000000)
  assert.equal(num('1234.5'), 1234.5)
  assert.equal(num('abc'), null)
})
