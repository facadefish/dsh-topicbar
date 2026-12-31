// 候选池领域纯函数测试：overlapScore、候选键唯一、簇成员并入、跨类型查重、隐藏先行、偏好、排序同分规则。
import test from 'node:test'
import assert from 'node:assert/strict'
import { buildCandidateList, overlapScore } from '../lib/domain/candidates.js'
import { buildCreatorProfile } from '../lib/domain/preferences.js'
import { tokenizeTitle } from '../lib/domain/signals.js'

const now = Date.parse('2026-12-31T12:00:00Z')

const domains = [
  { id: 'd1', name: 'AI', rule: 'AI 编程', platforms: ['bilibili', 'zhihu', 'wechat', 'xiaohongshu'], enabled: true },
  { id: 'd2', name: '财经', rule: 'A股 基金', platforms: ['bilibili', 'zhihu'], enabled: true },
]

const items = [
  { id: 'it1', title: 'AI 编程工具发布新版本', platform: 'bilibili', url: 'https://b/1', publishedAt: '2026-12-31T10:00:00Z', bestRank: 3, stats: { likes: 100 }, tags: ['ai'], summary: '新版发布摘要' },
  { id: 'it2', title: 'AI 编程工具发布新版本 评测', platform: 'zhihu', url: 'https://z/2', publishedAt: '2026-12-31T09:00:00Z', bestRank: 5, stats: { likes: 50 } },
  { id: 'it3', title: 'AI 编程工具发布新版本 深度', platform: 'wechat', url: 'https://w/3', publishedAt: '2026-12-31T08:00:00Z', bestRank: 2, stats: { likes: 20 } },
  { id: 'it4', title: '独立游戏推荐清单', platform: 'bilibili', url: 'https://b/4', publishedAt: '2026-12-31T07:00:00Z', bestRank: 4, stats: { likes: 30 } },
  { id: 'it5', title: 'A股 基金 年度复盘', platform: 'bilibili', url: 'https://b/5', publishedAt: '2026-12-31T06:00:00Z', bestRank: 6, stats: { likes: 10 } },
  { id: 'it6', title: 'AI 投资周报', platform: 'zhihu', url: 'https://z/6', publishedAt: '2026-12-31T05:00:00Z', stats: { likes: 5 } },
]

const domainLinks = [
  { domainId: 'd1', itemId: 'it1', state: 'unread', matchedTerms: ['ai', '编程'] },
  { domainId: 'd1', itemId: 'it2', state: 'unread', matchedTerms: ['ai'] },
  { domainId: 'd2', itemId: 'it3', state: 'read', matchedTerms: ['a股'] },
  { domainId: 'd2', itemId: 'it5', state: 'unread', matchedTerms: ['a股', '基金'] },
  { domainId: 'd1', itemId: 'it6', state: 'unread', matchedTerms: ['ai'] },
]

const baseInput = { now, items, domains, domainLinks, risingItemIds: ['it2', 'it4'] }

const accounts = [
  { id: 'acc1', name: '对标A', platform: 'bilibili' },
  { id: 'self1', name: '我', platform: 'bilibili', isSelf: true },
]

const works = [
  { accountId: 'acc1', workItemId: 'w1', workRelation: 'work', platform: 'bilibili', accountName: '对标A', title: 'AI 编程 年度盘点', stats: { likes: 1000 }, publishedAt: '2026-12-20T00:00:00Z' },
  { accountId: 'acc1', workItemId: 'w2', workRelation: 'work', platform: 'bilibili', accountName: '对标A', title: 'AI 编程 爆款方法', stats: { likes: 200 }, publishedAt: '2026-12-18T00:00:00Z' },
  { accountId: 'acc1', workItemId: 'w3', workRelation: 'work', platform: 'bilibili', accountName: '对标A', title: 'AI 编程 潜力股', stats: { likes: 100 }, publishedAt: '2026-12-16T00:00:00Z' },
  { accountId: 'acc1', workItemId: 'w4', workRelation: 'work', platform: 'bilibili', accountName: '对标A', title: '普通作品', stats: { likes: 40 }, publishedAt: '2026-12-14T00:00:00Z' },
  { accountId: 'acc1', workItemId: 'w5', workRelation: 'work', platform: 'bilibili', accountName: '对标A', title: '低数据作品', stats: { likes: 20 }, publishedAt: '2026-12-12T00:00:00Z' },
  { accountId: 'acc1', workItemId: 'w6', workRelation: 'work', platform: 'bilibili', accountName: '对标A', title: '低数据作品2', stats: { likes: 10 }, publishedAt: '2026-12-10T00:00:00Z' },
  { accountId: 'acc1', workItemId: 'w7', workRelation: 'work', platform: 'bilibili', accountName: '对标A', title: '低数据作品3', stats: { likes: 5 }, publishedAt: '2026-12-08T00:00:00Z' },
  { accountId: 'self1', workItemId: 'ws', workRelation: 'work', platform: 'bilibili', title: 'AI 编程 自号', stats: { likes: 9999 }, publishedAt: '2026-12-20T00:00:00Z' },
]

