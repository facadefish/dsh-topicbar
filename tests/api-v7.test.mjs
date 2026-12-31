import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRuntime } from '../lib/index.js'
import { normalizeRawItem } from '../lib/adapters/normalizer.js'

const OWNER = { principal: { kind: 'owner' } }

function resObj() {
  return { statusCode: 0, body: null, headers: {}, writeHead(s) { this.statusCode = s }, setHeader() {}, end(s) { this.body = s ? JSON.parse(s) : null } }
}

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'topicbar-api-v7-'))
  const rt = createRuntime({ dataDir: dir })
  async function call(method, urlPath, body, peer = OWNER) {
    const res = resObj()
    await rt.handle({ method, url: urlPath, body }, res, peer)
    return { status: res.statusCode, json: res.body }
  }
  async function ingest(platform, items) {
    const rows = items.map((it) => normalizeRawItem({ ...it, kind: 'video' }, platform))
    for (const row of rows) rt.repos.items.upsert(row)
    return rt.services.domains.matchItems(rows, 'hot')
  }
  async function cleanup() {
    await rt.dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
  return { dir, rt, call, ingest, cleanup }
}

test('api-v7 GET /profile 与 PUT/POST onboarding', async () => {
  const { call, cleanup } = setup()
  const g = await call('GET', '/topicbar/api/profile')
  assert.equal(g.status, 200)
  assert.equal(g.json.ok, true)
  assert.equal(typeof g.json.data.profile, 'object')
  assert.ok(Array.isArray(g.json.data.domains))
  assert.ok(Array.isArray(g.json.data.templates))
  assert.equal(g.json.data.unreadTotal, 0)
  assert.equal(g.json.data.onboardingDone, false)

  const put = await call('PUT', '/topicbar/api/profile', { positioning: 'AI 观察', audience: '开发者', platforms: ['bilibili'] })
  assert.equal(put.status, 200)
  assert.equal(put.json.data.profile.positioning, 'AI 观察')

  const bad = await call('PUT', '/topicbar/api/profile', { unknownField: 1 })
  assert.equal(bad.status, 400)
  assert.equal(bad.json.ok, false)
  assert.equal(bad.json.error.code, 'INVALID_INPUT')

  const onb = await call('POST', '/topicbar/api/profile/onboarding', { positioning: '新定位', audience: '新手', platforms: ['bilibili'], domains: [{ name: '职场', rule: '职场', backfill: false }], done: true })
  assert.equal(onb.status, 200)
  const after = await call('GET', '/topicbar/api/profile')
  assert.equal(after.json.data.profile.positioning, '新定位')
  assert.equal(after.json.data.onboardingDone, true)
  assert.ok(after.json.data.domains.some((d) => d.name === '职场'))
  await cleanup()
})

