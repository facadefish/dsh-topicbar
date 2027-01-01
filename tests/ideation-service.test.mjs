// ideation-service 单测：context DTO、0.6/0.2 阈值、usedAt 派生、截断、热点空缺、只读无事件。
import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { openDatabase, closeDatabase } from '../lib/infra/sqlite/db.js'
import { migrate } from '../lib/infra/sqlite/migrate.js'
import { createRepositories } from '../lib/infra/sqlite/repositories/index.js'
import { createCandidateService } from '../lib/app/candidate-service.js'
import { createIdeationService } from '../lib/app/ideation-service.js'

const NOW = '2026-12-31T12:00:00.000Z'
const clock = { now: () => new Date(NOW), nowIso: () => NOW }

function freshDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-idea-'))
  const dbPath = path.join(dir, 'topicbar.db')
  const db = openDatabase(dbPath)
  migrate(db, { dbPath, backupsDir: path.join(dir, 'backups') })
  const repos = createRepositories(db)
  const cleanup = () => { closeDatabase(db); fs.rmSync(dir, { recursive: true, force: true }) }
  return { db, repos, cleanup }
}

function seedItem(repos, { id, title, publishedAt = '2026-12-31T10:00:00.000Z', platform = 'bilibili', stats = null, tags = null }) {
  repos.items.upsert({
    id, platform, kind: 'video', url: `https://example.com/${id}`, canonical_url: `https://example.com/${id}`,
    title, summary: '', published_at: publishedAt, fetched_at: publishedAt,
    stats_json: stats ? JSON.stringify(stats) : null,
    tags_json: tags ? JSON.stringify(tags) : null,
    content_hash: `h-${id}`,
  })
}

function baseSeed(repos) {
  seedItem(repos, { id: 'i1', title: 'AI 工具效率指南', tags: ['ai'] })
  repos.domains.create({ id: 'd1', name: 'AI 效率', rule: 'AI', keywords: ['AI'], enabled: true })
  repos.domains.addItem('d1', 'i1', { origin: 'hot', matchedTerms: ['AI'], firstSeenAt: '2026-12-31T10:05:00.000Z' })
  repos.domains.create({ id: 'd2', name: '广告观察', rule: '广告', keywords: ['广告'], enabled: true })
  seedItem(repos, { id: 'i2', title: '广告 内容' })
  repos.domains.addItem('d2', 'i2', { origin: 'hot', matchedTerms: ['广告'], firstSeenAt: '2026-12-31T10:05:00.000Z' })

  // 未归档历史选题 h1（被标记 used）+ 证据引用 i1
  const h1 = repos.topics.create({ title: 'AI 工具效率指南', keywords: ['AI'], status: 'idea' })
  repos.topics.addEvidence(h1, { itemId: 'i1', quote: '引用' })
  repos.topics.updateStatus(h1, 'used')
  baseSeed.h1 = h1
  // 归档选题 h2：同样进历史（设计 5.7.2：历史选题为全部状态）
  baseSeed.h2 = repos.topics.create({ title: '旧归档选题', keywords: ['AI'], status: 'archived' })
}

function makeServices(repos) {
  const candidateService = createCandidateService({ repos, clock })
  const ideationService = createIdeationService({ repos, clock, candidateService })
  return { candidateService, ideationService }
}

