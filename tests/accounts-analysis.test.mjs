// 对标账号分析（v7 5.5）单元测试：缓存/过期/refresh、同步触发、样本不足、同步失败降级、baseline、account-service 集成（缓存失效/remove 冲突）。
import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { openDatabase, closeDatabase } from '../lib/infra/sqlite/db.js'
import { migrate } from '../lib/infra/sqlite/migrate.js'
import { createRepositories } from '../lib/infra/sqlite/repositories/index.js'
import { createAccountAnalysis } from '../lib/app/accounts/analysis.js'
import { createAccountService } from '../lib/app/account-service.js'
import { createTopicService } from '../lib/app/topic-service.js'
import { TopicBarError } from '../lib/domain/errors.js'
import { accountPlatforms, benchmarkPlatforms, parsePublicTarget } from '../lib/accounts/index.js'
import { enqueue } from '../lib/adapters/sources/login/shared.js'

const NOW = '2026-12-31T12:00:00.000Z'
const DAY = 86400000

function setupRepos() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-analysis-'))
  const dbPath = path.join(dir, 'topicbar.db')
  const db = openDatabase(dbPath)
  migrate(db, { dbPath, backupsDir: path.join(dir, 'backups') })
  const repos = createRepositories(db)
  return {
    dir, db, repos,
    clock: { nowIso: () => NOW },
    cleanup() { closeDatabase(db); fs.rmSync(dir, { recursive: true, force: true }) },
  }
}

function seedWork(repos, { accountId, id, title, publishedAt, likes = 100, platform = 'bilibili' }) {
  repos.items.upsert({
    id, platform, kind: 'video', title, url: `https://www.bilibili.com/video/${id}`,
    content_hash: `hash-${id}`, dedupe_group: `dg-${id}`,
    published_at: publishedAt, fetched_at: publishedAt,
    stats_json: JSON.stringify({ views: likes * 20, likes, comments: Math.floor(likes / 5), shares: Math.floor(likes / 10), favorites: Math.floor(likes / 4) }),
  })
  repos.accounts.linkWork({ accountId, itemId: id, relation: 'work', now: NEWER(publishedAt) })
}

function NEWER(iso) { return new Date(Date.parse(iso) + 1000).toISOString() }

function makeWorks(repos, accountId, count, { prefix = 'AI 工具 测评', start = '2026-12-20T10:00:00.000Z', likes = 100 } = {}) {
  const out = []
  for (let i = 0; i < count; i += 1) {
    const id = `${accountId.replace(/[^a-z0-9]/gi, '')}-w${i}`
    const publishedAt = new Date(Date.parse(start) + i * DAY).toISOString()
    seedWork(repos, { accountId, id, title: `${prefix} 第${i + 1}期`, publishedAt, likes: likes * (i + 1) })
    out.push(id)
  }
  return out
}

