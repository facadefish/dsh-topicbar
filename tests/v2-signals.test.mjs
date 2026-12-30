import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { createRuntime } from '../lib/index.js'
import { tableCount } from '../lib/infra/sqlite/db.js'
import { parseSubscriptionRule, matchSubscription, clusterEvents, computeMomentum } from '../lib/domain/signals.js'
import { buildCreatorProfile, evaluateCandidate } from '../lib/domain/preferences.js'
import { contentHash } from '../lib/domain/ids.js'

const OWNER = { principal: { kind: 'owner' } }
const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'tb-v2-'))
const cleanup = (d) => fs.rmSync(d, { recursive: true, force: true })
const resObj = () => ({
  statusCode: 0,
  headers: {},
  body: null,
  writeHead(s, h) { this.statusCode = s; if (h) Object.assign(this.headers, h) },
  end(s) { try { this.body = JSON.parse(s) } catch { this.body = s } },
})

test('v2 signals: parseSubscriptionRule & matchSubscription handle TrendRadar syntax safely', () => {
  const parsed = parseSubscriptionRule('AI +agent "claude code" !广告 -教程')
  assert.deepEqual(parsed.must, ['agent'])
  assert.deepEqual(parsed.any, ['ai', 'claude code'])
  assert.deepEqual(parsed.exclude, ['广告', '教程'])

  // Word boundary: 'ai' must NOT match 'paid' or 'email'
  assert.equal(matchSubscription({ id: '1', platform: 'zhihu', title: 'paid agent email' }, { rule: parsed, enabled: true }), null)
  // Valid match
  const hit = matchSubscription({ id: '2', platform: 'zhihu', title: 'AI agent 实战指南' }, { rule: parsed, enabled: true })
  assert.ok(hit && hit.matchedTerms.includes('agent'))
  // Exclude suppresses match
  assert.equal(matchSubscription({ id: '3', platform: 'zhihu', title: 'AI agent 广告推广' }, { rule: parsed, enabled: true }), null)
  // Platform filter
  assert.equal(matchSubscription({ id: '4', platform: 'weibo', title: 'AI agent 实战' }, { rule: parsed, platforms: ['zhihu'], enabled: true }), null)
  // Reject invalid rules
  assert.throws(() => parseSubscriptionRule('!广告'), (e) => e.code === 'INVALID_INPUT')
  assert.throws(() => parseSubscriptionRule('"unclosed'), (e) => e.code === 'INVALID_INPUT')
  assert.throws(() => parseSubscriptionRule('""'), (e) => e.code === 'INVALID_INPUT')
  assert.throws(() => parseSubscriptionRule('+foo -foo'), (e) => e.code === 'INVALID_INPUT')
})

test('v2 signals: clusterEvents groups cross-platform stories and resists chain bridging', () => {
  const now = '2026-12-30T00:00:00.000Z'
  const items = [
    { id: 'zhihu:1', platform: 'zhihu', title: 'OpenAI 发布全新推理模型 o4 性能翻倍', published_at: now, rank: 2 },
    { id: 'weibo:1', platform: 'weibo', title: 'OpenAI 正式发布推理模型 o4 性能提升翻倍', published_at: now, rank: 5 },
    { id: 'bili:1', platform: 'bilibili', title: 'OpenAI 推理模型 o4 性能实测', published_at: now, rank: 8 },
    // Same platform duplicate should not inflate platformCount
    { id: 'zhihu:2', platform: 'zhihu', title: 'OpenAI 推理模型 o4 性能翻倍详解', published_at: now, rank: 9 },
    // Bridge test: outside 72h window must NOT merge
    { id: 'x:old', platform: 'x', title: 'OpenAI 发布全新推理模型 o4 性能翻倍', published_at: '2026-12-20T00:00:00.000Z', rank: 1 },
    // Unrelated item
    { id: 'v2ex:1', platform: 'v2ex', title: '周末做了一款本地番茄钟应用', published_at: now, rank: 3 },
  ]
  const clusters = clusterEvents(items, { threshold: 0.4, maxWindowHours: 72 })
  const main = clusters.find((c) => c.items.some((i) => i.id === 'zhihu:1'))
  assert.ok(main)
  assert.equal(main.platformCount, 3)
  assert.ok(main.platforms.includes('zhihu') && main.platforms.includes('weibo') && main.platforms.includes('bilibili'))
  assert.ok(!main.items.some((i) => i.id === 'x:old'))
  assert.equal(main.bestRank, 2)
})