const materials = [
  { id: 'm1', title: 'AI 编程 素材 整理', platform: 'zhihu', tags: ['ai'], createdAt: '2026-12-31T11:00:00Z', sourceUrl: 'https://m/1' },
  { id: 'm2', title: '旧文素材', origin: 'own_article', createdAt: '2026-12-31T11:00:00Z' },
]

test('overlapScore：空集 0、Dice 公式、0.2/0.6/0.1999 边界', () => {
  assert.equal(overlapScore([], []), 0)
  assert.equal(overlapScore(['a', 'b'], []), 0)
  assert.equal(overlapScore([], ['a', 'b']), 0)
  // 重复 token 按集合去重
  assert.equal(overlapScore(['a', 'a', 'b'], ['a', 'b']), 1)
  // 5 与 5 共享 3 → 2*3/10 = 0.6
  const a = ['a', 'b', 'c', 'd', 'e']
  assert.equal(overlapScore(a, ['a', 'b', 'c', 'x', 'y']), 0.6)
  // 5 与 5 共享 1 → 2/10 = 0.2
  assert.equal(overlapScore(a, ['a', 'x', 'y', 'z', 'w']), 0.2)
  // 10000 与 10000 共享 1999 → 3998/20000 = 0.1999（恰好低于 0.2 阈值）
  const bigA = Array.from({ length: 10000 }, (_, i) => `a${i}`)
  const bigB = [...bigA.slice(0, 1999), ...Array.from({ length: 8001 }, (_, i) => `b${i}`)]
  assert.equal(overlapScore(bigA, bigB), 0.1999)
  assert.equal(overlapScore(bigA, bigB) < 0.2, true)
})

