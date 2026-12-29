import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { openDatabase, closeDatabase } from '../lib/infra/sqlite/db.js'
import { migrate } from '../lib/infra/sqlite/migrate.js'
import { createRepositories } from '../lib/infra/sqlite/repositories/index.js'
import { normalizeRawItem, normalizeRawItems } from '../lib/adapters/normalizer.js'
import { createRegistry, describeAdapters } from '../lib/adapters/registry.js'
import { createAdapterRunner } from '../lib/adapters/runner.js'
import { createScheduler } from '../lib/adapters/scheduler.js'
import { createHttpClient } from '../lib/infra/http/client.js'
import { createRateLimiter } from '../lib/infra/http/rate-limiter.js'

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-adapter-'))
  const dbPath = path.join(dir, 'topicbar.db')
  const db = openDatabase(dbPath)
  migrate(db, { dbPath, backupsDir: path.join(dir, 'backups') })
  const repos = createRepositories(db)
  return { dir, db, repos }
}

function adapter(id, platform, fn) {
  return {
    meta: { id, platform, kind: 'hot', name: id, auth: 'none', rateProfile: 'hot', capabilities: ['hot'] },
    hot: fn,
  }
}

test('normalizer: RawItem→content_items 行，稳定 id/hash，缺 title 抛错', () => {
  const row = normalizeRawItem({ nativeId: '1', url: 'https://example.com/a?utm_source=x', title: ' 标题 ', authorName: '作者', stats: { views: 3 } }, 'bilibili', '2026-01-01T00:00:00.000Z')
  assert.equal(row.platform, 'bilibili')
  assert.equal(row.title, '标题')
  assert.equal(row.author_name, '作者')
  assert.equal(row.stats_json, '{"views":3}')
  assert.ok(row.id && row.content_hash)
  assert.equal(normalizeRawItem({ nativeId: '1', url: 'https://example.com/a?utm_source=x', title: '标题', authorName: '作者' }, 'bilibili').content_hash, row.content_hash)
  assert.throws(() => normalizeRawItem({ url: 'https://x.com', title: '' }, 'bilibili'), /missing title/)
  assert.throws(() => normalizeRawItems('oops', 'bilibili'), /must return an array/)
  assert.equal(normalizeRawItems([{ title: 't', url: 'https://x.com' }], 'x').length, 1)
})

test('registry: 注册、去重、kind/platform 过滤与描述', () => {
  const one = adapter('bilibili.hot', 'bilibili', async () => [])
  const two = adapter('hackernews.hot', 'hackernews', async () => [])
  const r = createRegistry([one, two])
  assert.equal(r.size, 2)
  assert.equal(r.get('bilibili.hot').meta.id, 'bilibili.hot')
  assert.equal(r.list({ platform: 'bilibili' }).length, 1)
  assert.equal(r.list({ kind: 'hot' }).length, 2)
  assert.equal(r.list({ kind: 'search' }).length, 0)
  assert.equal(describeAdapters(r).length, 2)
  assert.throws(() => createRegistry([one, one]), /duplicate source id/)
  assert.throws(() => createRegistry([{ meta: { id: 'bad' } }]), /invalid source adapter/)
})