test('ideation-service: context 返回 5.7.3 DTO 形状与默认 limits', () => {
  const { repos, cleanup } = freshDb()
  try {
    baseSeed(repos)
    const { ideationService } = makeServices(repos)
    const ctx = ideationService.context({ now: NOW })
    assert.deepEqual(Object.keys(ctx).sort(), ['coverage', 'gaps', 'history', 'hot', 'limits', 'overlapMeta', 'overlaps', 'ownArticles', 'profile'])
    assert.equal(ctx.limits.windowHours, 72)
    assert.equal(ctx.limits.candidateLimit, 30)
    assert.equal(ctx.limits.historyLimit, 30)
    assert.equal(ctx.limits.ownArticleLimit, 30)
    assert.equal(ctx.limits.truncated, false)
    assert.ok(ctx.profile.domainCount >= 2)
    assert.equal(ctx.ownArticles.hasOwnArticles, false)
    assert.equal(ctx.ownArticles.total, 0)
    // 已用条目仍进入 hot（context 内部 includeUsed=true），并带 duplicate 关系
    const hotKeys = ctx.hot.items.map((h) => h.candidateKey)
    assert.ok(hotKeys.includes('item:i1'))
    const ov = ctx.overlaps.find((o) => o.candidateKey === 'item:i1')
    assert.equal(ov.relation, 'duplicate')
    assert.ok(ov.matchedHistory.some((m) => m.topicId === baseSeed.h1))
    // 历史选题为全部状态：归档选题同样进列表
    assert.equal(ctx.history.items.length, 2, '历史含全部状态（含归档）')
    const historyIds = ctx.history.items.map((h) => h.topicId)
    assert.ok(historyIds.includes(baseSeed.h1))
    assert.ok(historyIds.includes(baseSeed.h2))
    assert.equal(ctx.history.items.find((h) => h.topicId === baseSeed.h2).status, 'archived')
  } finally { cleanup() }
})

test('ideation-service: usedAt 由 topic.status 事件派生，未使用为 null', () => {
  const { repos, cleanup } = freshDb()
  try {
    baseSeed(repos)
    const h2 = repos.topics.create({ title: 'AI 写作技巧', keywords: ['AI'], status: 'idea' })
    const { ideationService } = makeServices(repos)
    const ctx = ideationService.context({ now: NOW })
    const h1Item = ctx.history.items.find((h) => h.topicId === baseSeed.h1)
    const h2Item = ctx.history.items.find((h) => h.topicId === h2)
    assert.equal(h1Item.usedAt, repos.topics.lastStatusEventAt(baseSeed.h1, 'used'))
    assert.ok(h1Item.usedAt)
    assert.equal(h2Item.usedAt, null)
    assert.equal(h1Item.status, 'used')
  } finally { cleanup() }
})

test('ideation-service: 0.6 duplicate / 0.2 extension / fresh 与 matchedOwnArticles', () => {
  const { repos, cleanup } = freshDb()
  try {
    baseSeed(repos)
    // 历史选题 h3：与 i3 标题 Dice 0.5（extension）
    const h3 = repos.topics.create({ title: 'AI 写作技巧', keywords: ['AI'], status: 'idea' })
    repos.topicDomains.setManual(h3, ['d1'], NOW)
    repos.topicDomains.setManual(baseSeed.h1, ['d1'], NOW)
    seedItem(repos, { id: 'i3', title: 'AI 写作思路' })
    repos.domains.addItem('d1', 'i3', { origin: 'hot', matchedTerms: ['AI'], firstSeenAt: '2026-12-31T10:00:00.000Z' })
    seedItem(repos, { id: 'i4', title: 'AI 工具效率指南 深度版' })
    repos.domains.addItem('d1', 'i4', { origin: 'hot', matchedTerms: ['AI'], firstSeenAt: '2026-12-31T10:00:00.000Z' })
    // 我的文章（own_article 素材）：与 i5 标题重叠 → extension + matchedOwnArticles
    repos.materials.create({ id: 'om1', title: '我的旧文章素材', origin: 'own_article', platform: 'zhihu', source_url: 'https://m/om1' })
    seedItem(repos, { id: 'i5', title: '我的旧文章素材灵感' })
    repos.domains.addItem('d1', 'i5', { origin: 'hot', matchedTerms: ['AI'], firstSeenAt: '2026-12-31T10:00:00.000Z' })
    const { ideationService } = makeServices(repos)
    const ctx = ideationService.context({ now: NOW })
    const byKey = new Map(ctx.overlaps.map((o) => [o.candidateKey, o]))
    assert.ok(byKey.get('item:i4').relation === 'duplicate', '与历史标题 Dice≥0.6 → duplicate')
    assert.ok(byKey.get('item:i3').relation === 'extension', 'Dice 0.5 ∈[0.2,0.6) → extension')
    const ownOv = byKey.get('item:i5')
    assert.equal(ownOv.relation, 'extension')
    assert.ok(ownOv.matchedOwnArticles.length >= 1)
    assert.equal(ownOv.matchedOwnArticles[0].id, 'om1')
    assert.ok(ownOv.matchedOwnArticles[0].overlap >= 0.2)
    assert.equal(ctx.ownArticles.hasOwnArticles, true)
    assert.equal(ctx.ownArticles.fromMaterials.count, 1)
  } finally { cleanup() }
})

