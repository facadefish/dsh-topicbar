// topic-service v2 单测：评分 v2 快照与 v1 等价、理由/简报、领域归属（人工保留）、证据三态与最少一条、
// work 复合外键错误、explain 只读与 stale、generate 双路径与 rationale 忽略、rescore/delete/方法委托。
import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { openDatabase, closeDatabase } from '../lib/infra/sqlite/db.js'
import { migrate } from '../lib/infra/sqlite/migrate.js'
import { createRepositories } from '../lib/infra/sqlite/repositories/index.js'
import {
  scoreTopic, relevanceScore, freshnessScore, heatScore, competitionScore,
} from '../lib/domain/scoring.js'
import { createTopicService } from '../lib/app/topic-service.js'
import { createCandidateService } from '../lib/app/candidate-service.js'

const NOW = '2026-12-31T12:00:00.000Z'
const clock = { now: () => new Date(NOW), nowIso: () => NOW }

function freshDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-topicv2-'))
  const dbPath = path.join(dir, 'topicbar.db')
  const db = openDatabase(dbPath)
  migrate(db, { dbPath, backupsDir: path.join(dir, 'backups') })
  const repos = createRepositories(db)
  const cleanup = () => { closeDatabase(db); fs.rmSync(dir, { recursive: true, force: true }) }
  return { db, repos, cleanup }
}

function seedItem(repos, { id, title, platform = 'bilibili', publishedAt = '2026-12-31T10:00:00.000Z', stats = null }) {
  repos.items.upsert({
    id, platform, kind: 'video', url: `https://example.com/${id}`, canonical_url: `https://example.com/${id}`,
    title, summary: '', published_at: publishedAt, fetched_at: publishedAt,
    stats_json: stats ? JSON.stringify(stats) : null,
    content_hash: `h-${id}`,
  })
}

function seedMaterial(repos, { title, text = '', createdAt = '2026-12-31T10:00:00.000Z', origin = 'general', platform = null }) {
  return repos.materials.create({
    title, text_content: text, origin, platform,
    created_at: createdAt, updated_at: createdAt,
  })
}

function svcOf(repos, extra = {}) {
  return createTopicService({ repos, clock, ...extra })
}

test('topic-service: create 参数校验与 DTO 形状（证据必填、三选一互斥、quote 必填）', () => {
  const { db, repos, cleanup } = freshDb()
  try {
    const svc = svcOf(repos)
    const m1 = seedMaterial(repos, { title: '效率工具测评', text: '效率 工具 方法' })
    seedItem(repos, { id: 'i1', title: 'AI 剪辑 技巧' })

    assert.throws(() => svc.create({ title: '', evidence: [{ itemId: 'i1', quote: 'q' }] }), /topic title is required/)
    assert.throws(() => svc.create({ title: 'x'.repeat(201), evidence: [{ itemId: 'i1', quote: 'q' }] }), /topic title is required/)
    assert.throws(() => svc.create({ title: '无证据选题' }), /at least one evidence is required/)
    assert.throws(() => svc.create({ title: '空引用选题', evidence: [{ materialId: m1, quote: '  ' }] }), /evidence quote is required/)
    assert.throws(() => svc.create({ title: '双引用选题', evidence: [{ itemId: 'i1', materialId: m1, quote: 'q' }] }), /exactly one of itemId, materialId or accountId\+workItemId/)
    assert.throws(() => svc.create({ title: '缺对象选题', evidence: [{ itemId: 'missing', quote: 'q' }] }), /evidence item not found/)
    assert.throws(() => svc.create({ title: '坏状态选题', status: 'bogus', evidence: [{ itemId: 'i1', quote: 'q' }] }), /invalid topic status/)

    const topic = svc.create({ title: '效率工具选题', keywords: ['工具'], evidence: [{ materialId: m1, quote: '引用' }] })
    assert.equal(topic.title, '效率工具选题')
    assert.equal(topic.status, 'idea')
    assert.deepEqual(topic.keywords, ['工具'])
    assert.equal(topic.scoreVersion, 2)
    assert.equal(topic.score.version, 2)
    assert.equal(topic.score.keywords, undefined, 'score 快照不落 keywords')
    assert.deepEqual(topic.domains, [])
    assert.ok(Array.isArray(topic.reasons))
    assert.deepEqual(Object.keys(topic.brief).sort(), ['evidenceCount', 'format', 'length', 'nextStep', 'platform'])
    assert.equal(topic.brief.evidenceCount, 1)
    assert.equal(topic.brief.platform, null)
    assert.equal(topic.origin.mode, 'manual')
    assert.equal(topic.evidence.length, 1)
    assert.equal(topic.evidence[0].material_id, m1)
    const createEvents = db.prepare("SELECT COUNT(*) AS n FROM events WHERE type = 'topic.create'").get().n
    assert.equal(createEvents, 1)
  } finally { cleanup() }
})

