// 账号发现（v7 §5.5）单元测试：查询计划（每平台单条查询）、时间窗/无时间条目、排除词、
// 作者聚合与 addable 三态、平台状态映射（ok/empty/cached/cooling/not_logged_in/failed/unsupported）、
// 跳过外层汇总、排序/minWorks/limit、add 落库。
import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { openDatabase, closeDatabase } from '../lib/infra/sqlite/db.js'
import { migrate } from '../lib/infra/sqlite/migrate.js'
import { createRepositories } from '../lib/infra/sqlite/repositories/index.js'
import { createDiscover } from '../lib/app/accounts/discover.js'
import { createAccountService } from '../lib/app/account-service.js'
import { TopicBarError } from '../lib/domain/errors.js'
import { accountPlatforms, benchmarkPlatforms, parsePublicTarget } from '../lib/accounts/index.js'
import { enqueue } from '../lib/adapters/sources/login/shared.js'

const NOW = '2026-12-31T12:00:00.000Z'
const NOW_MS = Date.parse(NOW)
const HOUR = 3600e3

function setupRepos() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-discover-'))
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

function makeSearch({ byPlatform = {}, throwPlatforms = {}, statuses = null } = {}) {
  const calls = []
  async function search(input) {
    calls.push(input)
    const p = input.platforms?.[0] ?? null
    if (p && throwPlatforms[p]) throw throwPlatforms[p]
    if (statuses) return { items: [], statuses: statuses(p) }
    const entry = byPlatform[p]
    if (!entry) return { items: [], statuses: [{ platform: p, status: 'ok', count: 0 }] }
    return { items: entry.items ?? [], statuses: entry.statuses ?? [{ platform: p, status: 'ok', count: (entry.items ?? []).length }] }
  }
  return { search, calls }
}

function work(platform, authorId, authorName, n, extra = {}) {
  return {
    platform,
    author_id: authorId,
    author_name: authorName,
    title: `${authorName ?? '作者'} 作品 ${n}`,
    url: `https://example.com/${platform}/${authorId ?? authorName}/${n}`,
    published_at: new Date(NOW_MS - n * 2 * HOUR).toISOString(),
    stats: { likes: 10 * n, comments: n, shares: n, favorites: n },
    ...extra,
  }
}

test('discover：领域取词 → 每平台只发 1 条查询（预算 = 平台数 × 1），适配器取 50 条上限', async () => {
  const env = setupRepos()
  try {
    const domainId = env.repos.domains.create({ name: 'AI 工具', rule: '+AI 效率 !广告', enabled: true })
    const search = makeSearch({ byPlatform: { bilibili: { items: [work('bilibili', '946974', 'UP主甲', 1), work('bilibili', '946974', 'UP主甲', 2)] } } })
    const discover = createDiscover({
      repos: env.repos, clock: env.clock, searchService: search,
      searchPlatforms: ['bilibili', 'weibo'], parseTarget: parsePublicTarget,
    })
    const res = await discover.discover({ domainId, platforms: ['bilibili', 'weibo'] })
    // 必选词（+词）优先：只有一条查询
    assert.equal(search.calls.length, 2)
    assert.deepEqual(search.calls.map((c) => c.query), ['ai', 'ai'])
    assert.deepEqual(search.calls.map((c) => c.platforms), [['bilibili'], ['weibo']])
    assert.ok(search.calls.every((c) => c.limit === 50))
    assert.deepEqual(res.keywords, ['ai'])

    // 没有必选词 → 取前 3 个普通词
    const d2 = env.repos.domains.create({ name: '效率', rule: '效率 工具 教程 评测', enabled: true })
    const search2 = makeSearch({ byPlatform: { bilibili: { items: [] } } })
    const discover2 = createDiscover({
      repos: env.repos, clock: env.clock, searchService: search2,
      searchPlatforms: ['bilibili'], parseTarget: parsePublicTarget,
    })
    await discover2.discover({ domainId: d2, platforms: ['bilibili'] })
    assert.deepEqual(search2.calls[0].query, '效率 工具 教程')

    // 显式 keyword 覆盖领域取词
    const search3 = makeSearch({ byPlatform: { bilibili: { items: [] } } })
    const discover3 = createDiscover({
      repos: env.repos, clock: env.clock, searchService: search3,
      searchPlatforms: ['bilibili'], parseTarget: parsePublicTarget,
    })
    await discover3.discover({ domainId, keyword: 'AI 编程', platforms: ['bilibili'] })
    assert.deepEqual(search3.calls[0].query, 'AI 编程')

    // 领域不存在 → INVALID_INPUT
    await assert.rejects(() => discover.discover({ domainId: 'dom_missing' }), (e) => e.code === 'INVALID_INPUT' && /领域不存在/.test(e.message))
  } finally { env.cleanup() }
})

