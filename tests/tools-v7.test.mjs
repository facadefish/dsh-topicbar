// v7 工具测试：profile / domains / candidates / context / explain / rescore / methods /
// accounts discover+analyze+baseline / capabilities / settings 白名单 / onboarding。
import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { createRuntime } from '../lib/index.js'
import { normalizeRawItem } from '../lib/adapters/normalizer.js'

function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'tb-tools7-')) }

function setup() {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  const tool = (name) => {
    const t = rt.tools.find((x) => x.name === name)
    assert.ok(t, `工具不存在: ${name}`)
    return t
  }
  const call = (name, args = {}) => tool(name).execute(args, {})
  const cleanup = async () => {
    await rt.dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
  return { rt, dir, tool, call, cleanup }
}

test('tools-v7 profile: get/templates/onboarding/domains 创建更新删除 baseline', async () => {
  const { call, cleanup } = setup()
  try {
    let r = await call('topicbar_profile', { action: 'get' })
    assert.equal(r.ok, true)
    assert.equal(typeof r.data.profile, 'object')
    assert.equal(r.data.onboardingDone, false)
    assert.ok(Array.isArray(r.data.domains))
    assert.equal(r.data.unreadTotal, 0)

    r = await call('topicbar_profile', { action: 'templates' })
    assert.equal(r.ok, true)
    assert.ok(Array.isArray(r.data.templates))
    assert.ok(r.data.templates.length > 0)
    assert.ok(r.data.templates.every((t) => typeof t.name === 'string' && typeof t.rule === 'string'))

    r = await call('topicbar_profile', {
      action: 'onboarding',
      positioning: 'AI 工具观察者',
      audience: '独立开发者',
      platforms: ['bilibili'],
      domains: [{ name: 'AI 前沿', rule: 'AI', backfill: false }],
      done: true,
    })
    assert.equal(r.ok, true)
    assert.equal(r.data.onboardingDone, true)
    assert.equal(r.data.profile.positioning, 'AI 工具观察者')
    assert.ok(r.data.domains.some((d) => d.name === 'AI 前沿'))

    r = await call('topicbar_profile', { action: 'domains', enabled: true })
    assert.equal(r.ok, true)
    assert.ok(Array.isArray(r.data.items))
    assert.ok(r.data.items.length >= 1)
    assert.equal(typeof r.data.total, 'number')

    r = await call('topicbar_profile', { action: 'create_domain', name: '职场', rule: '职场', backfill: false })
    assert.equal(r.ok, true)
    const domainId = r.data.id
    assert.ok(domainId)
    assert.equal(r.data.name, '职场')
    assert.equal(r.data.rule, '职场')

    r = await call('topicbar_profile', { action: 'update_domain', id: domainId, enabled: false, autoSearch: false })
    assert.equal(r.ok, true)
    assert.equal(r.data.enabled, false)

    r = await call('topicbar_profile', { action: 'backfill_domain', id: domainId, limit: 5 })
    assert.equal(r.ok, true)

    r = await call('topicbar_profile', { action: 'unread' })
    assert.equal(r.ok, true)
    assert.equal(r.data.unreadTotal, 0)

    r = await call('topicbar_profile', { action: 'delete_domain', id: domainId })
    assert.equal(r.ok, true)
    assert.equal(r.data.deleted, true)

    r = await call('topicbar_profile', { action: 'baseline' })
    assert.equal(r.ok, true)
    assert.ok(Array.isArray(r.data.accounts))
  } finally {
    await cleanup()
  }
})

test('tools-v7 hot: domains/domain_feed/domain_unread/mark 领域流与旧 list 共存', async () => {
  const { rt, call, cleanup } = setup()
  try {
    const created = await call('topicbar_profile', { action: 'create_domain', name: 'AI 热点', rule: 'AI', backfill: false })
    assert.equal(created.ok, true)
    const domainId = created.data.id

    const row = normalizeRawItem({ title: 'AI 新突破', url: 'https://www.bilibili.com/video/BV1aitest', kind: 'video' }, 'bilibili')
    rt.repos.items.upsert(row)
    const m = await rt.services.domains.matchItems([row], 'hot')
    assert.ok(m.matched >= 1, 'matchItems 应命中领域')

    let r = await call('topicbar_hot', { action: 'domains', enabled: true })
    assert.equal(r.ok, true)
    assert.ok(r.data.items.some((d) => d.id === domainId))

    r = await call('topicbar_hot', { action: 'domain_unread', domainId })
    assert.equal(r.ok, true)
    assert.equal(r.data.unreadTotal, 1)

    r = await call('topicbar_hot', { action: 'domain_feed', domainId })
    assert.equal(r.ok, true)
    assert.equal(r.data.total, 1)
    assert.equal(r.data.items.length, 1)
    const item = r.data.items[0]
    assert.equal(item.title, 'AI 新突破')
    assert.equal(item.domainId, domainId)
    assert.equal(item.domainName, 'AI 热点')
    assert.equal(item.state, 'unread')
    assert.ok(Array.isArray(item.origins))

    // action 省略 + domainId：走领域流
    r = await call('topicbar_hot', { domainId })
    assert.equal(r.ok, true)
    assert.equal(r.data.items.length, 1)

    r = await call('topicbar_hot', { action: 'mark', domainId, itemId: row.id, state: 'read', note: '看过了' })
    assert.equal(r.ok, true)
    assert.equal(r.data.state, 'read')
    assert.equal(r.data.unreadTotal, 0)
    assert.equal(r.data.domainId, domainId)

    r = await call('topicbar_hot', { action: 'domain_feed', domainId, state: 'read' })
    assert.equal(r.data.items[0].state, 'read')

    r = await call('topicbar_hot', { action: 'mark_domain_item', domainId, itemId: row.id, state: 'dismissed' })
    assert.equal(r.ok, true)
    assert.equal(r.data.state, 'dismissed')

    // 旧 list 仍返回热榜 DTO
    r = await call('topicbar_hot', { action: 'list' })
    assert.equal(r.ok, true)
    assert.ok(Array.isArray(r.data.items))
    assert.equal(typeof r.data.total, 'number')

    // 标记不存在领域给出 INVALID_INPUT / NOT_FOUND 错误包
    r = await call('topicbar_hot', { action: 'mark', domainId: 'missing', itemId: row.id, state: 'read' })
    assert.equal(r.ok, false)
    assert.ok(r.error.code)
  } finally {
    await cleanup()
  }
})

test('tools-v7 topics: candidates/context/explain/rescore/methods/method/delete 与 generate 忽略 rationale', async () => {
  const { rt, call, cleanup } = setup()
  try {
    let r = await call('topicbar_topics', { action: 'methods' })
    assert.equal(r.ok, true)
    assert.ok(Array.isArray(r.data.methods))
    assert.equal(r.data.methods.length, 3)
    const firstMethod = r.data.methods[0]

    r = await call('topicbar_topics', { action: 'method', name: firstMethod.name })
    assert.equal(r.ok, true)
    assert.equal(r.data.method.name, firstMethod.name)
    assert.ok(r.data.method.content.length > 0)

    r = await call('topicbar_topics', { action: 'method', name: 'no-such-method' })
    assert.equal(r.ok, false)

    // 素材 → generate 旧路径，rationale 入参必须被忽略（落固定模板，沿用 HEAD 行为）
    const mat = await call('topicbar_library', { action: 'create', title: 'AI 观察素材', text: 'AI 模型观察素材正文' })
    assert.equal(mat.ok, true)
    assert.ok(mat.data.id)
    r = await call('topicbar_topics', { action: 'generate', count: 1, rationale: '不应入库存档的个人理由' })
    assert.equal(r.ok, true)
    assert.equal(r.data.generated, 1)
    const topic = r.data.topics[0]
    assert.equal(topic.rationale, '由素材「AI 观察素材」生成；四维加权：0.35×相关度 + 0.25×新鲜度 + 0.25×热度 + 0.15×(100−竞争度)')
    assert.equal(topic.title, 'AI 观察素材')
    assert.ok(rt.repos.materials.list().length >= 1)

    r = await call('topicbar_topics', { action: 'explain', id: topic.id })
    assert.equal(r.ok, true)
    assert.ok('stored' in r.data)
    assert.ok('fresh' in r.data)
    assert.ok('stale' in r.data)
    assert.ok(Array.isArray(r.data.reasons))
    assert.ok('reasonsSnapshot' in r.data)
    assert.equal(r.data.stale, false)

    r = await call('topicbar_topics', { action: 'rescore', ids: [topic.id] })
    assert.equal(r.ok, true)
    assert.ok(r.data.ids.includes(topic.id))
    assert.equal(typeof r.data.rescored, 'number')
    assert.equal(r.data.rescored, 1)

    r = await call('topicbar_topics', { action: 'candidates', windowHours: 72 })
    assert.equal(r.ok, true)
    assert.ok(Array.isArray(r.data.candidates))
    assert.equal(typeof r.data.total, 'number')
    assert.equal(r.data.windowHours, 72)

    r = await call('topicbar_topics', { action: 'context', windowHours: 72 })
    assert.equal(r.ok, true)
    assert.equal(typeof r.data.profile, 'object')
    assert.ok(r.data.hot && Array.isArray(r.data.hot.items))
    assert.ok(r.data.history && Array.isArray(r.data.history.items))
    assert.ok(r.data.ownArticles && typeof r.data.ownArticles === 'object')
    assert.ok(r.data.limits && typeof r.data.limits === 'object')

    // 旧 inspiral 别名映射到 candidates
    r = await call('topicbar_topics', { action: 'inspirations', windowHours: 72 })
    assert.equal(r.ok, true)
    assert.ok(Array.isArray(r.data.candidates))

    r = await call('topicbar_topics', { action: 'delete', id: topic.id })
    assert.equal(r.ok, true)
    assert.equal(r.data.deleted, true)
    assert.equal(r.data.id, topic.id)

    r = await call('topicbar_topics', { action: 'get', id: topic.id })
    assert.equal(r.ok, false)
    assert.equal(r.error.code, 'NOT_FOUND')

    r = await call('topicbar_topics', { action: 'delete', id: 'missing' })
    assert.equal(r.ok, false)
    assert.equal(r.error.code, 'NOT_FOUND')
  } finally {
    await cleanup()
  }
})

test('tools-v7 accounts: discover/analyze/baseline', async () => {
  const { rt, call, cleanup } = setup()
  const originalSearch = rt.services.search.search
  rt.services.search.search = async () => ({
    ok: true,
    statuses: [{ platform: 'bilibili', status: 'ok', count: 1 }],
    items: [{
      platform: 'bilibili', author_id: '12345', author_name: '测试UP',
      url: 'https://space.bilibili.com/12345', title: '作品1', stats: { play: 100 },
      published_at: new Date().toISOString(),
    }],
  })
  try {
    let r = await call('topicbar_accounts', { action: 'discover', platforms: ['bilibili'], keywords: ['AI'], minWorks: 1, limit: 5 })
    assert.equal(r.ok, true)
    assert.equal(r.data.total, 1)
    assert.equal(r.data.candidates.length, 1)
    const cand = r.data.candidates[0]
    assert.equal(cand.platform, 'bilibili')
    assert.equal(cand.authorName, '测试UP')
    assert.equal(typeof cand.addable, 'boolean')
    assert.equal(cand.postCount, 1)
    assert.ok(Array.isArray(r.data.added))
    assert.deepEqual(r.data.keywords, ['AI'])
    assert.ok(Array.isArray(r.data.platformStatuses))
    assert.equal(r.data.platformStatuses[0].platform, 'bilibili')
    assert.equal(r.data.platformStatuses[0].status, 'ok')

    rt.repos.accounts.create({ id: 'acc-1', platform: 'bilibili', nativeId: '12345', handle: 'up', displayName: '测试UP', isSelf: 0 })
    rt.repos.accounts.create({ id: 'acc-me', platform: 'bilibili', nativeId: '99999', handle: 'me', displayName: '我的账号', isSelf: 1 })
    rt.repos.accountAnalyses.save('acc-1', { generatedAt: new Date().toISOString(), sampleSize: 1, summary: { sampleSize: 1 } })

    r = await call('topicbar_accounts', { action: 'analyze', id: 'acc-1' })
    assert.equal(r.ok, true)
    assert.equal(r.data.accountId, 'acc-1')
    assert.equal(r.data.cached, true)

    r = await call('topicbar_accounts', { action: 'analyze', id: 'missing-acc' })
    assert.equal(r.ok, false)
    assert.equal(r.error.code, 'NOT_FOUND')

    r = await call('topicbar_accounts', { action: 'baseline' })
    assert.equal(r.ok, true)
    assert.ok(Array.isArray(r.data.accounts))
    assert.ok(r.data.accounts.some((a) => a.accountId === 'acc-me'))
    assert.ok(!r.data.accounts.some((a) => a.accountId === 'acc-1'))
  } finally {
    rt.services.search.search = originalSearch
    await cleanup()
  }
})

test('tools-v7 settings: capabilities 动作、domainSearch 白名单整包校验', async () => {
  const { call, cleanup } = setup()
  try {
    let r = await call('topicbar_settings', { action: 'capabilities' })
    assert.equal(r.ok, true)
    assert.ok(Array.isArray(r.data.sources))
    assert.ok(Array.isArray(r.data.platforms))
    assert.ok(r.data.platforms.length > 0)

    r = await call('topicbar_settings', { action: 'set', patch: { domainSearch: { dailyBudget: 5 } } })
    assert.equal(r.ok, true)
    assert.equal(r.data.domainSearch.dailyBudget, 5)

    r = await call('topicbar_settings', { action: 'set', patch: { domainSearch: { dailyBudget: 'bad' } } })
    assert.equal(r.ok, false)
    assert.equal(r.error.code, 'INVALID_INPUT')

    r = await call('topicbar_settings', { action: 'set', patch: { domainSearch: { dailyBudget: 7, bogus: 1 } } })
    assert.equal(r.ok, false)
    assert.equal(r.error.code, 'INVALID_INPUT')

    r = await call('topicbar_settings', { action: 'set', patch: { bogusField: 1 } })
    assert.equal(r.ok, false)
    assert.equal(r.error.code, 'INVALID_INPUT')

    // 整包失败后旧值保持不变
    r = await call('topicbar_settings', { action: 'get' })
    assert.equal(r.ok, true)
    assert.equal(r.data.domainSearch.dailyBudget, 5)
  } finally {
    await cleanup()
  }
})

test('tools-v7 profile: preferences/rules/feedback 与 signals 旧别名转发一致', async () => {
  const { call, cleanup } = setup()
  try {
    let r = await call('topicbar_profile', { action: 'preferences' })
    assert.equal(r.ok, true)
    assert.equal(typeof r.data, 'object')
    const legacy = await call('topicbar_signals', { action: 'profile' })
    assert.equal(legacy.ok, true)
    assert.ok('domains' in legacy.data)

    r = await call('topicbar_profile', { action: 'set_rule', facet: 'keyword', scope: '*', stance: 'boost', value: 'AI' })
    assert.equal(r.ok, true)
    const ruleId = r.data.id ?? r.data.rule?.id
    r = await call('topicbar_profile', { action: 'rules' })
    assert.equal(r.ok, true)
    assert.ok(Array.isArray(r.data.rules ?? r.data.items ?? []))
    const legacyRules = await call('topicbar_signals', { action: 'rules' })
    assert.equal(legacyRules.ok, true)
    if (ruleId) {
      r = await call('topicbar_profile', { action: 'delete_rule', id: ruleId })
      assert.equal(r.ok, true)
    }

    r = await call('topicbar_profile', { action: 'feedback', terms: { keywords: ['AI'] }, signalAction: 'save', note: '好' })
    assert.equal(r.ok, true)
    r = await call('topicbar_profile', { action: 'feedback_list' })
    assert.equal(r.ok, true)
    r = await call('topicbar_profile', { action: 'clear_feedback' })
    assert.equal(r.ok, true)
  } finally {
    await cleanup()
  }
})