test('topic-service: 评分 v2 与 v1 等价（空画像空领域）', () => {
  const { repos, cleanup } = freshDb()
  try {
    const svc = svcOf(repos)
    const m1 = seedMaterial(repos, { title: '效率工具测评', text: '效率 工具 方法', createdAt: '2026-12-31T10:00:00.000Z' })
    const topic = svc.create({ title: '效率工具选题', keywords: ['工具'], evidence: [{ materialId: m1, quote: '引用' }] })
    assert.deepEqual(topic.domains, [])
    assert.deepEqual(topic.score.breakdown.fitBonus, { domainHit: false, platformHit: false })
    assert.equal(topic.score.breakdown.diversity, 0)

    const kw = ['工具']
    const texts = ['效率工具测评', '效率 工具 方法']
    const v1 = scoreTopic({
      relevance: relevanceScore(kw, texts.join(' ')),
      freshness: freshnessScore('2026-12-31T10:00:00.000Z', Date.parse(NOW)),
      heat: heatScore({}, null),
      competition: competitionScore(0),
    })
    for (const k of ['relevance', 'freshness', 'heat', 'competition', 'total']) {
      assert.equal(topic.score[k], v1[k], `v2.${k} 应与 v1 一致`)
    }
    assert.equal(topic.score.relevance, 100)
  } finally { cleanup() }
})

test('topic-service: reasons/brief 快照落库，explain 只读且 stale 判定准确', () => {
  const { db, repos, cleanup } = freshDb()
  try {
    const svc = svcOf(repos)
    const m1 = seedMaterial(repos, { title: '效率工具测评', text: '效率 工具 方法' })
    const topic = svc.create({ title: '效率工具选题', keywords: ['工具'], evidence: [{ materialId: m1, quote: '引用' }] })
    const id = topic.id

    const eventsBefore = db.prepare('SELECT COUNT(*) AS n FROM events').get().n
    const rowBefore = repos.topics.getById(id)
    const ex = svc.explain(id)
    assert.equal(ex.stale, false)
    assert.deepEqual(ex.stored.score, topic.score)
    assert.deepEqual(ex.fresh.score, topic.score)
    assert.deepEqual(ex.reasonsSnapshot, topic.reasons)
    assert.deepEqual(ex.reasons, topic.reasons)
    assert.deepEqual(ex.fresh.reasons, topic.reasons)
    assert.deepEqual(ex.fresh.brief, topic.brief)
    assert.equal(ex.stored.scoreVersion, 2)
    assert.equal(ex.stored.updatedAt, rowBefore.updated_at)
    // 只读：不写库、不写事件
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM events').get().n, eventsBefore)
    assert.equal(repos.topics.getById(id).updated_at, rowBefore.updated_at)
    assert.equal(repos.topics.getById(id).score_json, rowBefore.score_json)

    assert.throws(() => svc.explain('missing'), /topic not found/)
    assert.throws(() => svc.explain(''), /topic id is required/)

    // 篡改快照评分 → stale true，stored 与 fresh 不同
    repos.topics.updateScore(id, { ...topic.score, total: 0.1 }, { reasons: topic.reasons, brief: topic.brief, scoreVersion: 2 })
    const stale1 = svc.explain(id)
    assert.equal(stale1.stale, true)
    assert.equal(stale1.stored.score.total, 0.1)
    assert.equal(stale1.fresh.score.total, topic.score.total)

    // 版本落后 → stale true
    const t2 = svc.create({ title: '第二选题', keywords: ['工具'], evidence: [{ materialId: m1, quote: '引用2' }] })
    repos.topics.update(t2.id, { score_version: 1 })
    assert.equal(svc.explain(t2.id).stale, true)
  } finally { cleanup() }
})