test('discover：时间窗过滤、无时间条目计入 undatedSkipped、includeUndated 纳入并标注', async () => {
  const env = setupRepos()
  try {
    const inside = { platform: 'bilibili', author_id: '1', author_name: '甲', title: '窗口内', url: 'https://e.com/1', published_at: new Date(NOW_MS - 2 * HOUR).toISOString(), stats: { likes: 10 } }
    const outside = { platform: 'bilibili', author_id: '2', author_name: '乙', title: '窗口外', url: 'https://e.com/2', published_at: new Date(NOW_MS - 30 * 24 * HOUR).toISOString(), stats: { likes: 10 } }
    const undated = { platform: 'bilibili', author_id: '3', author_name: '丙', title: '无时间', url: 'https://e.com/3', stats: { likes: 10 } }
    const onlyFetched = { platform: 'bilibili', author_id: '4', author_name: '丁', title: '只有抓取时间', url: 'https://e.com/4', fetched_at: new Date(NOW_MS - 1.5 * HOUR).toISOString(), stats: { likes: 10 } }
    const search = makeSearch({ byPlatform: { bilibili: { items: [inside, outside, undated, onlyFetched] } } })
    const discover = createDiscover({
      repos: env.repos, clock: env.clock, searchService: search,
      searchPlatforms: ['bilibili'], parseTarget: parsePublicTarget,
    })
    const res = await discover.discover({ platforms: ['bilibili'], windowHours: 168, minWorks: 1 })
    assert.equal(res.undatedSkipped, 1)
    const names = res.candidates.map((c) => c.authorName)
    assert.ok(names.includes('甲'))
    assert.ok(names.includes('丁')) // publishedAt 缺失时回退 fetchedAt
    assert.ok(!names.includes('乙')) // 超出时间窗
    assert.ok(!names.includes('丙')) // 两者都缺失且 includeUndated=false
    // 缩小时间窗 → 窗口内条目也被剔除
    const res2 = await discover.discover({ platforms: ['bilibili'], windowHours: 1, minWorks: 1 })
    assert.equal(res2.candidates.length, 0)
    assert.equal(res2.undatedSkipped, 1)

    // includeUndated=true → 纳入并标注 dateUnknown
    const res3 = await discover.discover({ platforms: ['bilibili'], windowHours: 168, minWorks: 1, includeUndated: true })
    const undatedCandidate = res3.candidates.find((c) => c.authorName === '丙')
    assert.ok(undatedCandidate)
    assert.equal(undatedCandidate.dateUnknown, true)
    assert.equal(res3.undatedSkipped, 0)
    assert.equal(undatedCandidate.topWorks[0].dateUnknown, true)
  } finally { env.cleanup() }
})

test('discover：排除词命中的标题/摘要本地剔除', async () => {
  const env = setupRepos()
  try {
    const domainId = env.repos.domains.create({ name: 'AI', rule: '+AI !广告', enabled: true })
    const keep = { platform: 'bilibili', author_id: '1', author_name: '甲', title: 'AI 教程', url: 'https://e.com/1', published_at: NOW, stats: { likes: 1 } }
    const dropTitle = { platform: 'bilibili', author_id: '2', author_name: '乙', title: 'AI 广告投放', url: 'https://e.com/2', published_at: NOW, stats: { likes: 1 } }
    const dropSummary = { platform: 'bilibili', author_id: '3', author_name: '丙', title: 'AI 案例', summary: '含广告投放经验', url: 'https://e.com/3', published_at: NOW, stats: { likes: 1 } }
    const search = makeSearch({ byPlatform: { bilibili: { items: [keep, dropTitle, dropSummary] } } })
    const discover = createDiscover({
      repos: env.repos, clock: env.clock, searchService: search,
      searchPlatforms: ['bilibili'], parseTarget: parsePublicTarget,
    })
    const res = await discover.discover({ domainId, platforms: ['bilibili'], minWorks: 1 })
    assert.deepEqual(res.candidates.map((c) => c.authorName), ['甲'])
  } finally { env.cleanup() }
})