test('api-v7 domains 路由：templates/CRUD/feed/hits/backfill/refresh', async () => {
  const { rt, call, ingest, cleanup } = setup()
  const tpl = await call('GET', '/topicbar/api/domains/templates')
  assert.equal(tpl.status, 200)
  assert.ok(Array.isArray(tpl.json.data.templates))
  assert.ok(tpl.json.data.templates.length > 0)

  const unread0 = await call('GET', '/topicbar/api/domains/unread')
  assert.equal(unread0.json.data.unreadTotal, 0)

  const created = await call('POST', '/topicbar/api/domains', { name: 'AI 热点', rule: 'AI', platforms: ['bilibili'], backfill: false })
  assert.equal(created.status, 200)
  const id = created.json.data.id
  assert.ok(id)

  const list = await call('GET', '/topicbar/api/domains?enabled=1')
  assert.equal(list.status, 200)
  assert.ok(list.json.data.items.some((d) => d.id === id))

  const got = await call('GET', `/topicbar/api/domains/${id}`)
  assert.equal(got.status, 200)
  assert.equal(got.json.data.id, id)

  const patched = await call('PATCH', `/topicbar/api/domains/${id}`, { autoSearch: false })
  assert.equal(patched.status, 200)
  assert.equal(patched.json.data.autoSearch, false)

  await ingest('bilibili', [{ id: 'v1', title: 'AI 新模型', url: 'https://www.bilibili.com/video/v1', author: 'u', stats: { play: 10 } }])
  const feed = await call('GET', `/topicbar/api/domains/feed?domainId=${id}`)
  assert.equal(feed.status, 200)
  assert.equal(feed.json.data.items.length, 1)
  assert.equal(feed.json.data.total, 1)
  assert.equal(feed.json.data.unreadTotal, 1)
  assert.equal(feed.json.data.hasMore, false)
  const itemId = feed.json.data.items[0].itemId

  const feedById = await call('GET', `/topicbar/api/domains/${id}/feed?state=unread`)
  assert.equal(feedById.status, 200)
  assert.equal(feedById.json.data.items.length, 1)

  const hit = await call('POST', '/topicbar/api/domains/hits', { domainId: id, itemId, state: 'read' })
  assert.equal(hit.status, 200)
  assert.equal(hit.json.data.state, 'read')
  assert.equal(hit.json.data.unreadTotal, 0)
  const after = await call('GET', `/topicbar/api/domains/${id}/feed?state=read`)
  assert.equal(after.json.data.items.length, 1)
  assert.equal(after.json.data.items[0].state, 'read')
  const miss = await call('POST', '/topicbar/api/domains/hits', { domainId: id, itemId: 'nope', state: 'read' })
  assert.equal(miss.status, 404)
  assert.equal(miss.json.error.code, 'NOT_FOUND')

  const bf = await call('POST', `/topicbar/api/domains/${id}/backfill`, { limit: 5 })
  assert.equal(bf.status, 200)

  // 刷新：打桩 search 后端，让领域到期且自动搜索开启
  const patched2 = await call('PATCH', `/topicbar/api/domains/${id}`, { autoSearch: true, platforms: ['bilibili'] })
  assert.equal(patched2.status, 200)
  rt.services.search.search = async () => {
    // 真实 search 服务会先入库并回调 onItemsIngested；假实现同样先入库再返回，避免 runAutoSearch 匹配时 FK 失败
    const row = normalizeRawItem({ id: 'v2', title: 'AI 视频 2', url: 'https://www.bilibili.com/video/v2', author: 'u2', stats: { play: 20 }, kind: 'video' }, 'bilibili')
    rt.repos.items.upsert(row)
    await rt.services.domains.matchItems([row], 'search')
    return {
      ok: true,
      statuses: [{ platform: 'bilibili', status: 'ok', count: 1 }],
      items: [{ platform: 'bilibili', id: 'v2', title: 'AI 视频 2', url: 'https://www.bilibili.com/video/v2', author: 'u2', stats: { play: 20 } }],
    }
  }
  const refresh = await call('POST', `/topicbar/api/domains/${id}/refresh`, {})
  assert.equal(refresh.status, 200)
  assert.ok(Array.isArray(refresh.json.data.searched))
  assert.ok(refresh.json.data.searched.some((s) => s.domainId === id && s.status === 'ok'))
  assert.equal(refresh.json.data.used, 1)
  assert.equal(refresh.json.data.budget > 0, true)
  assert.equal(refresh.json.data.stopped, null)
  // 匹配入库的新条目可用
  const feed2 = await call('GET', `/topicbar/api/domains/${id}/feed?state=unread`)
  assert.equal(feed2.json.data.items.length, 1)
  assert.ok(feed2.json.data.items[0].origins.includes('search'))

  const del = await call('DELETE', `/topicbar/api/domains/${id}`)
  assert.equal(del.status, 200)
  const gone = await call('GET', `/topicbar/api/domains/${id}`)
  assert.equal(gone.status, 404)
  assert.equal(gone.json.error.code, 'NOT_FOUND')
  await cleanup()
})

