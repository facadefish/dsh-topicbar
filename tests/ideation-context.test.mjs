// 选题思考上下文（ideation-context）领域纯函数测试：词频、overlaps 阈值与短路、截断、gaps、profile。
import test from 'node:test'
import assert from 'node:assert/strict'
import { computeTermFreq, buildIdeationContext } from '../lib/domain/ideation-context.js'

const now = '2026-12-31T00:00:00Z'

test('overlaps：归档历史参与标题重叠判定，但领域延续只认未归档选题', () => {
  const history = [
    { topicId: 'a1', title: 'aa bb cc dd ee', status: 'archived', domainIds: ['dA'], createdAt: '2026-12-01T00:00:00Z' },
    { topicId: 'a2', title: 'pp qq rr', status: 'archived', domainIds: ['dB'], createdAt: '2026-12-01T00:00:00Z' },
  ]
  const candidates = [
    { key: 'item:c1', title: 'aa bb cc xx yy', domainIds: [] }, // 对 a1 Dice 0.6 → duplicate
    { key: 'item:c2', title: 'pp qq xx yy', domainIds: [] }, // 对 a2 Dice 0.5714 → extension
    { key: 'item:c3', title: 'zz yy xx ww', domainIds: ['dB'] }, // 仅归档领域的领域延续 → fresh
  ]
  const ctx = buildIdeationContext({ now, history, candidates })
  const byKey = new Map(ctx.overlaps.map((o) => [o.candidateKey, o]))
  assert.equal(byKey.get('item:c1').relation, 'duplicate')
  assert.deepEqual(byKey.get('item:c1').matchedHistory, [
    { topicId: 'a1', title: 'aa bb cc dd ee', overlap: 0.6 },
  ])
  assert.equal(byKey.get('item:c2').relation, 'extension')
  assert.equal(byKey.get('item:c3').relation, 'fresh')

  // 归档选题引用的证据条目同样判 duplicate
  const usedCtx = buildIdeationContext({
    now,
    history,
    candidates: [{ key: 'item:c4', title: 'zz yy xx ww', domainIds: [], evidence: { itemId: 'x9' } }],
    used: { itemIds: ['x9'], byTopic: [{ topicId: 'a1', itemIds: ['x9'] }] },
  })
  assert.equal(usedCtx.overlaps[0].relation, 'duplicate')
})

test('computeTermFreq：每篇去重计文档频次、count 降序 term 升序、limit 与对象入参', () => {
  assert.deepEqual(computeTermFreq(['aa bb bb cc', 'aa cc dd']), [
    { term: 'aa', count: 2 },
    { term: 'cc', count: 2 },
    { term: 'bb', count: 1 },
    { term: 'dd', count: 1 },
  ])
  // 中文按 bigram 切词
  assert.deepEqual(computeTermFreq(['AI 编程']), [
    { term: 'ai', count: 1 },
    { term: '编程', count: 1 },
  ])
  assert.deepEqual(computeTermFreq(['AI 编程工具']), [
    { term: 'ai', count: 1 },
    { term: '工具', count: 1 },
    { term: '程工', count: 1 },
    { term: '编程', count: 1 },
  ])
  // keywords 字段与 keywords_json 并入标题；篇内重复词只计 1 次
  assert.deepEqual(computeTermFreq([
    { title: 'aa', keywords: ['bb', 'aa'] },
    { title: 'aa', keywords_json: '["cc"]' },
  ]), [
    { term: 'aa', count: 2 },
    { term: 'bb', count: 1 },
    { term: 'cc', count: 1 },
  ])
  // limit
  assert.deepEqual(computeTermFreq(['aa bb', 'aa bb'], 1), [{ term: 'aa', count: 2 }])
  assert.deepEqual(computeTermFreq(['aa bb', 'aa bb'], { limit: 1 }), [{ term: 'aa', count: 2 }])
  // 非数组入参安全
  assert.deepEqual(computeTermFreq(null), [])
})