test('discover：作者聚合（同平台按 authorId、跨平台同名不合并）与聚合字段', async () => {
  const env = setupRepos()
  try {
    const search = makeSearch({
      byPlatform: {
        bilibili: {
          items: [
            { platform: 'bilibili', author_id: '946974', author_name: 'UP主甲', title: '作品一', url: 'https://e.com/b1', published_at: NOW, stats: { likes: 10, comments: 2, shares: 1, favorites: 1 } },
            { platform: 'bilibili', author_id: '946974', author_name: 'UP主甲', title: '作品二', url: 'https://e.com/b2', published_at: NOW, stats: { likes: 30, comments: 2, shares: 1, favorites: 1 } },
            { platform: 'bilibili', author_id: '946974', author_name: 'UP主甲', title: '作品三', url: 'https://e.com/b3', published_at: NOW, stats: { likes: 20, comments: 2, shares: 1, favorites: 1 } },
            { platform: 'bilibili', author_id: '946974', author_name: 'UP主甲', title: '作品四', url: 'https://e.com/b4', published_at: NOW, stats: { likes: 5 } },
          ],
        },
        weibo: {
          items: [
            { platform: 'weibo', author_id: '99999', author_name: 'UP主甲', title: '同名不同平台', url: 'https://e.com/w1', published_at: NOW, stats: { likes: 1 } },
            { platform: 'weibo', author_id: '99999', author_name: 'UP主甲', title: '同名不同平台二', url: 'https://e.com/w2', published_at: NOW, stats: { likes: 1 } },
          ],
        },
      },
    })
    const discover = createDiscover({
      repos: env.repos, clock: env.clock, searchService: search,
      searchPlatforms: ['bilibili', 'weibo'], parseTarget: parsePublicTarget,
    })
    const res = await discover.discover({ platforms: ['bilibili', 'weibo'], keyword: 'AI' })
    const bili = res.candidates.find((c) => c.platform === 'bilibili')
    const weiboCandidate = res.candidates.find((c) => c.platform === 'weibo')
    assert.ok(bili && weiboCandidate)
    // 跨平台同名不合并
    assert.equal(res.candidates.length, 2)
    // 聚合字段
    assert.equal(bili.authorId, '946974')
    assert.equal(bili.authorName, 'UP主甲')
    assert.equal(bili.postCount, 4)
    // 互动 = likes + comments + shares + favorites → 14 / 34 / 24 / 5
    assert.equal(bili.avgInteractions, 19.3)
    assert.equal(bili.medianInteractions, 19)
    assert.equal(bili.topWorks.length, 3)
    assert.equal(bili.topWorks[0].title, '作品二')
    assert.equal(bili.confidence, 'high')
    assert.ok(Array.isArray(bili.reasons) && bili.reasons.length >= 1)
    assert.equal(res.lowConfidence, 0)
    assert.deepEqual(res.lowConfidenceCandidates, [])
    // 平台维度计数
    const biliStatus = res.platformStatuses.find((s) => s.platform === 'bilibili')
    assert.equal(biliStatus.itemsCount, 4)
    assert.equal(biliStatus.candidatesCount, 1)
  } finally { env.cleanup() }
})