test('api-v7 topics 路由：candidates/context/explain/rescore/delete/methods', async () => {
  const { rt, call, ingest, cleanup } = setup()
  await ingest('bilibili', [
    { id: 't1', title: 'AI 新模型破圈', url: 'https://www.bilibili.com/video/t1', author: 'u', stats: { play: 100000 } },
    { id: 't2', title: '职场效率工具', url: 'https://www.bilibili.com/video/t2', author: 'u2', stats: { play: 300 } },
  ])
  const cand = await call('GET', '/topicbar/api/topics/candidates?windowHours=24&includeUsed=1&limit=10')
  assert.equal(cand.status, 200)
  assert.ok(Array.isArray(cand.json.data.candidates))
  assert.equal(typeof cand.json.data.total, 'number')

  const ctx = await call('GET', '/topicbar/api/topics/context?windowHours=24&candidateLimit=5&historyLimit=5&ownArticleLimit=5')
  assert.equal(ctx.status, 200)
  assert.ok(ctx.json.data.hot && Array.isArray(ctx.json.data.hot.items))
  assert.ok(ctx.json.data.history && Array.isArray(ctx.json.data.history.items))
  assert.ok(ctx.json.data.ownArticles && typeof ctx.json.data.ownArticles === 'object')
  assert.ok(ctx.json.data.profile && typeof ctx.json.data.profile === 'object')
  assert.ok(ctx.json.data.limits && typeof ctx.json.data.limits === 'object')

  // 旧 generate 路径：素材→选题卡，rationale 入参被忽略（落固定模板，沿用 HEAD 行为）
  const mat = await call('POST', '/topicbar/api/library', { type: 'text', title: 'AI 观察素材', text: 'AI 模型观察素材正文' })
  assert.equal(mat.status, 200)
  const gen = await call('POST', '/topicbar/api/topics/generate', { count: 1, rationale: '旧字段应被忽略' })
  assert.equal(gen.status, 200)
  assert.equal(gen.json.data.generated, 1)
  const topic = gen.json.data.topics[0]
  const topicId = topic.id
  assert.ok(topicId)
  assert.equal(topic.rationale, '由素材「AI 观察素材」生成；四维加权：0.35×相关度 + 0.25×新鲜度 + 0.25×热度 + 0.15×(100−竞争度)')

  const exp = await call('GET', `/topicbar/api/topics/${topicId}/explain`)
  assert.equal(exp.status, 200)
  assert.ok('stored' in exp.json.data && 'fresh' in exp.json.data && 'stale' in exp.json.data)
  assert.ok(Array.isArray(exp.json.data.reasons))

  const rescore = await call('POST', '/topicbar/api/topics/rescore', {})
  assert.equal(rescore.status, 200)
  assert.equal(typeof rescore.json.data.rescored, 'number')
  assert.ok(Array.isArray(rescore.json.data.ids))

  const methods = await call('GET', '/topicbar/api/methods')
  assert.equal(methods.status, 200)
  assert.ok(Array.isArray(methods.json.data.methods))
  assert.equal(methods.json.data.methods.length, 3)
  const name = methods.json.data.methods[0].name
  const method = await call('GET', `/topicbar/api/methods/${encodeURIComponent(name)}`)
  assert.equal(method.status, 200)
  assert.equal(method.json.data.method.name, name)
  assert.equal(typeof method.json.data.method.content, 'string')

  const del = await call('DELETE', `/topicbar/api/topics/${topicId}`)
  assert.equal(del.status, 200)
  const gone = await call('GET', `/topicbar/api/topics/${topicId}`)
  assert.equal(gone.status, 404)
  await cleanup()
})

test('api-v7 accounts 路由：discover 查询/注入、analyze、baseline', async () => {
  const { rt, call, cleanup } = setup()
  const base = await call('GET', '/topicbar/api/accounts/baseline')
  assert.equal(base.status, 200)
  assert.ok(base.json.data && typeof base.json.data === 'object')

  rt.services.search.search = async () => ({
    ok: true,
    statuses: [{ platform: 'bilibili', status: 'ok', count: 1 }],
    items: [{ platform: 'bilibili', author_id: '12345', author_name: '测试UP', url: 'https://space.bilibili.com/12345', title: '作品1', stats: { play: 100 } }],
  })
  const disc = await call('GET', '/topicbar/api/accounts/discover?platforms=bilibili&keywords=AI&limit=5&add=0')
  assert.equal(disc.status, 200)
  assert.ok(Array.isArray(disc.json.data.candidates))
  assert.equal(disc.json.data.total, disc.json.data.candidates.length)
  assert.ok(Array.isArray(disc.json.data.platformStatuses))
  assert.ok(disc.json.data.platformStatuses.find((s) => s.platform === 'bilibili'))
  assert.deepEqual(disc.json.data.keywords, ['AI'])
  for (const c of disc.json.data.candidates) {
    assert.equal(typeof c.addable, 'boolean')
    if (!c.addable) assert.equal(typeof c.addReason, 'string')
  }

  const discPost = await call('POST', '/topicbar/api/accounts/discover', { platforms: ['bilibili'], keywords: ['AI'], limit: 5, add: false })
  assert.equal(discPost.status, 200)
  assert.ok(Array.isArray(discPost.json.data.added))

  rt.repos.accounts.create({ id: 'acc-1', platform: 'bilibili', nativeId: '12345', handle: 'up', displayName: '测试UP', isSelf: 0 })
  const accId = 'acc-1'
  rt.repos.accountAnalyses.save(accId, { generatedAt: new Date().toISOString(), sampleSize: 1, summary: { sampleSize: 1 } })
  const analyze = await call('POST', `/topicbar/api/accounts/${accId}/analyze`, {})
  assert.equal(analyze.status, 200)
  assert.equal(analyze.json.data.accountId, accId)
  assert.equal(analyze.json.data.cached, true)
  await cleanup()
})

