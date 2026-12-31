import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const source = readFileSync(fileURLToPath(new URL('../client/src/index.js', import.meta.url)), 'utf8')
const dist = readFileSync(fileURLToPath(new URL('../client/dist/client.js', import.meta.url)), 'utf8')
const plain = (v) => JSON.parse(JSON.stringify(v))

function loadClient(fetchImpl) {
  const module = { exports: {} }
  const context = {
    module,
    exports: module.exports,
    require: () => ({}),
    console,
    fetch: fetchImpl || (async () => { throw new Error('unexpected fetch') }),
    AbortController,
  }
  vm.runInNewContext(source, context, { filename: 'client/src/index.js' })
  return module.exports.__test
}

function formatText(text, vars) {
  let out = String(text == null ? '' : text)
  if (vars && typeof vars === 'object') {
    for (const key of Object.keys(vars)) out = out.split('{' + key + '}').join(String(vars[key] == null ? '' : vars[key]))
  }
  return out
}

function placeholderKeys(text) {
  const found = []
  const re = /\{([a-zA-Z0-9_]+)\}/g
  let m
  while ((m = re.exec(String(text)))) if (!found.includes(m[1])) found.push(m[1])
  return found.sort()
}

test('client nav: 7 项导航顺序与简体中文/英文标签', () => {
  const { NAV_ITEMS, zh, en } = loadClient()
  assert.deepEqual(plain(NAV_ITEMS.map((item) => item[0])), ['discover', 'library', 'topics', 'benchmarks', 'accounts', 'positioning', 'settings'])
  assert.deepEqual(plain(NAV_ITEMS.map((item) => zh[item[1]])), ['发现', '素材', '选题', '对标', '账号', '定位', '设置'])
  assert.deepEqual(plain(NAV_ITEMS.map((item) => en[item[1]])), ['Discover', 'Library', 'Topics', 'Benchmarks', 'Accounts', 'Positioning', 'Settings'])
  assert.equal(NAV_ITEMS.length, 7)
})

test('client i18n: zh/en 键集合一致且占位符一致', () => {
  const { zh, en } = loadClient()
  assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort())
  const mismatched = []
  for (const key of Object.keys(zh)) {
    const a = placeholderKeys(zh[key]).join(',')
    const b = placeholderKeys(en[key]).join(',')
    if (a !== b) mismatched.push(`${key}: zh=[${a}] en=[${b}]`)
  }
  assert.deepEqual(mismatched, [])
})

const V7_KEYS = [
  'nav.discover', 'nav.library', 'nav.topics', 'nav.benchmarks', 'nav.accounts', 'nav.positioning', 'nav.settings',
  'domains.unreadTotal', 'domains.filter.unread', 'domains.filter.read', 'domains.filter.favorite', 'domains.filter.ignored',
  'domains.mark.read', 'domains.mark.favorite', 'domains.mark.ignore', 'domains.backfill', 'domains.refresh',
  'topics.tab.candidates', 'topics.tab.board', 'topics.tab.methods',
  'topics.ideation.title', 'topics.ideation.open', 'topics.ideation.copy', 'topics.ideation.copied', 'topics.ideation.copyFailed',
  'topics.ideation.promptBody', 'topics.cand.duplicate', 'topics.cand.added', 'topics.cand.ignore',
  'topics.board.explain', 'topics.board.hideExplain', 'topics.board.explainLoading', 'topics.board.explainError',
  'accounts.tab.followed', 'accounts.tab.discover',
  'accounts.analysis.analyze', 'accounts.analysis.analyzing', 'accounts.analysis.refresh', 'accounts.analysis.cached',
  'accounts.analysis.fresh', 'accounts.analysis.generatedAt', 'accounts.analysis.sampleSize', 'accounts.analysis.insufficient',
  'accounts.analysis.median', 'accounts.analysis.mean', 'accounts.analysis.max', 'accounts.analysis.viral',
  'accounts.analysis.topWorks', 'accounts.analysis.topTerms', 'accounts.analysis.topicClusters', 'accounts.analysis.cadence',
  'accounts.analysis.insights', 'accounts.analysis.error',
  'accounts.discover.subtitle', 'accounts.discover.search', 'accounts.discover.add', 'accounts.discover.adding',
  'accounts.discover.added', 'accounts.discover.status.ok', 'accounts.discover.status.empty', 'accounts.discover.status.cooling',
  'accounts.discover.status.not_logged_in', 'accounts.discover.status.failed', 'accounts.discover.status.unsupported',
  'accounts.baseline.retry',
  'positioning.profile.positioning', 'positioning.profile.audience', 'positioning.profile.platforms',
  'positioning.profile.notes', 'positioning.rules.title', 'positioning.rules.add', 'positioning.rules.remove',
  'positioning.feedback.title', 'positioning.onboarding.title', 'positioning.onboarding.submit',
  'library.originFilter', 'library.origin.general', 'library.origin.own_article', 'library.originField',
  'library.platformField', 'library.publishedAtField', 'library.bulkOwn', 'library.bulkGeneral',
  'settings.capabilities.title', 'settings.capabilities.auth.public', 'settings.capabilities.auth.login', 'settings.capabilities.auth.none',
  'settings.capabilities.cap.login', 'settings.capabilities.cap.status', 'settings.capabilities.cap.profile',
  'settings.capabilities.cap.works', 'settings.capabilities.cap.favorites',
  'settings.domainBudget', 'settings.domainBudgetHint', 'settings.domainBudgetInvalid',
]