test('discover：addable 三态（ok / needs_profile_url / unresolved_author）', async () => {
  const env = setupRepos()
  try {
    const search = makeSearch({
      byPlatform: {
        bilibili: {
          items: [
            { platform: 'bilibili', author_id: '946974', author_name: '可添加', title: '作品一', url: 'https://e.com/b1', published_at: NOW, stats: { likes: 1 } },
            { platform: 'bilibili', author_id: '946974', author_name: '可添加', title: '作品二', url: 'https://e.com/b2', published_at: NOW, stats: { likes: 1 } },
            { platform: 'bilibili', author_id: '不是ID', author_name: '格式不符', title: '作品三', url: 'https://e.com/b3', published_at: NOW, stats: { likes: 1 } },
            { platform: 'bilibili', author_id: '不是ID', author_name: '格式不符', title: '作品四', url: 'https://e.com/b4', published_at: NOW, stats: { likes: 1 } },
            { platform: 'bilibili', author_name: '缺作者ID', title: '作品五', url: 'https://e.com/b5', published_at: NOW, stats: { likes: 1 } },
            { platform: 'bilibili', author_name: '缺作者ID', title: '作品六', url: 'https://e.com/b6', published_at: NOW, stats: { likes: 1 } },
          ],
        },
        xiaohongshu: {
          items: [
            { platform: 'xiaohongshu', author_id: '5a1b2c3d', author_name: '小红书作者', title: '笔记一', url: 'https://e.com/x1', published_at: NOW, stats: { likes: 1 } },
            { platform: 'xiaohongshu', author_id: '5a1b2c3d', author_name: '小红书作者', title: '笔记二', url: 'https://e.com/x2', published_at: NOW, stats: { likes: 1 } },
          ],
        },
      },
    })
    const discover = createDiscover({
      repos: env.repos, clock: env.clock, searchService: search,
      searchPlatforms: ['bilibili', 'xiaohongshu'], parseTarget: parsePublicTarget,
    })
    const res = await discover.discover({ platforms: ['bilibili', 'xiaohongshu'], keyword: 'AI' })
    const ok = res.candidates.find((c) => c.authorName === '可添加')
    assert.equal(ok.addable, true)
    assert.equal(ok.addInput, '946974')
    assert.equal(ok.addReason, 'ok')
    assert.equal(ok.manualHint, undefined)

    const xhs = res.candidates.find((c) => c.platform === 'xiaohongshu')
    assert.equal(xhs.addable, false)
    assert.equal(xhs.addReason, 'needs_profile_url')
    assert.equal(xhs.manualHint, '复制该账号主页链接后用 accounts.add 添加')
    assert.equal(xhs.addInput, undefined)

    const bad = res.candidates.find((c) => c.authorName === '格式不符')
    assert.equal(bad.addable, false)
    assert.equal(bad.addReason, 'unresolved_author')
    assert.equal(bad.manualHint, '复制该账号主页链接后用 accounts.add 添加')

    const missing = res.candidates.find((c) => c.authorName === '缺作者ID')
    assert.equal(missing.addable, false)
    assert.equal(missing.addReason, 'unresolved_author')
    assert.equal(missing.confidence, 'low')
    assert.equal(res.lowConfidence, 1)
    assert.equal(res.lowConfidenceCandidates.length, 1)
    assert.equal(res.lowConfidenceCandidates[0].authorName, '缺作者ID')
  } finally { env.cleanup() }
})

