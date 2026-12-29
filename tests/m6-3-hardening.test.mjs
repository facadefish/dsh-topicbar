import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRuntime } from '../lib/index.js'
import { createAdapterRunner } from '../lib/adapters/runner.js'
import { createSearchService } from '../lib/app/search-service.js'
import { createReadService } from '../lib/app/read-service.js'
import { createRegistry } from '../lib/adapters/registry.js'
import { douyinSearchFailure, extractSearchRows, openDouyinSearch } from '../lib/adapters/sources/login/search.js'

function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'tb-m63h-')) }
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
function expiredCooldown(platform = 'weibo') {
  return { platform, level: 2, until: new Date(Date.now() - 1000).toISOString(), updatedAt: new Date().toISOString() }
}

test('M6.3 硬收口：停用源 trim、PATCH 路由与自动同步跳过冷却账号', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  try {
    const source = rt.services.hot.listSources()[0]
    const padded = `  ${source.id}  `
    const saved = rt.services.settings.set({ disabledSources: [padded] })
    assert.deepEqual(saved.disabledSources, [source.id])
    assert.equal(rt.services.hot.listSources().find((s) => s.id === source.id).enabled, false)
    assert.throws(() => rt.services.settings.set({ disabledSources: [source.id, ` ${source.id} `] }), (e) => e.code === 'INVALID_INPUT')
    const skipped = await rt.runner.run(rt.registry.get(source.id), { force: true })
    assert.equal(skipped.skipped, true)
    assert.equal(skipped.reason, 'disabled')

    rt.services.settings.set({ disabledSources: [] })
    const off = resObj()
    await rt.handle({ method: 'PATCH', url: `/topicbar/api/sources/${encodeURIComponent(source.id)}`, body: { enabled: false } }, off, OWNER)
    assert.equal(off.statusCode, 200)
    assert.equal(off.body.data.enabled, false)
    assert.equal(rt.services.hot.listSources().find((s) => s.id === source.id).enabled, false)
    const on = resObj()
    await rt.handle({ method: 'PATCH', url: `/topicbar/api/sources/${encodeURIComponent(source.id)}`, body: { enabled: true } }, on, OWNER)
    assert.equal(on.statusCode, 200)
    assert.equal(rt.services.hot.listSources().find((s) => s.id === source.id).enabled, true)

    const badBody = resObj()
    await rt.handle({ method: 'PATCH', url: `/topicbar/api/sources/${encodeURIComponent(source.id)}`, body: { enabled: 'no' } }, badBody, OWNER)
    assert.equal(badBody.statusCode, 400)
    assert.equal(badBody.body.error.code, 'INVALID_INPUT')
    const unknown = resObj()
    await rt.handle({ method: 'PATCH', url: '/topicbar/api/sources/no-such-source', body: { enabled: true } }, unknown, OWNER)
    assert.equal(unknown.statusCode, 404)
    assert.equal(unknown.body.error.code, 'NOT_FOUND')

    // PATCH 必须覆盖搜索源与读取源，而不是只看热榜源列表。
    for (const id of ['douyin.search', 'web.read']) {
      assert.equal(rt.services.settings.hasSource(id), true)
      const r = resObj()
      await rt.handle({ method: 'PATCH', url: `/topicbar/api/sources/${encodeURIComponent(id)}`, body: { enabled: false } }, r, OWNER)
      assert.equal(r.statusCode, 200, `${id} PATCH should succeed`)
      assert.equal(r.body.data.enabled, false)
      assert.ok(rt.services.settings.get().disabledSources.includes(id))
      const back = resObj()
      await rt.handle({ method: 'PATCH', url: `/topicbar/api/sources/${encodeURIComponent(id)}`, body: { enabled: true } }, back, OWNER)
      assert.equal(back.statusCode, 200)
      assert.equal(rt.services.settings.get().disabledSources.includes(id), false)
    }

    rt.services.settings.set({ autoSync: true })
    const future = new Date(Date.now() + 60_000).toISOString()
    rt.repos.accounts.create({ platform: 'weibo', nativeId: 'cool', isSelf: true, loginState: 'logged_in', meta: { cooldownUntil: future, cooldownLevel: 1 } })
    rt.repos.accounts.create({ platform: 'zhihu', nativeId: 'ok', isSelf: true, loginState: 'logged_in', meta: {} })
    const synced = []
    const originalSync = rt.services.accounts.sync
    rt.services.accounts.sync = async (arg) => {
      assert.equal(typeof arg, 'object', 'autoSync must pass { id } object to accounts.sync')
      assert.equal(typeof arg.id, 'string')
      synced.push(arg.id)
      return { account: { id: arg.id } }
    }
    try {
      const tick = await rt.autoSyncScheduler.tick()
      assert.equal(tick.skipped, false)
      assert.deepEqual(synced, ['zhihu:ok'])
      assert.equal(tick.total, 1)
    } finally {
      rt.services.accounts.sync = originalSync
    }
  } finally {
    await rt.dispose()
    cleanup(dir)
  }
})