test('v2 signals: computeMomentum keeps per-source semantics and rejects unsourced legacy rows', () => {
  // Legacy snapshots without sourceId -> unknown
  assert.equal(computeMomentum([{ captured_at: '2026-12-29T00:00:00Z', views: 100 }, { captured_at: '2026-12-29T01:00:00Z', views: 200 }]).trend, 'unknown')
  // Single point -> new
  assert.equal(computeMomentum([{ captured_at: '2026-12-29T00:00:00Z', views: 100, extra_json: JSON.stringify({ sourceId: 's1', rank: 10 }) }]).trend, 'new')
  // Two points rising count
  const rising = computeMomentum([
    { captured_at: '2026-12-29T00:00:00Z', views: 100, extra_json: JSON.stringify({ sourceId: 's1', rank: 10 }) },
    { captured_at: '2026-12-29T02:00:00Z', views: 500, extra_json: JSON.stringify({ sourceId: 's1', rank: 4 }) },
  ])
  assert.equal(rising.trend, 'rising')
  assert.equal(rising.delta, 400)
  assert.equal(rising.velocityPerHour, 200)
  // Explicit rank trajectory: rank 10 -> 3 is +7 rising
  const rk = computeMomentum([
    { captured_at: '2026-12-29T00:00:00Z', extra_json: JSON.stringify({ sourceId: 's1', rank: 10 }) },
    { captured_at: '2026-12-29T01:00:00Z', extra_json: JSON.stringify({ sourceId: 's1', rank: 3 }) },
  ], { metric: 'rank' })
  assert.equal(rk.trend, 'rising')
  assert.equal(rk.delta, 7)
  // Counter reset guard
  const reset = computeMomentum([
    { captured_at: '2026-12-29T00:00:00Z', views: 1000, extra_json: JSON.stringify({ sourceId: 's1' }) },
    { captured_at: '2026-12-29T01:00:00Z', views: 100, extra_json: JSON.stringify({ sourceId: 's1' }) },
  ])
  assert.equal(reset.trend, 'unknown')
  // Three points -> acceleration
  const accel = computeMomentum([
    { captured_at: '2026-12-29T00:00:00Z', views: 100, extra_json: JSON.stringify({ sourceId: 's1' }) },
    { captured_at: '2026-12-29T01:00:00Z', views: 200, extra_json: JSON.stringify({ sourceId: 's1' }) },
    { captured_at: '2026-12-29T02:00:00Z', views: 600, extra_json: JSON.stringify({ sourceId: 's1' }) },
  ])
  assert.equal(accel.acceleration, 'accelerating')
})

test('v2 preferences: hide ALWAYS overrides boost; scope precedence; neutral default', () => {
  const profile = buildCreatorProfile({
    rules: [
      { id: 'r1', facet: 'keyword', value: 'agent', scope: '*', stance: 'boost' },
      { id: 'r2', facet: 'keyword', value: '培训班', scope: '*', stance: 'hide' },
      { id: 'r3', facet: 'platform', value: 'zhihu', scope: '*', stance: 'boost' },
      { id: 'r4', facet: 'keyword', value: 'claude', scope: 'zhihu', stance: 'demote' },
      { id: 'r5', facet: 'keyword', value: 'claude', scope: '*', stance: 'boost' },
    ],
  })
  // hide beats all boosts
  const hidden = evaluateCandidate({ platform: 'zhihu', title: 'AI agent 培训班广告' }, profile)
  assert.equal(hidden.visibility, 'hidden')
  // Specific scope demote overrides global boost for claude on zhihu
  const scoped = evaluateCandidate({ platform: 'zhihu', title: 'claude 使用记录' }, profile)
  assert.ok(scoped.matchedRules.some((r) => r.scope === 'zhihu' && r.stance === 'demote'))
  // Neutral item when no rule matches
  const neutral = evaluateCandidate({ platform: 'v2ex', title: '今天做了红烧肉' }, profile)
  assert.equal(neutral.visibility, 'neutral')
})