test('discover：平台状态映射 ok/empty/cached/cooling/not_logged_in/failed/unsupported', async () => {
  const env = setupRepos()
  try {
    const search = makeSearch({
      statuses: (p) => {
        if (p === 'bilibili') return [{ platform: 'bilibili', status: 'cached', count: 2 }]
        if (p === 'weibo') return [{ platform: 'weibo', status: 'ok', count: 0 }]
        if (p === 'douyin') return [{ platform: 'douyin', status: 'error', error: { code: 'NOT_LOGGED_IN', message: '需要登录', loginUrl: 'https://douyin.example/login' } }]
        if (p === 'x') return [{ platform: 'x', status: 'skipped', error: { code: 'RATE_LIMITED', message: '平台冷却中' } }]
        if (p === 'zhihu') return [{ platform: 'zhihu', status: 'cached', count: 0 }]
        return [{ platform: p, status: 'error', error: { code: 'NETWORK_ERROR', message: '网络错误' } }]
      },
    })
    const discover = createDiscover({
      repos: env.repos, clock: env.clock, searchService: search,
      searchPlatforms: ['bilibili', 'weibo', 'douyin', 'x', 'zhihu', 'kuaishou'], parseTarget: parsePublicTarget,
    })
    const res = await discover.discover({ platforms: ['bilibili', 'weibo', 'douyin', 'x', 'zhihu', 'kuaishou'], keyword: 'AI' })
    const byPlatform = Object.fromEntries(res.platformStatuses.map((s) => [s.platform, s]))
    // cached + count>0 → ok（带 cached）
    assert.equal(byPlatform.bilibili.status, 'ok')
    assert.equal(byPlatform.bilibili.cached, true)
    // ok + count=0 → empty
    assert.equal(byPlatform.weibo.status, 'empty')
    assert.equal(byPlatform.weibo.cached, undefined)
    // cached + count=0 → empty（带 cached）
    assert.equal(byPlatform.zhihu.status, 'empty')
    assert.equal(byPlatform.zhihu.cached, true)
    // 未登录 → not_logged_in（带 loginUrl）
    assert.equal(byPlatform.douyin.status, 'not_logged_in')
    assert.equal(byPlatform.douyin.loginUrl, 'https://douyin.example/login')
    // 冷却 → cooling（保留 errorCode）
    assert.equal(byPlatform.x.status, 'cooling')
    assert.equal(byPlatform.x.errorCode, 'RATE_LIMITED')
    // 其他错误 → failed + failures
    assert.equal(byPlatform.kuaishou.status, 'failed')
    assert.equal(byPlatform.kuaishou.errorCode, 'NETWORK_ERROR')
    assert.ok(res.failures.some((f) => f.platform === 'kuaishou' && f.code === 'NETWORK_ERROR' && /网络错误/.test(f.message)))

    // 平台无搜索适配器 → unsupported（不调用搜索）
    const search2 = makeSearch({ byPlatform: { bilibili: { items: [] } } })
    const discover2 = createDiscover({
      repos: env.repos, clock: env.clock, searchService: search2,
      searchPlatforms: ['bilibili'], parseTarget: parsePublicTarget,
    })
    const res2 = await discover2.discover({ platforms: ['bilibili', 'kuaishou'], keyword: 'AI' })
    const unsupported = res2.platformStatuses.find((s) => s.platform === 'kuaishou')
    assert.equal(unsupported.status, 'unsupported')
    assert.equal(search2.calls.length, 1)

    // 平台在可搜集合里但搜索服务报「没有适配器」→ 未发起请求，只计入外层 skipped
    const search3 = makeSearch({ throwPlatforms: { weibo: new TopicBarError('INVALID_INPUT', 'no search adapter for weibo') } })
    const discover3 = createDiscover({
      repos: env.repos, clock: env.clock, searchService: search3,
      searchPlatforms: ['weibo'], parseTarget: parsePublicTarget,
    })
    const res3 = await discover3.discover({ platforms: ['weibo'], keyword: 'AI' })
    assert.deepEqual(res3.skipped, [{ platform: 'weibo', reason: 'disabled' }])
    assert.equal(res3.platformStatuses.length, 0)
  } finally { env.cleanup() }
})

test('discover：未发起请求（停用 / 无状态）只计入外层 skipped，不进 platformStatuses', async () => {
  const env = setupRepos()
  try {
    const search = makeSearch({ byPlatform: { bilibili: { items: [] } } })
    const discover = createDiscover({
      repos: env.repos, clock: env.clock, searchService: search,
      searchPlatforms: [{ platform: 'bilibili', sourceId: 'bilibili.search' }, { platform: 'weibo', sourceId: 'weibo.search' }],
      settings: { get: () => ({ disabledSources: ['bilibili.search'] }) },
      parseTarget: parsePublicTarget,
    })
    const res = await discover.discover({ platforms: ['bilibili', 'weibo'], keyword: 'AI' })
    assert.deepEqual(res.skipped, [{ platform: 'bilibili', reason: 'disabled' }])
    assert.ok(!res.platformStatuses.some((s) => s.platform === 'bilibili'))
    assert.ok(res.platformStatuses.some((s) => s.platform === 'weibo'))
    assert.deepEqual(search.calls.map((c) => c.platforms[0]), ['weibo'])

    // 搜索返回里没有该平台状态且无条目 → not_requested
    const search2 = { async search() { return { items: [], statuses: [] } } }
    const discover2 = createDiscover({
      repos: env.repos, clock: env.clock, searchService: search2,
      searchPlatforms: ['bilibili'], parseTarget: parsePublicTarget,
    })
    const res2 = await discover2.discover({ platforms: ['bilibili'], keyword: 'AI' })
    assert.deepEqual(res2.skipped, [{ platform: 'bilibili', reason: 'not_requested' }])
    assert.equal(res2.platformStatuses.length, 0)
  } finally { env.cleanup() }
})