test('M6.3 硬收口：诊断脱敏 /runs /events、过期冷却过滤、账号冷却互通与解除', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  try {
    const source = rt.services.hot.listSources()[0]
    const now = new Date().toISOString()
    const runId = rt.repos.fetchRuns.start({ sourceId: source.id, startedAt: now })
    rt.repos.fetchRuns.finish(runId, {
      status: 'error', errorCode: 'SOURCE_DOWN', itemsCount: 0,
      errorMessage: 'failed https://example.com/a?token=SECRET-RUN', finishedAt: now,
    })
    rt.repos.events.add({ type: 'test.secret', entityType: 'test', entityId: '1', payload: { url: 'https://example.com/a?token=SECRET-EVENT' } })
    rt.repos.settings.set('cooldown:zhihu', expiredCooldown('zhihu'))
    rt.repos.accounts.create({
      platform: 'weibo', nativeId: 'cool', isSelf: true, loginState: 'logged_in',
      meta: { cooldownUntil: new Date(Date.now() + 60_000).toISOString(), cooldownLevel: 2 },
    })

    const runs = resObj()
    await rt.handle({ method: 'GET', url: `/topicbar/api/runs?source=${encodeURIComponent(source.id)}&limit=5` }, runs, OWNER)
    assert.equal(runs.statusCode, 200)
    assert.ok(runs.body.data.items.length >= 1)
    assert.ok(runs.body.data.items.every((r) => !String(r.errorMessage ?? '').includes('SECRET-RUN')))
    assert.ok(runs.body.data.items.some((r) => String(r.errorMessage ?? '').includes('token=***')))

    const events = resObj()
    await rt.handle({ method: 'GET', url: '/topicbar/api/events?limit=10' }, events, OWNER)
    assert.equal(events.statusCode, 200)
    assert.ok(events.body.data.items.length >= 1)
    assert.ok(!JSON.stringify(events.body.data).includes('SECRET-EVENT'))
    assert.ok(JSON.stringify(events.body.data).includes('token=***'))

    const diag = resObj()
    await rt.handle({ method: 'GET', url: '/topicbar/api/diagnostics' }, diag, OWNER)
    assert.equal(diag.statusCode, 200)
    assert.ok(!JSON.stringify(diag.body.data).includes('SECRET-RUN'))
    assert.ok(!JSON.stringify(diag.body.data).includes('SECRET-EVENT'))
    assert.ok(diag.body.data.cooldowns.some((c) => c.platform === 'weibo'))
    assert.ok(!diag.body.data.cooldowns.some((c) => c.platform === 'zhihu'))
    assert.equal(rt.services.cooldown.list().some((c) => c.platform === 'zhihu'), false)

    const list = resObj()
    await rt.handle({ method: 'GET', url: '/topicbar/api/cooldowns' }, list, OWNER)
    assert.equal(list.statusCode, 200)
    assert.ok(list.body.data.items.some((c) => c.platform === 'weibo'))
    assert.ok(!list.body.data.items.some((c) => c.platform === 'zhihu'))

    rt.services.cooldown.recordRateLimited('weibo')
    const clear = resObj()
    await rt.handle({ method: 'POST', url: '/topicbar/api/cooldowns/weibo/clear', body: { confirm: true } }, clear, OWNER)
    assert.equal(clear.statusCode, 200)
    assert.equal(clear.body.data.accounts, 1)
    assert.equal(rt.services.diagnostics.get().cooldowns.some((c) => c.platform === 'weibo'), false)
    assert.equal(rt.services.cooldown.get('weibo'), null)
    assert.equal(JSON.parse(rt.repos.accounts.getById('weibo:cool').meta_json).cooldownUntil, null)
  } finally {
    await rt.dispose()
    cleanup(dir)
  }
})