test('候选池：条目型合并、唯一键、簇成员并入与输出字段', () => {
  const res = buildCandidateList(baseInput)
  const keys = res.candidates.map((c) => c.key)
  assert.deepEqual(keys, ['item:it1', 'item:it4', 'item:it5', 'item:it6'])
  assert.equal(res.total, 4)
  assert.equal(new Set(keys).size, keys.length)

  const c1 = res.candidates[0]
  assert.deepEqual(c1.kinds, ['domain', 'rising', 'cluster'])
  assert.equal(c1.title, 'AI 编程工具发布新版本')
  assert.equal(c1.platform, 'bilibili')
  assert.equal(c1.url, 'https://b/1')
  assert.equal(c1.publishedAt, '2026-12-31T10:00:00Z')
  // 领域取并集：it1→d1，簇成员 it2→d1、it3→d2，排序去重
  assert.deepEqual(c1.domainIds, ['d1', 'd2'])
  assert.equal(c1.clusterKey, 'cl:it1')
  assert.deepEqual(c1.platforms, ['bilibili', 'wechat', 'zhihu'])
  assert.equal(c1.platformCount, 3)
  assert.equal(c1.itemCount, 3)
  assert.equal(c1.bestRank, 2)
  assert.equal(c1.latestAt, '2026-12-31T10:00:00.000Z')
  assert.deepEqual(c1.evidence, { itemId: 'it1', quote: '新版发布摘要' })
  assert.equal(c1.scorePreview.total, 84.9)
  assert.equal(c1.sourceBonus, 10) // cluster: 5 * min(3-1, 3)
  assert.deepEqual(c1.preference, { visibility: 'neutral', affinity: 0 })
  assert.equal(c1.total, 94.9)
  assert.equal(c1.duplicateOfTopic, undefined)
  assert.deepEqual(c1.reasons.map((r) => r.type), ['domain', 'domain', 'resonance', 'heat', 'freshness'])
  assert.equal(c1.reasons[0].text, '命中关注领域「AI」（关键词：ai、编程）')
  assert.equal(c1.reasons[1].text, '命中关注领域「财经」（关键词：a股）')
  assert.equal(c1.reasons[2].text, '同一事件出现在 3 个平台（B站/公众号/知乎）')
  assert.equal(c1.reasons[3].text, 'B站热榜第 2 名，互动 100')
  assert.equal(c1.reasons[4].text, '首见于 4 小时前')

  // 非簇候选不含簇字段
  const c4 = res.candidates[1]
  assert.deepEqual(c4.kinds, ['rising'])
  assert.equal(c4.clusterKey, undefined)
  assert.equal(c4.platforms, undefined)
  assert.equal(c4.platformCount, undefined)
  assert.equal(c4.itemCount, undefined)
  assert.equal(c4.bestRank, undefined)
  assert.equal(c4.latestAt, undefined)
  assert.equal(c4.sourceBonus, 5)
  assert.equal(c4.total, 89.4)
  assert.deepEqual(c4.domainIds, [])

  // 簇成员 it2/it3 不再单独成候选
  assert.equal(keys.includes('item:it2'), false)
  assert.equal(keys.includes('item:it3'), false)
})

test('隐藏先行：隐藏成员不进簇（不代表/不贡献计数与领域/不进 reasons），隐藏代表剔除', () => {
  const profile = buildCreatorProfile({ rules: [{ facet: 'keyword', value: '深度', stance: 'hide' }] })
  const res = buildCandidateList({ ...baseInput, preferenceProfile: profile })
  const keys = res.candidates.map((c) => c.key)
  assert.deepEqual(keys, ['item:it1', 'item:it4', 'item:it5', 'item:it6'])

  const c1 = res.candidates[0]
  // rising 原为 it2+it4；it2 属于簇候选成员 → 并入（kinds 并入 rising）；it4 是独立候选
  assert.deepEqual(c1.kinds, ['domain', 'rising', 'cluster'])
  assert.equal(c1.platformCount, 2)
  assert.equal(c1.itemCount, 2)
  assert.deepEqual(c1.platforms, ['bilibili', 'zhihu'])
  assert.deepEqual(c1.domainIds, ['d1']) // it3 的 d2 链接随隐藏剔除
  assert.equal(c1.reasons.some((r) => r.type === 'domain' && r.text.includes('财经')), false)
  assert.equal(c1.reasons.some((r) => r.type === 'resonance' && r.text.includes('公众号')), false)
  const resonance = c1.reasons.find((r) => r.type === 'resonance')
  assert.equal(resonance.text, '同一事件出现在 2 个平台（B站/知乎）')
  assert.equal(resonance.refs.itemCount, 2)
  assert.deepEqual(resonance.refs.platforms, ['bilibili', 'zhihu'])

  // 隐藏代表 it1（规则命中标题）→ 整个簇不成为候选
  const hideRep = buildCreatorProfile({ rules: [{ facet: 'keyword', value: '发布新版本', stance: 'hide' }] })
  const res2 = buildCandidateList({ ...baseInput, preferenceProfile: hideRep })
  assert.deepEqual(res2.candidates.map((c) => c.key), ['item:it4', 'item:it5', 'item:it6'])
  assert.equal(res2.candidates.some((c) => c.kinds.includes('cluster')), false)
})