test('topic-service: 领域归属自动匹配、人工保留不降级、人工域替换', () => {
  const { repos, cleanup } = freshDb()
  try {
    const svc = svcOf(repos)
    repos.domains.create({ id: 'd1', name: 'AI 效率', rule: 'AI', keywords: ['AI'], enabled: true })
    repos.domains.create({ id: 'd2', name: '广告观察', rule: '广告', keywords: ['广告'], enabled: true })
    repos.domains.create({ id: 'd3', name: '生活方式', rule: '生活', keywords: ['生活'], enabled: true })
    repos.domains.create({ id: 'd4', name: '禁用领域', rule: '广告', keywords: ['广告'], enabled: false })
    seedItem(repos, { id: 'i1', title: 'AI 广告 案例' })

    assert.throws(() => svc.create({ title: 'x', domainIds: ['nope'], evidence: [{ itemId: 'i1', quote: 'q' }] }), /domain not found/)
    assert.throws(() => svc.create({ title: 'x', domainIds: 'd1', evidence: [{ itemId: 'i1', quote: 'q' }] }), /domainIds must be an array/)

    const topic = svc.create({
      title: 'AI 广告选题', keywords: ['广告'], domainIds: ['d3'],
      evidence: [{ itemId: 'i1', quote: '引用 i1' }],
    })
    assert.deepEqual(topic.domains, [
      { id: 'd1', name: 'AI 效率', source: 'auto' },
      { id: 'd2', name: '广告观察', source: 'auto' },
      { id: 'd3', name: '生活方式', source: 'manual' },
    ], '禁用领域 d4 不自动命中；人工 d3 保留')

    // 人工改为 d1：d3 人工被移除，d1 升级为 manual，d2 仍 auto
    const u1 = svc.update(topic.id, { domainIds: ['d1'] })
    assert.deepEqual(u1.domains, [
      { id: 'd1', name: 'AI 效率', source: 'manual' },
      { id: 'd2', name: '广告观察', source: 'auto' },
    ])
    // 更新标题/证据不进行人工域降级
    const u2 = svc.update(topic.id, { title: 'AI 广告选题（改）' })
    assert.equal(u2.domains.find((d) => d.id === 'd1').source, 'manual')
    // 清空人工域后 d1 回落到 auto
    const u3 = svc.update(topic.id, { domainIds: [] })
    assert.deepEqual(u3.domains, [
      { id: 'd1', name: 'AI 效率', source: 'auto' },
      { id: 'd2', name: '广告观察', source: 'auto' },
    ])

    // 无领域命中：domains 为空
    const mPlain = seedMaterial(repos, { title: '普通内容', text: '普通 内容 记录' })
    const plain = svc.create({ title: '普通标题', keywords: ['普通'], evidence: [{ materialId: mPlain, quote: 'q' }] })
    assert.deepEqual(plain.domains, [])
  } finally { cleanup() }
})