test('v2 schema/services/API/tool: subscriptions inbox, cleanupCache guard, explicit ledger, and 405 static-first', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  try {
    // 17 original + 4 new tables = 21 ordinary tables
    assert.equal(tableCount(rt.db), 21)

    // Seed two items (old fetched_at to test cleanupCache guard)
    const oldTs = '2025-01-01T00:00:00.000Z'
    rt.repos.items.upsert({
      id: 'zhihu:sub-1', platform: 'zhihu', kind: 'article',
      url: 'https://example.com/s1', canonical_url: 'https://example.com/s1',
      title: 'DeepSeek Agent 工作流实战', fetched_at: oldTs,
      content_hash: contentHash({ title: 'DeepSeek Agent 工作流实战', bodyMd: '', authorName: '' }),
    })
    rt.repos.items.upsert({
      id: 'zhihu:sub-2', platform: 'zhihu', kind: 'article',
      url: 'https://example.com/s2', canonical_url: 'https://example.com/s2',
      title: '无关天气预报', fetched_at: oldTs,
      content_hash: contentHash({ title: '无关天气预报', bodyMd: '', authorName: '' }),
    })

    // Create subscription with automatic backfill
    const sub = rt.services.subscriptions.create({ name: 'Agent 监控', rule: 'agent +deepseek !广告' })
    assert.equal(sub.backfill.matched, 1)
    assert.equal(sub.unreadCount, 1)

    // Mark hit saved -> creates material, records single save signal, cannot be overwritten by read
    const saved = rt.services.subscriptions.markHit({ subscriptionId: sub.id, itemId: 'zhihu:sub-1', state: 'saved' })
    assert.ok(saved.materialId)
    assert.equal(rt.services.subscriptions.unreadCount().unreadTotal, 0)
    const afterRead = rt.services.subscriptions.markHit({ subscriptionId: sub.id, itemId: 'zhihu:sub-1', state: 'read' })
    assert.equal(afterRead.state, 'saved')
    assert.equal(afterRead.unchanged, true)

    // Re-matching same item is idempotent and does NOT reset saved -> unread
    const rematch = rt.services.subscriptions.matchItems([rt.repos.items.getById('zhihu:sub-1')])
    assert.equal(rematch.matched, 0)
    assert.equal(rt.repos.subscriptions.getHit(sub.id, 'zhihu:sub-1').state, 'saved')

    // cleanupCache deletes unrelated old item, protects subscription_hits item
    const cleaned = rt.services.data.cleanup({ scope: 'cache', confirm: true, before: '2026-01-01T00:00:00.000Z' })
    assert.equal(cleaned.deleted, 1)
    assert.ok(rt.repos.items.getById('zhihu:sub-1'))
    assert.equal(rt.repos.items.getById('zhihu:sub-2'), null)

    // generate() must NOT pollute creator_signals ledger
    const beforeSigCount = rt.services.signals.listSignals().items.length
    rt.services.topics.generate({ count: 1 })
    assert.equal(rt.services.signals.listSignals().items.length, beforeSigCount)

    // clearSignals removes all implicit preferences without resurrection
    assert.ok(beforeSigCount >= 1)
    rt.services.signals.clearSignals()
    assert.equal(rt.services.signals.profile().signalCount, 0)

    // assertEmptyCurrent must reject non-empty new tables
    assert.throws(() => rt.services.data.importArchive(Buffer.from('not-zip')), (e) => e.code === 'CONFLICT' || e.code === 'PARSE_ERROR')

    // Static-first router: 405 must return exact static route Allow header (no dynamic :id leak)
    const r405Inbox = resObj()
    await rt.handle({ method: 'PATCH', url: '/topicbar/api/subscriptions/inbox', body: {} }, r405Inbox, OWNER)
    assert.equal(r405Inbox.statusCode, 405)
    assert.equal(r405Inbox.headers.allow, 'GET')

    const r405Hits = resObj()
    await rt.handle({ method: 'GET', url: '/topicbar/api/subscriptions/hits' }, r405Hits, OWNER)
    assert.equal(r405Hits.statusCode, 405)
    assert.equal(r405Hits.headers.allow, 'POST')

    const r405Unread = resObj()
    await rt.handle({ method: 'DELETE', url: '/topicbar/api/subscriptions/unread' }, r405Unread, OWNER)
    assert.equal(r405Unread.statusCode, 405)
    assert.equal(r405Unread.headers.allow, 'GET')

    // Guest 403
    const r403 = resObj()
    await rt.handle({ method: 'GET', url: '/topicbar/api/signals/quality' }, r403, { principal: { kind: 'guest' } })
    assert.equal(r403.statusCode, 403)

    // 8th Agent tool round-trip
    const sigTool = rt.tools.find((t) => t.name === 'topicbar_signals')
    assert.ok(sigTool)
    const q = await sigTool.execute({ action: 'quality' }, {})
    assert.equal(q.ok, true)
    assert.ok(q.data.sources.total >= 57)
  } finally {
    await rt.dispose()
    cleanup(dir)
  }
})