test('查重：未归档选题 Dice≥0.6 → duplicateOfTopic，0.6 边界与 archived 忽略', () => {
  const topics = [{ id: 't1', title: '独立游戏推荐清单 合集', status: 'idea' }]
  const res = buildCandidateList({ ...baseInput, topics })
  const c4 = res.candidates.find((c) => c.key === 'item:it4')
  assert.deepEqual(c4.duplicateOfTopic, {
    topicId: 't1',
    title: '独立游戏推荐清单 合集',
    overlap: 0.9333,
  })
  assert.equal(res.candidates.find((c) => c.key === 'item:it1').duplicateOfTopic, undefined)

  // archived 选题不参与查重
  const archived = buildCandidateList({ ...baseInput, topics: [{ ...topics[0], status: 'archived' }] })
  assert.equal(archived.candidates.find((c) => c.key === 'item:it4').duplicateOfTopic, undefined)

  // ASCII 标题 Dice 精确 0.6（5 词共享 3）→ 命中；0.4（共享 2）→ 不命中
  const asciiInput = {
    now,
    domains: [{ id: 'd1', name: 'AI', rule: 'AI', platforms: ['bilibili'], enabled: true }],
    domainLinks: [{ domainId: 'd1', itemId: 'x1', state: 'unread', matchedTerms: ['ai'] }],
    items: [{ id: 'x1', title: 'aa bb cc dd ee', platform: 'bilibili', publishedAt: '2026-12-31T11:00:00Z', stats: {} }],
  }
  const hit = buildCandidateList({ ...asciiInput, topics: [{ id: 't6', title: 'aa bb cc xx yy', status: 'idea' }] })
  assert.deepEqual(hit.candidates[0].duplicateOfTopic, { topicId: 't6', title: 'aa bb cc xx yy', overlap: 0.6 })
  const miss = buildCandidateList({ ...asciiInput, topics: [{ id: 't4', title: 'aa bb xx yy zz', status: 'idea' }] })
  assert.equal(miss.candidates[0].duplicateOfTopic, undefined)
})

test('已用集合：includeUsed=false 跳过、includeUsed=true 纳入；material/work 按底层 id 判重', () => {
  const used = { itemIds: ['it5'] }
  const res = buildCandidateList({ ...baseInput, used })
  assert.deepEqual(res.candidates.map((c) => c.key), ['item:it1', 'item:it4', 'item:it6'])
  assert.equal(res.total, 3)
  const withUsed = buildCandidateList({ ...baseInput, used, includeUsed: true })
  assert.deepEqual(withUsed.candidates.map((c) => c.key), ['item:it1', 'item:it4', 'item:it5', 'item:it6'])

  // 对标作品与素材判重
  const bench = buildCandidateList({
    now, domains, accounts, works, materials,
    used: { workItemIds: ['w1'], materialIds: ['m1'] },
  })
  assert.deepEqual(bench.candidates.map((c) => c.key), ['work:acc1:w2:work', 'work:acc1:w3:work'])
  assert.equal(bench.total, 2)
})

test('偏好 affinity 直接加排序分，evalRes.reasons 以 type:preference 并入', () => {
  const profile = buildCreatorProfile({
    rules: [
      { facet: 'keyword', value: 'AI', stance: 'boost' },
      { facet: 'platform', value: 'zhihu', stance: 'demote' },
    ],
  })
  const res = buildCandidateList({ ...baseInput, preferenceProfile: profile })
  const c1 = res.candidates.find((c) => c.key === 'item:it1')
  assert.deepEqual(c1.preference, { visibility: 'boosted', affinity: 5 })
  assert.equal(c1.total, 99.9) // 84.9 + 10 + 5
  assert.equal(c1.scorePreview.total, 84.9)
  assert.equal(c1.scorePreview.breakdown.sourceBonus, 10)
  assert.equal(c1.scorePreview.breakdown.affinity, 5)
  const last = c1.reasons[c1.reasons.length - 1]
  assert.deepEqual(last, { type: 'preference', text: '关注规则（keyword）：ai', refs: {} })

  const c6 = res.candidates.find((c) => c.key === 'item:it6')
  assert.deepEqual(c6.preference, { visibility: 'boosted', affinity: 2 }) // +5 -3
  assert.equal(c6.total, 75.2) // 73.2 + 2
  const prefReasons = c6.reasons.filter((r) => r.type === 'preference').map((r) => r.text)
  assert.deepEqual(prefReasons, ['关注规则（keyword）：ai', '降权规则（platform）：zhihu'])

  const c4 = res.candidates.find((c) => c.key === 'item:it4')
  assert.deepEqual(c4.preference, { visibility: 'neutral', affinity: 0 })
  assert.equal(c4.reasons.some((r) => r.type === 'preference'), false)
})