test('topic-service: 证据三态（item/material/work）、work 复合外键错误、最少一条限制与更新/删除', () => {
  const { repos, cleanup } = freshDb()
  try {
    const svc = svcOf(repos)
    seedItem(repos, { id: 'i1', title: 'AI 剪辑 技巧', publishedAt: '2026-12-31T10:00:00.000Z', stats: { likes: 50 } })
    seedItem(repos, { id: 'w1', title: '对标爆款 视频', publishedAt: '2026-12-30T10:00:00.000Z', stats: { likes: 1200, comments: 100 } })
    const m1 = seedMaterial(repos, { title: '剪辑素材', text: '剪辑 节奏' })
    repos.accounts.create({ id: 'acc1', platform: 'bilibili', nativeId: '123', handle: 'bench', displayName: '对标号', isSelf: false, loginState: 'logged_in' })
    repoLinkWork(repos, 'acc1', 'w1', 'work')

    // work 复合外键校验
    assert.throws(() => svc.create({ title: 'w', evidence: [{ accountId: 'no-acc', workItemId: 'w1', workRelation: 'work', quote: 'q' }] }), /evidence account not found/)
    assert.throws(() => svc.create({ title: 'w', evidence: [{ accountId: 'acc1', workItemId: 'i1', workRelation: 'work', quote: 'q' }] }), /evidence work not found/)
    assert.throws(() => svc.create({ title: 'w', evidence: [{ accountId: 'acc1', workRelation: 'work', quote: 'q' }] }), /requires accountId and workItemId/)

    const topic = svc.create({ title: 'AI 剪辑选题', keywords: ['剪辑'], evidence: [{ itemId: 'i1', quote: '引用 i1' }] })
    assert.equal(topic.evidence.length, 1)
    assert.equal(topic.evidence[0].item_id, 'i1')
    assert.deepEqual(svc.get(topic.id).keywords, ['剪辑'])
    assert.equal(svc.get(topic.id).score.keywords, undefined)

    // 三态接线误用 → INVALID_INPUT
    assert.throws(() => svc.addEvidence(topic.id, { itemId: 'i1', materialId: m1, quote: 'q' }), /exactly one of/)
    // 加素材证据（旧契约：返回证据 id，不返回整个选题）
    const matRes = svc.addEvidence(topic.id, { materialId: m1, quote: '素材引用' })
    assert.deepEqual(Object.keys(matRes).sort(), ['id', 'topicId'])
    assert.equal(matRes.topicId, topic.id)
    assert.equal(typeof matRes.id, 'number')
    const withMat = svc.get(topic.id)
    assert.equal(withMat.evidence.length, 2)
    // 加 work 证据
    const workRes = svc.addEvidence(topic.id, { accountId: 'acc1', workItemId: 'w1', workRelation: 'work', quote: '对标引用' })
    assert.equal(workRes.topicId, topic.id)
    const withWork = svc.get(topic.id)
    assert.equal(withWork.evidence.length, 3)
    const workEv = withWork.evidence.find((e) => e.work_item_id === 'w1')
    assert.ok(workEv)
    assert.equal(workEv.kind, 'work')
    assert.equal(workEv.title, '对标爆款 视频')
    assert.equal(workEv.account_name, '对标号')
    assert.equal(workEv.platform, 'bilibili')
    assert.equal(withWork.brief.evidenceCount, 3)
    // 多条证据平台去重后进入 brief.platform（多平台→首个）
    assert.ok(withWork.brief.platform)

    // 更新证据
    const evId = withWork.evidence[0].id
    const updated = svc.updateEvidence(topic.id, evId, { quote: '新引用' })
    assert.equal(updated.evidence.find((e) => e.id === evId).quote, '新引用')
    assert.throws(() => svc.updateEvidence(topic.id, evId, { quote: '  ' }), /evidence quote is required/)
    assert.throws(() => svc.updateEvidence(topic.id, 99999, { quote: 'x' }), /evidence not found/)

    // 最少一条：删到只剩一条后禁止再删
    assert.throws(() => svc.removeEvidence(topic.id, 99999), /evidence not found/)
    svc.removeEvidence(topic.id, evId)
    svc.removeEvidence(topic.id, withWork.evidence[1].id)
    const last = svc.get(topic.id)
    assert.equal(last.evidence.length, 1)
    assert.throws(() => svc.removeEvidence(topic.id, last.evidence[0].id), (err) => err.code === 'CONFLICT' && /at least one/i.test(err.message))
    assert.equal(svc.get(topic.id).evidence.length, 1)

    // update 空标题 + 新证据：整体回滚，证据不落库
    const before = svc.get(topic.id).evidence.length
    assert.throws(() => svc.update(topic.id, { title: '   ', evidence: [{ itemId: 'i1', quote: '不该落库' }] }), /topic title is required/)
    assert.equal(svc.get(topic.id).evidence.length, before)
    assert.throws(() => svc.update('missing', { title: 'x' }), /topic not found/)
    assert.throws(() => svc.update(topic.id, { status: 'bogus' }), /invalid topic status/)
  } finally { cleanup() }
})

function repoLinkWork(repos, accountId, itemId, relation) {
  repos.accounts.linkWork({ accountId, itemId, relation, now: '2026-12-31T10:30:00.000Z' })
}