test('client i18n: v7 新增键在 zh/en 均存在且非空', () => {
  const { zh, en } = loadClient()
  for (const key of V7_KEYS) {
    assert.equal(typeof zh[key], 'string', `zh 缺少 ${key}`)
    assert.equal(typeof en[key], 'string', `en 缺少 ${key}`)
    assert.ok(zh[key].trim().length > 0, `zh 空值 ${key}`)
    assert.ok(en[key].trim().length > 0, `en 空值 ${key}`)
  }
})

test('client copy: 只做选题，无创作/生成文章/改写/AI 生成类文案', () => {
  const banned = /创作|改写|AI\s*生成|生成文章|写文章|代写|rewrite|\bwrite\s+(an?\s+)?article\b|AI\s+generat/i
  assert.ok(!banned.test(source), 'client 源码出现禁用文案')
  assert.ok(!banned.test(dist), 'client 产物出现禁用文案')
})

test('client v7: 关键路由契约', () => {
  const routes = [
    "tbApi('/domains', { signal: request.signal })",
    "tbApi('/domains/unread'",
    "tbApi('/domains/templates')",
    "'/domains/feed?'",
    "tbApi('/domains/hits'",
    "'/backfill'",
    "'/refresh'",
    "tbApi('/topics/candidates?'",
    "tbApi('/topics/context?'",
    "tbApi('/topics/rescore'",
    "'/explain'",
    "tbApi('/methods')",
    "tbApi('/methods/'",
    "tbApi('/accounts/discover?'",
    "tbApi('/accounts/baseline')",
    "'/analyze'",
    "tbApi('/capabilities'",
    "tbApi('/profile/onboarding'",
    "tbApi('/signals/rules'",
    "tbApi('/signals/feedback'",
    "'/topicbar/api/library/bulk'",
    'set_origin',
    'duplicateOfTopic',
    'scorePreview',
    'navigator.clipboard',
    'topicbar-topic-ideation',
  ]
  for (const snippet of routes) assert.ok(source.includes(snippet), `client 源码缺少 ${snippet}`)
  for (const snippet of ["'/domains/feed?'", "tbApi('/topics/candidates?'", "tbApi('/accounts/discover?'", 'topicbar-topic-ideation']) {
    assert.ok(dist.includes(snippet), `client 产物缺少 ${snippet}`)
  }
})

test('client v7: 领域命中优先 domains 路由，旧路由 404 时回退 subscriptions', async () => {
  const calls = []
  const fetchImpl = async (url, init) => {
    const body = init && init.body ? JSON.parse(init.body) : null
    calls.push({ url, method: init && init.method, body })
    if (url.endsWith('/domains/hits')) {
      return { status: 404, json: async () => ({ ok: false, error: { code: 'NOT_FOUND', message: 'route not found' } }) }
    }
    return { status: 200, json: async () => ({ ok: true, data: { ok: true, unchanged: true } }) }
  }
  const { tbMarkDomainHit } = loadClient(fetchImpl)
  const res = await tbMarkDomainHit('d1', 'i1', 'saved')
  assert.deepEqual(res, { ok: true, unchanged: true })
  assert.equal(calls.length, 2)
  assert.equal(calls[0].url, '/topicbar/api/domains/hits')
  assert.deepEqual(calls[0].body, { domainId: 'd1', itemId: 'i1', state: 'saved' })
  assert.equal(calls[1].url, '/topicbar/api/subscriptions/hits')
  assert.deepEqual(calls[1].body, { subscriptionId: 'd1', itemId: 'i1', state: 'saved' })
})

test('client v7: 领域命中新路由成功时不回退', async () => {
  const calls = []
  const fetchImpl = async (url, init) => {
    calls.push({ url, body: init && init.body ? JSON.parse(init.body) : null })
    return { status: 200, json: async () => ({ ok: true, data: { materialId: 'm9', unreadTotal: 0 } }) }
  }
  const { tbMarkDomainHit } = loadClient(fetchImpl)
  const res = await tbMarkDomainHit('d2', 'i2', 'saved', 'note')
  assert.deepEqual(res, { materialId: 'm9', unreadTotal: 0 })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, '/topicbar/api/domains/hits')
  assert.deepEqual(calls[0].body, { domainId: 'd2', itemId: 'i2', state: 'saved', note: 'note' })
})

