import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { normalizeRawItems } from '../lib/adapters/normalizer.js'
import { NEWS_SOURCES } from '../lib/adapters/sources/newsnow/sources.js'
import { newsnowAdapters } from '../lib/adapters/sources/newsnow/index.js'
import { dateIso, relativeDate, toRaw } from '../lib/adapters/sources/newsnow/helpers.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const fixtureDir = path.join(root, 'fixtures', 'newsnow')
const defById = new Map(NEWS_SOURCES.map((d) => [d.id, d]))
const adapterById = new Map(newsnowAdapters.map((a) => [a.meta.id, a]))

// 少数源的防缓存查询参数会随当前时间变化；端点、静态参数、方法和 POST body
// 仍逐项严格比对，避免“请求错配也能通过”。
const VOLATILE = new Set(['_', 't', 'last_time', 'sign'])
function normalizeUrl(raw) {
  const u = new URL(String(raw))
  for (const key of [...u.searchParams.keys()]) {
    if (VOLATILE.has(key)) u.searchParams.set(key, '*')
  }
  return u.href
}

function response(recorded) {
  const buffer = recorded.base64 ? Buffer.from(recorded.base64, 'base64') : Buffer.from(recorded.text ?? '', 'utf8')
  return {
    status: recorded.status,
    headers: recorded.headers ?? {},
    text: recorded.text ?? '',
    json: recorded.json ?? null,
    buffer,
    bytes: buffer.length,
  }
}

function makeHttp(fixture) {
  let index = 0
  const next = (method, url, body) => {
    const recorded = fixture.requests[index]
    if (!recorded) throw new Error(`fixture ${fixture.id} exhausted at request #${index + 1}`)
    assert.equal(recorded.method ?? 'GET', method, `${fixture.id} 请求方法不符`)
    assert.equal(normalizeUrl(url), normalizeUrl(recorded.url), `${fixture.id} 请求 URL 不符`)
    if (method === 'POST') assert.deepEqual(body, recorded.body, `${fixture.id} POST body 不符`)
    index += 1
    return response(recorded)
  }
  return {
    async get(url) { return next('GET', url) },
    async postJson(url, data) { return next('POST', url, data) },
    consumed() { return index },
  }
}

for (const adapter of newsnowAdapters) {
  const def = defById.get(adapter.meta.id)
  test(`newsnow 生产入口 fixture: ${def.id}`, async () => {
    const file = path.join(fixtureDir, `${def.upstream}.json`)
    assert.ok(fs.existsSync(file), `missing fixture ${def.upstream}.json`)
    const fixture = JSON.parse(fs.readFileSync(file, 'utf8'))
    assert.equal(fixture.id, def.id)
    assert.ok(fixture.requests.length > 0)
    assert.ok(fixture.expected.count > 0)
    assert.equal(fixture.expected.items.length, fixture.expected.count)
    const http = makeHttp(fixture)
    // 相对时间（“5 分钟前”）依赖当前时钟；固定到录制时刻，保证以后运行也稳定。
    const originalNow = Date.now
    Date.now = () => Date.parse(fixture.recordedAt)
    let items
    try {
      items = await adapter.hot({ http, config: {}, signal: AbortSignal.timeout(5000) })
    } finally {
      Date.now = originalNow
    }
    assert.equal(http.consumed(), fixture.requests.length, `${def.id} 未消费全部 fixture 请求`)
    assert.equal(items.length, fixture.expected.count)
    for (let i = 0; i < items.length; i++) {
      const actual = items[i]
      const expected = fixture.expected.items[i]
      const { publishedAt: expectedTime, ...expectedRest } = expected
      assert.deepEqual({
        title: actual.title, url: actual.url, kind: actual.kind,
        nativeId: actual.nativeId, summary: actual.summary,
        stats: actual.stats,
      }, expectedRest, `${def.id}[${i}] golden 不符`)
      if (expectedTime === null) assert.equal(actual.publishedAt, null, `${def.id}[${i}] 时间应为空`)
      else {
        const delta = Math.abs(Date.parse(actual.publishedAt) - Date.parse(expectedTime))
        assert.ok(Number.isFinite(delta) && delta <= 30_000, `${def.id}[${i}] 时间偏差过大: ${actual.publishedAt} vs ${expectedTime}`)
      }
    }
    assert.equal(new Set(items.map((x) => x.nativeId)).size, fixture.expected.uniqueIds, `${def.id} 唯一 nativeId 不符`)
    assert.equal(new Set(items.map((x) => x.url)).size, fixture.expected.uniqueUrls, `${def.id} 唯一 URL 不符`)
    const rows = normalizeRawItems(items, def.platform, '2026-01-01T00:00:00.000Z')
    assert.equal(rows.length, fixture.expected.rows)
    assert.ok(rows.every((r) => r.title && r.url && r.id && r.content_hash))
  })
}