test('analyze：缓存缺失触发同步并写缓存，二次命中缓存，refresh 与过期重算', async () => {
  const env = setupRepos()
  try {
    const accountId = 'bilibili:946974'
    env.repos.accounts.create({ id: accountId, platform: 'bilibili', nativeId: '946974', handle: '946974', displayName: 'UP主甲', isSelf: false })
    const ids = makeWorks(env.repos, accountId, 4)
    let nowMs = Date.parse(NOW)
    let syncCalls = 0
    const accountsService = { async sync({ id }) { syncCalls += 1; assert.equal(id, accountId); return { ok: true } } }
    const analysis = createAccountAnalysis({ repos: env.repos, clock: env.clock, accountsService, nowMs: () => nowMs })

    const r1 = await analysis.analyze(accountId)
    assert.equal(r1.accountId, accountId)
    assert.equal(r1.cached, false)
    assert.equal(r1.sampleSize, 4)
    assert.equal(r1.insufficient, false)
    assert.equal(r1.generatedAt, NOW)
    assert.equal(r1.synced, true)
    assert.equal(syncCalls, 1)
    assert.equal(r1.analysis.sampleSize, 4)
    assert.equal(r1.analysis.totalWorks, 4)
    assert.ok(Array.isArray(r1.analysis.topWorks))
    assert.ok(r1.analysis.topWorks.length >= 1 && r1.analysis.topWorks.length <= 5)
    assert.ok(Array.isArray(r1.analysis.topTerms))
    assert.ok(Array.isArray(r1.analysis.insights))
    assert.ok(r1.analysis.interactions && typeof r1.analysis.interactions === 'object')
    // 顶层展开分析字段
    assert.equal(r1.totalWorks, 4)
    assert.ok(r1.topWorks.length >= 1)
    // 写缓存
    const cachedRow = env.repos.accountAnalyses.get(accountId)
    assert.ok(cachedRow)
    assert.equal(cachedRow.generated_at, NOW)
    assert.equal(cachedRow.sample_size, 4)
    assert.equal(JSON.parse(cachedRow.summary_json).sampleSize, 4)

    // 二次命中缓存：不再同步
    const r2 = await analysis.analyze(accountId)
    assert.equal(r2.cached, true)
    assert.equal(r2.sampleSize, 4)
    assert.equal(r2.insufficient, false)
    assert.equal(syncCalls, 1)
    assert.equal(r2.analysis.totalWorks, 4)

    // refresh 强制重算
    const r3 = await analysis.analyze(accountId, { refresh: true })
    assert.equal(r3.cached, false)
    assert.equal(syncCalls, 2)

    // 超过 7 天缓存过期 → 重算
    nowMs = Date.parse(NOW) + 8 * DAY
    const r4 = await analysis.analyze(accountId)
    assert.equal(r4.cached, false)
    assert.equal(syncCalls, 3)

    // 参数错误
    await assert.rejects(() => analysis.analyze(''), (e) => e.code === 'INVALID_INPUT' && /缺少账号 id/.test(e.message))
    await assert.rejects(() => analysis.analyze('nope'), (e) => e.code === 'NOT_FOUND' && /账号不存在/.test(e.message))
    // 新增作品后 refresh 能看到新样本
    seedWork(env.repos, { accountId, id: 'new-work-1', title: 'AI 工具 新作', publishedAt: '2026-12-30T10:00:00.000Z', likes: 9999 })
    const r5 = await analysis.analyze(accountId, { refresh: true })
    assert.equal(r5.sampleSize, 5)
    assert.equal(syncCalls, 4)
    assert.ok(r5.analysis.topWorks.some((w) => w.title === 'AI 工具 新作'))
    assert.ok(ids.length === 4)
  } finally { env.cleanup() }
})

test('analyze：样本不足仍返回 insufficient，同步失败时有作品降级、无作品抛错', async () => {
  const env = setupRepos()
  try {
    const a2 = 'bilibili:100'
    env.repos.accounts.create({ id: a2, platform: 'bilibili', nativeId: '100', handle: '100', displayName: 'UP乙', isSelf: false })
    makeWorks(env.repos, a2, 2)
    let syncCalls = 0
    const okSync = { async sync() { syncCalls += 1; return { ok: true } } }
    const analysis = createAccountAnalysis({ repos: env.repos, clock: env.clock, accountsService: okSync, nowMs: () => Date.parse(NOW) })
    const r = await analysis.analyze(a2)
    assert.equal(r.insufficient, true)
    assert.equal(r.sampleSize, 2)
    assert.equal(r.analysis.sampleSize, 2)
    assert.equal(r.analysis.totalWorks, 2)
    assert.equal(syncCalls, 1)

    // 有作品但同步失败 → 用已有作品分析并带 syncError
    const a3 = 'bilibili:200'
    env.repos.accounts.create({ id: a3, platform: 'bilibili', nativeId: '200', handle: '200', displayName: 'UP丙', isSelf: false })
    makeWorks(env.repos, a3, 3)
    const failSync = { async sync() { throw new TopicBarError('NOT_LOGGED_IN', '需要登录', { platform: 'bilibili' }) } }
    const analysisFail = createAccountAnalysis({ repos: env.repos, clock: env.clock, accountsService: failSync, nowMs: () => Date.parse(NOW) })
    const r2 = await analysisFail.analyze(a3)
    assert.equal(r2.cached, false)
    assert.equal(r2.sampleSize, 3)
    assert.equal(r2.insufficient, false)
    assert.equal(r2.syncError.code, 'NOT_LOGGED_IN')
    assert.match(r2.syncError.message, /需要登录/)
    assert.equal(r2.synced, undefined)

    // 无作品且同步失败 → 抛原错
    const a4 = 'bilibili:300'
    env.repos.accounts.create({ id: a4, platform: 'bilibili', nativeId: '300', handle: '300', displayName: 'UP丁', isSelf: false })
    await assert.rejects(() => analysisFail.analyze(a4), (e) => e.code === 'NOT_LOGGED_IN')
    // 未注入 accountsService 且无 benchmarkSync → 不抛错：已有新鲜缓存则直接命中
    const analysisNoSync = createAccountAnalysis({ repos: env.repos, clock: env.clock, nowMs: () => Date.parse(NOW) })
    const r3 = await analysisNoSync.analyze(a2)
    assert.equal(r3.cached, true)
    assert.equal(r3.analysis.sampleSize, 2)
    // invalidate 清缓存后再次 analyze：无同步依赖也能按现有作品计算
    analysisNoSync.invalidate(a2)
    const r4 = await analysisNoSync.analyze(a2)
    assert.equal(r4.cached, false)
    assert.equal(r4.analysis.sampleSize, 2)
    assert.equal(r4.synced, undefined)
    assert.ok(env.repos.accountAnalyses.get(a2))
    analysisNoSync.invalidate(a2)
    assert.equal(env.repos.accountAnalyses.get(a2), null)
  } finally { env.cleanup() }
})