test('ideation-service: 热点空缺 gaps 仅覆盖热点领域且近 30 天无未归档选题', () => {
  const { repos, cleanup } = freshDb()
  try {
    baseSeed(repos)
    const { ideationService } = makeServices(repos)
    // h1 未归属任何领域 → d1、d2 均有热点且无选题 → 都是 gap
    let ctx = ideationService.context({ now: NOW })
    assert.deepEqual(ctx.gaps.map((g) => g.domainId).sort(), ['d1', 'd2'])
    const g1 = ctx.gaps.find((g) => g.domainId === 'd1')
    assert.equal(g1.name, 'AI 效率')
    assert.equal(g1.hotCount, 1)
    assert.equal(g1.lastTopicAt, null)
    // 给 d1 挂一个未归档选题 → d1 不再是 gap
    repos.topicDomains.setManual(baseSeed.h1, ['d1'], NOW)
    ctx = ideationService.context({ now: NOW })
    assert.deepEqual(ctx.gaps.map((g) => g.domainId), ['d2'])
  } finally { cleanup() }
})

test('ideation-service: candidateLimit/historyLimit 截断与 limits.truncated', () => {
  const { repos, cleanup } = freshDb()
  try {
    baseSeed(repos)
    repos.topics.create({ title: 'AI 写作技巧', keywords: ['AI'], status: 'idea' })
    repos.topics.create({ title: 'AI 运营复盘', keywords: ['AI'], status: 'idea' })
    const { ideationService } = makeServices(repos)
    const ctx = ideationService.context({ now: NOW, candidateLimit: 1, historyLimit: 1 })
    assert.equal(ctx.hot.items.length, 1)
    assert.equal(ctx.hot.truncated, true)
    assert.ok(ctx.hot.total >= 2)
    assert.equal(ctx.history.items.length, 1)
    assert.equal(ctx.history.truncated, true)
    assert.ok(ctx.history.total >= 3)
    assert.equal(ctx.limits.truncated, true)
  } finally { cleanup() }
})

test('ideation-service: 我的账号作品与 own_article 素材进入 ownArticles', () => {
  const { repos, cleanup } = freshDb()
  try {
    baseSeed(repos)
    repos.accounts.create({ id: 'self1', platform: 'bilibili', nativeId: 'self1', displayName: '我', isSelf: true })
    seedItem(repos, { id: 'ww1', title: '我的作品一', publishedAt: '2026-12-30T10:00:00.000Z', stats: { likes: 10 } })
    repos.accounts.linkWork({ accountId: 'self1', itemId: 'ww1', relation: 'work', now: NOW })
    repos.materials.create({ id: 'om1', title: '我的旧文章', origin: 'own_article' })
    const { ideationService } = makeServices(repos)
    const ctx = ideationService.context({ now: NOW })
    assert.equal(ctx.ownArticles.hasOwnArticles, true)
    assert.equal(ctx.ownArticles.fromAccounts.count, 1)
    assert.equal(ctx.ownArticles.fromAccounts.accounts[0].accountId, 'self1')
    assert.equal(ctx.ownArticles.fromMaterials.count, 1)
    assert.equal(ctx.ownArticles.total, 2)
    const sourceIds = ctx.ownArticles.fromAccounts.accounts[0].recent.map((r) => r.itemId)
    assert.ok(sourceIds.includes('ww1'))
  } finally { cleanup() }
})

