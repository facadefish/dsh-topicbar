import test from 'node:test'
import assert from 'node:assert/strict'
import { createCapabilityService } from '../lib/app/capability-service.js'

function adapter(id, platform, kind, extra = {}) {
  return { meta: { id, platform, kind, name: extra.name ?? `${platform}-${kind}`, auth: extra.auth ?? 'none', rateProfile: extra.rateProfile ?? `${kind}`, capabilities: extra.capabilities } }
}

const HOT = [adapter('bilibili.hot', 'bilibili', 'hot', { rateProfile: 'hot' }), adapter('zhihu.hot', 'zhihu', 'hot', { rateProfile: 'hot' })]
const SEARCH = [adapter('bilibili.search', 'bilibili', 'search', { rateProfile: 'search' }), adapter('github.search', 'github', 'search', { rateProfile: 'search' })]
const READ = [adapter('wechat.read', 'wechat', 'read', { rateProfile: 'read' })]
const ACCOUNT = [
  { meta: { id: 'bilibili.account', platform: 'bilibili', kind: 'account', name: '哔哩哔哩', auth: 'login', rateProfile: 'account', capabilities: { login: true, status: true, profile: true, works: true, favorites: true } } },
  { meta: { id: 'zhihu.account', platform: 'zhihu', kind: 'account', name: '知乎', auth: 'login', rateProfile: 'account', capabilities: { login: true, status: true, profile: true, works: true, favorites: false } } },
]
const BENCHMARK_META = { zhihu: { profile: true, works: true }, xiaohongshu: { profile: false, works: 'partial' }, kuaishou: { profile: false, works: false } }

function makeSvc(overrides = {}) {
  return createCapabilityService({
    settings: { get: () => overrides.settings ?? { disabledSources: [] } },
    repos: { sources: { listAll: () => overrides.sources ?? [] } },
    cooldown: overrides.cooldown ?? { get: () => null, list: () => [] },
    hotAdapters: HOT,
    searchAdapters: SEARCH,
    readAdapters: READ,
    accountAdapters: ACCOUNT,
    accountPlatforms: ['bilibili', 'zhihu'],
    benchmarkPlatforms: ['zhihu', 'xiaohongshu', 'kuaishou'],
    benchmarkMeta: BENCHMARK_META,
    now: () => Date.parse('2026-03-01T00:00:00.000Z'),
  })
}

test('capability-service: list 返回 5.8 结构 {sources, platforms}', () => {
  const svc = makeSvc()
  const out = svc.list()
  assert.ok(Array.isArray(out.sources))
  assert.ok(Array.isArray(out.platforms))
  const kinds = new Set(out.sources.map((s) => s.kind))
  assert.deepEqual([...kinds].sort(), ['account', 'benchmark', 'hot', 'read', 'search'])

  // 每行的公共字段
  for (const s of out.sources) {
    assert.ok(typeof s.sourceId === 'string' && s.sourceId)
    assert.ok(typeof s.name === 'string' && s.name)
    assert.ok(['hot', 'search', 'read', 'account', 'benchmark'].includes(s.kind))
    assert.ok(['ok', 'cooling', 'disabled', 'degraded'].includes(s.status))
    assert.ok(s.health && typeof s.health === 'object')
    assert.ok(s.health.coolingUntil === null || typeof s.health.coolingUntil === 'string')
  }
  const searchRow = out.sources.find((s) => s.sourceId === 'bilibili.search')
  assert.equal(searchRow.kind, 'search')
  assert.equal(searchRow.platform, 'bilibili')
  assert.equal(searchRow.enabled, true)
  assert.equal(searchRow.rateProfile, 'search')
  assert.equal(searchRow.health.errorCount, 0)

  const acct = out.sources.find((s) => s.kind === 'account' && s.platform === 'bilibili')
  assert.equal(acct.enabled, null)
  assert.deepEqual(acct.capabilities, { login: true, status: true, profile: true, works: true, favorites: true })

  const zhihuAcct = out.sources.find((s) => s.kind === 'account' && s.platform === 'zhihu')
  assert.equal(zhihuAcct.capabilities.favorites, false)

  const bm = out.sources.find((s) => s.kind === 'benchmark' && s.platform === 'zhihu')
  assert.equal(bm.enabled, null)
  assert.deepEqual(bm.capabilities, { profile: true, works: true })

  // 平台分组：kinds 来自来源能力
  const bili = out.platforms.find((p) => p.id === 'bilibili')
  assert.ok(bili)
  assert.equal(bili.search, true)
  assert.equal(bili.read, false)
  assert.equal(bili.account, true)
  assert.ok(bili.kinds.includes('hot'))
  assert.ok(bili.kinds.includes('search'))
  assert.ok(bili.kinds.includes('benchmark') === false)
  const gh = out.platforms.find((p) => p.id === 'github')
  assert.equal(gh.search, true)
  const wechat = out.platforms.find((p) => p.id === 'wechat')
  assert.equal(wechat.read, true)
})