test('discover：minWorks 过滤、按 avg × log1p(postCount) 排序、limit 截取', async () => {
  const env = setupRepos()
  try {
    const items = []
    // 甲：2 条作品、互动高；乙：3 条作品、互动低；丙：4 条作品、互动中
    for (let i = 1; i <= 2; i += 1) items.push({ platform: 'bilibili', author_id: '1', author_name: '甲', title: `甲${i}`, url: `https://e.com/a${i}`, published_at: NOW, stats: { likes: 100 } })
    for (let i = 1; i <= 3; i += 1) items.push({ platform: 'bilibili', author_id: '2', author_name: '乙', title: `乙${i}`, url: `https://e.com/b${i}`, published_at: NOW, stats: { likes: 1 } })
    for (let i = 1; i <= 4; i += 1) items.push({ platform: 'bilibili', author_id: '3', author_name: '丙', title: `丙${i}`, url: `https://e.com/c${i}`, published_at: NOW, stats: { likes: 10 } })
    const search = makeSearch({ byPlatform: { bilibili: { items } } })
    const discover = createDiscover({
      repos: env.repos, clock: env.clock, searchService: search,
      searchPlatforms: ['bilibili'], parseTarget: parsePublicTarget,
    })
    const res = await discover.discover({ platforms: ['bilibili'], keyword: 'AI', minWorks: 3 })
    assert.deepEqual(res.candidates.map((c) => c.authorName).sort(), ['丙', '乙'])
    // 排序：丙 avg=10 × log1p(4) ≈ 14.3 > 乙 avg=1 × log1p(3) ≈ 1.1
    assert.deepEqual(res.candidates.map((c) => c.authorName), ['丙', '乙'])
    assert.equal(res.total, 2)
    // limit 截取
    const res2 = await discover.discover({ platforms: ['bilibili'], keyword: 'AI', minWorks: 1, limit: 2 })
    assert.equal(res2.candidates.length, 2)
    assert.equal(res2.total, 3)
  } finally { env.cleanup() }
})

test('discover：add=true 按 accounts.add({platform, url}) 落库，失败写 addError', async () => {
  const env = setupRepos()
  try {
    const search = makeSearch({
      byPlatform: {
        bilibili: {
          items: [
            { platform: 'bilibili', author_id: '946974', author_name: 'UP主甲', title: '视频一', url: 'https://e.com/1', published_at: NOW, stats: { likes: 1 } },
            { platform: 'bilibili', author_id: '946974', author_name: 'UP主甲', title: '视频二', url: 'https://e.com/2', published_at: NOW, stats: { likes: 1 } },
            { platform: 'bilibili', author_id: '100', author_name: 'UP主乙', title: '视频三', url: 'https://e.com/3', published_at: NOW, stats: { likes: 1 } },
            { platform: 'bilibili', author_id: '100', author_name: 'UP主乙', title: '视频四', url: 'https://e.com/4', published_at: NOW, stats: { likes: 1 } },
          ],
        },
        xiaohongshu: {
          items: [
            { platform: 'xiaohongshu', author_id: '5a1b2c3d', author_name: '小红书作者', title: '笔记一', url: 'https://e.com/x1', published_at: NOW, stats: { likes: 1 } },
            { platform: 'xiaohongshu', author_id: '5a1b2c3d', author_name: '小红书作者', title: '笔记二', url: 'https://e.com/x2', published_at: NOW, stats: { likes: 1 } },
          ],
        },
      },
    })
    const addedCalls = []
    const accountsService = {
      async add(input) {
        addedCalls.push(input)
        if (input.url && input.url.includes('/100')) throw new TopicBarError('CONFLICT', '账号已存在')
        return { id: 'acc-1', platform: input.platform, role: 'benchmark' }
      },
    }
    const discover = createDiscover({
      repos: env.repos, clock: env.clock, searchService: search,
      searchPlatforms: ['bilibili', 'xiaohongshu'], parseTarget: parsePublicTarget, accountsService,
    })
    const res = await discover.discover({ keyword: 'AI', add: true })
    assert.equal(addedCalls.length, 2)
    assert.deepEqual(addedCalls[0], { platform: 'bilibili', url: 'https://space.bilibili.com/946974', role: 'benchmark' })
    const ok = res.candidates.find((c) => c.authorId === '946974')
    assert.equal(ok.added, true)
    const failed = res.candidates.find((c) => c.authorId === '100')
    assert.equal(failed.added, false)
    assert.equal(failed.addError.code, 'CONFLICT')
    const xhs = res.candidates.find((c) => c.platform === 'xiaohongshu')
    assert.equal(xhs.added, undefined)
    assert.equal(res.added.length, 1)
    assert.equal(res.added[0].accountId, 'acc-1')
    // add=true 但无 accountsService
    const plain = createDiscover({ repos: env.repos, clock: env.clock, searchService: search, searchPlatforms: ['bilibili'], parseTarget: parsePublicTarget })
    await assert.rejects(() => plain.discover({ keyword: 'AI', add: true }), (e) => e.code === 'INVALID_INPUT' && /accountsService/.test(e.message))
    // 未注入 searchService
    const none = createDiscover({ repos: env.repos, clock: env.clock })
    await assert.rejects(() => none.discover({}), (e) => e.code === 'INVALID_INPUT' && /searchService/.test(e.message))
  } finally { env.cleanup() }
})