test('overlaps：duplicate≥0.6 / extension∈[0.2,0.6) / fresh，matchedHistory 排序与 round4', () => {
  const history = [
    { topicId: 't1', title: 'aa bb cc dd ee', status: 'idea', domainIds: ['dA'], createdAt: '2026-12-01T00:00:00Z' },
    { topicId: 't2', title: 'pp qq', status: 'idea', domainIds: ['dA'], createdAt: '2026-11-01T00:00:00Z' },
    { topicId: 't3', title: 'zzzz yyyy', status: 'archived', domainIds: ['dB'], createdAt: '2026-10-01T00:00:00Z' },
    { topicId: 't4', title: 'aa bb cc dd', status: 'idea', domainIds: [], createdAt: '2026-09-01T00:00:00Z' },
  ]
  const candidates = [
    { key: 'item:c1', title: 'aa bb cc xx yy', domainIds: [], evidence: { itemId: 'c1' } }, // 对 t1 0.6、t4 0.6667 → duplicate
    { key: 'item:c2', title: 'aa bb xx yy zz', domainIds: [], evidence: { itemId: 'c2' } }, // 对 t1 0.4、t4 0.4444 → extension
    { key: 'item:c3', title: 'aa xx yy zz ww', domainIds: [], evidence: { itemId: 'c3' } }, // 对 t1 0.2、t4 0.2222 → extension（含 0.2 边界）
    { key: 'item:c4', title: 'rr ss tt uu', domainIds: [], evidence: { itemId: 'c4' } }, // 无重叠 → fresh
    { key: 'item:c5', title: 'mm nn oo', domainIds: ['dA'], evidence: { itemId: 'c5' } }, // 领域命中未归档历史 → extension
    { key: 'item:c6', title: 'mm nn oo', domainIds: ['dB'], evidence: { itemId: 'c6' } }, // 仅归档历史领域 → fresh
    { key: 'item:c7', title: 'mm nn', domainIds: [], evidence: { itemId: 'x9' } }, // 证据被历史引用 → duplicate
    { key: 'item:c8', title: 'aa bb cc dd ee', domainIds: [], evidence: { itemId: 'c8' } }, // 对 t1 1、t4 0.8889
  ]
  const ctx = buildIdeationContext({
    now,
    history,
    candidates,
    used: { itemIds: ['x9'], byTopic: [{ topicId: 't1', itemIds: ['x9'] }] },
  })
  const byKey = new Map(ctx.overlaps.map((o) => [o.candidateKey, o]))
  assert.equal(byKey.size, 8)

  const c1 = byKey.get('item:c1')
  assert.equal(c1.relation, 'duplicate')
  assert.deepEqual(c1.matchedHistory, [
    { topicId: 't4', title: 'aa bb cc dd', overlap: 0.6667 },
    { topicId: 't1', title: 'aa bb cc dd ee', overlap: 0.6 },
  ])
  assert.deepEqual(c1.matchedOwnArticles, [])

  const c2 = byKey.get('item:c2')
  assert.equal(c2.relation, 'extension')
  assert.deepEqual(c2.matchedHistory, [
    { topicId: 't4', title: 'aa bb cc dd', overlap: 0.4444 },
    { topicId: 't1', title: 'aa bb cc dd ee', overlap: 0.4 },
  ])

  const c3 = byKey.get('item:c3')
  assert.equal(c3.relation, 'extension')
  assert.deepEqual(c3.matchedHistory, [
    { topicId: 't4', title: 'aa bb cc dd', overlap: 0.2222 },
    { topicId: 't1', title: 'aa bb cc dd ee', overlap: 0.2 },
  ])

  assert.equal(byKey.get('item:c4').relation, 'fresh')
  assert.deepEqual(byKey.get('item:c4').matchedHistory, [])

  const c5 = byKey.get('item:c5')
  assert.equal(c5.relation, 'extension')
  assert.deepEqual(c5.matchedHistory, [])

  assert.equal(byKey.get('item:c6').relation, 'fresh')

  const c7 = byKey.get('item:c7')
  assert.equal(c7.relation, 'duplicate')
  assert.deepEqual(c7.matchedHistory, [{ topicId: 't1', title: 'aa bb cc dd ee', overlap: 0 }])

  const c8 = byKey.get('item:c8')
  assert.equal(c8.relation, 'duplicate')
  assert.deepEqual(c8.matchedHistory, [
    { topicId: 't1', title: 'aa bb cc dd ee', overlap: 1 },
    { topicId: 't4', title: 'aa bb cc dd', overlap: 0.8889 },
  ])
})