test('capability-service: disabledSources 关闭 hot/search/read，不影响 account/benchmark', () => {
  const svc = makeSvc({ settings: { disabledSources: ['bilibili.search', 'bilibili.hot'] } })
  const out = svc.list()
  const disabledSearch = out.sources.find((s) => s.sourceId === 'bilibili.search')
  assert.equal(disabledSearch.enabled, false)
  assert.equal(disabledSearch.status, 'disabled')
  assert.equal(out.sources.find((s) => s.sourceId === 'bilibili.hot').enabled, false)
  assert.equal(out.sources.find((s) => s.sourceId === 'zhihu.hot').enabled, true)
  assert.equal(out.sources.find((s) => s.kind === 'account' && s.platform === 'bilibili').enabled, null)
  assert.equal(out.sources.find((s) => s.kind === 'benchmark' && s.platform === 'zhihu').enabled, null)
})

test('capability-service: health 来自 sources 表与 cooldown', () => {
  const svc = makeSvc({
    sources: [{ id: 'bilibili.search', last_success_at: '2026-02-28T00:00:00.000Z', last_error_at: '2026-02-28T12:00:00.000Z', error_count: 2 }],
    cooldown: { get: (p) => (p === 'zhihu' ? { until: '2026-03-01T01:00:00.000Z' } : null), list: () => [] },
  })
  const out = svc.list()
  const row = out.sources.find((s) => s.sourceId === 'bilibili.search')
  assert.equal(row.health.lastSuccessAt, '2026-02-28T00:00:00.000Z')
  assert.equal(row.health.errorCount, 2)
  assert.equal(row.status, 'degraded')
  const zh = out.sources.find((s) => s.sourceId === 'zhihu.hot')
  assert.equal(zh.health.coolingUntil, '2026-03-01T01:00:00.000Z')
  assert.equal(zh.status, 'cooling')
})

test('capability-service: 通过 registries/platforms 注入形态同样可用，空注入不报错', () => {
  const bundleSvc = createCapabilityService({
    settings: { disabledSources: [] },
    platforms: { hot: HOT, search: SEARCH, read: READ, account: ACCOUNT, accountPlatforms: ['bilibili'], benchmarkPlatforms: ['zhihu'], benchmarkMeta: BENCHMARK_META },
  })
  const out = bundleSvc.list()
  assert.ok(out.sources.some((s) => s.sourceId === 'bilibili.hot'))
  assert.ok(out.sources.some((s) => s.sourceId === 'bilibili.search'))
  assert.ok(out.sources.some((s) => s.kind === 'benchmark' && s.platform === 'zhihu'))

  const regSvc = createCapabilityService({
    settings: { disabledSources: [] },
    registries: {
      hot: { all: () => HOT },
      search: { all: () => SEARCH },
      read: { all: () => READ },
    },
  })
  assert.ok(regSvc.list().sources.some((s) => s.sourceId === 'github.search'))

  const empty = createCapabilityService({ settings: { disabledSources: [] } })
  assert.deepEqual(empty.list(), { sources: [], platforms: [] })
})
