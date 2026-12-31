// 对标拆解（benchmark-analysis）领域纯函数测试：样本、互动统计、classifyViral 分布、Top5、
// 高频词 Top15、主题簇、发布节奏、确定性洞察句与 baseline 同口径。
import test from 'node:test'
import assert from 'node:assert/strict'
import { analyzeWorks, computeBaseline } from '../lib/domain/benchmark-analysis.js'

const now = '2026-12-31T00:00:00Z'

// 8 条 ASCII 标题作品：互动 [1000,200,100,40,20,10,5,0]，日期每 2 天一条（2026-12-06 .. 2026-12-20）
const works = [
  { itemId: 'w1', title: 'alpha beta gamma', url: 'https://w/1', platform: 'bilibili', publishedAt: '2026-12-20T00:00:00Z', interactions: 1000 },
  { itemId: 'w2', title: 'alpha beta delta', url: 'https://w/2', platform: 'bilibili', publishedAt: '2026-12-18T00:00:00Z', interactions: 200 },
  { itemId: 'w3', title: 'alpha beta epsilon', url: 'https://w/3', platform: 'bilibili', publishedAt: '2026-12-16T00:00:00Z', interactions: 100 },
  { itemId: 'w4', title: 'zeta eta', url: null, platform: 'zhihu', publishedAt: '2026-12-14T00:00:00Z', interactions: 40 },
  { itemId: 'w5', title: 'theta iota', url: null, platform: 'zhihu', publishedAt: '2026-12-12T00:00:00Z', interactions: 20 },
  { itemId: 'w6', title: 'kappa lambda', url: null, platform: 'zhihu', publishedAt: '2026-12-10T00:00:00Z', interactions: 10 },
  { itemId: 'w7', title: 'mu nu', url: null, platform: 'zhihu', publishedAt: '2026-12-08T00:00:00Z', interactions: 5 },
  { itemId: 'w8', title: 'xi omicron', url: null, platform: 'zhihu', publishedAt: '2026-12-06T00:00:00Z', interactions: 0 },
]

test('analyzeWorks：完整快照（样本量、窗口、互动统计、病毒等级分布、Top5、高频词、主题簇、节奏、洞察句）', () => {
  const res = analyzeWorks({ works, now })
  assert.deepEqual(res, {
    sampleSize: 8,
    totalWorks: 8,
    window: { from: '2026-12-06T00:00:00.000Z', to: '2026-12-20T00:00:00.000Z', days: 14 },
    interactions: { median: 30, mean: 171.9, max: 1000, total: 1375 },
    viral: {
      counts: { 样本不足: 0, 数据偏低: 3, 普通: 2, 潜力: 1, 爆款: 1, 现象级: 1 },
      distribution: [
        { level: '样本不足', count: 0 },
        { level: '数据偏低', count: 3 },
        { level: '普通', count: 2 },
        { level: '潜力', count: 1 },
        { level: '爆款', count: 1 },
        { level: '现象级', count: 1 },
      ],
      viralCount: 2,
    },
    topWorks: [
      { itemId: 'w1', title: 'alpha beta gamma', url: 'https://w/1', interactions: 1000, level: '现象级', publishedAt: '2026-12-20T00:00:00Z' },
      { itemId: 'w2', title: 'alpha beta delta', url: 'https://w/2', interactions: 200, level: '爆款', publishedAt: '2026-12-18T00:00:00Z' },
      { itemId: 'w3', title: 'alpha beta epsilon', url: 'https://w/3', interactions: 100, level: '潜力', publishedAt: '2026-12-16T00:00:00Z' },
      { itemId: 'w4', title: 'zeta eta', url: null, interactions: 40, level: '普通', publishedAt: '2026-12-14T00:00:00Z' },
      { itemId: 'w5', title: 'theta iota', url: null, interactions: 20, level: '普通', publishedAt: '2026-12-12T00:00:00Z' },
    ],
    topTerms: [
      { term: 'alpha', count: 3 },
      { term: 'beta', count: 3 },
      { term: 'delta', count: 1 },
      { term: 'epsilon', count: 1 },
      { term: 'eta', count: 1 },
      { term: 'gamma', count: 1 },
      { term: 'iota', count: 1 },
      { term: 'kappa', count: 1 },
      { term: 'lambda', count: 1 },
      { term: 'mu', count: 1 },
      { term: 'nu', count: 1 },
      { term: 'omicron', count: 1 },
      { term: 'theta', count: 1 },
      { term: 'xi', count: 1 },
      { term: 'zeta', count: 1 },
    ],
    topicClusters: [
      { terms: ['alpha', 'beta', 'delta'], workCount: 3, avgInteractions: 433.3, exampleWorkIds: ['w1', 'w2', 'w3'] },
    ],
    cadence: {
      avgIntervalDays: 2,
      byWeek: [
        { week: '2026-11-30', count: 1 },
        { week: '2026-12-07', count: 3 },
        { week: '2026-12-14', count: 4 },
      ],
      firstAt: '2026-12-06T00:00:00.000Z',
      lastAt: '2026-12-20T00:00:00.000Z',
    },
    insights: [
      '近 8 条作品中爆款 2 条',
      '互动中位数 30，均值 171.9，最高 1000',
      '爆款集中在主题：alpha beta delta（2/2）',
      '发布频率约 2 天/条',
      '高频词首位：alpha（3 条）',
    ],
  })
})

