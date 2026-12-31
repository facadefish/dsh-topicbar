import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { openDatabase, closeDatabase } from '../lib/infra/sqlite/db.js'
import { migrate } from '../lib/infra/sqlite/migrate.js'
import { createRepositories } from '../lib/infra/sqlite/repositories/index.js'
import { createCandidateService } from '../lib/app/candidate-service.js'

const NOW = '2026-12-31T12:00:00.000Z'
const clock = { now: () => new Date(NOW), nowIso: () => NOW }

function freshDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-cand-'))
  const dbPath = path.join(dir, 'topicbar.db')
  const db = openDatabase(dbPath)
  migrate(db, { dbPath, backupsDir: path.join(dir, 'backups') })
  const repos = createRepositories(db)
  const cleanup = () => { closeDatabase(db); fs.rmSync(dir, { recursive: true, force: true }) }
  return { db, repos, cleanup }
}

function seedItem(repos, { id, platform = 'bilibili', title, publishedAt, stats = null, tags = null, authorId = null, authorName = null, rank = null }) {
  repos.items.upsert({
    id, platform, kind: 'video', url: `https://example.com/${id}`, canonical_url: `https://example.com/${id}`,
    title, summary: '', author_id: authorId, author_name: authorName,
    published_at: publishedAt, fetched_at: publishedAt,
    stats_json: stats ? JSON.stringify(stats) : null,
    tags_json: tags ? JSON.stringify(tags) : null,
    content_hash: `h-${id}`,
  })
  if (rank !== null) {
    if (!repos.sources.getById('source-a')) repos.sources.upsert({ id: 'source-a', platform, kind: 'hot', name: '测试热榜', auth: 'none' })
    repos.items.linkSource({ itemId: id, sourceId: 'source-a', rank, now: publishedAt })
  }
}

function seedTopicWithEvidence(repos, { title, status = 'idea', evidence }) {
  const id = repos.topics.create({ title, keywords: ['AI'], status, scoreVersion: 2 })
  for (const ev of evidence) repos.topics.addEvidence(id, ev)
  return id
}