test('v2 signals regressions: validation, hide precedence, single-emit save, clustering, rank momentum, and rule bounds', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  try {
    const nowIso = new Date().toISOString()
    const tMinus2h = new Date(Date.now() - 2 * 3600 * 1000).toISOString()
    const tMinus1h = new Date(Date.now() - 1 * 3600 * 1000).toISOString()
    const oldFirstSeen = '2025-02-01T00:00:00.000Z'

    // Blocker 1: invalid feedback payload rejected with 400; corrupted DB row does not break read endpoints
    const badFb = resObj()
    await rt.handle({
      method: 'POST', url: '/topicbar/api/signals/feedback',
      body: { action: 'save', terms: { keywords: 42 } },
    }, badFb, OWNER)
    assert.equal(badFb.statusCode, 400)
    // Inject malformed row directly to prove defensive reader
    rt.db.prepare(`INSERT INTO creator_signals (action, terms_json, created_at) VALUES (?, ?, ?)`).run('save', JSON.stringify({ keywords: 42, tags: 'oops' }), nowIso)
    for (const ep of ['/topicbar/api/signals/profile', '/topicbar/api/signals/clusters', '/topicbar/api/signals/rising', '/topicbar/api/signals/suggestions']) {
      const r = resObj()
      await rt.handle({ method: 'GET', url: ep }, r, OWNER)
      assert.equal(r.statusCode, 200, `${ep} should stay 200`)
    }
    rt.services.signals.clearSignals()

    // Blocker 2: global hide ALWAYS overrides platform-scoped boost; body-only hide excluded before clustering; author boost preserved in suggestions
    rt.services.signals.upsertRule({ facet: 'keyword', value: 'AI', scope: '*', stance: 'hide' })
    rt.services.signals.upsertRule({ facet: 'keyword', value: 'AI', scope: 'web', stance: 'boost' })
    const hideCheck = evaluateCandidate({ platform: 'web', title: 'AI news' }, {
      rules: rt.services.signals.listRules().items,
      implicit: { keywords: new Map(), tags: new Map(), platforms: new Map(), authors: new Map() },
    })
    assert.equal(hideCheck.visibility, 'hidden')

    rt.services.signals.upsertRule({ facet: 'keyword', value: 'SECRETBANNED', scope: '*', stance: 'hide' })
    rt.services.signals.upsertRule({ facet: 'author', value: 'Lynn', scope: '*', stance: 'boost' })

    const hotSrcA = rt.repos.sources.listAll().find((s) => s.kind === 'hot')
    const hotSrcB = rt.repos.sources.listAll().find((s) => s.kind === 'hot' && s.platform !== hotSrcA.platform)
    assert.ok(hotSrcA && hotSrcB)

    // Body-only banned item must NOT appear in clusters or suggestions
    rt.repos.items.upsert({
      id: `${hotSrcA.platform}:banned-body`, platform: hotSrcA.platform, kind: 'article',
      url: 'https://example.com/banned', canonical_url: 'https://example.com/banned',
      title: '看起来完全正常的科技新闻', body_md: '正文里包含 SECRETBANNED 关键词',
      published_at: tMinus1h, fetched_at: nowIso,
      content_hash: contentHash({ title: '看起来完全正常的科技新闻', bodyMd: '正文里包含 SECRETBANNED 关键词', authorName: '' }),
    })
    rt.repos.items.linkSource({ itemId: `${hotSrcA.platform}:banned-body`, sourceId: hotSrcA.id, rank: 1, now: tMinus1h })

    // Author Lynn item + exact same title/body across TWO platforms (Blocker 4: must NOT collapse dedupe_group!)
    const sharedTitle = '全新开源语音模型实测对比'
    const sharedBody = '完整评测语音识别准确率与延迟'
    const sharedHash = contentHash({ title: sharedTitle, bodyMd: sharedBody, authorName: 'Lynn' })
    const itemA = `${hotSrcA.platform}:dup-sig-a`
    const itemB = `${hotSrcB.platform}:dup-sig-b`
    rt.repos.items.upsert({
      id: itemA, platform: hotSrcA.platform, kind: 'article',
      url: 'https://example.com/shared-a', canonical_url: 'https://example.com/shared-a',
      title: sharedTitle, body_md: sharedBody, author_name: 'Lynn',
      published_at: tMinus2h, fetched_at: nowIso, content_hash: sharedHash,
    })
    rt.repos.items.upsert({
      id: itemB, platform: hotSrcB.platform, kind: 'article',
      url: 'https://example.com/shared-b', canonical_url: 'https://example.com/shared-b',
      title: sharedTitle, body_md: sharedBody, author_name: 'Lynn',
      published_at: tMinus1h, fetched_at: nowIso, content_hash: sharedHash,
    })
    rt.repos.items.linkSource({ itemId: itemA, sourceId: hotSrcA.id, rank: 2, now: tMinus2h })
    rt.repos.items.linkSource({ itemId: itemB, sourceId: hotSrcB.id, rank: 1, now: tMinus1h })

    const cl = rt.services.signals.clusters({ windowHours: 72, minPlatforms: 2 })
    assert.ok(cl.total >= 1, 'same title+body across 2 platforms must form a 2-platform cluster')
    assert.ok(!cl.items.some((c) => c.items.some((i) => i.id.endsWith(':banned-body'))))

    const sug = rt.services.signals.suggestions({ windowHours: 72 })
    assert.ok(!sug.items.some((s) => s.itemId.endsWith(':banned-body')))
    const lynnSug = sug.items.find((s) => s.title === sharedTitle)
    assert.ok(lynnSug, 'Lynn cluster must appear in suggestions')
    assert.ok(lynnSug.reasons.some((r) => r.includes('author') || r.includes('lynn')), 'author boost reason must survive into suggestions')

    // Blocker 4B: 1-point views must NOT mask 20->1 rank jump in rising().byRank
    rt.repos.metrics.add(itemA, { capturedAt: tMinus2h, views: null, extra: { sourceId: hotSrcA.id, rank: 20 } })
    rt.repos.metrics.add(itemA, { capturedAt: tMinus1h, views: 100, extra: { sourceId: hotSrcA.id, rank: 1 } })
    const rising = rt.services.signals.rising({ windowHours: 72 })
    const rankHit = rising.byRank.find((r) => r.itemId === itemA)
    assert.ok(rankHit, 'item with 1-point views + 20->1 rank jump must appear in byRank')
    assert.equal(rankHit.momentum.delta, 19)

    // Blocker 4C: qualityReport uses first_seen_at so refreshed old item is NOT counted as 24h new
    const oldId = `${hotSrcA.platform}:old-refreshed`
    rt.repos.items.upsert({
      id: oldId, platform: hotSrcA.platform, kind: 'article',
      url: 'https://example.com/old', canonical_url: 'https://example.com/old',
      title: '很久以前的老条目', fetched_at: nowIso,
      content_hash: contentHash({ title: '很久以前的老条目', bodyMd: '', authorName: '' }),
    })
    rt.db.prepare(`INSERT INTO content_item_sources (item_id, source_id, first_seen_at, last_seen_at, rank) VALUES (?, ?, ?, ?, ?)`).run(oldId, hotSrcA.id, oldFirstSeen, nowIso, 30)
    const qr = rt.services.signals.qualityReport()
    assert.equal(qr.content.fetchedBasis, 'first_seen_at')
    assert.equal(qr.content.fetchedLast24h, 3, 'should count only 3 newly discovered items, not old refreshed item')

    // Blocker 3: duplicate markHit('saved') single-emit on primaryId + replay after clearSignals does NOT resurrect
    const subDup = rt.services.subscriptions.create({ rule: '语音模型', backfill: false })
    rt.services.subscriptions.matchItems([rt.repos.items.getById(itemB)], { subscriptionId: subDup.id })
    const favHit = rt.services.subscriptions.markHit({ subscriptionId: subDup.id, itemId: itemB, state: 'saved' })
    assert.ok(favHit.materialId)
    const sigsAfterSave = rt.services.signals.listSignals().items
    assert.equal(sigsAfterSave.length, 1, 'saving duplicate hit must emit exactly 1 signal')
    assert.equal(sigsAfterSave[0].itemId, itemA, 'signal must use primary item id')
    // Clear signals and replay markHit('saved') -> must stay 0
    rt.services.signals.clearSignals()
    const replay = rt.services.subscriptions.markHit({ subscriptionId: subDup.id, itemId: itemB, state: 'saved' })
    assert.equal(replay.unchanged, true)
    assert.equal(rt.services.signals.listSignals().items.length, 0, 'replaying saved hit must not resurrect cleared signal')

    // Cached read(itemId, save: true) must emit 1 save signal
    const cachedId = `${hotSrcA.platform}:cached-read`
    rt.repos.items.upsert({
      id: cachedId, platform: hotSrcA.platform, kind: 'article',
      url: 'https://example.com/cached', canonical_url: 'https://example.com/cached',
      title: '缓存正文文章', body_md: '这是已经缓存的正文内容', fetched_at: nowIso,
      content_hash: contentHash({ title: '缓存正文文章', bodyMd: '这是已经缓存的正文内容', authorName: '' }),
    })
    const rd = await rt.services.read.read({ itemId: cachedId, save: true })
    assert.equal(rd.saved, true)
    assert.equal(rt.services.signals.listSignals().items.length, 1)

    // Blocker 5: invalid platform array rejected; any+exclude conflict rejected; live body match equals backfill
    assert.throws(() => rt.services.subscriptions.create({ rule: '模型', platforms: ['nonsenseXYZ'] }), (e) => e.code === 'INVALID_INPUT')
    assert.throws(() => parseSubscriptionRule('AI !ai'), (e) => e.code === 'INVALID_INPUT')
    const bodyOnlySub = rt.services.subscriptions.create({ rule: '独特正文暗号词', backfill: false })
    const liveBodyItem = `${hotSrcA.platform}:body-live`
    rt.repos.items.upsert({
      id: liveBodyItem, platform: hotSrcA.platform, kind: 'article',
      url: 'https://example.com/body-live', canonical_url: 'https://example.com/body-live',
      title: '标题没有暗号', body_md: '这里包含 独特正文暗号词 用于校验实时与回填一致', fetched_at: nowIso,
      content_hash: contentHash({ title: '标题没有暗号', bodyMd: '这里包含 独特正文暗号词 用于校验实时与回填一致', authorName: '' }),
    })
    const liveRes = rt.services.subscriptions.matchItems(rt.repos.items.getByIds([liveBodyItem]), { subscriptionId: bodyOnlySub.id })
    assert.equal(liveRes.matched, 1)
  } finally {
    await rt.dispose()
    cleanup(dir)
  }
})