test('overlaps：matchedOwnArticles 来源（account_work/own_article）与排序', () => {
  const candidates = [
    { key: 'item:c1', title: 'aa bb cc xx yy', domainIds: [] },
    { key: 'item:c2', title: 'aa bb xx yy zz', domainIds: [] },
  ]
  const ctx = buildIdeationContext({
    now,
    candidates,
    history: [],
    ownAccountWorks: [
      { itemId: 'w1', accountId: 'acc1', title: 'aa bb cc dd', platform: 'bilibili', publishedAt: '2026-12-15T00:00:00Z' },
    ],
    ownMaterials: [
      { materialId: 'm1', title: 'aa bb', platform: 'zhihu', publishedAt: '2026-12-10T00:00:00Z' },
    ],
  })
  const byKey = new Map(ctx.overlaps.map((o) => [o.candidateKey, o]))
  // c1: w1 0.6667 > m1 0.5714 → 仍为 extension（无历史重复）
  assert.equal(byKey.get('item:c1').relation, 'extension')
  assert.deepEqual(byKey.get('item:c1').matchedOwnArticles, [
    { source: 'account_work', accountId: 'acc1', id: 'w1', title: 'aa bb cc dd', overlap: 0.6667 },
    { source: 'own_article', id: 'm1', title: 'aa bb', overlap: 0.5714 },
  ])
  // c2: m1 0.5714 > w1 0.4444
  assert.deepEqual(byKey.get('item:c2').matchedOwnArticles, [
    { source: 'own_article', id: 'm1', title: 'aa bb', overlap: 0.5714 },
    { source: 'account_work', accountId: 'acc1', id: 'w1', title: 'aa bb cc dd', overlap: 0.4444 },
  ])
  // 同 overlap 时按 source 升序、id 升序
  const tie = buildIdeationContext({
    now,
    candidates: [{ key: 'item:c1', title: 'aa bb cc xx yy', domainIds: [] }],
    ownAccountWorks: [
      { itemId: 'w2', accountId: 'acc1', title: 'aa bb cc zz', platform: 'bilibili', publishedAt: '2026-12-15T00:00:00Z' },
      { itemId: 'w1', accountId: 'acc1', title: 'aa bb cc dd', platform: 'bilibili', publishedAt: '2026-12-14T00:00:00Z' },
    ],
    ownMaterials: [{ materialId: 'm0', title: 'aa bb cc qq', platform: 'zhihu', publishedAt: '2026-12-10T00:00:00Z' }],
  })
  assert.deepEqual(tie.overlaps[0].matchedOwnArticles.map((m) => `${m.source}:${m.id}`), [
    'account_work:w1',
    'account_work:w2',
    'own_article:m0',
  ])
})