test('client v7: 领域命中新路由校验错误时不回退', async () => {
  const calls = []
  const fetchImpl = async (url) => {
    calls.push(url)
    return { status: 400, json: async () => ({ ok: false, error: { code: 'INVALID_ARGUMENT', message: 'bad state' } }) }
  }
  const { tbMarkDomainHit } = loadClient(fetchImpl)
  await assert.rejects(() => tbMarkDomainHit('d3', 'i3', 'bogus'), (err) => err.code === 'INVALID_ARGUMENT')
  assert.equal(calls.length, 1)
})

test('client v7: 领域模板/列表/计数辅助函数容错', () => {
  const { tbExtractTemplates, tbCountOf, tbListOf } = loadClient()
  assert.deepEqual(plain(tbExtractTemplates({ templates: [{ name: 'AI', rule: 'AI' }, null, { name: '' }] })), [{ name: 'AI', rule: 'AI' }])
  assert.deepEqual(plain(tbExtractTemplates({ data: { templates: [{ name: 'x', rule: 'r' }] } })), [{ name: 'x', rule: 'r' }])
  assert.deepEqual(plain(tbExtractTemplates({ profile: { templates: [{ name: 'y', rule: 'r' }] } })), [{ name: 'y', rule: 'r' }])
  assert.deepEqual(plain(tbExtractTemplates([{ name: 'z', rule: 'r' }])), [{ name: 'z', rule: 'r' }])
  assert.deepEqual(plain(tbExtractTemplates(null)), [])
  assert.deepEqual(plain(tbExtractTemplates({ templates: 'bad' })), [])
  assert.equal(tbCountOf({ candidates: [1, 2], total: 9 }), 2)
  assert.equal(tbCountOf({ total: 9 }), 0)
  assert.equal(tbCountOf(5), 5)
  assert.equal(tbCountOf(null), 0)
  assert.deepEqual(plain(tbListOf({ items: [1] }, ['items'])), [1])
  assert.deepEqual(plain(tbListOf({ domains: [1, 2] }, ['items', 'domains'])), [1, 2])
  assert.deepEqual(plain(tbListOf(null, ['items'])), [])
})

test('client v7: 领域状态/反馈/重复候选辅助函数', () => {
  const { tbDomainStatusLabel, tbDomainStateLabel, tbRefreshedCount, tbDupTopicId, tbDupTopicTitle, tbCandidateEvidence, tbCandidateBriefText } = loadClient()
  const t = (key) => 'T:' + key
  assert.equal(tbDomainStatusLabel(t, ''), 'T:domains.status.never')
  assert.equal(tbDomainStatusLabel(t, 'COOLING'), 'T:domains.status.cooling')
  assert.equal(tbDomainStatusLabel(t, 'failed'), 'T:domains.status.error')
  assert.equal(tbDomainStatusLabel(t, 'ok'), 'T:domains.status.ok')
  assert.equal(tbDomainStatusLabel(t, 'weird'), 'weird')
  assert.equal(tbDomainStateLabel(t, 'saved'), 'T:domains.state.favorite')
  assert.equal(tbDomainStateLabel(t, 'dismissed'), 'T:domains.state.ignored')
  assert.equal(tbDomainStateLabel(t, 'read'), 'T:domains.state.read')
  assert.equal(tbDomainStateLabel(t, ''), 'T:domains.state.unread')
  assert.equal(tbRefreshedCount({ searched: [{ matched: 2 }, { added: 3 }] }), 5)
  assert.equal(tbRefreshedCount({ matched: 4 }), 4)
  assert.equal(tbRefreshedCount(null), 0)
  assert.equal(tbDupTopicId({ id: 't1', title: 'T' }), 't1')
  assert.equal(tbDupTopicId('t2'), 't2')
  assert.equal(tbDupTopicTitle({ topicTitle: 'TT' }), 'TT')
  assert.equal(tbDupTopicTitle('plain'), 'plain')
  assert.deepEqual(plain(tbCandidateEvidence({ evidence: [{ materialId: 'm1', quote: 'q' }, { itemId: 'i2' }, { title: 'no ref' }, null] })), [
    { materialId: 'm1', quote: 'q' },
    { itemId: 'i2', quote: 'i2' },
  ])
  assert.deepEqual(plain(tbCandidateEvidence(null)), [])
  assert.equal(tbCandidateBriefText({ brief: 'brief text' }), 'brief text')
  assert.equal(tbCandidateBriefText({ brief: { format: '图文', length: 300, nextStep: '补充', platform: 'bilibili', evidenceCount: 2 } }), '图文 · 300 · 补充 · bilibili · 2')
  assert.equal(tbCandidateBriefText({}), null)
})