test('v2 signals regressions: long phrase, author, tag compatibility and 404 on missing FK', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  try {
    const nowIso = new Date().toISOString()
    const longPhrase75 = 'How artificial intelligence is changing the future of science and education'
    const kw64 = 'a'.repeat(64)
    const kw65 = 'b'.repeat(65)
    const longAuthor121 = 'L'.repeat(121)
    const longTag80 = 't'.repeat(80)

    // 1. 75-char quoted phrase hit: saved & dismissed must both succeed with 1 signal, keeping original matched_terms_json
    const idSave75 = 'web:long-phrase-save'
    const idDismiss75 = 'web:long-phrase-dismiss'
    for (const id of [idSave75, idDismiss75]) {
      rt.repos.items.upsert({
        id, platform: 'web', kind: 'article',
        url: `https://example.com/${id}`, canonical_url: `https://example.com/${id}`,
        title: longPhrase75, author_name: longAuthor121, tags_json: JSON.stringify([longTag80]),
        fetched_at: nowIso, content_hash: contentHash({ title: longPhrase75 + id, bodyMd: '', authorName: longAuthor121 }),
      })
    }
    const sub75 = rt.services.subscriptions.create({ rule: `"${longPhrase75}"`, backfill: true })
    assert.equal(sub75.backfill.matched, 2)
    assert.deepEqual(JSON.parse(rt.repos.subscriptions.getHit(sub75.id, idDismiss75).matched_terms_json), [longPhrase75.toLowerCase()])

    const rDismiss75 = resObj()
    await rt.handle({
      method: 'POST', url: '/topicbar/api/subscriptions/hits',
      body: { subscriptionId: sub75.id, itemId: idDismiss75, state: 'dismissed' },
    }, rDismiss75, OWNER)
    assert.equal(rDismiss75.statusCode, 200)

    const rSave75 = resObj()
    await rt.handle({
      method: 'POST', url: '/topicbar/api/subscriptions/hits',
      body: { subscriptionId: sub75.id, itemId: idSave75, state: 'saved' },
    }, rSave75, OWNER)
    assert.equal(rSave75.statusCode, 200)
    assert.ok(rSave75.body.data.materialId)

    const sigs75 = rt.services.signals.listSignals().items
    assert.equal(sigs75.length, 2)
    for (const s of sigs75) {
      assert.ok(s.terms.authorName.length <= 120)
      assert.ok(s.terms.tags.every((t) => t.length <= 64))
      assert.ok(Array.isArray(s.terms.keywords) && s.terms.keywords.length > 0 && s.terms.keywords.every((k) => k.length <= 64))
    }

    // Clear and replay saved/dismissed -> must stay 0
    rt.services.signals.clearSignals()
    assert.equal(rt.services.subscriptions.markHit({ subscriptionId: sub75.id, itemId: idSave75, state: 'saved' }).unchanged, true)
    assert.equal(rt.services.subscriptions.markHit({ subscriptionId: sub75.id, itemId: idDismiss75, state: 'dismissed' }).unchanged, true)
    assert.equal(rt.services.signals.listSignals().items.length, 0)

    // 2. Boundary: 64-char term kept; 65-char term omitted so title tokens fill in; 121-char author truncated
    const id64 = 'web:kw-64'
    const id65 = 'web:kw-65'
    rt.repos.items.upsert({
      id: id64, platform: 'web', kind: 'article',
      url: 'https://example.com/64', canonical_url: 'https://example.com/64',
      title: `Boundary ${kw64}`, author_name: longAuthor121, fetched_at: nowIso,
      content_hash: contentHash({ title: `Boundary ${kw64}`, bodyMd: '', authorName: longAuthor121 }),
    })
    rt.repos.items.upsert({
      id: id65, platform: 'web', kind: 'article',
      url: 'https://example.com/65', canonical_url: 'https://example.com/65',
      title: `Fallback ${kw65}`, author_name: longAuthor121, fetched_at: nowIso,
      content_hash: contentHash({ title: `Fallback ${kw65}`, bodyMd: '', authorName: longAuthor121 }),
    })
    const sub64 = rt.services.subscriptions.create({ rule: kw64, backfill: true })
    const sub65 = rt.services.subscriptions.create({ rule: kw65, backfill: true })
    rt.services.subscriptions.markHit({ subscriptionId: sub64.id, itemId: id64, state: 'dismissed' })
    rt.services.subscriptions.markHit({ subscriptionId: sub65.id, itemId: id65, state: 'saved' })
    const sigsBoundary = rt.services.signals.listSignals().items
    assert.equal(sigsBoundary.length, 2)
    const s64 = sigsBoundary.find((s) => s.itemId === id64)
    const s65 = sigsBoundary.find((s) => s.itemId === id65)
    assert.deepEqual(s64.terms.keywords, [kw64])
    assert.ok(s65.terms.keywords.every((k) => k.length <= 64))
    assert.equal(s64.terms.authorName.length, 120)

    // 3. Nonexistent itemId on external POST /signals/feedback returns 404 NOT_FOUND (not 500 FK error)
    const r404 = resObj()
    await rt.handle({
      method: 'POST', url: '/topicbar/api/signals/feedback',
      body: { action: 'save', itemId: 'web:does-not-exist' },
    }, r404, OWNER)
    assert.equal(r404.statusCode, 404)
  } finally {
    await rt.dispose()
    cleanup(dir)
  }
})