test('M6.3 硬收口：成功抓取清除冷却，抖音验证码映射 RATE_LIMITED', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  try {
    const hotAdapter = {
      meta: { id: 'fake.hot', platform: 'weibo', kind: 'hot', name: 'Fake Hot', auth: 'none', rateProfile: 'hot' },
      async hot() { return [{ nativeId: 'f1', title: 'Fake', url: 'https://weibo.com/1/f1', kind: 'post' }] },
    }
    rt.repos.sources.upsert({ id: 'fake.hot', platform: 'weibo', kind: 'hot', name: 'Fake Hot', auth: 'none', rateProfile: 'hot' })
    const runner = createAdapterRunner({ registry: createRegistry([hotAdapter]), repos: rt.repos, cooldown: rt.services.cooldown, config: {}, timeoutMs: 2000 })
    rt.repos.settings.set('cooldown:weibo', expiredCooldown('weibo'))
    assert.equal(rt.services.cooldown.isCooling('weibo'), false)
    const hotResult = await runner.run(hotAdapter, { force: true })
    assert.equal(hotResult.ok, true)
    assert.equal(rt.services.cooldown.get('weibo'), null)

    const searchAdapter = {
      meta: { id: 'fake.search', platform: 'weibo', kind: 'search', name: 'Fake Search', auth: 'none', rateProfile: 'search' },
      async search() { return [{ nativeId: 's1', title: 'Fake Search', url: 'https://weibo.com/1/s1', kind: 'post' }] },
    }
    rt.repos.sources.upsert({ id: 'fake.search', platform: 'weibo', kind: 'search', name: 'Fake Search', auth: 'none', rateProfile: 'search' })
    const searchSvc = createSearchService({ searchRegistry: createRegistry([searchAdapter]), repos: rt.repos, cooldown: rt.services.cooldown, timeoutMs: 2000 })
    rt.repos.settings.set('cooldown:weibo', expiredCooldown('weibo'))
    const searchResult = await searchSvc.search({ query: 'fake' })
    assert.equal(searchResult.statuses[0].ok, true)
    assert.equal(rt.services.cooldown.get('weibo'), null)

    const readAdapter = {
      meta: { id: 'fake.read', platform: 'weibo', kind: 'read', name: 'Fake Read', auth: 'none', rateProfile: 'read' },
      canHandle: (url) => url.includes('example.com'),
      async read() { return { nativeId: 'r1', title: 'Fake Read', url: 'https://example.com/r1', kind: 'article' } },
    }
    rt.repos.sources.upsert({ id: 'fake.read', platform: 'weibo', kind: 'read', name: 'Fake Read', auth: 'none', rateProfile: 'read' })
    const readSvc = createReadService({ readRegistry: createRegistry([readAdapter]), repos: rt.repos, cooldown: rt.services.cooldown, timeoutMs: 2000 })
    rt.repos.settings.set('cooldown:weibo', expiredCooldown('weibo'))
    const readResult = await readSvc.read({ url: 'https://example.com/r1' })
    assert.equal(readResult.title, 'Fake Read')
    assert.equal(rt.services.cooldown.get('weibo'), null)

    // 成功取数之后的冷却清理异常不能把成功结果回退为失败。
    const originalClear = rt.services.cooldown.clear
    rt.services.cooldown.clear = () => { throw Object.assign(new Error('cooldown storage unavailable'), { code: 'STORAGE_ERROR' }) }
    try {
      rt.repos.settings.set('cooldown:weibo', expiredCooldown('weibo'))
      const hotAfterClearFailure = await runner.run(hotAdapter, { force: true })
      assert.equal(hotAfterClearFailure.ok, true)
      assert.equal(hotAfterClearFailure.count, 1)

      rt.repos.settings.set('cooldown:weibo', expiredCooldown('weibo'))
      const searchAfterClearFailure = await searchSvc.search({ query: 'fake-clear-failure' })
      assert.equal(searchAfterClearFailure.statuses[0].ok, true)
      assert.equal(searchAfterClearFailure.statuses[0].count, 1)

      rt.repos.settings.set('cooldown:weibo', expiredCooldown('weibo'))
      const readAfterClearFailure = await readSvc.read({ url: 'https://example.com/r1' })
      assert.equal(readAfterClearFailure.title, 'Fake Read')
    } finally {
      rt.services.cooldown.clear = originalClear
    }

    const captcha = await douyinSearchFailure({ evaluate: async () => ({ captcha: true }) })
    assert.equal(captcha.code, 'RATE_LIMITED')
    const plainDown = await douyinSearchFailure({ evaluate: async () => false })
    assert.equal(plainDown.code, 'SOURCE_DOWN')
  } finally {
    await rt.dispose()
    cleanup(dir)
  }
})

