import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRuntime } from '../lib/index.js'
import { createLogger, sanitizeLogText, redactLogMeta } from '../lib/infra/logger.js'
import { createRetentionScheduler } from '../lib/infra/maintenance/retention-scheduler.js'
import { createRateLimiter, RATE_LIMIT_MULTIPLIERS } from '../lib/infra/http/rate-limiter.js'
import { createSearchService } from '../lib/app/search-service.js'
import { createReadService } from '../lib/app/read-service.js'
import { createRegistry } from '../lib/adapters/registry.js'

function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'tb-m63-')) }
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
function item(rt, id, fetchedAt, extra = {}) {
  rt.repos.items.upsert({
    id, platform: 'zhihu', native_id: id, kind: 'post', url: `https://example.com/${id}`, title: `条目 ${id}`,
    fetched_at: fetchedAt, content_hash: `hash-${id}`, ...extra,
  })
  return id
}

test('M6.3 运行期设置：校验、持久化、停用源不抓取、autoSync 调度', async () => {
  const dir = tmpDir()
  let rt = createRuntime({ dataDir: dir })
  let sourceId
  try {
    const defaults = rt.services.settings.get()
    assert.equal(defaults.rateLimitProfile, 'standard')
    assert.deepEqual(defaults.disabledSources, [])
    assert.equal(defaults.autoSync, false)

    const source = rt.services.hot.listSources()[0]
    sourceId = source.id
    assert.throws(() => rt.services.settings.set({ rateLimitProfile: 'turbo' }), (e) => e.code === 'INVALID_INPUT')
    assert.throws(() => rt.services.settings.set({ dataDir: '/tmp/other' }), (e) => e.code === 'INVALID_INPUT')
    assert.throws(() => rt.services.settings.set({ disabledSources: ['nope'].concat(source.id) }), (e) => e.code === 'INVALID_INPUT')
    assert.throws(() => rt.services.settings.set({ disabledSources: [source.id, source.id] }), (e) => e.code === 'INVALID_INPUT')
    assert.throws(() => rt.services.settings.set({ autoSync: 'yes' }), (e) => e.code === 'INVALID_INPUT')

    const saved = rt.services.settings.set({
      rateLimitProfile: 'loose', disabledSources: [source.id], autoSync: true, uiPrefs: { density: 'compact' },
    })
    assert.equal(saved.rateLimitProfile, 'loose')
    assert.deepEqual(saved.disabledSources, [source.id])
    assert.equal(saved.autoSync, true)
    assert.equal(rt.services.hot.listSources().find((s) => s.id === source.id).enabled, false)
    const skipped = await rt.runner.run(rt.registry.get(source.id), { force: true })
    assert.equal(skipped.skipped, true)
    assert.equal(skipped.reason, 'disabled')
    assert.equal(rt.repos.fetchRuns.latestBySource().some((r) => r.source_id === source.id), false)

    const tick = await rt.autoSyncScheduler.tick()
    assert.equal(tick.skipped, false)
    assert.equal(tick.synced, 0)

    const res = resObj()
    await rt.handle({ method: 'PUT', url: '/topicbar/api/settings', body: { rateLimitProfile: 'turbo' } }, res, OWNER)
    assert.equal(res.statusCode, 400)
    assert.equal(res.body.error.code, 'INVALID_INPUT')
   } finally {
    await rt.dispose()
  }
  rt = createRuntime({ dataDir: dir })
  try {
    const again = rt.services.settings.get()
    assert.equal(again.rateLimitProfile, 'loose')
    assert.deepEqual(again.disabledSources, [sourceId])
    assert.equal(rt.services.hot.listSources().find((s) => s.id === sourceId).enabled, false)
    assert.equal(again.autoSync, true)
    assert.deepEqual(again.uiPrefs, { density: 'compact' })
    rt.services.settings.set({ autoSync: false })
    assert.equal((await rt.autoSyncScheduler.tick()).skipped, true)
  } finally {
    await rt.dispose()
    cleanup(dir)
  }
})