test('AdapterRunner: 成功写入 item/link/run/source/metrics，30 分钟不重复，单源失败隔离', async () => {
  const { dir, db, repos } = setup()
  try {
    repos.sources.upsert({ id: 'demo.hot', platform: 'demo', kind: 'hot', name: 'demo', auth: 'none', rateProfile: 'hot' })
    repos.sources.upsert({ id: 'fail.hot', platform: 'fail', kind: 'hot', name: 'fail', auth: 'none', rateProfile: 'hot' })
    const good = adapter('demo.hot', 'demo', async () => ([
      { nativeId: '1', url: 'https://example.com/1', title: '一', stats: { views: 10, likes: 2 } },
      { nativeId: '2', url: 'https://example.com/2', title: '二' },
      { url: 'https://example.com/no-title' },
    ]))
    const bad = adapter('fail.hot', 'fail', async () => { throw Object.assign(new Error('boom'), { code: 'SOURCE_DOWN' }) })
    const registry = createRegistry([good, bad])
    const runner = createAdapterRunner({ registry, repos, http: null, logger: null, config: { refreshIntervalMin: 30 } })
    const r = await runner.run(good, { force: false })
    assert.equal(r.ok, true); assert.equal(r.count, 2)
    assert.equal(repos.items.count(), 2)
    assert.equal(repos.items.listHot({ source: 'demo.hot' }).length, 2)
    assert.equal(repos.items.listSourceLinks(repos.items.listHot({ source: 'demo.hot' })[0].id)[0].fetch_run_id, r.fetchRunId)
    assert.equal(repos.fetchRuns.get(r.fetchRunId).status, 'partial')
    assert.equal(r.status, 'partial'); assert.equal(r.invalidCount, 1)
    assert.equal(repos.fetchRuns.get(r.fetchRunId).error_code, 'PARSE_ERROR')
    assert.equal(repos.fetchRuns.get(r.fetchRunId).items_count, 2)
    assert.ok(repos.sources.getById('demo.hot').last_success_at)
    assert.equal(repos.metrics.listFor(repos.items.listHot({ source: 'demo.hot' })[0].id).length, 1)

    const before = repos.fetchRuns.listRecent(100).length
    const again = await runner.run(good, { force: false })
    assert.equal(again.skipped, true); assert.equal(again.reason, 'fresh')
    assert.equal(repos.fetchRuns.listRecent(100).length, before)

    const f = await runner.run(bad, { force: true })
    assert.equal(f.ok, false); assert.equal(f.error.code, 'SOURCE_DOWN')
    const fr = repos.fetchRuns.get(f.fetchRunId)
    assert.equal(fr.status, 'error'); assert.equal(fr.error_code, 'SOURCE_DOWN')
    assert.equal(repos.sources.getById('fail.hot').error_count, 1)

    const all = await runner.runAll({ force: true })
    assert.equal(all.length, 2)
    assert.ok(all.some((x) => x.ok && x.sourceId === 'demo.hot'))
    assert.ok(all.some((x) => !x.ok && x.sourceId === 'fail.hot'))
  } finally { closeDatabase(db); fs.rmSync(dir, { recursive: true, force: true }) }
})

test('AdapterRunner: 非数组是 PARSE_ERROR，超时是 TIMEOUT，冷却跳过', async () => {
  const { dir, db, repos } = setup()
  try {
    repos.sources.upsert({ id: 'bad.hot', platform: 'bad', kind: 'hot', name: 'bad', auth: 'none', rateProfile: 'hot' })
    let cooldown = false
    const runner = createAdapterRunner({
      registry: createRegistry([adapter('bad.hot', 'bad', async () => ({ not: 'array' }))]),
      repos, http: null, config: {}, timeoutMs: 5,
      cooldown: { isCooling: () => cooldown, recordRateLimited: () => {} },
    })
    const r = await runner.run(adapter('bad.hot', 'bad', async () => ({ not: 'array' })), { force: true })
    assert.equal(r.ok, false); assert.equal(r.error.code, 'PARSE_ERROR')
    cooldown = true
    const c = await runner.run(adapter('bad.hot', 'bad', async () => []), { force: true })
    assert.equal(c.skipped, true); assert.equal(c.error.code, 'RATE_LIMITED')
    cooldown = false
    const t = await runner.run(adapter('bad.hot', 'bad', async () => new Promise(() => {})), { force: true })
    assert.equal(t.ok, false); assert.equal(t.error.code, 'TIMEOUT')
  } finally { closeDatabase(db); fs.rmSync(dir, { recursive: true, force: true }) }
})

test('AdapterRunner: 热榜按源限速，同平台多个源不互相等待', async () => {
  const { dir, db, repos } = setup()
  try {
    repos.sources.upsert({ id: '36kr.hot', platform: '36kr', kind: 'hot', name: '36kr', auth: 'none', rateProfile: 'hot' })
    repos.sources.upsert({ id: '36kr.hot.quick', platform: '36kr', kind: 'hot', name: '36kr quick', auth: 'none', rateProfile: 'hot' })
    const one = adapter('36kr.hot', '36kr', async () => [{ nativeId: '1', url: 'https://example.com/1', title: '一' }])
    const two = adapter('36kr.hot.quick', '36kr', async () => [{ nativeId: '2', url: 'https://example.com/2', title: '二' }])
    const rateLimiter = createRateLimiter({
      profiles: { hot: { intervalMs: 10 * 60 * 1000 } },
      sleep: async () => { throw new Error('rate limiter should not wait for a fresh source') },
    })
    const runner = createAdapterRunner({
      registry: createRegistry([one, two]), repos, http: null, logger: null, config: {},
      rateLimiter, timeoutMs: 1000, maxConcurrency: 2,
    })
    const results = await runner.runAll({ force: true })
    assert.equal(results.length, 2)
    assert.ok(results.every((r) => r.ok), JSON.stringify(results))
  } finally { closeDatabase(db); fs.rmSync(dir, { recursive: true, force: true }) }
})