test('baseline：只读我的账号（is_self=1）作品，不读对标账号，并合并 origin=own_article 历史文章', () => {
  const env = setupRepos()
  try {
    const mine = 'bilibili:42'
    const bench = 'bilibili:946974'
    const bench2 = 'bilibili:100'
    env.repos.accounts.create({ id: bench, platform: 'bilibili', nativeId: '946974', handle: '946974', displayName: 'UP主甲', isSelf: false })
    env.repos.accounts.create({ id: bench2, platform: 'bilibili', nativeId: '100', handle: '100', displayName: 'UP乙', isSelf: false })
    env.repos.accounts.create({ id: mine, platform: 'bilibili', nativeId: '42', handle: '42', displayName: '我', isSelf: true, loginState: 'logged_in' })
    makeWorks(env.repos, mine, 4, { prefix: '我的文章 AI' })
    makeWorks(env.repos, bench, 4, { prefix: '对标 AI' })
    makeWorks(env.repos, bench2, 3, { prefix: '对标 AI' })
    // 素材库「我的历史文章」并入基线；通用素材不并入。
    env.repos.materials.create({
      id: 'mat-own-1', type: 'text', title: '我的历史文章 AI 工具', text_content: '正文',
      origin: 'own_article', platform: 'bilibili', published_at: '2026-12-25T10:00:00.000Z',
    })
    env.repos.materials.create({ id: 'mat-general-1', type: 'text', title: '通用素材 AI', text_content: '正文', origin: 'general' })

    const analysis = createAccountAnalysis({ repos: env.repos, clock: env.clock, nowMs: () => Date.parse(NOW) })
    const base = analysis.baseline()
    // 只统计「我的账号」：对标账号不进入基线
    assert.equal(base.accounts.length, 1)
    assert.equal(base.accounts[0].accountId, mine)
    assert.equal(base.accounts[0].name, '我')
    assert.equal(base.accounts[0].works, 4)
    assert.equal(base.accounts.some((a) => a.accountId === bench), false)
    assert.equal(base.accounts.some((a) => a.accountId === bench2), false)
    // 我的历史文章素材并入
    assert.equal(base.ownArticles, 1)
    assert.equal(base.totalWorks, 5)
    assert.equal(base.sampleSize, 5)
    assert.equal(typeof base.avgInteractions, 'number')
    assert.ok(base.interactions && typeof base.interactions === 'object')
    assert.ok(Array.isArray(base.topTerms) && base.topTerms.length >= 1)
    assert.ok(base.topTerms.some((t) => t.term && String(t.term).includes('ai')))
    assert.ok(Array.isArray(base.clusters))
    assert.ok(base.cadence && typeof base.cadence === 'object')

    // 空库基线不抛错
    const env2 = setupRepos()
    try {
      const empty = createAccountAnalysis({ repos: env2.repos, clock: env2.clock, nowMs: () => Date.parse(NOW) })
      const b0 = empty.baseline()
      assert.equal(b0.totalWorks, 0)
      assert.equal(b0.avgInteractions, 0)
      assert.deepEqual(b0.accounts, [])
      assert.equal(b0.ownArticles, 0)
    } finally { env2.cleanup() }
  } finally { env.cleanup() }
})

function makeAccountService(env, { fetchPublic, nowIso }) {
  return createAccountService({
    repos: env.repos,
    adapters: {},
    accountPlatforms,
    benchmarkPlatforms,
    guardFactory: async () => ({ async takeBlocked() { return null }, async close() {} }),
    guardUrl: async (url) => new URL(url),
    enqueue,
    parsePublic: parsePublicTarget,
    fetchPublic,
    clock: { nowIso },
  })
}