test('analyzeWorks：sampleLimit 只取最近 N 条；确定性（重复调用全等）', () => {
  const res = analyzeWorks({ works, now, sampleLimit: 3 })
  assert.equal(res.sampleSize, 3)
  assert.equal(res.totalWorks, 8)
  assert.equal(res.window.days, 4)
  assert.deepEqual(res.interactions, { median: 200, mean: 433.3, max: 1000, total: 1300 })
  // 样本量 < 5 → 全部 样本不足
  assert.deepEqual(res.viral.counts, { 样本不足: 3, 数据偏低: 0, 普通: 0, 潜力: 0, 爆款: 0, 现象级: 0 })
  assert.equal(res.viral.viralCount, 0)
  assert.deepEqual(res.topWorks.map((w) => w.itemId), ['w1', 'w2', 'w3'])
  assert.deepEqual(res.insights, [
    '近 3 条作品中爆款 0 条',
    '互动中位数 200，均值 433.3，最高 1000',
    '发布频率约 2 天/条',
    '高频词首位：alpha（3 条）',
  ])
  // 样本不足 5 条时等级全为样本不足
  const four = analyzeWorks({ works, now, sampleLimit: 4 })
  assert.deepEqual(four.viral.counts, { 样本不足: 4, 数据偏低: 0, 普通: 0, 潜力: 0, 爆款: 0, 现象级: 0 })
  assert.equal(four.viral.viralCount, 0)
  // 确定性：同输入重复调用结果全等
  assert.deepEqual(analyzeWorks({ works, now }), analyzeWorks({ works, now }))
  // 输入顺序不影响结果（内部按发布时间降序取样本）
  assert.deepEqual(analyzeWorks({ works: [...works].reverse(), now }), analyzeWorks({ works, now }))
})

test('analyzeWorks：空样本与单条样本', () => {
  const empty = analyzeWorks({ works: [], now })
  assert.deepEqual(empty, {
    sampleSize: 0,
    totalWorks: 0,
    window: { from: null, to: null, days: null },
    interactions: { median: 0, mean: 0, max: 0, total: 0 },
    viral: {
      counts: { 样本不足: 0, 数据偏低: 0, 普通: 0, 潜力: 0, 爆款: 0, 现象级: 0 },
      distribution: [
        { level: '样本不足', count: 0 },
        { level: '数据偏低', count: 0 },
        { level: '普通', count: 0 },
        { level: '潜力', count: 0 },
        { level: '爆款', count: 0 },
        { level: '现象级', count: 0 },
      ],
      viralCount: 0,
    },
    topWorks: [],
    topTerms: [],
    topicClusters: [],
    cadence: { avgIntervalDays: null, byWeek: [], firstAt: null, lastAt: null },
    insights: ['暂无作品样本'],
  })

  const one = analyzeWorks({
    works: [{ itemId: 'only', title: 'solo alpha', publishedAt: '2026-12-20T00:00:00Z', interactions: 100 }],
    now,
  })
  assert.equal(one.sampleSize, 1)
  assert.deepEqual(one.window, { from: '2026-12-20T00:00:00.000Z', to: '2026-12-20T00:00:00.000Z', days: 0 })
  assert.deepEqual(one.interactions, { median: 100, mean: 100, max: 100, total: 100 })
  assert.equal(one.viral.counts['样本不足'], 1)
  assert.deepEqual(one.topicClusters, [])
  assert.deepEqual(one.cadence, {
    avgIntervalDays: null,
    byWeek: [{ week: '2026-12-14', count: 1 }],
    firstAt: '2026-12-20T00:00:00.000Z',
    lastAt: '2026-12-20T00:00:00.000Z',
  })
  assert.deepEqual(one.insights, [
    '近 1 条作品中爆款 0 条',
    '互动中位数 100，均值 100，最高 100',
    '样本仅 1 条作品，暂无发布节奏',
    '高频词首位：alpha（1 条）',
  ])
})