test('M6.3 硬收口：抖音搜索前置阶段验证码也映射 RATE_LIMITED', async () => {
  const lookup = async () => [{ address: '93.184.216.34', family: 4 }]
  const nav = { platform: 'douyin', loginUrl: 'https://www.douyin.com/', lookup }
  function pageBase() {
    return {
      goto: async () => {},
      currentUrl: async () => '',
      waitFor: async () => {},
      waitForFunction: async () => {},
      evaluate: async () => ({ captcha: false }),
    }
  }

  // 搜索框等待阶段就失败：此前在 try 外，会错误返回 SOURCE_DOWN 且不记冷却。
  const waitPage = pageBase()
  waitPage.waitFor = async () => { throw Object.assign(new Error('searchbar missing'), { code: 'TIMEOUT' }) }
  waitPage.evaluate = async (script) => (String(script).includes('captcha') ? { captcha: true } : { ok: true })
  await assert.rejects(() => openDouyinSearch(waitPage, '测试', nav), (e) => e.code === 'RATE_LIMITED')

  // 输入搜索词阶段失败同样要检查验证码（sleep 共 3s 走完整控制流）。
  const inputPage = pageBase()
  inputPage.evaluate = async (script) => {
    if (String(script).includes('captcha')) return { captcha: true }
    throw new Error('input evaluate failed')
  }
  await assert.rejects(() => openDouyinSearch(inputPage, '测试', nav), (e) => e.code === 'RATE_LIMITED')

  // 不是验证码的早失败仍保持 SOURCE_DOWN，不能误报限流。
  const downPage = pageBase()
  downPage.waitFor = async () => { throw new Error('no searchbar') }
  downPage.evaluate = async () => ({ captcha: false })
  await assert.rejects(() => openDouyinSearch(downPage, '测试', nav), (e) => e.code === 'SOURCE_DOWN')
})

test('M6.3 硬收口：抖音结果提取阶段异常同样映射 RATE_LIMITED', async () => {
  const extract = function fakeDouyinExtract() { return [] }
  const captchaPage = {
    evaluate: async (script) => {
      if (String(script).includes('captcha')) return { captcha: true }
      throw new Error('page navigated to captcha during extraction')
    },
  }
  await assert.rejects(
    () => extractSearchRows(captchaPage, {
      query: '测试', limit: 10, label: '抖音', extract, recover: douyinSearchFailure,
      platform: 'douyin', loginUrl: 'https://www.douyin.com/',
    }),
    (e) => e.code === 'RATE_LIMITED',
  )
  const downPage = {
    evaluate: async (script) => {
      if (String(script).includes('captcha')) return { captcha: false }
      throw new Error('page closed during extraction')
    },
  }
  await assert.rejects(
    () => extractSearchRows(downPage, {
      query: '测试', limit: 10, label: '抖音', extract, recover: douyinSearchFailure,
      platform: 'douyin', loginUrl: 'https://www.douyin.com/',
    }),
    (e) => e.code === 'SOURCE_DOWN',
  )
})