test('排序：total 降序、sourceBonus 降序、publishedAt 降序、key 升序；clamp 0..100', () => {
  // total 并列 100：cluster（bonus 10，较早发布）排在单条（bonus 0，较晚发布）前
  const tieItems = [
    { id: 'c1', title: 'AI 编程工具发布新版本', platform: 'bilibili', publishedAt: '2026-12-31T08:00:00Z', stats: { likes: 1000000 } },
    { id: 'c2', title: 'AI 编程工具发布新版本 评测', platform: 'zhihu', publishedAt: '2026-12-31T09:00:00Z', stats: { likes: 1000000 } },
    { id: 'c3', title: 'AI 编程工具发布新版本 深度', platform: 'wechat', publishedAt: '2026-12-31T10:00:00Z', stats: { likes: 1000000 } },
    { id: 's1', title: '独立游戏推荐清单', platform: 'bilibili', publishedAt: '2026-12-31T12:00:00Z', stats: { likes: 1000000 } },
  ]
  const tie = buildCandidateList({
    now,
    domains: [{ id: 'd1', name: 'AI', rule: 'AI', platforms: ['bilibili'], enabled: true }],
    domainLinks: [{ domainId: 'd1', itemId: 's1', state: 'unread', matchedTerms: ['ai'] }],
    items: tieItems,
  })
  assert.deepEqual(tie.candidates.map((c) => [c.key, c.total, c.sourceBonus]), [
    ['item:c3', 100, 10],
    ['item:s1', 100, 0],
  ])

  // 同 total 同 bonus 同 publishedAt → key 升序
  const tie2 = buildCandidateList({
    now,
    domains: [],
    items: [
      { id: 'b2', title: '独立游戏推荐清单', platform: 'bilibili', publishedAt: '2026-12-31T07:00:00Z', bestRank: 1, stats: { likes: 100 } },
      { id: 'b1', title: '独立游戏推荐清单', platform: 'bilibili', publishedAt: '2026-12-31T07:00:00Z', bestRank: 1, stats: { likes: 100 } },
    ],
  })
  assert.deepEqual(tie2.candidates.map((c) => c.key), ['item:b1', 'item:b2'])
  assert.equal(tie2.candidates[0].total, tie2.candidates[1].total)
})

test('limit 截断（total 保留截断前总数）与 platform 过滤', () => {
  const lim = buildCandidateList({ ...baseInput, limit: 2 })
  assert.deepEqual(lim.candidates.map((c) => c.key), ['item:it1', 'item:it4'])
  assert.equal(lim.total, 4)

  const plat = buildCandidateList({ ...baseInput, platform: 'zhihu' })
  assert.deepEqual(plat.candidates.map((c) => c.key), ['item:it1', 'item:it6'])
  assert.equal(plat.total, 2)
})

test('无领域配置时回退热榜高排名条目（bestRank≤10）为 domain 候选', () => {
  const res = buildCandidateList({
    now,
    domains: [],
    items: [
      { id: 'f1', title: '独立游戏推荐清单', platform: 'bilibili', publishedAt: '2026-12-31T07:00:00Z', bestRank: 4 },
      { id: 'f2', title: '低排名', platform: 'bilibili', publishedAt: '2026-12-31T07:00:00Z', bestRank: 11 },
      { id: 'f3', title: '高排名', platform: 'bilibili', publishedAt: '2026-12-31T07:00:00Z', bestRank: 1 },
    ],
  })
  assert.deepEqual(res.candidates.map((c) => c.key), ['item:f3', 'item:f1'])
  for (const c of res.candidates) {
    assert.deepEqual(c.kinds, ['domain'])
    assert.deepEqual(c.reasons.map((r) => r.type), ['heat', 'freshness'])
  }
  assert.equal(res.candidates[0].reasons[0].text, 'B站热榜第 1 名')
})