test('v2 audit events: tool mutations emit privacy-safe events and skip no-ops', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  try {
    const sigTool = rt.tools.find((t) => t.name === 'topicbar_signals')
    assert.ok(sigTool)
    const secretWord = 'TOPSECRETWORD99'
    const secretNote = 'TOPSECRETNOTE99'

    // subscribe -> 1 subscription.create event, no raw rule in payload
    const subRes = await sigTool.execute({ action: 'subscribe', rule: secretWord, backfill: false }, {})
    assert.equal(subRes.ok, true)
    const subId = subRes.data.id
    // no-op update -> 0 extra events
    const countBeforeNoop = rt.db.prepare('SELECT COUNT(*) AS n FROM events').get().n
    rt.services.subscriptions.update(subId, { rule: secretWord })
    assert.equal(rt.db.prepare('SELECT COUNT(*) AS n FROM events').get().n, countBeforeNoop)

    // set_rule -> 1 preference_rule.create event; identical upsert -> 0 extra events
    const ruleRes = await sigTool.execute({ action: 'set_rule', facet: 'keyword', value: secretWord, stance: 'hide', note: secretNote }, {})
    assert.equal(ruleRes.ok, true)
    const countAfterRule = rt.db.prepare('SELECT COUNT(*) AS n FROM events').get().n
    await sigTool.execute({ action: 'set_rule', facet: 'keyword', value: secretWord, stance: 'hide', note: secretNote }, {})
    assert.equal(rt.db.prepare('SELECT COUNT(*) AS n FROM events').get().n, countAfterRule)

    // feedback -> creator_signal.record; clear_feedback -> creator_signal.clear; second clear -> 0 extra events
    const fbRes = await sigTool.execute({ action: 'feedback', signalAction: 'save', terms: { keywords: [secretWord] }, note: secretNote }, {})
    assert.equal(fbRes.ok, true)
    const clr1 = await sigTool.execute({ action: 'clear_feedback' }, {})
    assert.equal(clr1.ok, true)
    const countAfterClear = rt.db.prepare('SELECT COUNT(*) AS n FROM events').get().n
    const clr2 = await sigTool.execute({ action: 'clear_feedback' }, {})
    assert.equal(clr2.ok, true)
    assert.equal(rt.db.prepare('SELECT COUNT(*) AS n FROM events').get().n, countAfterClear)

    // Verify all expected event types exist and zero sensitive raw strings leaked into any column of events
    const rows = rt.db.prepare('SELECT id, type, entity_type, entity_id, payload_json FROM events ORDER BY id').all()
    const types = rows.map((r) => r.type)
    assert.ok(types.includes('subscription.create'))
    assert.ok(types.includes('preference_rule.create'))
    assert.ok(types.includes('creator_signal.record'))
    assert.ok(types.includes('creator_signal.clear'))
    for (const r of rows) {
      const full = JSON.stringify(r)
      assert.ok(!full.includes(secretWord), `event row must not leak raw rule/term: ${r.type}`)
      assert.ok(!full.includes(secretNote), `event row must not leak note: ${r.type}`)
    }

    // No-op update must NOT bump updated_at
    const beforeUpd = rt.repos.subscriptions.getById(subId).updated_at
    const noopChanges = rt.repos.subscriptions.update(subId, { rule: secretWord }, '2099-01-01T00:00:00.000Z')
    assert.equal(noopChanges, 0)
    assert.equal(rt.repos.subscriptions.getById(subId).updated_at, beforeUpd)

    // Hit event privacy: weibo-style nativeId keyword must NEVER appear in any column of events after match/read/dismiss/unsubscribe
    const canary = 'canarysourcekeyword'
    const weiboId = `weibo:${canary}`
    rt.repos.items.upsert({
      id: weiboId, platform: 'weibo', native_id: canary, kind: 'post',
      url: 'https://s.weibo.com/weibo?q=' + canary, canonical_url: 'https://s.weibo.com/weibo?q=' + canary,
      title: canary, fetched_at: new Date().toISOString(),
      content_hash: contentHash({ title: canary, bodyMd: '', authorName: '' }),
    })
    const canarySub = await sigTool.execute({ action: 'subscribe', rule: canary, backfill: true }, {})
    assert.equal(canarySub.ok, true)
    assert.equal(canarySub.data.backfill.matched, 1)
    await sigTool.execute({ action: 'mark_hit', subscriptionId: canarySub.data.id, itemId: weiboId, state: 'read' }, {})
    await sigTool.execute({ action: 'mark_hit', subscriptionId: canarySub.data.id, itemId: weiboId, state: 'dismissed' }, {})
    await sigTool.execute({ action: 'unsubscribe', id: canarySub.data.id }, {})
    const allEventsAfterCanary = rt.db.prepare('SELECT id, type, entity_type, entity_id, payload_json FROM events').all()
    for (const r of allEventsAfterCanary) {
      if (r.type.startsWith('subscription')) {
        assert.ok(!JSON.stringify(r).includes(canary), `subscription event row must not leak weibo keyword itemId: ${r.type}`)
      }
    }

    // Atomicity: TEMP TRIGGER aborting INSERT INTO events must roll back business writes + mark_hit(saved)
    const saveItemId = 'web:audit-rollback-save'
    rt.repos.items.upsert({
      id: saveItemId, platform: 'web', kind: 'article',
      url: 'https://example.com/audit-rb', canonical_url: 'https://example.com/audit-rb',
      title: 'AtomicAuditCheck', fetched_at: new Date().toISOString(),
      content_hash: contentHash({ title: 'AtomicAuditCheck', bodyMd: '', authorName: '' }),
    })
    const rbSub = rt.services.subscriptions.create({ rule: 'AtomicAuditCheck', backfill: true })
    assert.equal(rbSub.backfill.matched, 1)
    const subsBefore = rt.db.prepare('SELECT COUNT(*) AS n FROM keyword_subscriptions').get().n
    const rulesBefore = rt.db.prepare('SELECT COUNT(*) AS n FROM preference_rules').get().n
    const sigsBefore = rt.db.prepare('SELECT COUNT(*) AS n FROM creator_signals').get().n
    const matsBefore = rt.db.prepare('SELECT COUNT(*) AS n FROM materials').get().n
    const eventsBefore = rt.db.prepare('SELECT COUNT(*) AS n FROM events').get().n

    rt.db.exec(`CREATE TEMP TRIGGER block_audit_events BEFORE INSERT ON events BEGIN SELECT RAISE(ABORT, 'audit unavailable'); END`)
    try {
      assert.equal((await sigTool.execute({ action: 'subscribe', rule: 'WillRollback', backfill: false }, {})).ok, false)
      assert.equal((await sigTool.execute({ action: 'set_rule', facet: 'keyword', value: 'WillRollback', stance: 'hide' }, {})).ok, false)
      assert.equal((await sigTool.execute({ action: 'feedback', signalAction: 'save', terms: { keywords: ['WillRollback'] } }, {})).ok, false)
      assert.equal((await sigTool.execute({ action: 'mark_hit', subscriptionId: rbSub.id, itemId: saveItemId, state: 'saved' }, {})).ok, false)
      assert.equal(rt.db.prepare('SELECT COUNT(*) AS n FROM keyword_subscriptions').get().n, subsBefore)
      assert.equal(rt.db.prepare('SELECT COUNT(*) AS n FROM preference_rules').get().n, rulesBefore)
      assert.equal(rt.db.prepare('SELECT COUNT(*) AS n FROM creator_signals').get().n, sigsBefore)
      assert.equal(rt.db.prepare('SELECT COUNT(*) AS n FROM materials').get().n, matsBefore)
      assert.equal(rt.repos.subscriptions.getHit(rbSub.id, saveItemId).state, 'unread')
      assert.equal(rt.db.prepare('SELECT COUNT(*) AS n FROM events').get().n, eventsBefore)
    } finally {
      rt.db.exec('DROP TRIGGER IF EXISTS temp.block_audit_events')
    }
    // Verify clear_feedback also rolls back when events insert fails
    rt.services.signals.recordSignal({ action: 'save', terms: { keywords: ['KeepMe'] } })
    const sigsWithOne = rt.db.prepare('SELECT COUNT(*) AS n FROM creator_signals').get().n
    rt.db.exec(`CREATE TEMP TRIGGER block_audit_events2 BEFORE INSERT ON events BEGIN SELECT RAISE(ABORT, 'audit unavailable'); END`)
    try {
      assert.equal((await sigTool.execute({ action: 'clear_feedback' }, {})).ok, false)
      assert.equal(rt.db.prepare('SELECT COUNT(*) AS n FROM creator_signals').get().n, sigsWithOne)
    } finally {
      rt.db.exec('DROP TRIGGER IF EXISTS temp.block_audit_events2')
    }
  } finally {
    await rt.dispose()
    cleanup(dir)
  }
})