test('accountService 集成：analyze 触发 sync、同步后缓存失效、list 暴露 hasAnalysis、remove 被引用时 CONFLICT', async () => {
  const env = setupRepos()
  try {
    // 使用接近真实时间的 clock，使 account-service 内部 createAccountAnalysis 的默认 nowMs 判定缓存为新鲜
    let current = new Date().toISOString()
    let fetchCalls = 0
    const works = [1, 2, 3].map((i) => ({
      title: `AI 工具 拆解 ${i}`, url: `https://www.bilibili.com/video/BV${i}`,
      publishedAt: new Date(Date.parse(current) - i * DAY).toISOString(),
      stats: { views: 1000 * i, likes: 100 * i, comments: 10 * i, shares: 5 * i },
    }))
    const fetchPublic = async ({ platform, target }) => {
      fetchCalls += 1
      assert.equal(platform, 'bilibili')
      assert.equal(target.id, '946974')
      return { profile: { nativeId: '946974', handle: '946974', displayName: 'UP主甲' }, works }
    }
    const service = makeAccountService(env, { fetchPublic, nowIso: () => current })
    // 预置对标账号（未同步过作品）
    const accountId = 'bilibili:946974'
    env.repos.accounts.create({
      id: accountId, platform: 'bilibili', nativeId: '946974', handle: '946974', displayName: 'UP主甲', isSelf: false,
      meta: { target: { id: '946974', url: 'https://space.bilibili.com/946974', platform: 'bilibili' } },
    })

    // 首次 analyze：调用 sync → 写入 3 条作品 → 分析并缓存
    const r1 = await service.analyze(accountId)
    assert.equal(fetchCalls, 1)
    assert.equal(r1.cached, false)
    assert.equal(r1.sampleSize, 3)
    assert.equal(r1.insufficient, false)
    assert.equal(r1.analysis.totalWorks, 3)
    assert.ok(env.repos.accountAnalyses.get(accountId), '同步后分析应已落缓存')

    // list 暴露 hasAnalysis / analysisGeneratedAt
    const listed = await service.list({ role: 'benchmark' })
    const item = listed.items.find((a) => a.id === accountId)
    assert.equal(item.hasAnalysis, true)
    assert.equal(item.analysisGeneratedAt, r1.generatedAt)

    // 二次 analyze：命中缓存，不再触发 sync
    const r2 = await service.analyze(accountId)
    assert.equal(r2.cached, true)
    assert.equal(fetchCalls, 1)
    assert.equal(r2.sampleSize, 3)

    // sync 成功后分析缓存失效
    await service.sync({ id: accountId })
    assert.equal(fetchCalls, 2)
    assert.equal(env.repos.accountAnalyses.get(accountId), null)
    const listedAfter = await service.list({ role: 'benchmark' })
    const itemAfter = listedAfter.items.find((a) => a.id === accountId)
    assert.equal(itemAfter.hasAnalysis, false)
    assert.equal(itemAfter.analysisGeneratedAt, null)
    // 再次 analyze 重新同步 + 重算
    const r3 = await service.analyze(accountId)
    assert.equal(r3.cached, false)
    assert.equal(fetchCalls, 3)
    assert.ok(env.repos.accountAnalyses.get(accountId))

    // baseline 只读「我的账号」：该测试只有对标账号 → 基线为空
    const base = service.baseline()
    assert.equal(base.totalWorks, 0)
    assert.deepEqual(base.accounts, [])

    // 选题引用该账号作品作为证据 → remove 抛 CONFLICT，账号保留
    const workRows = env.repos.accounts.listWorks(accountId, { relation: 'work' })
    assert.equal(workRows.length, 3)
    const workItemId = workRows[0].id
    const topicService = createTopicService({ repos: env.repos, clock: env.clock })
    const topic = env.repos.topics.create({ title: '对标作品拆解选题' })
    const topicId = topic.id ?? topic
    await topicService.addEvidence(topicId, { accountId, workItemId, workRelation: 'work', quote: '爆款结构可复用' })
    await assert.rejects(() => service.remove(accountId), (e) => {
      assert.equal(e.code, 'CONFLICT')
      assert.deepEqual(e.details.topicIds, [topicId])
      assert.match(e.message, /选题证据/)
      return true
    })
    assert.ok(env.repos.accounts.getById(accountId), '冲突时账号不能被删除')
    assert.ok(env.repos.accountAnalyses.get(accountId), '冲突时缓存不失效')

    // 解锁路径：删除选题（级联证据）后可移除账号
    await topicService.delete(topicId)
    const removed = await service.remove(accountId)
    assert.deepEqual(removed, { id: accountId, removed: true })
    assert.equal(env.repos.accounts.getById(accountId), null)
    assert.equal(env.repos.accountAnalyses.get(accountId), null)
  } finally { env.cleanup() }
})