test('history：字段归一、排序、截断、90 天词频窗口', () => {
  const history = [
    { id: 't3', title: 'zz yy xx ww vv', status: 'archived', domainIds: ['dB'], createdAt: '2026-10-01T00:00:00Z' },
    { topic_id: 't2', title: 'pp qq', keywords_json: '["qq"]', domain_ids_json: '["dA"]', created_at: '2026-11-01T00:00:00Z', score_total: 61.85, evidence_count: 2, platform: 'B站' },
    { topicId: 't1', title: 'aa bb cc dd ee', status: 'idea', domainIds: ['dA'], createdAt: '2026-12-01T00:00:00Z' },
    { topicId: 't4', title: 'old tt uu', status: 'idea', createdAt: '2026-09-01T00:00:00Z' },
  ]
  const ctx = buildIdeationContext({ now, history })
  assert.deepEqual(ctx.history.items.map((h) => h.topicId), ['t1', 't2', 't3', 't4'])
  assert.equal(ctx.history.total, 4)
  assert.equal(ctx.history.truncated, false)
  const t2 = ctx.history.items[1]
  assert.deepEqual(t2, {
    topicId: 't2',
    title: 'pp qq',
    angle: '',
    audience: '',
    platform: 'bilibili',
    status: 'idea',
    domainIds: ['dA'],
    keywords: ['qq'],
    scoreTotal: 61.9,
    evidenceCount: 2,
    createdAt: '2026-11-01T00:00:00Z',
    usedAt: null,
  })
  // 90 天窗口：t1(12-01)、t2(11-01) 纳入；t3(10-01)、t4(09-01) 排除
  assert.deepEqual(ctx.history.terms, [
    { term: 'aa', count: 1 },
    { term: 'bb', count: 1 },
    { term: 'cc', count: 1 },
    { term: 'dd', count: 1 },
    { term: 'ee', count: 1 },
    { term: 'pp', count: 1 },
    { term: 'qq', count: 1 },
  ])

  // historyLimit 截断（保留最近 N 条），total 为截断前总数，terms 仍基于全部历史
  const lim = buildIdeationContext({ now, history, historyLimit: 2 })
  assert.deepEqual(lim.history.items.map((h) => h.topicId), ['t1', 't2'])
  assert.equal(lim.history.total, 4)
  assert.equal(lim.history.truncated, true)
  assert.equal(lim.history.terms.length, 7)
  assert.equal(lim.limits.truncated, true)

  // 调用方传入 historyTerms 覆盖
  const override = buildIdeationContext({ now, history, historyTerms: [{ term: 'x', count: 9 }] })
  assert.deepEqual(override.history.terms, [{ term: 'x', count: 9 }])
})

test('ownArticles：原始列表合并、排序、180 天词频、截断与账号汇总', () => {
  const ctx = buildIdeationContext({
    now,
    ownAccounts: [{ id: 'acc1', platform: 'bilibili', name: '我的号' }],
    ownAccountWorks: [
      { itemId: 'w2', accountId: 'acc1', title: 'delta epsilon', platform: 'bilibili', publishedAt: '2026-01-01T00:00:00Z', interactions: 3 },
      { itemId: 'w1', accountId: 'acc1', title: 'alpha beta', platform: 'bilibili', publishedAt: '2026-12-15T00:00:00Z', stats: { likes: 5, comments: 2 } },
    ],
    ownMaterials: [
      { materialId: 'm1', title: 'alpha gamma', platform: 'zhihu', publishedAt: '2026-12-10T00:00:00Z', sourceUrl: 'https://m/1' },
    ],
  })
  assert.equal(ctx.ownArticles.total, 3)
  assert.equal(ctx.ownArticles.truncated, false)
  assert.equal(ctx.ownArticles.hasOwnArticles, true)
  assert.equal(ctx.ownArticles.fromAccounts.count, 2)
  assert.equal(ctx.ownArticles.fromMaterials.count, 1)
  // 合并列表按 publishedAt 降序：w1(12-15) → m1(12-10) → w2(2026-01-01)
  assert.deepEqual(ctx.ownArticles.fromAccounts.accounts.map((a) => [a.accountId, a.platform, a.count]), [['acc1', 'bilibili', 2]])
  const acc = ctx.ownArticles.fromAccounts.accounts[0]
  assert.deepEqual(acc.recent, [
    { itemId: 'w1', title: 'alpha beta', publishedAt: '2026-12-15T00:00:00Z', interactions: 7, url: null },
    { itemId: 'w2', title: 'delta epsilon', publishedAt: '2026-01-01T00:00:00Z', interactions: 3, url: null },
  ])
  assert.deepEqual(ctx.ownArticles.fromMaterials.recent, [
    { materialId: 'm1', title: 'alpha gamma', platform: 'zhihu', publishedAt: '2026-12-10T00:00:00Z', sourceUrl: 'https://m/1' },
  ])
  // 180 天窗口：w1(12-15)、m1(12-10) 纳入；w2(2026-01-01) 排除
  assert.deepEqual(ctx.ownArticles.terms, [
    { term: 'alpha', count: 2 },
    { term: 'beta', count: 1 },
    { term: 'gamma', count: 1 },
  ])

  // 截断：ownArticleLimit=2 → slice [w1, m1]，w2 不在 recent，truncated=true；terms 仍基于全部 180 天内文章
  const lim = buildIdeationContext({
    now,
    ownAccountWorks: [
      { itemId: 'w2', accountId: 'acc1', title: 'delta epsilon', platform: 'bilibili', publishedAt: '2026-01-01T00:00:00Z' },
      { itemId: 'w1', accountId: 'acc1', title: 'alpha beta', platform: 'bilibili', publishedAt: '2026-12-15T00:00:00Z' },
    ],
    ownMaterials: [
      { materialId: 'm1', title: 'alpha gamma', platform: 'zhihu', publishedAt: '2026-12-10T00:00:00Z' },
    ],
    ownArticleLimit: 2,
  })
  assert.equal(lim.ownArticles.total, 3)
  assert.equal(lim.ownArticles.truncated, true)
  assert.deepEqual(lim.ownArticles.fromAccounts.accounts[0].recent.map((r) => r.itemId), ['w1'])
  assert.deepEqual(lim.ownArticles.fromMaterials.recent.map((r) => r.materialId), ['m1'])
  assert.equal(lim.ownArticles.terms.length, 3)
  assert.equal(lim.limits.truncated, true)
  assert.equal(lim.limits.ownArticleLimit, 2)
})