test('topic-service: generate 双路径（素材/证据/候选）与 rationale 入参忽略', () => {
  const { repos, cleanup } = freshDb()
  try {
    const candidateService = createCandidateService({ repos, clock })
    const svc = svcOf(repos, { candidateService })
    const m1 = seedMaterial(repos, { title: '素材一 效率', text: '效率 方法' })
    const m2 = seedMaterial(repos, { title: '素材二 工具', text: '工具 工具' })
    seedItem(repos, { id: 'i1', title: 'AI 工具 测评' })
    seedItem(repos, { id: 'i2', title: 'AI 工具 精选' })
    repos.domains.create({ id: 'd1', name: 'AI 效率', rule: 'AI', keywords: ['AI'], enabled: true })
    repos.domains.addItem('d1', 'i1', { origin: 'hot', matchedTerms: ['AI'], firstSeenAt: '2026-12-31T10:05:00.000Z' })
    repos.domains.addItem('d1', 'i2', { origin: 'hot', matchedTerms: ['AI'], firstSeenAt: '2026-12-31T10:05:00.000Z' })

    // 旧素材路径：materialIds + titlePrefix；rationale 入参忽略，落固定模板
    const g1 = svc.generate({ materialIds: [m1], titlePrefix: '解读：', rationale: '不该写入' })
    assert.equal(g1.generated, 1)
    assert.equal(g1.topics.length, 1)
    const t1 = g1.topics[0]
    assert.equal(t1.title, '解读：素材一 效率')
    assert.equal(t1.rationale, '由素材「素材一 效率」生成；四维加权：0.35×相关度 + 0.25×新鲜度 + 0.25×热度 + 0.15×(100−竞争度)')
    assert.equal(t1.origin.mode, 'materials')
    assert.equal(t1.evidence[0].material_id, m1)
    assert.equal(t1.scoreVersion, 2)
    assert.ok(Array.isArray(t1.reasons))
    assert.equal(t1.brief.evidenceCount, 1)

    // 旧素材过滤路径（count 限制）：同样落固定模板，入参被忽略
    const g2 = svc.generate({ count: 1, rationale: '忽略' })
    assert.equal(g2.generated, 1)
    assert.match(g2.topics[0].rationale, /^由素材「.+」生成；四维加权：0\.35×相关度 \+ 0\.25×新鲜度 \+ 0\.25×热度 \+ 0\.15×\(100−竞争度\)$/)
    assert.notEqual(g2.topics[0].rationale, '忽略')

    // evidence 单卡路径（新增路径）：rationale 留空
    const g3 = svc.generate({ mode: 'evidence', title: '证据选题', itemIds: ['i1'], rationale: '忽略' })
    assert.equal(g3.generated, 1)
    assert.equal(g3.topics[0].origin.mode, 'evidence')
    assert.equal(g3.topics[0].rationale ?? null, null)
    assert.equal(g3.topics[0].evidence[0].item_id, 'i1')
    assert.throws(() => svc.generate({ mode: 'evidence' }), /no evidence found/)

    // manual 路径
    const g4 = svc.generate({ mode: 'manual', title: '手写选题', materialIds: [m2], domainIds: ['d1'], rationale: '忽略' })
    assert.equal(g4.generated, 1)
    assert.equal(g4.topics[0].origin.mode, 'manual')
    assert.deepEqual(g4.topics[0].domains.map((d) => d.id), ['d1'])
    assert.equal(g4.topics[0].domains[0].source, 'manual')
    assert.equal(g4.topics[0].rationale ?? null, null)

    // 候选路径：重算候选池并落证据
    const pool = candidateService.candidates({})
    const itemKey = 'item:i2'
    assert.ok(pool.candidates.some((c) => c.key === itemKey), '候选池应包含未用候选 item:i2')
    assert.equal(pool.candidates.some((c) => c.key === 'item:i1'), false, '已用证据引用的 item:i1 默认不进候选池')
    const g5 = svc.generate({ candidateKeys: [itemKey], title: '候选选题', rationale: '忽略' })
    assert.equal(g5.generated, 1)
    assert.equal(g5.topics[0].origin.mode, 'candidates')
    assert.equal(g5.topics[0].rationale ?? null, null)
    assert.equal(g5.topics[0].evidence[0].item_id, 'i2')
    assert.deepEqual(g5.topics[0].origin.candidateKeys, [itemKey])

    assert.throws(() => svc.generate({ candidateKeys: ['item:missing'] }), (err) => err.code === 'STALE_CANDIDATE'
      && Array.isArray(err.details?.missingKeys) && err.details.missingKeys[0] === 'item:missing')
    assert.throws(() => svc.generate({ candidateKeys: [] }), /candidateKeys is required/)
  } finally { cleanup() }
})

test('topic-service: generate 旧路径空素材池抛出 INVALID_INPUT', () => {
  const { repos, cleanup } = freshDb()
  try {
    const svc = svcOf(repos)
    assert.throws(() => svc.generate({}), /no materials available for topic generation/)
    assert.throws(() => svc.generate({ materialIds: ['missing'] }), /no materials found for topic generation/)
  } finally { cleanup() }
})