test('对标作品与素材候选：等级奖励、证据、自号/own_article/非爆款排除、查重命中', () => {
  const res = buildCandidateList({ now, domains, accounts, works, materials })
  assert.deepEqual(res.candidates.map((c) => c.key), [
    'work:acc1:w1:work',
    'material:m1',
    'work:acc1:w2:work',
    'work:acc1:w3:work',
  ])
  assert.equal(res.total, 4)

  const w1 = res.candidates[0]
  assert.deepEqual(w1.kinds, ['benchmark'])
  assert.equal(w1.sourceBonus, 12) // 现象级
  assert.equal(w1.scorePreview.total, 63.1)
  assert.equal(w1.total, 75.1)
  assert.deepEqual(w1.domainIds, ['d1'])
  assert.deepEqual(w1.evidence, {
    accountId: 'acc1',
    workItemId: 'w1',
    workRelation: 'work',
    quote: 'AI 编程 年度盘点',
  })
  assert.equal(w1.reasons.some((r) => r.type === 'benchmark' && r.text === '对标 @对标A 近 30 天爆款主题「AI 编程 年度盘点」'), true)
  const viral = w1.reasons.find((r) => r.type === 'viral')
  assert.equal(viral.text, '对标作品互动 1000，为中位数 25 倍（现象级）')
  assert.deepEqual(viral.refs, { interactions: 1000, median: 40, ratio: 25, level: '现象级' })
  assert.equal(w1.reasons.some((r) => r.type === 'material' && r.text === '素材库另有 1 条相关素材未用于其他选题'), true)

  const w2 = res.candidates.find((c) => c.key === 'work:acc1:w2:work')
  assert.equal(w2.sourceBonus, 8) // 爆款
  assert.equal(w2.total, 67.9)
  const w3 = res.candidates.find((c) => c.key === 'work:acc1:w3:work')
  assert.equal(w3.sourceBonus, 3) // 潜力
  assert.equal(w3.total, 61.5)

  const m1 = res.candidates.find((c) => c.key === 'material:m1')
  assert.deepEqual(m1.kinds, ['material'])
  assert.equal(m1.sourceBonus, 0)
  assert.equal(m1.platform, 'zhihu')
  assert.equal(m1.url, 'https://m/1')
  assert.equal(m1.publishedAt, '2026-12-31T11:00:00Z')
  assert.deepEqual(m1.evidence, { materialId: 'm1', quote: 'AI 编程 素材 整理' })
  // 素材的 benchmark 理由只来自爆款/现象级（w1 现象级、w2 爆款；w3 潜力不算）
  const benchReasons = m1.reasons.filter((r) => r.type === 'benchmark')
  assert.deepEqual(benchReasons.map((r) => r.text), [
    '对标 @对标A 近 30 天爆款主题「AI 编程 年度盘点」与本题材共享词：ai、编程',
    '对标 @对标A 近 30 天爆款主题「AI 编程 爆款方法」与本题材共享词：ai、编程',
  ])

  // 自号作品、own_article 素材、普通/低数据作品不进入候选
  const keys = res.candidates.map((c) => c.key)
  assert.equal(keys.some((k) => k.includes('self1') || k.includes('ws')), false)
  assert.equal(keys.includes('material:m2'), false)
  assert.equal(keys.includes('work:acc1:w4:work'), false)
  assert.equal(keys.includes('work:acc1:w5:work'), false)

  // 隐藏对标作品（关键词规则命中）→ 剔除
  const hidden = buildCandidateList({
    now, domains, accounts, works, materials,
    preferenceProfile: buildCreatorProfile({ rules: [{ facet: 'keyword', value: '盘点', stance: 'hide' }] }),
  })
  assert.deepEqual(hidden.candidates.map((c) => c.key), ['material:m1', 'work:acc1:w2:work', 'work:acc1:w3:work'])

  // 30 天外作品不进入候选
  const oldWorks = works.map((w) => (w.workItemId === 'w4' ? { ...w, publishedAt: '2026-10-01T00:00:00Z' } : w))
  const oldRes = buildCandidateList({ now, domains, accounts, works: oldWorks, materials: [] })
  assert.deepEqual(oldRes.candidates.map((c) => c.key), ['work:acc1:w1:work', 'work:acc1:w2:work', 'work:acc1:w3:work'])

  // 中位数口径为账号全部 work 作品：加入一条更早的高互动旧作后中位数变为 70
  const withOld = [...works, {
    accountId: 'acc1', workItemId: 'wold', workRelation: 'work', platform: 'bilibili',
    title: 'AI 编程 旧作', stats: { likes: 5000 }, publishedAt: '2026-10-01T00:00:00Z',
  }]
  const medianRes = buildCandidateList({ now, domains, accounts, works: withOld, materials: [] })
  assert.deepEqual(medianRes.candidates.map((c) => c.key), ['work:acc1:w1:work', 'work:acc1:w2:work'])
  assert.equal(medianRes.candidates[1].sourceBonus, 3) // 200/70=2.9 → 潜力
})