test('newsnow fixture 覆盖全部 41 路源与 41 个唯一 upstream', () => {
  const files = fs.readdirSync(fixtureDir).filter((f) => f.endsWith('.json'))
  assert.equal(NEWS_SOURCES.length, 41)
  assert.equal(files.length, 41)
  assert.equal(new Set(NEWS_SOURCES.map((d) => d.upstream)).size, 41)
  assert.equal(new Set(newsnowAdapters.map((a) => a.meta.id)).size, 41)
})

test('newsnow 去重按 nativeId：同 URL 不同 ID 保留，同 ID 丢弃', () => {
  const items = toRaw([
    { id: 'a', title: 'A', url: 'https://example.com/same' },
    { id: 'b', title: 'B', url: 'https://example.com/same' },
    { id: 'a', title: 'A duplicate', url: 'https://example.com/other' },
  ], 'producthunt')
  assert.deepEqual(items.map((x) => x.nativeId), ['a', 'b'])
  assert.equal(items.length, 2)
})

test('newsnow 空结果与失败语义：表现为 PARSE_ERROR/SOURCE_DOWN', async () => {
  const solidot = adapterById.get('solidot.hot')
  await assert.rejects(
    () => solidot.hot({ http: { async get() { return { status: 200, text: '<rss><channel></channel></rss>', json: null } } }, config: {}, signal: AbortSignal.timeout(5000) }),
    (e) => e.code === 'PARSE_ERROR',
  )
  const baidu = adapterById.get('baidu.hot')
  await assert.rejects(
    () => baidu.hot({ http: { async get() { throw Object.assign(new Error('network down'), { code: 'SOURCE_DOWN' }) } }, config: {}, signal: AbortSignal.timeout(5000) }),
    (e) => e.code === 'SOURCE_DOWN',
  )
})

test('newsnow 时间解析与雪球 stats 契约', () => {
  assert.equal(relativeDate('5分钟前', Date.parse('2026-01-01T12:00:00Z')), '2026-01-01T11:55:00.000Z')
  assert.equal(relativeDate('昨天 08:30', Date.parse('2026-01-01T12:00:00Z')), '2025-12-31T00:30:00.000Z')
  assert.equal(dateIso('2026-01-02 03:04:05'), '2026-01-01T19:04:05.000Z')
  assert.equal(dateIso('2026-12-9'), '2026-12-08T16:00:00.000Z')
  const xueqiu = adapterById.get('xueqiu.hot.stock')
  const file = path.join(fixtureDir, 'xueqiu-hotstock.json')
  const fixture = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.ok(fixture.expected.items.every((it) => it.stats && typeof it.stats.percent === 'number'))
  return xueqiu.hot({ http: makeHttp(fixture), config: {}, signal: AbortSignal.timeout(5000) }).then((items) => {
    assert.ok(items.every((it) => it.kind === 'page' && typeof it.stats?.percent === 'number'))
  })
})