test('topic-service: setStatus/rescore/delete/list/stats 兼容行为', () => {
  const { db, repos, cleanup } = freshDb()
  try {
    const svc = svcOf(repos)
    const m1 = seedMaterial(repos, { title: '素材A', text: 'A 内容' })
    const m2 = seedMaterial(repos, { title: '素材B', text: 'B 内容' })
    repos.materials.setTags(m1, ['mat-tag'])
    const t1 = svc.create({ title: '选题一', keywords: ['a'], evidence: [{ materialId: m1, quote: 'q1' }] })
    const t2 = svc.create({ title: '选题二', keywords: ['b'], evidence: [{ materialId: m2, quote: 'q2' }] })

    // 按素材标签过滤（旧行为兼容）
    const byTag = svc.list({ tag: 'mat-tag' })
    assert.equal(byTag.total, 1)
    assert.equal(byTag.items[0].id, t1.id)
    assert.ok((byTag.items[0].evidence[0].tags ?? []).includes('mat-tag'))
    const st = svc.stats({ tag: 'mat-tag' })
    assert.equal(st.materialsTotal, 1)
    assert.equal(st.materialsReferenced, 1)
    assert.equal(st.coverage, 100)
    assert.equal(st.total, 1)
    assert.equal(st.byStatus.idea, 1)
    assert.ok(st.byOrigin.manual >= 1)
    const allStats = svc.stats()
    assert.equal(allStats.total, 2)
    assert.equal(allStats.materialsTotal, 2)
    assert.equal(allStats.materialsReferenced, 2)
    assert.equal(allStats.evidence, 2)

    // setStatus 写状态与事件（usedAt 由事件派生）
    const used = svc.setStatus(t1.id, 'used')
    assert.equal(used.status, 'used')
    assert.ok(repos.topics.lastStatusEventAt(t1.id, 'used'))
    assert.throws(() => svc.setStatus(t1.id, 'bogus'), /invalid topic status/)
    assert.throws(() => svc.setStatus('missing', 'used'), /topic not found/)

    // rescore 批量重算并写库
    repos.topics.update(t2.id, { score_version: 1 })
    assert.equal(svc.explain(t2.id).stale, true)
    const r1 = svc.rescore({ ids: [t2.id, 'missing'] })
    assert.deepEqual(r1, { rescored: 1, ids: [t2.id] })
    assert.equal(svc.explain(t2.id).stale, false)
    assert.equal(svc.get(t2.id).scoreVersion, 2)
    const rAll = svc.rescore()
    assert.equal(rAll.rescored, 2)
    assert.equal(rAll.ids.length, 2)

    // delete 级联证据与归属，事件 topic.delete，不存在 NOT_FOUND
    assert.equal(svc.delete(t2.id).deleted, true)
    assert.throws(() => svc.get(t2.id), /topic not found/)
    assert.equal(repos.topics.listAllEvidence().some((e) => e.topic_id === t2.id), false)
    assert.equal(repos.topicDomains.listByTopic(t2.id).length, 0)
    const delEvents = db.prepare("SELECT COUNT(*) AS n FROM events WHERE type = 'topic.delete'").get().n
    assert.equal(delEvents, 1)
    assert.throws(() => svc.delete(t2.id), /topic not found/)
    assert.throws(() => svc.delete(''), /topic id is required/)
  } finally { cleanup() }
})

test('topic-service: 竞争度同领域计数取近 30 天窗口（8 天前计入、31 天前不计入）', () => {
  const { repos, cleanup } = freshDb()
  try {
    const svc = svcOf(repos)
    repos.domains.create({ id: 'd1', name: 'AI 效率', rule: 'AI', keywords: ['AI'], enabled: true })
    seedItem(repos, { id: 'i1', title: 'AI 工具 测评' })

    const topic = svc.create({ title: 'AI 选题', keywords: ['AI'], evidence: [{ itemId: 'i1', quote: '引用 i1' }] })
    assert.deepEqual(topic.domains.map((d) => d.id), ['d1'], 'auto 归属命中 d1')
    assert.equal(topic.score.breakdown.sameDomainTopics, 0, '暂无同领域其它选题')

    // 8 天前创建的同领域选题：落在近 30 天窗口内
    const recent = repos.topics.create({ title: '8 天前同领域选题', createdAt: '2026-12-23T12:00:00.000Z' })
    repos.topicDomains.setManual(recent, ['d1'], NOW)
    // 31 天前创建的同领域选题：落在近 30 天窗口外
    const old = repos.topics.create({ title: '31 天前同领域选题', createdAt: '2026-11-30T12:00:00.000Z' })
    repos.topicDomains.setManual(old, ['d1'], NOW)
    // archived 的同领域选题：不计入
    const archived = repos.topics.create({ title: '已归档同领域选题', status: 'archived', createdAt: '2026-12-28T12:00:00.000Z' })
    repos.topicDomains.setManual(archived, ['d1'], NOW)

    const fresh = svc.explain(topic.id)
    assert.equal(fresh.fresh.score.breakdown.sameDomainTopics, 1, '8 天前计入、31 天前不计入、archived 不计入、排除本题')

    // 仓储语义：countRecentTopicsByDomains(domainIds, sinceIso, excludeTopicId) 自身不带窗口，窗口由调用方给
    assert.equal(repos.topicDomains.countRecentTopicsByDomains(['d1'], '2026-12-01T12:00:00.000Z'), 2, '30 天窗口=本题+8 天前那一个')
    assert.equal(repos.topicDomains.countRecentTopicsByDomains(['d1'], '2026-12-24T12:00:00.000Z'), 1, '7 天窗口下只剩本题')
    assert.equal(
      repos.topicDomains.countRecentTopicsByDomains(['d1'], '2026-12-01T12:00:00.000Z', topic.id),
      1, '排除本题后为 1',
    )
  } finally { cleanup() }
})