test('tokenizeTitle 与候选/上下文共用词集合（ASCII 词边界）', () => {
  assert.deepEqual(tokenizeTitle('aa bb cc dd ee'), ['aa', 'bb', 'cc', 'dd', 'ee'])
  assert.deepEqual(tokenizeTitle('AI 编程工具发布新版本'), ['ai', '编程', '程工', '工具', '具发', '布新', '新版', '版本'])
})

test('升温来源：条目自带指标快照按 computeMomentum 口径判定 rising', () => {
  const snap = (capturedAt, views, rank) => ({
    captured_at: capturedAt,
    views,
    extra_json: JSON.stringify({ sourceId: 'src-1', rank }),
  })
  const res = buildCandidateList({
    now,
    items: [
      { id: 'r1', title: '升温条目 甲乙丙', platform: 'bilibili', publishedAt: '2026-12-31T11:00:00Z', snapshots: [snap('2026-12-31T09:00:00Z', 100, 9), snap('2026-12-31T11:00:00Z', 900, 2)] },
      { id: 'r2', title: '回落条目 甲乙丙', platform: 'bilibili', publishedAt: '2026-12-31T11:00:00Z', snapshots: [snap('2026-12-31T09:00:00Z', 200, 2), snap('2026-12-31T11:00:00Z', 100, 9)] },
      { id: 'r3', title: '无快照条目 甲乙丙', platform: 'bilibili', publishedAt: '2026-12-31T11:00:00Z' },
    ],
  })
  const byKey = new Map(res.candidates.map((c) => [c.key, c]))
  assert.deepEqual(byKey.get('item:r1').kinds, ['rising'])
  assert.equal(byKey.get('item:r1').sourceBonus, 5)
  assert.equal(byKey.get('item:r2'), undefined, '回落条目不成升温候选')
  assert.equal(byKey.get('item:r3'), undefined, '无快照条目不成候选')
})

test('跨类型查重：被引用的素材其底层 item 计入已用集合，素材身份键不变', () => {
  const materialsWithItem = [
    { id: 'm1', title: 'AI 编程 素材 整理', platform: 'zhihu', tags: ['ai'], createdAt: '2026-12-31T11:00:00Z', sourceUrl: 'https://m/1', itemId: 'it6' },
    { id: 'm3', title: '未引用素材', platform: 'zhihu', createdAt: '2026-12-31T11:00:00Z', itemId: 'it4' },
  ]
  const used = { materialIds: ['m1'] }
  const res = buildCandidateList({ ...baseInput, materials: materialsWithItem, used })
  const keys = res.candidates.map((c) => c.key)
  assert.ok(!keys.includes('item:it6'), '被引用素材的底层条目默认排除')
  assert.ok(!keys.includes('material:m1'), '已用素材排除')
  assert.ok(keys.includes('item:it4'), '未引用素材的底层条目不受影响')
  assert.ok(keys.includes('material:m3'), '未引用素材仍在候选池')
  // 素材身份键保持 material:<id>
  const m3 = res.candidates.find((c) => c.key === 'material:m3')
  assert.deepEqual(m3.evidence, { materialId: 'm3', quote: '未引用素材' })
  // includeUsed=true 时回归
  const withUsed = buildCandidateList({ ...baseInput, materials: materialsWithItem, used, includeUsed: true })
  const withKeys = withUsed.candidates.map((c) => c.key)
  assert.ok(withKeys.includes('item:it6'))
  assert.ok(withKeys.includes('material:m1'))
})
