import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { openDatabase, closeDatabase } from '../lib/infra/sqlite/db.js'
import { migrate } from '../lib/infra/sqlite/migrate.js'
import { createRepositories } from '../lib/infra/sqlite/repositories/index.js'
import { createAccountService } from '../lib/app/account-service.js'
import { TopicBarError } from '../lib/domain/errors.js'
import { accountPlatforms, benchmarkPlatforms, parsePublicTarget } from '../lib/accounts/index.js'
import { enqueue } from '../lib/adapters/sources/login/shared.js'
import { createApiRouter } from '../lib/api/router.js'
import { createToolDefinitions } from '../lib/tools/index.js'

function setupServices({ adapter = null, fetchPublic = null, browser = null, now = '2026-12-28T10:00:00.000Z' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-m54-'))
  const db = openDatabase(path.join(dir, 'topicbar.db'))
  migrate(db, { dbPath: path.join(dir, 'topicbar.db'), backupsDir: path.join(dir, 'backups') })
  const repos = createRepositories(db)
  let current = now
  const guarded = []
  const fakeBrowser = browser ?? createFakeBrowser()
  const service = createAccountService({
    repos,
    browser: fakeBrowser,
    adapters: adapter ? { [adapter.meta.id]: adapter } : {},
    accountPlatforms,
    benchmarkPlatforms,
    fetchPublic: fetchPublic ?? (async () => { throw new Error('fetchPublic not stubbed') }),
    parsePublic: parsePublicTarget,
    guardFactory: async () => {
      const guard = { closed: false, async takeBlocked() { return null }, async close() { this.closed = true } }
      guarded.push(guard)
      return guard
    },
    guardUrl: async (url) => new URL(url),
    enqueue,
    clock: { nowIso: () => current },
    nowMs: () => Date.parse(current),
  })
  return {
    dir, db, repos, service, browser: fakeBrowser, guarded,
    setNow(value) { current = value },
    cleanup() {
      closeDatabase(db)
      fs.rmSync(dir, { recursive: true, force: true })
    },
  }
}

function createFakeBrowser({ available = true } = {}) {
  const pages = []
  const instances = new Map()
  return {
    pages,
    stopped: [],
    removed: [],
    async isAvailable() { return available },
    get(platform) { return instances.get(platform) ?? null },
    async newSession({ platform, headless = true } = {}) {
      instances.set(platform, { platform, headless })
      const page = {
        platform,
        headless,
        closed: false,
        async goto(url) { this.url = url; return true },
        async currentUrl() { return this.url ?? null },
        async evaluate() { return null },
        async close() { this.closed = true },
      }
      pages.push(page)
      return page
    },
    async stop(platform) {
      for (const page of pages) if (page.platform === platform) page.closed = true
      instances.delete(platform)
      this.stopped.push(platform)
      return true
    },
    async removeProfileDir(platform) {
      this.removed.push(platform)
      return true
    },
  }
}

const defaultProfile = () => ({
  nativeId: '42', handle: '42', displayName: '我的B站',
  avatarUrl: 'https://i0.hdslb.com/avatar.png', bio: '简介',
  profileUrl: 'https://space.bilibili.com/42', followers: 100, following: 5, worksCount: 2, verified: false,
})

const defaultWorks = () => [
  {
    nativeId: 'w1', kind: 'video', url: 'https://www.bilibili.com/video/BV1xx411c7mD',
    title: '作品一', summary: '摘要一', publishedAt: '2026-12-27T00:00:00.000Z',
    authorName: '我的B站', stats: { likes: 100, comments: 10, shares: 5, favorites: 2 },
  },
  {
    nativeId: 'w2', kind: 'video', url: 'https://www.bilibili.com/video/BV1xx411c7mE',
    title: '作品二', summary: '摘要二', publishedAt: '2026-12-26T00:00:00.000Z',
    authorName: '我的B站', stats: { likes: 20, comments: 1, shares: 0, favorites: 0 },
  },
]

const favoriteWorks = () => [
  {
    nativeId: 'fav1', kind: 'video', url: 'https://www.bilibili.com/video/BV1fav411c7mD',
    title: '收藏一', summary: '收藏摘要', publishedAt: '2026-12-25T00:00:00.000Z',
    authorName: '我的B站', stats: { likes: 8, comments: 1, shares: 0, favorites: 1 },
  },
]

function createAdapter(platform = 'bilibili', { state = {}, profile = defaultProfile(), works = defaultWorks() } = {}) {
  const calls = { status: 0, profile: 0, works: 0 }
  const internal = {
    status: { state: 'logged_in', account: { mid: '42', uname: '我的B站' } },
    profileError: null,
    worksError: null,
    ...state,
  }
  const adapter = {
    meta: {
      id: platform, platform, name: platform === 'bilibili' ? 'B站' : platform,
      kind: 'account', auth: 'login', loginUrl: 'https://www.bilibili.com/',
      capabilities: { login: true, status: true, profile: true, works: true, favorites: false },
    },
    async status() {
      calls.status += 1
      if (internal.statusError) throw internal.statusError
      return typeof internal.status === 'function' ? internal.status(calls.status) : internal.status
    },
    async profile() {
      calls.profile += 1
      if (internal.profileError) throw internal.profileError
      const value = typeof profile === 'function' ? profile() : profile
      return value
    },
    async works() {
      calls.works += 1
      if (internal.worksError) throw internal.worksError
      return typeof works === 'function' ? works() : works
    },
  }
  return { adapter, calls, state: internal }
}

const benchmarkWork = (index, { likes = 30, publishedAt = '2026-12-20T00:00:00.000Z' } = {}) => ({
  nativeId: `bw${index}`,
  kind: 'video',
  url: `https://www.bilibili.com/video/BV1benchmark${index}`,
  title: `对标作品${index}`,
  summary: `摘要${index}`,
  authorName: '对标账号',
  publishedAt,
  stats: { likes, comments: 0, shares: 0, favorites: 0 },
})

function benchmarkResult({ works = defaultWorks(), profile = {} } = {}) {
  return {
    platform: 'bilibili',
    target: { id: '123', url: 'https://space.bilibili.com/123' },
    profile: {
      nativeId: '123', handle: '123', displayName: '对标账号', bio: '对标简介',
      profileUrl: 'https://space.bilibili.com/123', followers: 1000, following: 10,
      worksCount: works.length, verified: true, ...profile,
    },
    works,
    worksCount: works.length,
    enoughWorks: works.length >= 5,
    limitations: ['B站公开页本次返回若干条；匿名翻页有限'],
    worksRequested: 20,
    worksStopReason: 'partial',
    worksError: null,
  }
}

test('m5-4: 对标账号添加/幂等/分组/更新/删除不删内容', async () => {
  let fetchCalls = 0
  const target = benchmarkResult()
  const env = setupServices({
    fetchPublic: async () => { fetchCalls += 1; return target },
    now: '2026-12-28T10:00:00.000Z',
  })
  try {
    const added = await env.service.add({
      platform: 'bilibili', url: 'https://space.bilibili.com/123', role: 'benchmark', group: '竞品',
    })
    assert.equal(added.account.id, 'bilibili:123')
    assert.equal(added.account.isSelf, false)
    assert.equal(added.account.group, '竞品')
    assert.equal(added.benchmark.worksCount, 2)
    assert.equal(added.benchmark.worksStopReason, 'partial')
    assert.equal(added.benchmark.limitations.length, 1)
    assert.equal(fetchCalls, 1)
    assert.ok(env.browser.pages.some((p) => p.platform === 'bilibili__public' && p.headless === true), '对标必须使用独立匿名 profile')
    assert.equal(env.repos.accounts.listWorks('bilibili:123').length, 2)
    assert.equal(env.repos.items.count(), 2)
    assert.equal(env.repos.accounts.listSnapshots('bilibili:123').length, 1)
    assert.equal(env.repos.accounts.listSnapshots('bilibili:123')[0].captured_at, '2026-12-28')
    assert.equal(env.repos.accounts.listSnapshots('bilibili:123')[0].posts, 2)

    const second = await env.service.add({ platform: 'bilibili', url: 'https://space.bilibili.com/123', note: '二次添加备注' })
    assert.equal(fetchCalls, 2)
    assert.equal(second.account.group, '竞品', '未传 group 时保留原分组')
    assert.equal(second.account.note, '二次添加备注', '重复添加必须落更新后的备注')
    assert.equal(second.account.id, 'bilibili:123')

    const updated = await env.service.update('bilibili:123', { group: '头部', note: '每两周复看', autoSync: false })
    assert.equal(updated.group, '头部')
    assert.equal(updated.note, '每两周复看')
    assert.equal(updated.autoSync, false)
    assert.equal((await env.service.list({ role: 'benchmark', platform: 'bilibili', group: '头部' })).total, 1)
    assert.equal((await env.service.list({ role: 'benchmark', platform: 'bilibili', group: '竞品' })).total, 0)
    assert.equal((await env.service.list({ role: 'my', platform: 'bilibili' })).total, 0)
    assert.equal(env.service.get('bilibili:123').displayName, '对标账号')

    const removed = await env.service.remove('bilibili:123')
    assert.deepEqual(removed, { id: 'bilibili:123', removed: true })
    assert.equal(env.repos.accounts.getById('bilibili:123'), null)
    assert.equal(env.repos.items.count(), 2, '移除账号不删除内容')
    assert.throws(() => env.service.get('bilibili:123'), (err) => err.code === 'NOT_FOUND')

    await assert.rejects(
      env.service.add({ platform: 'bilibili', url: 'https://space.bilibili.com/123', role: 'my' }),
      (err) => err.code === 'INVALID_INPUT' && /登录流程/.test(err.message),
    )
    await assert.rejects(
      env.service.add({ platform: 'kuaishou', handle: 'abc' }),
      (err) => err.code === 'INVALID_INPUT',
    )
  } finally { env.cleanup() }
})

test('m5-4: 爆款分级按样本中位数与排序分页，快照按天追加', async () => {
  const works = [
    benchmarkWork(1, { likes: 300, publishedAt: '2026-12-01T00:00:00.000Z' }),
    benchmarkWork(2, { likes: 150, publishedAt: '2026-12-02T00:00:00.000Z' }),
    benchmarkWork(3, { likes: 30, publishedAt: '2026-12-03T00:00:00.000Z' }),
    benchmarkWork(4, { likes: 10, publishedAt: '2026-12-04T00:00:00.000Z' }),
    benchmarkWork(5, { likes: 5, publishedAt: '2026-12-05T00:00:00.000Z' }),
  ]
  const result = benchmarkResult({ works })
  const env = setupServices({ fetchPublic: async () => result })
  try {
    const { account } = await env.service.add({ platform: 'bilibili', url: 'https://space.bilibili.com/123' })
    const hot = env.service.works(account.id, { sort: 'interactions', limit: 10, offset: 0 })
    assert.equal(hot.sampleSize, 5)
    assert.equal(hot.median, 30)
    assert.deepEqual(hot.items.map((x) => x.nativeId), ['bw1', 'bw2', 'bw3', 'bw4', 'bw5'])
    assert.deepEqual(hot.items.map((x) => x.interactions), [300, 150, 30, 10, 5])
    assert.deepEqual(hot.items.map((x) => x.viralLevel), ['现象级', '爆款', '普通', '数据偏低', '数据偏低'])

    const viral = env.service.works(account.id, { sort: 'viral', limit: 3, offset: 0 })
    assert.equal(viral.total, 5)
    assert.deepEqual(viral.items.map((x) => x.nativeId), ['bw1', 'bw2', 'bw3'])
    const page = env.service.works(account.id, { sort: 'viral', limit: 2, offset: 1 })
    assert.deepEqual(page.items.map((x) => x.nativeId), ['bw2', 'bw3'])

    const latest = env.service.works(account.id, { sort: 'latest', limit: 2, offset: 0 })
    assert.deepEqual(latest.items.map((x) => x.nativeId), ['bw5', 'bw4'])
    const published = env.service.works(account.id, { sort: 'published', limit: 2, offset: 0 })
    assert.deepEqual(published.items.map((x) => x.nativeId), ['bw5', 'bw4'])
    assert.throws(() => env.service.works(account.id, { sort: 'unknown' }), (err) => err.code === 'INVALID_INPUT')
    assert.equal(env.service.works(account.id, { sort: 'recent' }).sort, 'latest')
    assert.deepEqual(env.service.works(account.id, { sort: 'likes' }).items.map((x) => x.nativeId), ['bw1', 'bw2', 'bw3', 'bw4', 'bw5'])

    env.setNow('2026-12-29T10:00:00.000Z')
    await env.service.sync({ id: account.id })
    const snaps = env.service.snapshots(account.id)
    assert.equal(snaps.total, 2)
    assert.deepEqual(snaps.items.map((x) => x.capturedAt), ['2026-12-28', '2026-12-29'])
    assert.equal(snaps.items[0].extra.source, 'benchmark')
  } finally { env.cleanup() }
})

test('m5-4: 登录窗口→轮询状态→同步后建号→退出清 profile', async () => {
  const { adapter, calls, state } = createAdapter('bilibili', {
    state: { status: { state: 'logged_out' } },
  })
  const env = setupServices({ adapter })
  try {
    assert.equal((await env.service.status('bilibili')).state, 'logged_out')
    const opened = await env.service.login('bilibili')
    assert.equal(opened.state, 'pending')
    assert.equal(opened.running, true)
    assert.equal(opened.account, null)
    assert.equal(env.browser.get('bilibili')?.headless, false)
    assert.equal(env.browser.pages.at(-1).url, 'https://www.bilibili.com/')

    const waiting = await env.service.status('bilibili')
    assert.equal(waiting.state, 'logged_out')
    assert.equal(waiting.running, true)
    assert.equal(waiting.account, null)
    assert.equal(calls.profile, 0)

    state.status = { state: 'logged_in', account: { mid: '42', uname: '我的B站' } }
    const done = await env.service.status('bilibili')
    assert.equal(done.state, 'logged_in')
    assert.equal(done.loggedIn, true)
    assert.equal(done.running, false)
    assert.equal(done.account.id, 'bilibili:42')
    assert.equal(done.account.isSelf, true)
    assert.equal(done.account.profile.followers, 100)
    assert.equal(done.synced.profile, true)
    assert.equal(done.synced.works, true)
    assert.equal(done.synced.worksCount, 2)
    assert.equal(done.synced.favorites, false, '适配器未声明收藏能力时不调用收藏')
    assert.equal(done.account.favoritesSupported, false)
    assert.ok(done.limitations.some((line) => /不支持收藏同步/.test(line)))
    assert.ok(env.browser.stopped.includes('bilibili'))
    assert.equal(env.guarded.filter((g) => g.closed).length >= 1, true)

    const my = await env.service.list({ role: 'my', platform: 'bilibili' })
    assert.equal(my.total, 1)
    assert.equal(my.items[0].loginState, 'logged_in')
    assert.equal(env.repos.accounts.listWorks('bilibili:42').length, 2)
    assert.equal(env.repos.accounts.listSnapshots('bilibili:42').length, 1)

    const loggedOut = await env.service.logout('bilibili')
    assert.equal(loggedOut.loggedOut, true)
    assert.equal(loggedOut.profileRemoved, true)
    assert.ok(env.browser.removed.includes('bilibili'))
    assert.ok(env.browser.removed.includes('bilibili__public'), '退出时清理该平台的匿名对标 profile')
    const after = env.repos.accounts.getById('bilibili:42')
    assert.equal(after.login_state, 'logged_out')
    assert.equal(JSON.parse(after.meta_json).lastError, null)
    assert.equal(env.repos.items.count(), 2, '退出登录不删除同步过的内容')

    const afterStatus = await env.service.status('bilibili')
    assert.equal(afterStatus.state, 'logged_out')
    assert.equal(afterStatus.running, false)
    assert.equal((await env.service.list({ role: 'my', platform: 'bilibili' })).total, 1)
  } finally { env.cleanup() }
})

test('m5-4: 同步未登录标记 expired；限流冷却递增并在成功后清零', async () => {
  const { adapter, calls, state } = createAdapter('bilibili')
  const env = setupServices({ adapter })
  try {
    const rowId = env.repos.accounts.create({
      platform: 'bilibili', nativeId: '42', handle: '42', displayName: '我的B站',
      isSelf: true, loginState: 'logged_in', lastSyncAt: '2026-12-27T10:00:00.000Z', meta: {},
    })
    state.status = { state: 'logged_out', reason: '登录已过期' }
    await assert.rejects(env.service.sync({ id: rowId }), (err) => err.code === 'NOT_LOGGED_IN')
    let row = env.repos.accounts.getById(rowId)
    assert.equal(row.login_state, 'expired')
    assert.equal(JSON.parse(row.meta_json).lastError.code, 'NOT_LOGGED_IN')

    env.repos.accounts.update(rowId, { loginState: 'logged_in', meta: {} })
    state.status = { state: 'logged_in', account: { mid: '42', uname: '我的B站' } }
    state.profileError = new TopicBarError('RATE_LIMITED', '请求过多')
    await assert.rejects(env.service.sync({ id: rowId }), (err) => err.code === 'RATE_LIMITED')
    row = env.repos.accounts.getById(rowId)
    const meta = JSON.parse(row.meta_json)
    assert.equal(meta.cooldownLevel, 1)
    assert.ok(Date.parse(meta.cooldownUntil) > Date.parse('2026-12-28T10:00:00.000Z'))
    const statusCallsBefore = calls.status
    await assert.rejects(env.service.sync({ id: rowId }), (err) => err.code === 'RATE_LIMITED' && Boolean(err.details?.retryAt) === true)
    assert.equal(calls.status, statusCallsBefore, '冷却中不启动浏览器探测')

    env.setNow('2026-12-28T10:31:00.000Z')
    state.profileError = null
    const ok = await env.service.sync({ id: rowId })
    assert.equal(ok.account.loginState, 'logged_in')
    assert.equal(ok.account.lastError, null)
    assert.equal(ok.account.cooldownUntil, null)
    assert.equal(ok.synced.worksCount, 2)
    assert.equal(JSON.parse(env.repos.accounts.getById(rowId).meta_json).cooldownLevel, 0)
  } finally { env.cleanup() }
})

test('m5-4: 我的账号已登录时不可直接移除；同步作品失败保留资料并记录错误', async () => {
  const { adapter, state } = createAdapter('bilibili', {
    state: { worksError: new TopicBarError('SOURCE_DOWN', '作品页暂时不可用') },
  })
  const env = setupServices({ adapter })
  try {
    const rowId = env.repos.accounts.create({
      platform: 'bilibili', nativeId: '42', handle: '42', displayName: '旧名字',
      isSelf: true, loginState: 'logged_in', lastSyncAt: null, meta: {},
    })
    const result = await env.service.sync({ id: rowId })
    assert.equal(result.account.displayName, '我的B站')
    assert.equal(result.synced.profile, true)
    assert.equal(result.synced.works, false)
    assert.equal(result.account.worksStopReason, 'error')
    assert.equal(result.account.lastError.code, 'SOURCE_DOWN')
    assert.equal(result.account.loginState, 'logged_in')

    await assert.rejects(
      env.service.remove(rowId),
      (err) => err.code === 'CONFLICT',
    )
    state.status = { state: 'logged_out' }
    await assert.rejects(env.service.sync({ id: rowId }), (err) => err.code === 'NOT_LOGGED_IN')
    const removed = await env.service.remove(rowId)
    assert.equal(removed.removed, true)
    assert.equal(env.repos.items.count(), 0)
  } finally { env.cleanup() }
})

test('m5-4: 收藏失败只记部分失败；状态无法判定标记 failed 并标记登录过期', async () => {
  const { adapter, state } = createAdapter('bilibili')
  adapter.meta.capabilities.favorites = true
  adapter.favorites = async () => { throw new TopicBarError('SOURCE_DOWN', '收藏页暂时不可用') }
  const env = setupServices({ adapter })
  try {
    const rowId = env.repos.accounts.create({
      platform: 'bilibili', nativeId: '42', handle: '42', displayName: '我的B站',
      isSelf: true, loginState: 'logged_in', lastSyncAt: null,
      meta: { favoritesCount: 7, favoritesSynced: 3 },
    })
    const result = await env.service.sync({ id: rowId })
    assert.equal(result.synced.profile, true)
    assert.equal(result.synced.works, true)
    assert.equal(result.synced.favorites, false)
    assert.equal(result.favoritesError.code, 'SOURCE_DOWN')
    assert.deepEqual(result.partialErrors.map((item) => item.scope), ['favorites'])
    assert.equal(result.account.favoritesSupported, true)
    assert.equal(result.account.favoritesCount, 7, '收藏读取失败时保留上次成功数量')
    assert.equal(result.account.favoritesSynced, 3, '收藏读取失败时保留上次同步数')
    assert.ok(result.limitations.some((line) => /收藏同步失败/.test(line)))
    assert.equal(result.account.loginState, 'logged_in')

    state.status = { state: 'unknown', reason: '页面结构异常' }
    await env.browser.newSession({ platform: 'bilibili', headless: false })
    const pending = await env.service.status('bilibili')
    assert.equal(pending.state, 'failed')
    assert.equal(pending.running, false)
    assert.equal(pending.windowOpen, false)
    assert.equal(pending.reason, '页面结构异常')
    assert.equal(env.browser.get('bilibili'), null, '状态无法判定时必须停止登录浏览器并关闭窗口')
    assert.equal(env.repos.accounts.getById(rowId).login_state, 'expired')
    assert.equal(JSON.parse(env.repos.accounts.getById(rowId).meta_json).lastError.code, 'NOT_LOGGED_IN')
} finally { env.cleanup() }
})

test('m5-4: 无系统浏览器时 B站对标仍可读取公开资料，微博/小红书明确报浏览器不可用', async () => {
  const browser = createFakeBrowser({ available: false })
  const calls = []
  const env = setupServices({
    browser,
    fetchPublic: async (args) => {
      calls.push(args)
      return {
        ...benchmarkResult(),
        platform: args.platform,
        target: args.target,
        works: [],
        worksCount: 0,
        worksError: new TopicBarError('BROWSER_UNAVAILABLE', '未检测到可用的系统 Chrome/Edge，无法读取公开作品'),
        worksStopReason: 'error',
        limitations: ['B站作品读取需要系统 Chrome/Edge，已保留公开资料'],
      }
    },
  })
  try {
    const added = await env.service.add({ platform: 'bilibili', url: 'https://space.bilibili.com/123' })
    assert.equal(calls.length, 1)
    assert.equal(calls[0].page, null, '无浏览器时不得创建页面，直接走公开 HTTP 资料')
    assert.equal(added.account.displayName, '对标账号')
    assert.equal(added.account.worksStopReason, 'error')
    assert.ok(added.account.limitations.some((line) => /浏览器|作品/.test(line)))
    assert.equal(env.browser.pages.length, 0)

    await assert.rejects(
      env.service.add({ platform: 'weibo', url: 'https://m.weibo.cn/u/12345' }),
      (err) => err.code === 'BROWSER_UNAVAILABLE',
    )
    await assert.rejects(
      env.service.add({ platform: 'xiaohongshu', url: 'https://www.xiaohongshu.com/user/profile/abc?xsec_token=xyz' }),
      (err) => err.code === 'BROWSER_UNAVAILABLE',
    )
    assert.equal(calls.length, 1, '微博/小红书在浏览器不可用时不得继续抓取')
  } finally { env.cleanup() }
})

test('m5-4: 对标账号 DTO 与列表中不返回 xsec_token', async () => {
  const token = 'xyz'
  const targetUrl = `https://www.xiaohongshu.com/user/profile/abc?xsec_token=${token}&xsec_source=pc_search`
  const env = setupServices({
    fetchPublic: async () => ({
      ...benchmarkResult(),
      platform: 'xiaohongshu',
      target: parsePublicTarget('xiaohongshu', targetUrl),
      profile: { ...benchmarkResult().profile, nativeId: 'abc', handle: 'abc', profileUrl: targetUrl },
    }),
  })
  try {
    const { account } = await env.service.add({ platform: 'xiaohongshu', url: targetUrl })
    assert.ok(!JSON.stringify(account.target).includes(token), 'target 不应带 xsec_token')
    assert.ok(!String(account.target.url).includes('xsec_token'))
    assert.ok(!String(account.profile.profileUrl).includes('xsec_token'))
    const listed = await env.service.list({ role: 'benchmark' })
    assert.ok(!JSON.stringify(listed).includes(token), '列表 DTO 不应泄漏 xsec_token')
    assert.ok(JSON.parse(env.repos.accounts.getById(account.id).meta_json).target.url.includes('xsec_token'), '内部 meta 仍保留 token 供刷新使用')
  } finally { env.cleanup() }
})

test('m5-4: 作品 DTO 不返回 xsec_token（url 与 canonicalUrl 均脱敏，数据库保留原值）', async () => {
  const token = 'SECRET_WORK_TOKEN'
  const targetUrl = `https://www.xiaohongshu.com/user/profile/abc?xsec_token=${token}&xsec_source=pc_search`
  const workUrl = `https://www.xiaohongshu.com/explore/note1?xsec_token=${token}&xsec_source=pc_search`
  const canonicalUrl = `https://www.xiaohongshu.com/explore/note1?xsec_source=pc_search&xsec_token=${token}`
  const relativeUrl = `//www.xiaohongshu.com/explore/note2?xsec_token=${token}&xsec_source=pc_search`
  const relativeCanonical = `//www.xiaohongshu.com/explore/note2?xsec_source=pc_search&xsec_token=${token}`
  const env = setupServices({
    fetchPublic: async () => ({
      ...benchmarkResult(),
      platform: 'xiaohongshu',
      target: parsePublicTarget('xiaohongshu', targetUrl),
      profile: { ...benchmarkResult().profile, nativeId: 'abc', handle: 'abc', profileUrl: targetUrl },
      works: [{
        nativeId: 'note1', kind: 'note', url: workUrl, canonicalUrl,
        title: '带令牌作品', publishedAt: '2026-12-27T00:00:00.000Z',
        authorName: '对标账号', stats: { likes: 10 },
      }, {
        nativeId: 'note2', kind: 'note', url: relativeUrl, canonicalUrl: relativeCanonical,
        title: '协议相对作品', publishedAt: '2026-12-26T00:00:00.000Z',
        authorName: '对标账号', stats: { likes: 5 },
      }],
    }),
  })
  try {
    const { account } = await env.service.add({ platform: 'xiaohongshu', url: targetUrl })
    const out = env.service.works(account.id)
    assert.equal(out.items.length, 2)
    assert.ok(!JSON.stringify(out).includes(token), '作品响应不应包含 xsec_token')
    assert.ok(out.items.every((item) => !String(item.url).includes('xsec_token')))
    assert.ok(out.items.every((item) => !String(item.canonicalUrl).includes('xsec_token')))
    assert.ok(out.items.some((item) => String(item.url).startsWith('//www.xiaohongshu.com/')), '协议相对 URL 形态保留')
    assert.ok(env.repos.accounts.listWorks(account.id)[0].url.includes('xsec_token'), '内部数据库保留原 URL')
  } finally { env.cleanup() }
})

test('m5-4: adapter.status 抛异常时停止登录浏览器并关闭页面', async () => {
  const { adapter, state } = createAdapter('bilibili')
  state.statusError = new TopicBarError('SOURCE_DOWN', '状态接口暂时不可用')
  const env = setupServices({ adapter })
  try {
    await env.browser.newSession({ platform: 'bilibili', headless: false })
    await assert.rejects(() => env.service.status('bilibili'), (err) => err.code === 'SOURCE_DOWN')
    assert.equal(env.browser.get('bilibili'), null, '状态查询异常时必须停止登录浏览器')
    assert.ok(env.browser.stopped.includes('bilibili'))
    assert.equal(env.browser.pages.at(-1).closed, true)
  } finally { env.cleanup() }
})

test('m5-4: 状态失败且错误落库也失败时仍停止浏览器并保留原错误', async () => {
  const { adapter, state } = createAdapter('bilibili')
  state.statusError = new TopicBarError('SOURCE_DOWN', '状态接口暂时不可用')
  const env = setupServices({ adapter })
  try {
    env.repos.accounts.create({
      platform: 'bilibili', nativeId: '42', handle: '42', displayName: '我的B站',
      isSelf: true, loginState: 'logged_in', lastSyncAt: null,
    })
    await env.browser.newSession({ platform: 'bilibili', headless: false })
    env.repos.accounts.update = () => { throw new Error('db write failed') }
    await assert.rejects(() => env.service.status('bilibili'), (err) => err.code === 'SOURCE_DOWN' && err.message.includes('状态接口'))
    assert.equal(env.browser.get('bilibili'), null, '错误落库失败也必须停止浏览器')
    assert.ok(env.browser.stopped.includes('bilibili'))
    assert.equal(env.browser.pages.at(-1).closed, true)
  } finally { env.cleanup() }
})

test('m5-4: 收藏成功写入 favorite 关联且不破坏作品/资料', async () => {
  const { adapter } = createAdapter('bilibili')
  adapter.meta.capabilities.favorites = true
  adapter.favorites = async () => favoriteWorks()
  const env = setupServices({ adapter })
  try {
    const rowId = env.repos.accounts.create({
      platform: 'bilibili', nativeId: '42', handle: '42', displayName: '旧名字',
      isSelf: true, loginState: 'logged_in', lastSyncAt: null, meta: { favoritesCount: 7 },
    })
    const result = await env.service.sync({ id: rowId })
    assert.equal(result.synced.profile, true)
    assert.equal(result.synced.works, true)
    assert.equal(result.synced.favorites, true)
    assert.equal(result.favoritesError, null)
    assert.equal(result.account.favoritesSupported, true)
    assert.equal(result.account.favoritesCount, 1)
    assert.equal(result.account.displayName, '我的B站')
    assert.equal(env.repos.accounts.listWorks(rowId).length, 2)
    const favorites = env.repos.accounts.listWorks(rowId, { relation: 'favorite' })
    assert.equal(favorites.length, 1)
    assert.equal(favorites[0].native_id, 'fav1')
    assert.equal(favorites[0].relation, 'favorite')
    assert.equal(env.repos.items.count(), 3)
  } finally { env.cleanup() }
})

async function callApi(router, method, url, body = undefined, peer = { principal: { kind: 'owner' } }) {
  let status = null
  let text = ''
  const req = { method, url, body }
  const res = {
    writeHead(code) { status = code },
    end(chunk) { text += chunk ?? '' },
  }
  await router.handle(req, res, peer)
  let payload = null
  try { payload = JSON.parse(text) } catch {}
  return { status, body: payload }
}

test('m5-4: /accounts 与 /benchmark API 及 topicbar_accounts 工具闭环', async () => {
  let fetchCalls = 0
  const env = setupServices({
    fetchPublic: async () => { fetchCalls += 1; return benchmarkResult() },
  })
  try {
    const router = createApiRouter({ services: { accounts: env.service } })
    const added = await callApi(router, 'POST', '/topicbar/api/accounts', {
      platform: 'bilibili', url: 'https://space.bilibili.com/123', group: '竞品',
    })
    assert.equal(added.status, 200)
    assert.equal(added.body.ok, true)
    assert.equal(added.body.data.account.id, 'bilibili:123')
    assert.equal(added.body.data.account.group, '竞品')
    const id = encodeURIComponent('bilibili:123')

    const list = await callApi(router, 'GET', '/topicbar/api/accounts?role=benchmark&platform=bilibili')
    assert.equal(list.status, 200)
    assert.equal(list.body.data.total, 1)
    assert.equal(list.body.data.items[0].id, 'bilibili:123')

    const detail = await callApi(router, 'GET', `/topicbar/api/accounts/${id}`)
    assert.equal(detail.body.data.displayName, '对标账号')
    const updated = await callApi(router, 'PATCH', `/topicbar/api/accounts/${id}`, { group: '观察', note: '看粉丝曲线' })
    assert.equal(updated.body.data.group, '观察')
    assert.equal(updated.body.data.note, '看粉丝曲线')

    const benchmark = await callApi(router, 'GET', '/topicbar/api/benchmark?group=' + encodeURIComponent('观察'))
    assert.equal(benchmark.status, 200)
    assert.equal(benchmark.body.data.total, 1)
    assert.equal(benchmark.body.data.groups[0].name, '观察')

    const refreshed = await callApi(router, 'POST', `/topicbar/api/benchmark/${id}/refresh`, {})
    assert.equal(refreshed.status, 200)
    assert.equal(refreshed.body.data.account.id, 'bilibili:123')
    assert.equal(refreshed.body.data.benchmark.worksCount, 2)

    const works = await callApi(router, 'GET', `/topicbar/api/accounts/${id}/works?sort=viral&limit=1&offset=0`)
    assert.equal(works.status, 200)
    assert.equal(works.body.data.total, 2)
    assert.equal(works.body.data.items.length, 1)
    assert.equal(typeof works.body.data.items[0].viralLevel, 'string')
    const worksDefault = await callApi(router, 'GET', `/topicbar/api/accounts/${id}/works`)
    assert.equal(worksDefault.status, 200)
    assert.equal(worksDefault.body.data.items.length, 2)
    env.repos.accounts.addSnapshot({ accountId: 'bilibili:123', capturedAt: '2026-12-29', followers: 10, following: 1, posts: 2 })
    env.repos.accounts.addSnapshot({ accountId: 'bilibili:123', capturedAt: '2026-12-30', followers: 11, following: 1, posts: 2 })
    const snapshots = await callApi(router, 'GET', `/topicbar/api/accounts/${id}/snapshots`)
    assert.equal(snapshots.body.data.total, 3)
    assert.deepEqual(snapshots.body.data.items.map((x) => x.capturedAt), ['2026-12-28', '2026-12-29', '2026-12-30'])

    const missing = await callApi(router, 'GET', '/topicbar/api/accounts/unknown')
    assert.equal(missing.status, 404)
    assert.equal(missing.body.error.code, 'NOT_FOUND')
    const forbidden = await callApi(router, 'GET', '/topicbar/api/accounts', undefined, { principal: { kind: 'guest' } })
    assert.equal(forbidden.status, 403)

    const tools = createToolDefinitions({ services: { accounts: env.service } })
    const tool = tools.find((item) => item.name === 'topicbar_accounts')
    assert.ok(tool)
    const toolList = await tool.execute({ action: 'list', role: 'benchmark' }, {})
    assert.equal(toolList.ok, true)
    assert.equal(toolList.data.total, 1)
    const toolWorks = await tool.execute({ action: 'works', id: 'bilibili:123', sort: 'latest', limit: 2 }, {})
    assert.equal(toolWorks.ok, true)
    assert.equal(toolWorks.data.total, 2)
    const toolBenchmark = await tool.execute({ action: 'benchmark', group: '观察' }, {})
    assert.equal(toolBenchmark.ok, true)
    assert.equal(toolBenchmark.data.total, 1)
    const toolSync = await tool.execute({ action: 'sync', id: 'bilibili:123' }, {})
    assert.equal(toolSync.ok, true)
    assert.equal(toolSync.data.benchmark.worksCount, 2)
    const toolBad = await tool.execute({ action: 'nonsense' }, {})
    assert.equal(toolBad.ok, false)
    assert.equal(toolBad.error.code, 'INVALID_INPUT')
    assert.ok(fetchCalls >= 2)

    const removed = await callApi(router, 'DELETE', `/topicbar/api/accounts/${id}`)
    assert.equal(removed.status, 200)
    assert.equal(removed.body.data.removed, true)
  } finally { env.cleanup() }
})

test('m5-4: 登录会话 API：login → status 建号 → logout 只清该平台', async () => {
  const { adapter, state } = createAdapter('bilibili')
  const env = setupServices({ adapter })
  try {
    const router = createApiRouter({ services: { accounts: env.service } })
    const login = await callApi(router, 'POST', '/topicbar/api/account-sessions/bilibili/login')
    assert.equal(login.status, 200)
    assert.equal(login.body.data.state, 'pending')
    assert.equal(login.body.data.running, true)

    const status = await callApi(router, 'GET', '/topicbar/api/account-sessions/bilibili/status')
    assert.equal(status.status, 200)
    assert.equal(status.body.data.loggedIn, true)
    assert.equal(status.body.data.account.id, 'bilibili:42')
    assert.equal(status.body.data.synced.worksCount, 2)
    assert.ok(env.browser.stopped.includes('bilibili'))

    const logout = await callApi(router, 'POST', '/topicbar/api/account-sessions/bilibili/logout')
    assert.equal(logout.status, 200)
    assert.equal(logout.body.data.loggedOut, true)
    assert.equal(logout.body.data.profileRemoved, true)
    assert.ok(env.browser.removed.includes('bilibili'))
    const my = await callApi(router, 'GET', '/topicbar/api/accounts?role=my&platform=bilibili')
    assert.equal(my.body.data.total, 1)
    assert.equal(my.body.data.items[0].loginState, 'logged_out')

    state.status = { state: 'logged_out' }
    const after = await callApi(router, 'GET', '/topicbar/api/account-sessions/bilibili/status')
    assert.equal(after.body.data.state, 'logged_out')
    assert.equal(after.body.data.running, false)
  } finally { env.cleanup() }
})

test('m5-4: 对标同步期间移除账号不会被重新写回', async () => {
  let hold = false
  let releaseFetch = null
  let markStarted = null
  const started = new Promise((resolve) => { markStarted = resolve })
  const env = setupServices({
    fetchPublic: async () => {
      if (hold) {
        hold = false
        markStarted()
        await new Promise((resolve) => { releaseFetch = resolve })
      }
      return benchmarkResult()
    },
  })
  try {
    const { account } = await env.service.add({ platform: 'bilibili', url: 'https://space.bilibili.com/123' })
    hold = true
    const syncing = env.service.sync({ id: account.id })
    await started
    const removing = env.service.remove(account.id)
    releaseFetch()
    await syncing
    const removed = await removing
    assert.equal(removed.removed, true)
    assert.equal(env.repos.accounts.getById(account.id), null)
  } finally { env.cleanup() }
})

test('m5-4: 我的账号同步期间更新分组，不被同步旧 meta 覆盖', async () => {
  const { adapter } = createAdapter('bilibili')
  let releaseWorks = null
  let markWorks = null
  const worksStarted = new Promise((resolve) => { markWorks = resolve })
  adapter.works = async () => {
    markWorks()
    await new Promise((resolve) => { releaseWorks = resolve })
    return defaultWorks()
  }
  const env = setupServices({ adapter })
  try {
    const rowId = env.repos.accounts.create({
      platform: 'bilibili', nativeId: '42', handle: '42', displayName: '旧名字',
      isSelf: true, loginState: 'logged_in', lastSyncAt: null, meta: { note: '旧备注' },
    })
    const syncing = env.service.sync({ id: rowId })
    await worksStarted
    const updating = env.service.update(rowId, { group: '同步中改分组', note: '同步后保留' })
    releaseWorks()
    const result = await syncing
    const updated = await updating
    assert.equal(result.account.group, null)
    assert.equal(updated.group, '同步中改分组')
    assert.equal(updated.note, '同步后保留')
    assert.equal(updated.profile.followers, 100, '同步写入的资料不被旧 meta 覆盖')
    assert.equal(updated.displayName, '我的B站')
    assert.equal(env.repos.accounts.getById(rowId).group_name, '同步中改分组')
  } finally { env.cleanup() }
})