test('topic-service: domainHit 按当前启用领域规则计算，explain 只读反映规则变化', () => {
  const { db, repos, cleanup } = freshDb()
  try {
    const svc = svcOf(repos)
    repos.domains.create({ id: 'd1', name: 'AI 效率', rule: 'AI', keywords: ['AI'], enabled: true })
    seedItem(repos, { id: 'i1', title: 'AI 工具 测评' })

    // 关键词只命中一半 → keywordHit=50，领域命中加 10 分后 relevance=60（未命中为 50）
    const topic = svc.create({ title: '选题 A', keywords: ['AI', '效率'], evidence: [{ itemId: 'i1', quote: '引用 i1' }] })
    assert.equal(topic.score.breakdown.fitBonus.domainHit, true, '当前启用领域规则命中证据文本')
    assert.equal(topic.score.relevance, 60)
    assert.deepEqual(topic.score.breakdown.matchedDomains.map((d) => d.domainId), ['d1'], 'matchedDomains 来自 topic_domains 快照')
    const domainReason = topic.reasons.find((r) => r.type === 'domain')
    assert.ok(domainReason, 'domain 理由按当前规则命中生成')
    assert.match(domainReason.text, /命中关注领域「AI 效率」/)
    assert.equal(domainReason.refs.domainId, 'd1')

    const storedRow = repos.topics.getById(topic.id)
    const domRowsBefore = repos.topicDomains.listByTopic(topic.id)

    const ex0 = svc.explain(topic.id)
    assert.equal(ex0.stale, false)
    assert.equal(ex0.fresh.score.breakdown.fitBonus.domainHit, true)

    // 改领域关键词（不再命中）→ fresh 评分变化、stale=true、stored 不变、归属快照不变
    repos.domains.update('d1', { rule: '大模型' })
    const eventsBefore = db.prepare('SELECT COUNT(*) AS n FROM events').get().n
    const ex1 = svc.explain(topic.id)
    assert.equal(ex1.stale, true, '规则变化后快照过期')
    assert.equal(ex1.fresh.score.breakdown.fitBonus.domainHit, false)
    assert.equal(ex1.fresh.score.relevance, ex0.fresh.score.relevance - 10)
    assert.notEqual(ex1.fresh.score.total, ex0.fresh.score.total)
    assert.deepEqual(ex1.stored.score, topic.score, 'stored 不变')
    assert.deepEqual(repos.topicDomains.listByTopic(topic.id), domRowsBefore, '只读 explain 不改归属快照')
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM events').get().n, eventsBefore, '只读 explain 不写事件')
    assert.equal(repos.topics.getById(topic.id).score_json, storedRow.score_json, '只读 explain 不写库')

    // 禁用领域 → 同样不命中
    repos.domains.update('d1', { enabled: false })
    const ex2 = svc.explain(topic.id)
    assert.equal(ex2.stale, true)
    assert.equal(ex2.fresh.score.breakdown.fitBonus.domainHit, false)

    // 规则改回 → fresh 与 stored 一致、stale=false
    repos.domains.update('d1', { rule: 'AI', enabled: true })
    const ex3 = svc.explain(topic.id)
    assert.equal(ex3.stale, false)
    assert.equal(ex3.fresh.score.breakdown.fitBonus.domainHit, true)
    assert.deepEqual(ex3.fresh.score, ex3.stored.score)

    // rescore 写回后一致
    const r = svc.rescore({ ids: [topic.id] })
    assert.deepEqual(r, { rescored: 1, ids: [topic.id] })
    const ex4 = svc.explain(topic.id)
    assert.equal(ex4.stale, false)
    assert.deepEqual(ex4.stored.score, ex4.fresh.score)
    assert.equal(svc.get(topic.id).score.breakdown.fitBonus.domainHit, true)
  } finally { cleanup() }
})