test('discover：作者信息缺失的条目不聚合；事件写入记录查询与候选数', async () => {
  const env = setupRepos()
  try {
    const search = makeSearch({ byPlatform: { bilibili: { items: [{ platform: 'bilibili', title: '无作者', url: 'https://e.com/9', published_at: NOW }] } } })
    const discover = createDiscover({ repos: env.repos, clock: env.clock, searchService: search, searchPlatforms: ['bilibili'], parseTarget: parsePublicTarget })
    const res = await discover.discover({ keyword: 'AI' })
    assert.equal(res.candidates.length, 0)
    assert.equal(res.platformStatuses[0].status, 'ok')
    const ev = env.repos.events.list({ limit: 20 }).find((e) => e.type === 'account.discover')
    assert.ok(ev)
    const payload = JSON.parse(ev.payload_json)
    assert.equal(payload.keywords[0], 'AI')
    assert.equal(payload.candidates, 0)
  } finally { env.cleanup() }
})

test('accountService.discover 委托 createDiscover（可注入 searchService 与 parsePublic）', async () => {
  const env = setupRepos()
  try {
    const search = makeSearch({
      byPlatform: {
        bilibili: { items: [work('bilibili', '946974', 'UP主甲', 1), work('bilibili', '946974', 'UP主甲', 2)] },
      },
    })
    const service = createAccountService({
      repos: env.repos, clock: env.clock,
      adapters: {}, accountPlatforms, benchmarkPlatforms,
      guardFactory: async () => ({ async takeBlocked() { return null }, async close() {} }),
      guardUrl: async (url) => new URL(url),
      enqueue, parsePublic: parsePublicTarget,
      searchService: search, searchPlatforms: ['bilibili'],
    })
    const res = await service.discover({ keyword: 'AI' })
    assert.equal(res.candidates.length, 1)
    assert.equal(res.candidates[0].addable, true)
    assert.equal(res.candidates[0].addReason, 'ok')
    assert.ok(Array.isArray(res.platformStatuses))
    // 未注入 searchService 的账号服务调用 discover → 清晰错误
    const bare = createAccountService({
      repos: env.repos, clock: env.clock,
      adapters: {}, accountPlatforms, benchmarkPlatforms,
      guardFactory: async () => ({ async takeBlocked() { return null }, async close() {} }),
      guardUrl: async (url) => new URL(url),
      enqueue, parsePublic: parsePublicTarget,
    })
    await assert.rejects(() => bare.discover({ keyword: 'AI' }), (e) => e.code === 'INVALID_INPUT' && /searchService/.test(e.message))
  } finally { env.cleanup() }
})