test('ownArticles：DTO 优先、count/total 覆盖、hasOwnArticles 透传、空账号保留计数', () => {
  const dto = {
    fromAccounts: {
      count: 5,
      accounts: [
        { accountId: 'acc1', platform: 'bilibili', count: 4, recent: [
          { itemId: 'w1', title: 'alpha beta', publishedAt: '2026-12-15T00:00:00Z', interactions: 7, url: 'https://w/1' },
        ] },
        { accountId: 'acc2', platform: 'zhihu', count: 1, recent: [] },
      ],
    },
    fromMaterials: { count: 2, recent: [
      { materialId: 'm1', title: 'alpha gamma', platform: 'zhihu', publishedAt: '2026-12-10T00:00:00Z', sourceUrl: 'https://m/1' },
    ] },
    total: 9,
    hasOwnArticles: true,
  }
  const ctx = buildIdeationContext({ now, ownArticles: dto })
  assert.equal(ctx.ownArticles.total, 9)
  assert.equal(ctx.ownArticles.hasOwnArticles, true)
  assert.equal(ctx.ownArticles.fromAccounts.count, 5)
  assert.equal(ctx.ownArticles.fromMaterials.count, 2)
  assert.equal(ctx.ownArticles.truncated, true) // 9 > 合并后 2 条
  assert.deepEqual(ctx.ownArticles.fromAccounts.accounts.map((a) => [a.accountId, a.platform, a.count, a.recent.length]), [
    ['acc1', 'bilibili', 4, 1],
    ['acc2', 'zhihu', 1, 0],
  ])
  assert.deepEqual(ctx.ownArticles.fromMaterials.recent.map((m) => m.materialId), ['m1'])
  // DTO 优先于原始列表
  const withRaw = buildIdeationContext({
    now,
    ownArticles: dto,
    ownAccountWorks: [{ itemId: 'raw1', accountId: 'accX', title: 'raw work', platform: 'bilibili', publishedAt: '2026-12-20T00:00:00Z' }],
  })
  assert.deepEqual(withRaw.ownArticles.fromAccounts.accounts.map((a) => a.accountId), ['acc1', 'acc2'])
  assert.equal(withRaw.ownArticles.fromAccounts.count, 5)

  const empty = buildIdeationContext({ now })
  assert.deepEqual(empty.ownArticles.fromAccounts, { count: 0, accounts: [] })
  assert.deepEqual(empty.ownArticles.fromMaterials, { count: 0, recent: [] })
  assert.equal(empty.ownArticles.total, 0)
  assert.equal(empty.ownArticles.hasOwnArticles, false)
  assert.equal(empty.ownArticles.truncated, false)
})