test('M6.3 日志：脱敏、按日轮转、清理后可继续写', () => {
  const dir = tmpDir()
  try {
    let clock = Date.parse('2026-12-27T10:00:00.000Z')
    const log = createLogger({ logsDir: dir, now: () => new Date(clock) })
    const line = log.info('fetch https://example.com/a?token=abc-123', {
      authorization: 'Bearer ABC.DEF', cookie: 'SID=1', nested: { password: 'p@ss', ok: 'visible' },
    })
    assert.match(line, /token=\*\*\*/)
    assert.ok(!line.includes('abc-123'))
    assert.ok(!line.includes('ABC.DEF'))
    assert.ok(!line.includes('p@ss'))
    assert.ok(line.includes('visible'))
    assert.ok(!sanitizeLogText('Authorization: Bearer zzz.yyy').includes('zzz.yyy'))
    assert.equal(redactLogMeta({ api_key: 'k', nested: { secret: 's' } }).nested.secret, '***')

    log.warn('first day')
    clock = Date.parse('2026-12-28T10:00:00.000Z')
    log.info('second day')
    const files = log.list().map((f) => f.name)
    assert.ok(files.includes('topicbar-2026-12-27.log'))
    assert.ok(files.includes('topicbar.log'))
    assert.ok(log.recent().includes('second day'))
    const removed = log.cleanup({ all: true })
    assert.ok(removed.files >= 2)
    assert.equal(log.list().length, 0)
    log.info('after cleanup')
    assert.ok(log.recent().includes('after cleanup'))
  } finally { cleanup(dir) }
})

test('M6.3 清理：缓存保护素材/选题/账号，日志与保留策略不误删', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir, retentionDays: 30 })
  try {
    const old = '2020-01-01T00:00:00.000Z'
    item(rt, 'old-cache', old)
    item(rt, 'old-protected', old)
    item(rt, 'old-account', old)
    const fresh = '2099-01-01T00:00:00.000Z'
    item(rt, 'fresh', fresh)
    rt.repos.materials.create({ itemId: 'old-protected', type: 'text', title: '保留素材', textContent: 'material' })
    rt.repos.accounts.create({ platform: 'bilibili', nativeId: '1' })
    rt.repos.accounts.linkWork({ accountId: 'bilibili:1', itemId: 'old-account' })

    assert.throws(() => rt.services.data.cleanup({ scope: 'cache' }), (e) => e.code === 'INVALID_INPUT')
    assert.throws(() => rt.services.data.cleanup({ scope: 'logs', confirm: false }), (e) => e.code === 'INVALID_INPUT')
    const cleaned = rt.services.data.cleanup({ scope: 'cache', confirm: true })
    assert.equal(cleaned.deleted, 1)
    assert.equal(rt.repos.items.getById('old-cache'), null)
    assert.ok(rt.repos.items.getById('old-protected'))
    assert.ok(rt.repos.items.getById('old-account'))
    assert.ok(rt.repos.items.getById('fresh'))
    assert.ok(rt.repos.materials.findByItemId('old-protected'))

    rt.logger.info('清理日志测试')
    const logs = rt.services.data.cleanup({ scope: 'logs', confirm: true })
    assert.equal(logs.scope, 'logs')
    assert.ok(logs.files >= 1)
    rt.logger.info('清理后继续写日志')
    assert.ok(rt.logger.recent().includes('清理后继续写日志'))

    item(rt, 'old-retention', old)
    const kept = rt.services.data.cleanupRetention({ retentionDays: 30 })
    assert.equal(kept.skipped, false)
    assert.equal(rt.repos.items.getById('old-retention'), null)
    assert.ok(rt.repos.items.getById('old-protected'))
    assert.ok(rt.repos.items.getById('old-account'))
    assert.equal(rt.repos.accounts.count(), 1)

    item(rt, 'old-skip', old)
    const skipped = rt.services.data.cleanupRetention({ retentionDays: 0 })
    assert.equal(skipped.skipped, true)
    assert.ok(rt.repos.items.getById('old-skip'))
  } finally {
    await rt.dispose()
    cleanup(dir)
  }
})

test('M6.3 诊断与冷却：源健康、日志摘要、冷却列表/解除确认', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  try {
    const source = rt.services.hot.listSources()[0]
    rt.services.settings.set({ disabledSources: [source.id] })
    rt.services.cooldown.recordRateLimited('weibo')
    rt.logger.warn('diag-test', { token: 'SECRET-DIAG' })
    const d = rt.services.diagnostics.get()
    assert.equal(d.dataDir, dir)
    assert.equal(d.settings.rateLimitProfile, 'standard')
    assert.ok(d.sources.length > 10)
    assert.equal(d.sources.find((s) => s.id === source.id).enabled, false)
    assert.equal(d.sourceHealth.total, d.sources.length)
    assert.ok(d.cooldowns.some((c) => c.platform === 'weibo'))
    assert.ok(typeof d.db.sizeBytes === 'number')
    assert.ok(d.logs.files.length >= 1)
    assert.ok(!d.logs.recent.includes('SECRET-DIAG'))
    assert.ok(d.recentRuns.length >= 0)

    const r1 = resObj()
    await rt.handle({ method: 'GET', url: '/topicbar/api/diagnostics' }, r1, OWNER)
    assert.equal(r1.statusCode, 200)
    assert.equal(r1.body.ok, true)
    assert.ok(r1.body.data.cooldowns.some((c) => c.platform === 'weibo'))

    const r2 = resObj()
    await rt.handle({ method: 'POST', url: '/topicbar/api/cooldowns/weibo/clear', body: {} }, r2, OWNER)
    assert.equal(r2.statusCode, 400)
    assert.equal(r2.body.error.code, 'INVALID_INPUT')
    const r3 = resObj()
    await rt.handle({ method: 'POST', url: '/topicbar/api/cooldowns/weibo/clear', body: { confirm: true } }, r3, OWNER)
    assert.equal(r3.statusCode, 200)
    assert.equal(r3.body.data.cleared, true)
    assert.equal(rt.services.diagnostics.get().cooldowns.length, 0)
  } finally {
    await rt.dispose()
    cleanup(dir)
  }
})