function baseSeed(repos) {
  seedItem(repos, { id: 'i1', title: 'AI 工具效率指南', publishedAt: '2026-12-31T10:00:00.000Z', stats: { likes: 500, comments: 20 }, tags: ['ai'], authorId: 'u1', authorName: '作者1', rank: 1 })
  seedItem(repos, { id: 'i2', title: '很旧的内容', publishedAt: '2026-12-20T10:00:00.000Z', tags: ['ai'] })
  seedItem(repos, { id: 'i3', title: 'AI 工作流复盘', publishedAt: '2026-12-31T11:00:00.000Z', stats: { likes: 100 }, tags: ['ai'], authorId: 'u2', authorName: '作者2' })
  seedItem(repos, { id: 'i4', title: '广告 内容', publishedAt: '2026-12-31T09:00:00.000Z', tags: ['spam'] })
  seedItem(repos, { id: 'i5', title: '归档选题引用的内容', publishedAt: '2026-12-31T08:00:00.000Z', stats: { likes: 30 } })
  seedItem(repos, { id: 'i6', title: 'AI 相对陈旧但窗口内', publishedAt: '2026-12-30T20:00:00.000Z', stats: { likes: 10 }, tags: ['ai'] })

  repos.domains.create({ id: 'd1', name: 'AI 效率', rule: 'AI', keywords: ['AI'], enabled: true })
  repos.domains.create({ id: 'd2', name: '广告观察', rule: '广告', keywords: ['广告'], enabled: true })
  repos.domains.addItem('d1', 'i1', { origin: 'hot', matchedTerms: ['AI'], firstSeenAt: '2026-12-31T10:05:00.000Z' })
  repos.domains.addItem('d1', 'i2', { origin: 'hot', matchedTerms: ['AI'], firstSeenAt: '2026-12-20T10:00:00.000Z' })
  repos.domains.addItem('d1', 'i3', { origin: 'hot', matchedTerms: ['AI'], firstSeenAt: '2026-12-31T11:00:00.000Z' })
  repos.domains.addItem('d1', 'i5', { origin: 'hot', matchedTerms: ['AI'], firstSeenAt: '2026-12-31T08:00:00.000Z' })
  repos.domains.addItem('d1', 'i6', { origin: 'hot', matchedTerms: ['AI'], firstSeenAt: '2026-12-30T20:00:00.000Z' })
  repos.domains.addItem('d2', 'i4', { origin: 'hot', matchedTerms: ['广告'], firstSeenAt: '2026-12-31T09:00:00.000Z' })

  repos.accounts.create({ id: 'acc1', platform: 'bilibili', nativeId: 'acc1', displayName: '对标A', isSelf: false })
  seedItem(repos, { id: 'w1', platform: 'bilibili', title: '对标A 的 AI 爆款作品', publishedAt: '2026-12-29T10:00:00.000Z', stats: { likes: 1000 } })
  repos.accounts.linkWork({ accountId: 'acc1', itemId: 'w1', relation: 'work', now: NOW })
  // classifyViral 需要样本量 ≥5：补 5 条普通作品（likes 50），w1 的 1000 → 现象级
  for (let n = 2; n <= 6; n += 1) {
    const id = `w${n}`
    seedItem(repos, { id, platform: 'bilibili', title: `对标A 的普通作品${n}`, publishedAt: `2026-12-${20 + n}T10:00:00.000Z`, stats: { likes: 50 } })
    repos.accounts.linkWork({ accountId: 'acc1', itemId: id, relation: 'work', now: NOW })
  }

  repos.accounts.create({ id: 'self1', platform: 'bilibili', nativeId: 'self1', displayName: '我', isSelf: true })
  seedItem(repos, { id: 'ws', platform: 'bilibili', title: '我的作品', publishedAt: '2026-12-30T10:00:00.000Z', stats: { likes: 9999 } })
  repos.accounts.linkWork({ accountId: 'self1', itemId: 'ws', relation: 'work', now: NOW })

  repos.materials.create({ id: 'm1', title: 'AI 素材整理', origin: 'general', platform: 'zhihu', source_url: 'https://m/1' })
  repos.materials.setTags('m1', ['ai'])
  repos.materials.create({ id: 'm2', title: '我的旧文章素材', origin: 'own_article' })

  // 未归档选题引用 i3：计入已用，includeUsed=false 应排除
  baseSeed.usedTopic = seedTopicWithEvidence(repos, { title: 'AI 工作流复盘选题', evidence: [{ itemId: 'i3', quote: '证据' }] })
  // 归档选题引用 i5：按设计 5.4 证据引用即已用（含归档）
  baseSeed.archivedTopic = seedTopicWithEvidence(repos, { title: '归档选题', status: 'archived', evidence: [{ itemId: 'i5', quote: '归档证据' }] })
}

test('candidate-service: 默认 includeUsed=false 排除已用（含归档选题引用），键唯一且含 work/material 三态', () => {
  const { repos, cleanup } = freshDb()
  try {
    baseSeed(repos)
    const svc = createCandidateService({ repos, clock })
    const out = svc.candidates({ now: NOW })
    assert.equal(out.windowHours, 72)
    const keys = out.candidates.map((c) => c.key)
    assert.equal(new Set(keys).size, keys.length, '键必须唯一')
    assert.ok(!keys.includes('item:i2'), '窗口外条目应排除')
    assert.ok(!keys.includes('item:i3'), '未归档选题已用条目应排除')
    assert.ok(!keys.includes('item:i5'), '归档选题已用条目仍视为已用')
    assert.ok(keys.includes('item:i1'))
    assert.ok(keys.includes('item:i4'))
    assert.ok(keys.includes('item:i6'))
    assert.ok(keys.includes('work:acc1:w1:work'), '对标账号作品应进入候选')
    assert.ok(!keys.includes('work:self1:ws:work'), '我的账号作品不作为对标候选')
    assert.ok(keys.includes('material:m1'), '通用素材应进入候选')
    assert.ok(!keys.includes('material:m2'), 'own_article 素材不作为候选')
    assert.equal(out.total, out.candidates.length)
    // 已用条目带 duplicateOfTopic 的关系由 includeUsed=true 时体现
    assert.ok(!keys.some((k) => k.startsWith('work:self1')))
  } finally { cleanup() }
})