test('topic-service: 领域平台限制在证据缺少平台时仍生效', () => {
  const { repos, cleanup } = freshDb()
  try {
    const svc = svcOf(repos)
    const m1 = seedMaterial(repos, { title: 'AI 工具整理', text: 'AI 工具整理正文', platform: null })
    repos.domains.create({ id: 'd1', name: 'B站 AI', rule: 'AI', keywords: ['AI'], platforms: ['bilibili'], enabled: true })

    // 证据（素材）没有平台：受限平台领域不因证据缺平台而被视为不受平台限制
    const t1 = svc.create({ title: 'AI 工具选题', keywords: ['AI'], evidence: [{ materialId: m1, quote: '引用' }] })
    assert.equal(t1.score.breakdown.fitBonus.domainHit, false, '受限平台领域不因证据缺平台而命中')
    assert.deepEqual(t1.domains, [], '自动归属同样不命中受限平台领域')

    // 无平台限制的领域仍命中
    repos.domains.create({ id: 'd2', name: '通用 AI', rule: 'AI', keywords: ['AI'], enabled: true })
    const t2 = svc.create({ title: 'AI 工具选题2', keywords: ['AI'], evidence: [{ materialId: m1, quote: '引用' }] })
    assert.equal(t2.score.breakdown.fitBonus.domainHit, true, '无平台限制的领域仍命中')
    assert.deepEqual(t2.score.breakdown.matchedDomains.map((d) => d.domainId), ['d2'])

    // 证据平台命中受限领域时正常命中
    seedItem(repos, { id: 'i1', title: 'AI 剪辑 技巧', platform: 'bilibili' })
    const t3 = svc.create({ title: 'AI 剪辑选题', keywords: ['AI'], evidence: [{ itemId: 'i1', quote: '引用' }] })
    assert.equal(t3.score.breakdown.fitBonus.domainHit, true)
    assert.deepEqual(t3.score.breakdown.matchedDomains.map((d) => d.domainId), ['d1', 'd2'])
  } finally { cleanup() }
})

test('topic-service: 旧调用 golden 回归（以 HEAD 行为为准）', () => {
  const { repos, cleanup } = freshDb()
  try {
    const svc = svcOf(repos)
    const m1 = seedMaterial(repos, { title: '效率工具测评', text: '效率 工具 方法' })
    const m2 = seedMaterial(repos, { title: '第二素材', text: '第二 正文' })

    // 旧素材路径：rationale 入参被忽略，落固定模板
    const g = svc.generate({ materialIds: [m1], rationale: '我的个人理由' })
    assert.equal(g.generated, 1)
    assert.equal(g.topics[0].rationale, '由素材「效率工具测评」生成；四维加权：0.35×相关度 + 0.25×新鲜度 + 0.25×热度 + 0.15×(100−竞争度)')

    // addEvidence：返回证据 id（{id, topicId}），不返回整个选题；评分仍在事务内重算
    const topic = svc.create({ title: '选题一', keywords: ['工具'], evidence: [{ materialId: m1, quote: '第一条引用' }] })
    const res = svc.addEvidence(topic.id, { materialId: m2, quote: '第二条引用' })
    assert.deepEqual(Object.keys(res).sort(), ['id', 'topicId'])
    assert.equal(res.topicId, topic.id)
    assert.equal(typeof res.id, 'number')
    const after = svc.get(topic.id)
    assert.equal(after.evidence.length, 2)
    assert.equal(after.score.version, 2)
    assert.equal(after.brief.evidenceCount, 2)
  } finally { cleanup() }
})

test('topic-service: methods/method 读取注册技能；candidates/context 委托与未注入报错', () => {
  const { repos, cleanup } = freshDb()
  try {
    const svc = svcOf(repos)
    const list = svc.methods()
    assert.ok(Array.isArray(list) && list.length >= 1)
    for (const s of list) { assert.equal(typeof s.name, 'string'); assert.equal(typeof s.description, 'string') }
    const first = svc.method(list[0].name)
    assert.equal(first.name, list[0].name)
    assert.equal(typeof first.content, 'string')
    assert.throws(() => svc.method('nope'), (err) => err.code === 'NOT_FOUND' && /method not found/.test(err.message))
    assert.throws(() => svc.method(''), /method name is required/)

    // 未注入：清晰报错
    assert.throws(() => svc.candidates({}), (err) => err.code === 'INVALID_INPUT' && /candidateService is not configured/.test(err.message))
    assert.throws(() => svc.context({}), (err) => err.code === 'INVALID_INPUT' && /ideationService is not configured/.test(err.message))

    // 注入：透传参数与结果
    const calls = []
    const svc2 = svcOf(repos, {
      candidateService: { candidates(p) { calls.push(['candidates', p]); return { candidates: [], total: 0, windowHours: p.windowHours } } },
      ideationService: { context(p) { calls.push(['context', p]); return { profile: {}, hot: {} } } },
    })
    const cp = { windowHours: 24, domainId: 'd1' }
    assert.deepEqual(svc2.candidates(cp), { candidates: [], total: 0, windowHours: 24 })
    const ip = { candidateLimit: 5, historyLimit: 10 }
    assert.deepEqual(svc2.context(ip), { profile: {}, hot: {} })
    assert.deepEqual(calls, [['candidates', cp], ['context', ip]])
  } finally { cleanup() }
})