test('analyzeWorks：入参变体（workItemId/stats_json/snake_case/缺省字段）与平台归一', () => {
  const res = analyzeWorks({
    works: [
      { workItemId: 'a', title: 'alpha one', platform: 'B站', published_at: '2026-12-20T00:00:00Z', stats_json: '{"likes":10,"comments":5,"shares":3,"favorites":2}' },
      { id: 'b', title: 'alpha two', platform: '知乎', published_at: '2026-12-18T00:00:00Z', stats: { likes: 1 } },
    ],
    now,
  })
  assert.deepEqual(res.topWorks.map((w) => [w.itemId, w.interactions]), [['a', 20], ['b', 1]])
  assert.equal(res.totalWorks, 2)
  assert.equal(res.interactions.total, 21)
  assert.equal(res.interactions.mean, 10.5)
  // 缺 id/标题/日期时安全降级
  const loose = analyzeWorks({ works: [{ interactions: 5 }], now })
  assert.equal(loose.sampleSize, 1)
  assert.equal(loose.topWorks[0].itemId, 'w0')
  assert.equal(loose.topWorks[0].title, '')
  assert.equal(loose.topWorks[0].publishedAt, null)
  assert.deepEqual(loose.window, { from: null, to: null, days: null })
  assert.deepEqual(loose.cadence, { avgIntervalDays: null, byWeek: [], firstAt: null, lastAt: null })
  // 非数组 works 安全返回空
  assert.equal(analyzeWorks({ works: null, now }).sampleSize, 0)
})

test('computeBaseline：与 analyzeWorks 同口径、无洞察句，avgInteractions/lastWorkAt 字段', () => {
  const base = computeBaseline({ works, now })
  const analysis = analyzeWorks({ works, now })
  assert.deepEqual(Object.keys(base).sort(), [
    'avgInteractions', 'cadence', 'clusters', 'interactions', 'lastWorkAt', 'sampleSize', 'topTerms', 'totalWorks', 'window',
  ])
  assert.equal(base.sampleSize, 8)
  assert.equal(base.totalWorks, 8)
  assert.deepEqual(base.window, analysis.window)
  assert.deepEqual(base.interactions, analysis.interactions)
  assert.equal(base.avgInteractions, 171.9)
  assert.equal(base.lastWorkAt, '2026-12-20T00:00:00.000Z')
  assert.deepEqual(base.topTerms, analysis.topTerms)
  assert.deepEqual(base.clusters, analysis.topicClusters)
  assert.deepEqual(base.cadence, analysis.cadence)
  assert.equal(base.insights, undefined)

  // sampleLimit 同口径
  const limited = computeBaseline({ works, now, sampleLimit: 3 })
  assert.equal(limited.sampleSize, 3)
  assert.equal(limited.avgInteractions, 433.3)
  assert.equal(limited.lastWorkAt, '2026-12-20T00:00:00.000Z')

  const empty = computeBaseline({ works: [], now })
  assert.deepEqual(empty, {
    sampleSize: 0,
    totalWorks: 0,
    window: { from: null, to: null, days: null },
    interactions: { median: 0, mean: 0, max: 0, total: 0 },
    avgInteractions: 0,
    lastWorkAt: null,
    topTerms: [],
    clusters: [],
    cadence: { avgIntervalDays: null, byWeek: [], firstAt: null, lastAt: null },
  })
})

test('topicClusters：加权 Dice 主题簇仅 ≥2 成员，按 workCount/avgInteractions/terms 排序，最多 10 簇', () => {
  const res = analyzeWorks({
    works: [
      { itemId: 'p1', title: 'apple banana cherry', publishedAt: '2026-12-20T00:00:00Z', interactions: 10 },
      { itemId: 'p2', title: 'apple banana date', publishedAt: '2026-12-19T00:00:00Z', interactions: 30 },
      { itemId: 'q1', title: 'red green blue', publishedAt: '2026-12-18T00:00:00Z', interactions: 100 },
      { itemId: 'q2', title: 'red green yellow', publishedAt: '2026-12-17T00:00:00Z', interactions: 50 },
      { itemId: 'q3', title: 'red green purple', publishedAt: '2026-12-16T00:00:00Z', interactions: 20 },
      { itemId: 'solo', title: 'unique word', publishedAt: '2026-12-15T00:00:00Z', interactions: 500 },
    ],
    now,
  })
  assert.deepEqual(res.topicClusters, [
    { terms: ['green', 'red', 'blue'], workCount: 3, avgInteractions: 56.7, exampleWorkIds: ['q1', 'q2', 'q3'] },
    { terms: ['apple', 'banana', 'cherry'], workCount: 2, avgInteractions: 20, exampleWorkIds: ['p2', 'p1'] },
  ])
})