test('candidate-service: includeUsed=true 时已用条目回归并带 duplicateOfTopic', () => {
  const { repos, cleanup } = freshDb()
  try {
    baseSeed(repos)
    const svc = createCandidateService({ repos, clock })
    const out = svc.candidates({ now: NOW, includeUsed: true })
    const byKey = new Map(out.candidates.map((c) => [c.key, c]))
    assert.ok(byKey.has('item:i3'))
    assert.equal(byKey.get('item:i3').duplicateOfTopic.topicId, baseSeed.usedTopic)
    assert.ok(byKey.has('item:i5'))
    // 归档选题不参与查重（设计：duplicateOfTopic 仅对未归档选题），但已用状态不再排除
    assert.equal(byKey.get('item:i5').duplicateOfTopic, undefined)
    assert.equal(byKey.get('item:i1').duplicateOfTopic, undefined)
  } finally { cleanup() }
})

test('candidate-service: domainId 只保留命中该启用领域的候选并标注 domainIds', () => {
  const { repos, cleanup } = freshDb()
  try {
    baseSeed(repos)
    const svc = createCandidateService({ repos, clock })
    const out = svc.candidates({ now: NOW, domainId: 'd1' })
    const keys = out.candidates.map((c) => c.key)
    assert.ok(keys.includes('item:i1'))
    assert.ok(!keys.includes('item:i4'), 'd2 的条目在 domainId=d1 下应被排除')
    assert.deepEqual(out.candidates.find((c) => c.key === 'item:i1').domainIds, ['d1'])
    for (const c of out.candidates) assert.ok((c.domainIds ?? []).includes('d1'))
  } finally { cleanup() }
})

test('candidate-service: platform 过滤与 limit 截断', () => {
  const { repos, cleanup } = freshDb()
  try {
    baseSeed(repos)
    const svc = createCandidateService({ repos, clock })
    const onlyBili = svc.candidates({ now: NOW, platform: 'bilibili' })
    assert.ok(onlyBili.candidates.every((c) => c.platform === 'bilibili'))
    assert.ok(!onlyBili.candidates.some((c) => c.key === 'material:m1'), 'zhihu 素材应被过滤')
    const limited = svc.candidates({ now: NOW, limit: 2 })
    assert.equal(limited.candidates.length, 2)
    assert.ok(limited.total > 2, 'total 应为截断前总数')
  } finally { cleanup() }
})

test('candidate-service: 偏好规则 hide 隐藏、boost 加权', () => {
  const { repos, cleanup } = freshDb()
  try {
    baseSeed(repos)
    repos.preferences.upsertRule({ facet: 'tag', value: 'spam', scope: '*', stance: 'hide' })
    repos.preferences.upsertRule({ facet: 'keyword', value: 'AI', scope: '*', stance: 'boost' })
    const svc = createCandidateService({ repos, clock })
    const out = svc.candidates({ now: NOW })
    const keys = out.candidates.map((c) => c.key)
    assert.ok(!keys.includes('item:i4'), 'hide 规则应硬屏蔽')
    const i1 = out.candidates.find((c) => c.key === 'item:i1')
    assert.equal(i1.preference.visibility, 'boosted')
    assert.ok(i1.preference.affinity > 0)
  } finally { cleanup() }
})

test('candidate-service: windowHours 生效且 profile 平台进入评分', () => {
  const { repos, cleanup } = freshDb()
  try {
    baseSeed(repos)
    const svc = createCandidateService({ repos, clock })
    const narrow = svc.candidates({ now: NOW, windowHours: 10 })
    assert.ok(!narrow.candidates.some((c) => c.key === 'item:i6'), '16 小时前条目应在 10 小时窗口外')
    assert.ok(narrow.candidates.some((c) => c.key === 'item:i1'), '2 小时前条目应在 10 小时窗口内')
    const prof = { get: () => ({ profile: { positioning: '', audience: '', platforms: ['bilibili'] } }) }
    const svc2 = createCandidateService({ repos, clock, profile: prof })
    const out = svc2.candidates({ now: NOW })
    assert.ok(out.candidates.length > 0)
  } finally { cleanup() }
})