test('api-v7 兼容与旧路由：signals/suggestions 旧 DTO、subscriptions、library/dedupe、capabilities', async () => {
  const { rt, call, ingest, cleanup } = setup()
  const sub = await call('POST', '/topicbar/api/subscriptions', { rule: 'AI', backfill: false })
  assert.equal(sub.status, 200)
  const subId = sub.json.data.id
  await ingest('bilibili', [{ id: 'v9', title: 'AI 话题', url: 'https://www.bilibili.com/video/v9', author: 'u', stats: { play: 50 } }])
  const sug = await call('GET', '/topicbar/api/signals/suggestions')
  assert.equal(sug.status, 200)
  assert.ok(Array.isArray(sug.json.data.items))
  assert.equal(typeof sug.json.data.total, 'number')
  assert.ok('profileSummary' in sug.json.data)
  assert.ok(!('candidates' in sug.json.data))
  const cl = await call('GET', '/topicbar/api/signals/clusters')
  assert.equal(cl.status, 200)
  assert.ok(Array.isArray(cl.json.data.items))
  const rq = await call('GET', '/topicbar/api/signals/quality')
  assert.equal(rq.status, 200)

  const inbox = await call('GET', `/topicbar/api/subscriptions/inbox?subscriptionId=${subId}`)
  assert.equal(inbox.status, 200)
  assert.equal(inbox.json.data.items.length, 1)
  const mark = await call('POST', '/topicbar/api/subscriptions/hits', { subscriptionId: subId, itemId: inbox.json.data.items[0].itemId, state: 'read' })
  assert.equal(mark.status, 200)
  assert.equal(mark.json.data.state, 'read')
  const unread = await call('GET', `/topicbar/api/subscriptions/unread?subscriptionId=${subId}`)
  assert.equal(unread.json.data.unreadTotal, 0)

  const cap = await call('GET', '/topicbar/api/capabilities')
  assert.equal(cap.status, 200)
  assert.ok(Array.isArray(cap.json.data.sources))
  assert.ok(Array.isArray(cap.json.data.platforms))

  const lib = await call('POST', '/topicbar/api/library', { type: 'text', title: 'AI 笔记', text: 'AI 正文' })
  assert.equal(lib.status, 200)
  const libId = lib.json.data.id
  const byOrigin = await call('GET', '/topicbar/api/library?origin=general')
  assert.equal(byOrigin.status, 200)
  assert.ok(byOrigin.json.data.items.some((it) => it.id === libId))
  const bulk = await call('POST', '/topicbar/api/library/bulk', { action: 'set_origin', ids: [libId], origin: 'own_article' })
  assert.equal(bulk.status, 200)
  const after = await call('GET', '/topicbar/api/library?origin=own_article')
  assert.ok(after.json.data.items.some((it) => it.id === libId && it.origin === 'own_article'))

  const patched = await call('PATCH', `/topicbar/api/library/${libId}`, { origin: 'own_article', platform: 'bilibili', publishedAt: '2026-01-01T00:00:00.000Z' })
  assert.equal(patched.status, 200)
  const own = await call('GET', '/topicbar/api/library?origin=own_article')
  const hit = own.json.data.items.find((it) => it.id === libId)
  assert.ok(hit)
  assert.equal(hit.platform, 'bilibili')
  assert.equal(hit.published_at, '2026-01-01T00:00:00.000Z')
  await cleanup()
})