test('client v7: 选题思考提示词包含方法名、上下文摘要与限制口径', () => {
  const { tbBuildIdeationPrompt, zh } = loadClient()
  const t = (key, vars) => formatText(zh[key] != null ? zh[key] : key, vars)
  const ctx = {
    profile: { positioning: '产品经理', audience: '开发者', platforms: ['bilibili', 'juejin'] },
    hot: { candidates: [{ title: '候选A', kinds: ['domain', 'rising'], platform: 'bilibili', scorePreview: { total: 88 } }], total: 3 },
    history: { count: 4 },
    ownArticles: { total: 2 },
    gaps: ['AI 工具'],
    overlaps: [{ key: 'o1' }],
    limits: { windowHours: 72, candidateCap: 50, historyCap: 100, workCap: 20 },
  }
  const prompt = tbBuildIdeationPrompt(t, ctx)
  assert.ok(prompt.includes('topicbar-topic-ideation'))
  assert.ok(prompt.includes('候选A'))
  assert.ok(prompt.includes('AI 工具'))
  assert.ok(prompt.includes('72'))
  assert.ok(prompt.includes('产品经理'))
  assert.ok(!prompt.includes('undefined'))
  assert.ok(!prompt.includes('{windowHours}'))
  assert.ok(prompt.includes(JSON.stringify(ctx)))
  assert.ok(tbBuildIdeationPrompt(t, null).includes('topicbar-topic-ideation'))
})

test('client v7: 画像归一化、我的历史文章计数与基线样本量', () => {
  const { tbNormalizeProfilePayload, tbOwnArticlesCount, tbBaselineWorksCount } = loadClient()
  assert.deepEqual(plain(tbNormalizeProfilePayload({ profile: { positioning: 'p', audience: 'a', platforms: 'bilibili, juejin', notes: 'n' } })), {
    positioning: 'p', audience: 'a', platforms: ['bilibili', 'juejin'], notes: 'n',
  })
  assert.deepEqual(plain(tbNormalizeProfilePayload({ positioning: 'p2' })), { positioning: 'p2', audience: '', platforms: [], notes: '' })
  assert.deepEqual(plain(tbNormalizeProfilePayload(null)), { positioning: '', audience: '', platforms: [], notes: '' })
  assert.equal(tbOwnArticlesCount({ total: 3 }), 3)
  assert.equal(tbOwnArticlesCount({ fromAccounts: { count: 2 }, fromMaterials: { count: 1 } }), 3)
  assert.equal(tbOwnArticlesCount({ fromAccounts: { count: 0 }, fromMaterials: { count: 0 } }), 0)
  assert.equal(tbOwnArticlesCount(null), null)
  assert.equal(tbBaselineWorksCount({ worksCount: 12 }), 12)
  assert.equal(tbBaselineWorksCount({ sampleSize: 8 }), 8)
  assert.equal(tbBaselineWorksCount({ works: [1, 2, 3] }), 3)
  assert.equal(tbBaselineWorksCount(null), null)
})

test('client v7: 账号分析摘要兼容 analysis 嵌套与缺失字段', () => {
  const { tbAnalysisSummary } = loadClient()
  const nested = tbAnalysisSummary({
    accountId: 'a1', cached: true, sampleSize: 5,
    analysis: {
      interactions: { median: 10, mean: 12, max: 30 },
      viral: { viralCount: 1, counts: { high: 1 } },
      topTerms: [{ term: 'x' }], topicClusters: [], cadence: { avgGapDays: 3 }, insights: ['i'], topWorks: [{ id: 'w1' }],
      insufficient: true, generatedAt: '2026-01-02T00:00:00.000Z',
    },
  })
  assert.equal(nested.cached, true)
  assert.equal(nested.insufficient, true)
  assert.equal(nested.sampleSize, 5)
  assert.equal(nested.interactions.median, 10)
  assert.equal(nested.viralCount, 1)
  assert.equal(nested.raw.accountId, 'a1')
  assert.equal(nested.generatedAt, '2026-01-02T00:00:00.000Z')
  assert.deepEqual(plain(nested.topWorks), [{ id: 'w1' }])
  assert.deepEqual(plain(nested.insights), ['i'])
  const flat = tbAnalysisSummary({ sampleSize: 2, insufficient: true, cached: false })
  assert.equal(flat.sampleSize, 2)
  assert.equal(flat.insufficient, true)
  assert.equal(flat.cached, false)
  assert.deepEqual(plain(flat.interactions), {})
  assert.deepEqual(plain(flat.topTerms), [])
  assert.ok(tbAnalysisSummary(null))
})