test('hot：candidateLimit 截断、candidateTotal/total 口径、scoreTotal 回退与 reasons 文本化', () => {
  const candidates = {
    total: 7,
    candidates: [
      { key: 'item:a', kinds: ['domain', 'rising'], title: 'A', platform: 'bilibili', url: 'https://a', total: 80.5, reasons: [{ type: 'domain', text: '理由A' }, { type: 'heat', text: '理由B' }], domainIds: ['d1', 'd1'] },
      { key: 'item:b', kinds: ['cluster'], title: 'B', platform: 'zhihu', url: null, scorePreview: { total: 60 }, reasons: ['字符串理由'], domainIds: ['d2'] },
      { key: 'item:c', kinds: ['benchmark'], title: 'C', platform: null, url: null, reasons: [], domainIds: [] },
    ],
  }
  const ctx = buildIdeationContext({ now, candidates, candidateLimit: 2 })
  assert.equal(ctx.hot.total, 7)
  assert.equal(ctx.hot.truncated, true)
  assert.deepEqual(ctx.hot.items, [
    { candidateKey: 'item:a', kinds: ['domain', 'rising'], title: 'A', platform: 'bilibili', url: 'https://a', scoreTotal: 80.5, reasons: ['理由A', '理由B'], domainIds: ['d1'], quotable: false, evidence: null, unquotableReason: 'missing_ref' },
    { candidateKey: 'item:b', kinds: ['cluster'], title: 'B', platform: 'zhihu', url: null, scoreTotal: 60, reasons: ['字符串理由'], domainIds: ['d2'], quotable: false, evidence: null, unquotableReason: 'missing_ref' },
  ])
  // candidateTotal 顶层优先
  const override = buildIdeationContext({ now, candidates, candidateTotal: 3 })
  assert.equal(override.hot.total, 3)
  assert.equal(override.hot.truncated, false)
  assert.equal(override.hot.items[2].scoreTotal, 0)
  // 数组入参
  const arr = buildIdeationContext({ now, candidates: candidates.candidates, candidateLimit: 100 })
  assert.equal(arr.hot.total, 3)
  assert.equal(arr.limits.candidateLimit, 100)
})