test('M6.3 保留调度：防重入、异常吞掉、限速档乘数与默认档', async () => {
  let calls = 0
  let release
  const scheduler = createRetentionScheduler({
    runCleanup: async () => {
      calls += 1
      await new Promise((resolve) => { release = resolve })
      return { ok: true }
    },
    intervalMs: 1000000,
    initialDelayMs: 1000000,
  })
  const first = scheduler.tick()
  assert.equal(await scheduler.tick(), null)
  assert.equal(scheduler.getStatus().busy, true)
  release()
  assert.deepEqual(await first, { ok: true })
  assert.equal(calls, 1)
  await scheduler.stop()
  assert.equal(RATE_LIMIT_MULTIPLIERS.conservative, 2)
  assert.equal(RATE_LIMIT_MULTIPLIERS.standard, 1)
  assert.equal(RATE_LIMIT_MULTIPLIERS.loose, 0.5)

  let clock = 0
  const sleeps = []
  const limiter = createRateLimiter({
    now: () => clock,
    sleep: async (ms) => { sleeps.push(ms); clock += ms },
    profiles: { standard: { intervalMs: 100 } },
    profileMultiplier: () => 2,
  })
  await limiter.acquire('p', 'standard')
  await limiter.acquire('p', 'standard')
  assert.deepEqual(sleeps, [200])
})

test('M6.3 停用源覆盖搜索/读取，且设置校验接受全部源 ID', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  try {
    const searchId = rt.searchRegistry.all()[0].meta.id
    const readId = rt.readRegistry.all()[0].meta.id
    assert.notEqual(searchId, undefined)
    assert.notEqual(readId, undefined)
    const saved = rt.services.settings.set({ disabledSources: [searchId, readId] })
    assert.deepEqual(saved.disabledSources, [searchId, readId])
  } finally {
    await rt.dispose()
    cleanup(dir)
  }

  const called = []
  const fakeSearch = (id, shouldThrow) => ({
    meta: { id, platform: 'zhihu', kind: 'search', name: id, auth: 'none' },
    async search() {
      called.push(id)
      if (shouldThrow) throw Object.assign(new Error(`${id}-error`), { code: 'SOURCE_DOWN' })
      return []
    },
  })
  const searchService = createSearchService({
    searchRegistry: createRegistry([fakeSearch('fake.disabled', true), fakeSearch('fake.enabled', true)]),
    settings: { get: () => ({ disabledSources: ['fake.disabled'] }) },
    maxConcurrency: 1,
  })
  const searched = await searchService.search({ query: 'test', platforms: 'zhihu' })
  assert.deepEqual(searched.statuses.map((s) => s.sourceId), ['fake.enabled'])
  assert.deepEqual(called, ['fake.enabled'])

  const readCalls = []
  const fakeRead = (id, shouldThrow) => ({
    meta: { id, platform: 'web', kind: 'read', name: id, auth: 'none' },
    canHandle: () => true,
    async read() {
      readCalls.push(id)
      if (shouldThrow) throw Object.assign(new Error(`${id}-error`), { code: 'SOURCE_DOWN' })
      return null
    },
  })
  const readService = createReadService({
    readRegistry: createRegistry([fakeRead('fake.read.disabled', true), fakeRead('fake.read.enabled', true)]),
    settings: { get: () => ({ disabledSources: ['fake.read.disabled'] }) },
  })
  await assert.rejects(() => readService.read({ url: 'https://example.com/a' }), /fake\.read\.enabled-error/)
  assert.deepEqual(readCalls, ['fake.read.enabled'])
})