test('ideation-service: context 只读，不写库不写事件', () => {
  const { db, repos, cleanup } = freshDb()
  try {
    baseSeed(repos)
    const { ideationService } = makeServices(repos)
    const before = db.prepare('SELECT COUNT(*) AS n FROM events').get().n
    const topicBefore = db.prepare('SELECT * FROM topics ORDER BY id').all()
    ideationService.context({ now: NOW })
    ideationService.context({ now: NOW, candidateLimit: 5, historyLimit: 5 })
    const after = db.prepare('SELECT COUNT(*) AS n FROM events').get().n
    assert.equal(after, before, 'context 不得写事件')
    const topicAfter = db.prepare('SELECT * FROM topics ORDER BY id').all()
    assert.deepEqual(topicAfter, topicBefore, 'context 不得改选题行')
  } finally { cleanup() }
})

test('ideation-service: 无 candidateService 时抛出清晰错误', () => {
  const { repos, cleanup } = freshDb()
  try {
    const ideationService = createIdeationService({ repos, clock })
    assert.throws(() => ideationService.context({ now: NOW }), /candidateService is required/)
  } finally { cleanup() }
})

test('ideation-service: 归档选题的证据参与重叠/查重判定（duplicate）', () => {
  const { repos, cleanup } = freshDb()
  try {
    baseSeed(repos)
    seedItem(repos, { id: 'i9', title: 'AI 归档选题覆盖的条目' })
    repos.domains.addItem('d1', 'i9', { origin: 'hot', matchedTerms: ['AI'], firstSeenAt: '2026-12-31T10:00:00.000Z' })
    const arch = repos.topics.create({ title: '归档选题', keywords: ['AI'], status: 'archived' })
    repos.topics.addEvidence(arch, { itemId: 'i9', quote: '归档证据' })
    const { ideationService } = makeServices(repos)
    const ctx = ideationService.context({ now: NOW })
    const ov = ctx.overlaps.find((o) => o.candidateKey === 'item:i9')
    assert.ok(ov, 'i9 应出现在重叠结果中')
    assert.equal(ov.relation, 'duplicate', '被归档选题引用的证据条目 → duplicate')
    assert.ok(ov.matchedHistory.some((m) => m.topicId === arch), '归档选题应出现在 matchedHistory')
  } finally { cleanup() }
})

test('ideation-service: 历史选题超 90 天仍在列表，但只影响词频窗口', () => {
  const { repos, cleanup } = freshDb()
  try {
    baseSeed(repos)
    // 100 天前创建的选题：超出 90 天词频窗口
    const old = repos.topics.create({
      title: '很久以前的选题 甲乙丙丁', keywords: ['旧关键词'], status: 'idea', createdAt: '2026-09-20T00:00:00.000Z',
    })
    const { ideationService } = makeServices(repos)
    const ctx = ideationService.context({ now: NOW })
    const ids = ctx.history.items.map((h) => h.topicId)
    assert.ok(ids.includes(old), '超 90 天的历史选题仍在列表')
    assert.equal(ctx.history.total, 3)
    const terms = ctx.history.terms.map((t) => t.term)
    assert.ok(!terms.includes('甲乙'), '超 90 天的历史不计入词频')
    assert.ok(terms.includes('工具'), '90 天内的历史计入词频')
  } finally { cleanup() }
})

test('ideation-service: 我的历史文章超 180 天仍在列表，但只影响词频窗口', () => {
  const { repos, cleanup } = freshDb()
  try {
    baseSeed(repos)
    repos.accounts.create({ id: 'self1', platform: 'bilibili', nativeId: 'self1', displayName: '我', isSelf: true })
    seedItem(repos, { id: 'wold', title: '很久以前的作品 甲乙丙丁', publishedAt: '2026-06-01T00:00:00.000Z', stats: { likes: 10 } })
    repos.accounts.linkWork({ accountId: 'self1', itemId: 'wold', relation: 'work', now: NOW })
    const { ideationService } = makeServices(repos)
    const ctx = ideationService.context({ now: NOW })
    assert.equal(ctx.ownArticles.fromAccounts.count, 1, '超 180 天的作品仍计入完整计数')
    const recent = ctx.ownArticles.fromAccounts.accounts[0].recent
    assert.ok(recent.some((r) => r.itemId === 'wold'), '超 180 天的作品仍在列表')
    assert.equal(ctx.ownArticles.terms.some((t) => t.term === '甲乙'), false, '超 180 天的作品不计入词频')
  } finally { cleanup() }
})