test('gaps：热点命中与 30 天未归档历史窗口、domainHotCounts 覆盖、gaps 透传', () => {
  const domains = [
    { id: 'd1', name: 'AI', enabled: true },
    { id: 'd2', name: '财经', enabled: true },
    { id: 'd3', name: '停用', enabled: false },
    { id: 'd4', name: '无热点', enabled: true },
  ]
  const candidates = [
    { key: 'item:a', title: 'A', domainIds: ['d1'] },
    { key: 'item:b', title: 'B', domainIds: ['d1', 'd2'] },
  ]
  const history = [
    { topicId: 't1', title: 'recent d1', status: 'idea', domainIds: ['d1'], createdAt: '2026-12-20T00:00:00Z' }, // 11 天前 → d1 跳过
    { topicId: 't2', title: 'archived d2', status: 'archived', domainIds: ['d2'], createdAt: '2026-12-29T00:00:00Z' }, // 归档不计
    { topicId: 't3', title: 'old d2', status: 'idea', domainIds: ['d2'], createdAt: '2026-10-01T00:00:00Z' }, // 91 天前 → 仍缺口
  ]
  const ctx = buildIdeationContext({ now, domains, candidates, history })
  assert.deepEqual(ctx.gaps, [
    { domainId: 'd2', name: '财经', hotCount: 1, lastTopicAt: '2026-10-01T00:00:00Z' },
  ])
  // domainHotCounts 覆盖
  const override = buildIdeationContext({ now, domains, candidates, history, domainHotCounts: { d2: 5 } })
  assert.equal(override.gaps[0].hotCount, 5)
  // domainId 过滤：只统计该领域
  const filtered = buildIdeationContext({ now, domains, candidates, history, domainId: 'd1' })
  assert.deepEqual(filtered.gaps, [])
  // 无未归档历史 → lastTopicAt null
  const noHist = buildIdeationContext({ now, domains, candidates, history: [] })
  assert.deepEqual(noHist.gaps, [
    { domainId: 'd1', name: 'AI', hotCount: 2, lastTopicAt: null },
    { domainId: 'd2', name: '财经', hotCount: 1, lastTopicAt: null },
  ])
  // 调用方传入 gaps 直接透传
  const custom = [{ domainId: 'x', name: 'X', hotCount: 9, lastTopicAt: null }]
  const passed = buildIdeationContext({ now, domains, candidates, gaps: custom })
  assert.deepEqual(passed.gaps, custom)
  // 无热点命中的启用领域不出现
  assert.equal(ctx.gaps.some((g) => g.domainId === 'd4' || g.domainId === 'd3'), false)
})

test('profile 与 limits：缺省值、平台规范化、计数覆盖与 clamp', () => {
  const domains = [{ id: 'd1', name: 'A', enabled: true }, { id: 'd2', name: 'B', enabled: true }, { id: 'd3', name: 'C', enabled: false }]
  const ctx = buildIdeationContext({ now, domains })
  assert.deepEqual(ctx.profile, { positioning: '', audience: '', platforms: [], domainCount: 2, ruleCount: 0 })
  assert.deepEqual(ctx.limits, { windowHours: 72, candidateLimit: 30, historyLimit: 30, ownArticleLimit: 30, truncated: false, candidateOffset: 0, nextCandidateOffset: null })

  const custom = buildIdeationContext({
    now,
    domains,
    profile: { positioning: 'AI 工具', audience: '开发者', platforms: ['B站', 'bilibili', '知乎'], domainCount: 9, ruleCount: 4 },
  })
  assert.deepEqual(custom.profile, { positioning: 'AI 工具', audience: '开发者', platforms: ['bilibili', 'zhihu'], domainCount: 9, ruleCount: 4 })

  const top = buildIdeationContext({
    now,
    domains,
    profile: { positioning: 'P', platforms: '["bilibili"]' },
    domainCount: 5,
    ruleCount: 3,
    windowHours: 0,
    candidateLimit: 500,
    historyLimit: 0,
    ownArticleLimit: 999,
  })
  assert.equal(top.profile.domainCount, 5)
  assert.equal(top.profile.ruleCount, 3)
  assert.deepEqual(top.profile.platforms, ['bilibili'])
  assert.deepEqual(top.limits, { windowHours: 1, candidateLimit: 100, historyLimit: 1, ownArticleLimit: 100, truncated: false, candidateOffset: 0, nextCandidateOffset: null })

  const max = buildIdeationContext({ now, windowHours: 999 })
  assert.equal(max.limits.windowHours, 720)
})

test('overlaps 透传：传入 overlaps 时原样返回且不重算', () => {
  const custom = [{ candidateKey: 'item:x', relation: 'fresh', matchedHistory: [], matchedOwnArticles: [] }]
  const ctx = buildIdeationContext({
    now,
    overlaps: custom,
    candidates: [{ key: 'item:c1', title: 'aa bb cc dd ee', domainIds: [] }],
    history: [{ topicId: 't1', title: 'aa bb cc dd ee', createdAt: '2026-12-01T00:00:00Z' }],
  })
  assert.deepEqual(ctx.overlaps, custom)
})