test('scheduler: 单飞 tick，start/stop 幂等', async () => {
  let release; let calls = 0
  const runner = { runAll: async () => { calls++; await new Promise((r) => { release = r }) ; return ['x'] } }
  const sched = createScheduler({ runner, intervalMs: 1000, initialDelayMs: 1, setTimer: () => ({ unref() {} }), clearTimer: () => {} })
  const p = sched.tick()
  assert.equal(sched.getStatus().busy, true)
  assert.equal(await sched.tick(), null)
  release(); await p
  assert.equal(calls, 1)
  assert.equal(sched.getStatus().lastResult[0], 'x')
  sched.start(); sched.start(); sched.stop()
})

test('AdapterRunner: 空结果 PARSE_ERROR、未知 source INVALID_INPUT、AbortSignal 透传', async () => {
  const { dir, db, repos } = setup()
  try {
    repos.sources.upsert({ id: 'empty.hot', platform: 'empty', kind: 'hot', name: 'empty', auth: 'none', rateProfile: 'hot' })
    const runner = createAdapterRunner({ registry: createRegistry([adapter('empty.hot', 'empty', async () => [])]), repos, http: null, config: {}, timeoutMs: 50 })
    const r = await runner.run(adapter('empty.hot', 'empty', async () => []), { force: true })
    assert.equal(r.ok, false); assert.equal(r.error.code, 'PARSE_ERROR')
    await assert.rejects(() => runner.runAll({ source: 'not.there', force: true }), (e) => e.code === 'INVALID_INPUT')
    const errorsBeforeAbort = repos.sources.getById('empty.hot').error_count

    const ac = new AbortController()
    const slow = adapter('empty.hot', 'empty', async (ctx) => await new Promise((_, rej) => {
      ctx.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { code: 'ABORTED' })), { once: true })
    }))
    const p = runner.run(slow, { force: true, signal: ac.signal })
    ac.abort()
    const aborted = await p
    assert.equal(aborted.ok, false); assert.equal(aborted.error.code, 'ABORTED')
    assert.equal(aborted.aborted, true)
    assert.equal(repos.sources.getById('empty.hot').error_count, errorsBeforeAbort)
  } finally { closeDatabase(db); fs.rmSync(dir, { recursive: true, force: true }) }
})

test('scheduler: stop 中止 inFlight 的 AbortSignal 并等待结束', async () => {
  let aborted = false
  const runner = { runAll: async ({ signal }) => await new Promise((resolve) => {
    signal.addEventListener('abort', () => { aborted = true; resolve([]) }, { once: true })
  }) }
  const sched = createScheduler({ runner, intervalMs: 1000, initialDelayMs: 1 })
  const p = sched.tick()
  assert.equal(sched.getStatus().busy, true)
  await sched.stop()
  assert.equal(aborted, true)
  await p
  assert.equal(sched.getStatus().busy, false)
})

test('AdapterRunner + HTTP client: 首次超时后重试成功，runner 预算覆盖完整重试链', async () => {
  const { dir, db, repos } = setup()
  try {
    repos.sources.upsert({ id: 'retry.hot', platform: 'retry', kind: 'hot', name: 'retry', auth: 'none', rateProfile: 'hot' })
    let calls = 0
    const http = createHttpClient({
      lookup: async () => [{ address: '93.184.216.34', family: 4 }],
      timeoutMs: 20, retries: 1, retryDelayMs: 1,
      fetchImpl: async () => {
        calls++
        if (calls === 1) return new Promise(() => {})
        return { status: 200, headers: new Headers({ 'content-type': 'application/json' }), arrayBuffer: async () => new TextEncoder().encode('{"ok":1}').buffer }
      },
    })
    const a = adapter('retry.hot', 'retry', async (ctx) => { await ctx.http.get('https://example.com/x'); return [{ nativeId: '1', url: 'https://example.com/1', title: 'ok' }] })
    const runner = createAdapterRunner({ registry: createRegistry([a]), repos, http, config: {}, timeoutMs: 20 * 2 + 1 + 1000 })
    const out = await runner.run(a, { force: true })
    assert.equal(out.ok, true); assert.equal(calls, 2)
  } finally { closeDatabase(db); fs.rmSync(dir, { recursive: true, force: true }) }
})

test('HTTP client: abort 抛 ABORTED，不按 TIMEOUT 重试', async () => {
  const ac = new AbortController()
  let calls = 0
  const client = createHttpClient({
    lookup: async () => [{ address: '93.184.216.34', family: 4 }], retries: 1, retryDelayMs: 1, timeoutMs: 500,
    fetchImpl: (u, { signal }) => new Promise((_, reject) => {
      signal.addEventListener('abort', () => { const e = new Error('aborted'); e.name = 'AbortError'; reject(e) }, { once: true })
      calls++
    }),
  })
  const p = client.get('https://example.com/x', { signal: ac.signal })
  setTimeout(() => ac.abort(), 1)
  await assert.rejects(p, (e) => e.code === 'ABORTED')
  assert.equal(calls, 1)
})