test('candidate-service: 指标快照判定 rising（kind 含 rising）；无快照不误报', () => {
  const { repos, cleanup } = freshDb()
  try {
    baseSeed(repos)
    // i6：同 sourceId 两点快照，计数上升 → computeMomentum 判定 rising
    repos.metrics.add('i6', { capturedAt: '2026-12-31T09:00:00.000Z', views: 100, extra: { sourceId: 'src-a', rank: 9 } })
    repos.metrics.add('i6', { capturedAt: '2026-12-31T11:00:00.000Z', views: 900, extra: { sourceId: 'src-a', rank: 2 } })
    const svc = createCandidateService({ repos, clock })
    const out = svc.candidates({ now: NOW })
    const i6 = out.candidates.find((c) => c.key === 'item:i6')
    assert.ok(i6, 'i6 应进入候选池')
    assert.ok(i6.kinds.includes('rising'), `kinds 应含 rising，实际 ${JSON.stringify(i6.kinds)}`)
    assert.equal(i6.sourceBonus, 5, 'rising 来源奖励 +5（domain 为 0，取最大值）')
    // 无快照的条目不得误报 rising
    const i1 = out.candidates.find((c) => c.key === 'item:i1')
    assert.equal(i1.kinds.includes('rising'), false)
    // 窗口外快照不参与判定
    const { repos: repos2, cleanup: cleanup2 } = freshDb()
    try {
      baseSeed(repos2)
      repos2.metrics.add('i1', { capturedAt: '2026-12-01T09:00:00.000Z', views: 100, extra: { sourceId: 'src-a' } })
      repos2.metrics.add('i1', { capturedAt: '2026-12-01T11:00:00.000Z', views: 900, extra: { sourceId: 'src-a' } })
      const svc2 = createCandidateService({ repos: repos2, clock })
      const out2 = svc2.candidates({ now: NOW })
      assert.equal(out2.candidates.find((c) => c.key === 'item:i1').kinds.includes('rising'), false, '窗口外快照不判定升温')
    } finally { cleanup2() }
  } finally { cleanup() }
})

test('candidate-service: 注入 signals 时复用 SignalService.rising() 的升温条目', () => {
  const { repos, cleanup } = freshDb()
  try {
    baseSeed(repos)
    const calls = []
    const signals = {
      rising(opts) {
        calls.push(opts)
        return { byMetric: [{ itemId: 'i1' }], byRank: [], total: 1 }
      },
    }
    const svc = createCandidateService({ repos, clock, signals })
    const out = svc.candidates({ now: NOW, windowHours: 48 })
    assert.equal(calls.length, 1)
    assert.equal(calls[0].windowHours, 48)
    const i1 = out.candidates.find((c) => c.key === 'item:i1')
    assert.ok(i1.kinds.includes('rising'), 'signals.rising() 给出的条目应带 rising')
  } finally { cleanup() }
})

test('candidate-service: 素材证据引用的底层 item_id 计入已用并默认排除该条目候选', () => {
  const { repos, cleanup } = freshDb()
  try {
    baseSeed(repos)
    // m3 关联底层条目 i6；m4 关联 i1 但未被任何证据引用
    repos.materials.create({ id: 'm3', title: 'AI 素材关联 i6', origin: 'general', platform: 'zhihu', item_id: 'i6' })
    repos.materials.create({ id: 'm4', title: 'AI 素材关联 i1', origin: 'general', platform: 'zhihu', item_id: 'i1' })
    const t = repos.topics.create({ title: '素材选题', keywords: ['AI'], status: 'idea' })
    repos.topics.addEvidence(t, { materialId: 'm3', quote: '素材证据' })

    const svc = createCandidateService({ repos, clock })
    const keys = svc.candidates({ now: NOW }).candidates.map((c) => c.key)
    assert.ok(!keys.includes('item:i6'), '被素材证据引用的底层条目默认排除')
    assert.ok(!keys.includes('material:m3'), '已用素材本身排除')
    assert.ok(keys.includes('item:i1'), '未被引用的素材底层条目不受影响')
    assert.ok(keys.includes('material:m4'), '未被引用的素材仍在候选池')
    assert.ok(keys.includes('material:m1'), '未引用的其它素材仍在候选池')
  } finally { cleanup() }
})

test('candidate-service: includeUsed=true 时素材证据的底层条目与素材回归', () => {
  const { repos, cleanup } = freshDb()
  try {
    baseSeed(repos)
    repos.materials.create({ id: 'm3', title: 'AI 素材关联 i6', origin: 'general', platform: 'zhihu', item_id: 'i6' })
    const t = repos.topics.create({ title: '素材选题', keywords: ['AI'], status: 'idea' })
    repos.topics.addEvidence(t, { materialId: 'm3', quote: '素材证据' })
    const svc = createCandidateService({ repos, clock })
    const keys = svc.candidates({ now: NOW, includeUsed: true }).candidates.map((c) => c.key)
    assert.ok(keys.includes('item:i6'), 'includeUsed=true 时底层条目回归')
    assert.ok(keys.includes('material:m3'), 'includeUsed=true 时已用素材回归')
  } finally { cleanup() }
})
