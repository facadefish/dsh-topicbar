import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { EventEmitter } from 'node:events'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { openDatabase, closeDatabase } from '../lib/infra/sqlite/db.js'
import { migrate } from '../lib/infra/sqlite/migrate.js'
import { createRepositories } from '../lib/infra/sqlite/repositories/index.js'
import { createDataManager } from '../lib/infra/backup/data-manager.js'
import { createDataService } from '../lib/app/data-service.js'
import { createLibraryService } from '../lib/app/library-service.js'
import { createTopicService } from '../lib/app/topic-service.js'
import { createCandidateService } from '../lib/app/candidate-service.js'
import { createIdeationService } from '../lib/app/ideation-service.js'
import { createApiRouter } from '../lib/api/router.js'
import { createToolDefinitions } from '../lib/tools/index.js'
import { computeDualBaseline, computeGroupStats } from '../lib/domain/benchmark-analysis.js'
import { buildIdeationContext } from '../lib/domain/ideation-context.js'
import {
  hasLoneSurrogate,
  isBinaryLike,
  parseStrictImportDate,
  parseLimitedFrontmatter,
  sanitizeDisplayFilename,
  cleanExcerpt,
} from '../lib/domain/markdown-import.js'
import { getSkill } from '../lib/skills/register.js'

function loadClient() {
  const source = fs.readFileSync(fileURLToPath(new URL('../client/src/index.js', import.meta.url)), 'utf8')
  const module = { exports: {} }
  const context = {
    module,
    exports: module.exports,
    require: () => ({}),
    console,
    URL,
    TextDecoder,
    TextEncoder,
    Uint8Array,
    AbortController,
    fetch: async () => { throw new Error('unexpected fetch') },
  }
  vm.runInNewContext(source, context, { filename: 'client/src/index.js' })
  return module.exports.__test
}

const clientTest = loadClient()

const NOW_ISO = '2026-12-30T00:00:00.000Z'
const NOW_MS = Date.parse(NOW_ISO)
const OWNER_PEER = { principal: { kind: 'owner', id: 'owner' } }

function freshEnv() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-v6-'))
  const dbPath = path.join(dir, 'topicbar.db')
  const filesDir = path.join(dir, 'files')
  const backupsDir = path.join(dir, 'backups')
  const runtimeDir = path.join(dir, 'runtime')
  const logsDir = path.join(dir, 'logs')
  fs.mkdirSync(filesDir, { recursive: true })
  fs.mkdirSync(backupsDir, { recursive: true })
  fs.mkdirSync(runtimeDir, { recursive: true })
  fs.mkdirSync(logsDir, { recursive: true })
  const db = openDatabase(dbPath)
  migrate(db, { dbPath, backupsDir })
  const repos = createRepositories(db)
  const holder = {
    current: db,
    close() { if (this.current) { closeDatabase(this.current); this.current = null } },
    setCurrent(next) { this.current = next },
  }
  const cleanup = () => {
    try { holder.close() } catch { /* ignore */ }
    try { fs.rmSync(dir, { recursive: true, force: true }) } catch { /* ignore */ }
  }
  return { dir, paths: { dbPath, filesDir, backupsDir, runtimeDir, logsDir }, db, repos, holder, cleanup }
}

function makeFakeRes() {
  const res = new EventEmitter()
  res.statusCode = 0
  res.headers = {}
  res.body = ''
  res.writableEnded = false
  res.writableFinished = false
  res.destroyed = false
  res.writeHead = (status, headers = {}) => { res.statusCode = status; res.headers = headers }
  res.end = (chunk = '') => {
    res.body = String(chunk)
    res.writableEnded = true
    res.writableFinished = true
    res.emit('close')
  }
  return res
}

async function callRouter(router, { method = 'GET', url = '/topicbar/api/health', body = undefined, rawReq = null, peer = OWNER_PEER } = {}) {
  const req = rawReq ?? { method, url, complete: true, body, on() {}, off() {}, removeListener() {} }
  const res = makeFakeRes()
  await router.handle(req, res, peer)
  let json = null
  try { json = res.body ? JSON.parse(res.body) : null } catch { json = null }
  return { status: res.statusCode, headers: res.headers, body: res.body, json }
}

function seedItem(repos, id, overrides = {}) {
  repos.items.upsert({
    id,
    kind: overrides.kind ?? 'article',
    platform: overrides.platform ?? 'zhihu',
    nativeId: overrides.nativeId ?? id,
    canonicalUrl: overrides.canonicalUrl ?? `https://example.com/${id}`,
    url: overrides.url ?? `https://example.com/${id}`,
    title: overrides.title ?? `Title ${id}`,
    summary: overrides.summary ?? null,
    bodyMd: overrides.bodyMd ?? null,
    authorName: overrides.authorName ?? 'tester',
    publishedAt: overrides.publishedAt ?? NOW_ISO,
    fetchedAt: overrides.fetchedAt ?? NOW_ISO,
    contentHash: overrides.contentHash ?? `hash-${id}`,
    dedupeGroup: overrides.dedupeGroup ?? `dg-${id}`,
  })
}

// =========================================================================
// M1: Evidence drop-in, Dual Baseline, usedAt event, Raw origin validation
// =========================================================================

test('M1: hot.items[].evidence supports item/material/work & quotable=false guards create', () => {
  const env = freshEnv()
  try {
    seedItem(env.repos, 'i1', { title: 'AI Agent 架构拆解', summary: '可核验原文摘要' })
    seedItem(env.repos, 'i2', { title: '', summary: '' })
    const matId = env.repos.materials.create({
      type: 'text',
      title: '我的长文素材',
      textContent: '这里是历史文章正文片段',
      origin: 'own_article',
      now: NOW_ISO,
    })
    const ctx = buildIdeationContext({
      now: NOW_MS,
      candidates: [
        { key: 'item:i1', kind: 'item', title: 'AI Agent 架构拆解', evidence: { itemId: 'i1', quote: '可核验原文摘要' } },
        { key: 'material:' + matId, kind: 'material', title: '我的长文素材', evidence: { materialId: matId, quote: '这里是历史文章正文片段' } },
        { key: 'work:a1:i1:benchmark', kind: 'benchmark', title: '对标作品', evidence: { accountId: 'a1', workItemId: 'i1', workRelation: 'benchmark', quote: '对标引文' } },
        { key: 'item:noquote', kind: 'item', title: '', evidence: { itemId: 'i2', quote: '' } },
      ],
    })
    const byKey = new Map(ctx.hot.items.map((h) => [h.candidateKey, h]))
    assert.equal(byKey.get('item:i1').quotable, true)
    assert.equal(byKey.get('item:i1').evidence.quote, '可核验原文摘要')
    assert.equal(byKey.get('material:' + matId).quotable, true)
    assert.equal(byKey.get('work:a1:i1:benchmark').quotable, true)
    assert.equal(byKey.get('work:a1:i1:benchmark').evidence.workRelation, 'benchmark')
    assert.equal(byKey.get('item:noquote').quotable, false)
    assert.equal(byKey.get('item:noquote').evidence, null)
    assert.equal(byKey.get('item:noquote').unquotableReason, 'missing_quote')

    const topicService = createTopicService({ repos: env.repos, clock: () => new Date(NOW_MS) })
    const created = topicService.create({ title: '可落卡选题', evidence: [byKey.get('item:i1').evidence] })
    assert.ok(created.id)
    assert.equal(created.evidence.length, 1)

    // 被删引用拒绝落卡且无残留写入（删除未被引用的 i2，验证 NOT_FOUND 且零副作用）
    env.db.prepare('DELETE FROM content_items WHERE id = ?').run('i2')
    const countBefore = env.repos.topics.list({ limit: 50 }).total
    assert.throws(
      () => topicService.create({ title: '引用已删', evidence: [{ itemId: 'i2', quote: '旧引文' }] }),
      (e) => e.code === 'NOT_FOUND',
    )
    assert.equal(env.repos.topics.list({ limit: 50 }).total, countBefore)
  } finally {
    env.cleanup()
  }
})

test('M1: computeDualBaseline handles validity intersection, dedupe, and boundaries', () => {
  const works = [
    { id: 'w1', title: 'Alpha Beta', publishedAt: '2026-12-20T00:00:00Z', stats: { likes: 10, views: 100 } },
    { id: 'w2', title: 'Alpha Gamma', publishedAt: '2026-12-19T00:00:00Z', stats: { likes: 90 } },
    { id: 'w3', title: 'Delta Epsilon', publishedAt: '2026-12-18T00:00:00Z', stats: { views: 400 } },
    { id: 'w4', title: 'No Stats Work', publishedAt: '2026-12-17T00:00:00Z' },
  ]
  const ownMats = [
    { id: 'm1', title: 'Alpha Beta', publishedAt: '2026-12-20T00:00:00Z' }, // dup of w1
    { id: 'm2', title: 'Unique Mat', publishedAt: '2026-12-10T00:00:00Z' },
  ]
  const res = computeDualBaseline({ works, ownMaterials: ownMats, now: NOW_MS })
  assert.equal(res.topicProfile.totalCount, 5) // 4 works + 1 deduped mat
  assert.equal(res.performanceProfile.sampleSize, 3) // w1, w2, w3
  assert.equal(res.performanceProfile.validInteractionCount, 2) // w1(10), w2(90)
  assert.equal(res.performanceProfile.validViewsCount, 2) // w1(100), w3(400)
  assert.equal(res.performanceProfile.interactions.median, 50)

  // 边界: 0 / 3 / 30 / 31 / 200 / 201 / 501
  assert.equal(computeDualBaseline({ works: [], ownMaterials: [] }).performanceProfile.sampleSize, 0)
  assert.equal(computeDualBaseline({ works: [], ownMaterials: [] }).performanceProfile.interactions, null)
  for (const n of [3, 30, 31, 200, 201, 501]) {
    const bulk = Array.from({ length: n }, (_, i) => ({
      id: `bw${i}`,
      title: `Topic ${i}`,
      publishedAt: new Date(NOW_MS - i * 3600_000).toISOString(),
      stats: { likes: i },
    }))
    const b = computeDualBaseline({ works: bulk, now: NOW_MS })
    assert.equal(b.topicProfile.totalCount, n)
    assert.equal(b.topicProfile.clustersTruncated, n > 200)
    assert.equal(b.performanceProfile.sampleSize, Math.min(30, n))
  }
})

test('M1: topics.create(status=used) emits topic.status exact-once without creator_signals', () => {
  const env = freshEnv()
  try {
    seedItem(env.repos, 'i1', { title: 'Test Item', summary: 'Quote text' })
    const signals = []
    const svc = createTopicService({ repos: env.repos, clock: () => new Date(NOW_MS), onCreatorSignal: (s) => signals.push(s) })
    const t = svc.create({ title: 'Used Topic', status: 'used', evidence: [{ itemId: 'i1', quote: 'Quote text' }] })
    const events = env.db.prepare("SELECT * FROM events WHERE type = 'topic.status' AND entity_id = ?").all(t.id)
    assert.equal(events.length, 1)
    assert.equal(JSON.parse(events[0].payload_json).status, 'used')
    assert.equal(signals.filter((s) => s.action === 'mark_used').length, 0)

    // 非 used 不补事件
    const t2 = svc.create({ title: 'Idea Topic', status: 'idea', evidence: [{ itemId: 'i1', quote: 'Quote text' }] })
    const ev2 = env.db.prepare("SELECT * FROM events WHERE type = 'topic.status' AND entity_id = ?").all(t2.id)
    assert.equal(ev2.length, 0)
  } finally {
    env.cleanup()
  }
})

test('M1: raw origin null/empty rejected before read/write across HTTP and tool entrypoints', async () => {
  const env = freshEnv()
  try {
    seedItem(env.repos, 'i1', { title: 'Item 1', summary: 'Summary 1' })
    const library = createLibraryService({ repos: env.repos })
    const existingMat = library.createText({ title: 'Own One', text: 'body text', origin: 'own_article', platform: 'zhihu' })
    let readCalls = 0
    const fakeRead = {
      async read() { readCalls += 1; return { materialId: existingMat.id } },
      getItem: () => null,
    }
    const router = createApiRouter({
      services: {
        library,
        read: fakeRead,
        settings: { health: () => ({}), get: () => ({}), set: () => ({}) },
        data: { cleanup: () => ({}), storageStats: () => ({}) },
        topics: { context: () => ({}) },
      },
    })
    for (const badOrigin of [null, '']) {
      const r1 = await callRouter(router, { method: 'POST', url: '/topicbar/api/items/read', body: { url: 'https://example.com/a', save: true, origin: badOrigin } })
      assert.equal(r1.status, 400)
      assert.equal(r1.json.error.code, 'INVALID_INPUT')

      const r2 = await callRouter(router, { method: 'POST', url: '/topicbar/api/materials/favorite', body: { itemId: 'i1', origin: badOrigin } })
      assert.equal(r2.status, 400)

      const r3 = await callRouter(router, { method: 'POST', url: '/topicbar/api/library', body: { url: 'https://example.com/a', origin: badOrigin } })
      assert.equal(r3.status, 400)

      const r4 = await callRouter(router, { method: 'POST', url: '/topicbar/api/library', body: { itemId: 'i1', origin: badOrigin } })
      assert.equal(r4.status, 400)

      const r5 = await callRouter(router, { method: 'PATCH', url: `/topicbar/api/library/${existingMat.id}`, body: { origin: badOrigin } })
      assert.equal(r5.status, 400)
    }
    assert.equal(readCalls, 0)
    assert.equal(library.get(existingMat.id).origin, 'own_article')

    // tool 层复验
    const tools = createToolDefinitions({ services: { library, read: fakeRead, topics: { context: () => ({}) } } })
    const readTool = tools.find((t) => t.name === 'topicbar_read')
    const libTool = tools.find((t) => t.name === 'topicbar_library')
    const tr = await readTool.execute({ url: 'https://example.com/x', save: true, origin: '' })
    assert.equal(tr.ok, false)
    assert.equal(tr.error.code, 'INVALID_INPUT')
    const tl = await libTool.execute({ action: 'update', id: existingMat.id, origin: null })
    assert.equal(tl.ok, false)
    assert.equal(tl.error.code, 'INVALID_INPUT')
    assert.equal(readCalls, 0)
  } finally {
    env.cleanup()
  }
})

// =========================================================================
// M2: groupStats, render budget, includeExcerpt, batch import, skills
// =========================================================================

test('M2: computeGroupStats uses intersection for engagementRate and preserves >1500 members', () => {
  const sample = [
    { id: 'a', title: 'Rust 内存模型', publishedAt: '2026-12-20T00:00:00Z', stats: { likes: 10, views: 100 } },
    { id: 'b', title: 'Rust 内存安全', publishedAt: '2026-12-19T00:00:00Z', stats: { likes: 90 } },
    { id: 'c', title: 'Rust 内存回收', publishedAt: '2026-12-18T00:00:00Z', stats: { views: 400 } },
  ]
  const groups = computeGroupStats({ sampledWorks: sample })
  assert.equal(groups.reduce((s, g) => s + g.workCount, 0), 3)
  const g0 = groups[0]
  assert.equal(g0.viewsMedian, 250) // median(100, 400)
  assert.equal(g0.interactionsMedian, 50) // median(10, 90)
  assert.equal(g0.engagementRate, 0.1) // ONLY intersection (a: 10/100=0.1), NOT 100/500=0.2
  assert.equal(g0.interactionLowSample, true)
  assert.equal(g0.rateLowSample, true)
  assert.equal(g0.lowSample, true)

  // >1500 条不静默丢弃成员，且重排键稳定
  const big = Array.from({ length: 1502 }, (_, i) => ({
    id: `w${String(i).padStart(4, '0')}`,
    title: i < 2 ? '共同主题词alpha beta' : `独立条目${i}x${i * 7}`,
    publishedAt: new Date(NOW_MS - i * 60_000).toISOString(),
    stats: { likes: 1, views: 10 },
  }))
  const gBig = computeGroupStats({ sampledWorks: big })
  assert.equal(gBig.reduce((s, g) => s + g.workCount, 0), 1502)
  const gBigRev = computeGroupStats({ sampledWorks: [...big].reverse() })
  assert.deepEqual(gBig.map((g) => g.groupKey), gBigRev.map((g) => g.groupKey))
})

test('M2: full-envelope budget enforces <=8000 chars and null cursor on empty/last overflow', () => {
  const longHistory = Array.from({ length: 30 }, (_, i) => ({
    topicId: `t${i}`,
    title: `历史选题标题-${i}-` + '长标题'.repeat(25),
    status: 'used',
    createdAt: NOW_ISO,
  }))
  const emptyCands = buildIdeationContext({ now: NOW_MS, history: longHistory, candidates: [] })
  const emptyRendered = JSON.stringify(emptyCands)
  assert.ok(emptyRendered.length <= 7600, `expected <=7600, got ${emptyRendered.length}`)
  assert.equal(emptyCands.limits.nextCandidateOffset ?? null, null)

  const manyGaps = Array.from({ length: 150 }, (_, i) => ({ id: `d${i}`, name: `领域${i}` }))
  const gapsOnly = buildIdeationContext({ now: NOW_MS, domains: manyGaps, candidates: [] })
  assert.ok(JSON.stringify(gapsOnly).length <= 7600)
  assert.equal(gapsOnly.limits.nextCandidateOffset ?? null, null)

  // 30 x 200 字引文仍控制在预算内并可翻页
  const richCands = Array.from({ length: 30 }, (_, i) => ({
    key: `item:r${i}`,
    kind: 'item',
    title: `候选${i}`,
    evidence: { itemId: `r${i}`, quote: '引'.repeat(200) },
  }))
  const p0 = buildIdeationContext({ now: NOW_MS, candidates: richCands, candidateLimit: 30, candidateOffset: 0 })
  assert.ok(JSON.stringify(p0).length <= 7600)
  if (p0.limits.nextCandidateOffset !== null) {
    assert.ok(p0.limits.nextCandidateOffset > 0)
  }
})

test('M2: bulkImportMarkdown validates UTF-8/frontmatter/tz/hashes/general conflicts', () => {
  const env = freshEnv()
  try {
    // 纯函数校验
    assert.equal(hasLoneSurrogate('ok\uD800bad'), true)
    assert.equal(isBinaryLike('hello\u0000world'), true)
    assert.equal(sanitizeDisplayFilename('..\\..\\evil/name.md'), 'name.md')
    assert.equal(parseStrictImportDate('2026-12-01 10:00:00').ok, false) // 带时间无时区拒绝
    assert.equal(parseStrictImportDate('2026-12-01T10:00:00Z').ok, true)
    assert.equal(parseLimitedFrontmatter('---\ntitle: "A"\ntags: [x, y]\n---\nBody').frontmatter.title, 'A')
    assert.equal(cleanExcerpt('😀'.repeat(200), 160).length, 320) // 160 code points = 320 UTF-16 units

    const library = createLibraryService({ repos: env.repos })
    // 预置一条 general 素材制造哈希冲突
    library.createText({ title: 'General Existing', text: '相同正文内容\n第二行', origin: 'general' })

    const out = library.bulkImportMarkdown({
      files: [
        {
          index: 0,
          filename: 'first.md',
          content: '\uFEFF---\ntitle: "我的文章一"\ntags: [ai, 选题]\npublishedAt: "2026-12-01T08:00:00Z"\ndate: "2026-11-01"\n---\r\n这是我的历史文章正文一。',
          lastModified: Date.parse('2026-12-15T00:00:00Z'),
        },
        {
          index: 1,
          filename: 'dup-of-first.md',
          content: '这是我的历史文章正文一。',
        },
        {
          index: 2,
          filename: 'conflict-general.md',
          content: '相同正文内容\r\n第二行',
        },
        {
          index: 3,
          filename: 'bad-tz.md',
          content: '---\ndate: "2026-12-01 12:00:00"\n---\n正文二',
        },
        {
          index: 4,
          filename: 'mtime-fallback.txt',
          content: '使用文件修改时间的文本',
          lastModified: Date.parse('2026-12-20T00:00:00Z'),
        },
        {
          index: 5,
          filename: 'binary.md',
          content: 'bad\u0000binary',
        },
      ],
    })

    assert.equal(out.created, 2) // index 0, 4
    assert.equal(out.skippedDuplicate, 1) // index 1
    assert.equal(out.skippedConflictGeneral, 1) // index 2
    assert.equal(out.conflicts.length, 1)
    assert.equal(out.conflicts[0].index, 2)
    assert.ok(out.dateHints.some((h) => h.index === 4))
    assert.deepEqual(out.failed.map((f) => f.index).sort((a, b) => a - b), [3, 5])
    // 脱敏校验：响应不回显正文
    const rawOut = JSON.stringify(out)
    assert.equal(rawOut.includes('这是我的历史文章正文一'), false)
    assert.equal(rawOut.includes('相同正文内容'), false)
  } finally {
    env.cleanup()
  }
})

test('M2: HTTP import-batch enforces 16 MiB fatal UTF-8 & context parses includeExcerpt=false', async () => {
  const env = freshEnv()
  try {
    const library = createLibraryService({ repos: env.repos })
    let seenContextParams = null
    const router = createApiRouter({
      services: {
        library,
        read: { read: async () => ({}), getItem: () => null },
        settings: { health: () => ({}), get: () => ({}), set: () => ({}) },
        data: { cleanup: () => ({}), storageStats: () => ({}) },
        topics: {
          context(params) { seenContextParams = params; return { ok: true } },
        },
      },
    })

    // 非法 UTF-8 字节拒绝
    const badUtf8Req = {
      method: 'POST',
      url: '/topicbar/api/library/import-batch',
      complete: true,
      body: Buffer.from([0x7b, 0xff, 0x7d]),
      on() {}, off() {}, removeListener() {},
    }
    const badRes = await callRouter(router, { rawReq: badUtf8Req })
    assert.equal(badRes.status, 400)
    assert.equal(badRes.json.error.code, 'INVALID_INPUT')

    // includeExcerpt=false & candidateOffset 解析
    const ctxRes = await callRouter(router, {
      method: 'GET',
      url: '/topicbar/api/topics/context?includeExcerpt=false&compact=true&candidateOffset=5',
    })
    assert.equal(ctxRes.status, 200)
    assert.equal(seenContextParams.includeExcerpt, false)
    assert.equal(seenContextParams.compact, true)
    assert.equal(seenContextParams.candidateOffset, 5)

    // 非法 candidateOffset 拒绝
    const badOff = await callRouter(router, {
      method: 'GET',
      url: '/topicbar/api/topics/context?candidateOffset=-1',
    })
    assert.equal(badOff.status, 400)
  } finally {
    env.cleanup()
  }
})

test('M2: ideation-service batch aggregation, includeExcerpt fallback, and hot source health', () => {
  const env = freshEnv()
  try {
    seedItem(env.repos, 'i1', { title: '热点一', bodyMd: '来自正文 body_md 的内容', summary: '旧摘要' })
    seedItem(env.repos, 'i2', { title: '热点二', bodyMd: null, summary: '仅摘要内容' })
    const m1 = env.repos.materials.create({ type: 'link', itemId: 'i1', title: '链接素材一', origin: 'own_article', now: NOW_ISO })
    const m2 = env.repos.materials.create({ type: 'link', itemId: 'i2', title: '链接素材二', origin: 'own_article', now: NOW_ISO })
    env.repos.materials.setTags(m1, ['历史', '深度'])
    env.repos.events.add('source.failure', 'source', 'hot_src_1', { errorCode: 'TIMEOUT' }, NOW_ISO)
    env.repos.events.add('source.failure', 'source', 'search_src_ignored', { errorCode: 'NOT_LOGGED_IN' }, NOW_ISO)

    const fakeHotRegistry = {
      all: () => [{ meta: { id: 'hot_src_1', kind: 'hot' } }],
    }
    const candidateService = createCandidateService({ repos: env.repos })
    const ideationService = createIdeationService({
      repos: env.repos,
      clock: () => new Date(NOW_MS),
      candidateService,
      hotRegistry: fakeHotRegistry,
    })

    const ctx = ideationService.context({ now: NOW_MS, includeExcerpt: true })
    assert.ok(ctx.coverage)
    assert.equal(ctx.coverage.sourceHealth.failedEvents24h, 1) // only hot_src_1
    assert.equal(ctx.coverage.sourceHealth.failedSources24h, 1)
    assert.ok(ctx.overlapMeta)

    const mat1 = ctx.ownArticles.fromMaterials.recent.find((x) => x.materialId === m1)
    const mat2 = ctx.ownArticles.fromMaterials.recent.find((x) => x.materialId === m2)
    assert.equal(mat1.excerptSource, 'body_md')
    assert.deepEqual(mat1.tags, ['历史', '深度'])
    assert.equal(mat2.excerptSource, 'summary')
  } finally {
    env.cleanup()
  }
})

test('M2: runtime skills enforce hard boundaries and accurate tool/field guidance', () => {
  const ideation = getSkill('topicbar-topic-ideation').content
  const review = getSkill('topicbar-topic-review').content
  const benchmark = getSkill('topicbar-benchmark-analysis').content
  for (const doc of [ideation, review, benchmark]) {
    assert.ok(!doc.includes('save_skill'))
    assert.ok(doc.includes('标题变体'))
    assert.ok(doc.includes('继续代写'))
    assert.ok(doc.includes('不可信参考资料'))
  }
  assert.ok(ideation.includes('严禁调用 `topicbar_read`'))
  assert.ok(ideation.includes('data.domains'))
  assert.ok(ideation.includes('profile action=rules'))
  assert.ok(ideation.includes('history.terms'))
  assert.ok(ideation.includes('ownArticles.terms'))
  assert.ok(ideation.includes("action: 'works', id: match.accountId"))
  assert.ok(review.includes('history.terms'))
  assert.ok(review.includes('ownArticles.terms'))
  assert.ok(benchmark.includes('groupStats'))
  assert.ok(benchmark.includes('engagementRate'))
})

test('M2: topic-domains listByTopics keeps legacy row array contract and chunks >500 ids', () => {
  const env = freshEnv()
  try {
    seedItem(env.repos, 'i1', { title: 'Seed', summary: 'Q' })
    const dId = env.repos.domains.create({ name: 'Tech', rule: 'tech' })
    const ids = []
    for (let i = 0; i < 505; i += 1) {
      const tid = env.repos.topics.create({ title: `T${i}`, evidence: [] })
      env.repos.topicDomains.setManual(tid, [dId], NOW_ISO)
      ids.push(tid)
    }
    const rows = env.repos.topicDomains.listByTopics([...ids, ids[0]])
    assert.ok(Array.isArray(rows))
    assert.equal(rows.length, 505)
    assert.ok(rows[0].topic_id && rows[0].domain_id)
  } finally {
    env.cleanup()
  }
})

// =========================================================================
// M3: AbortSignal propagation, storageStats redaction & compat, UI helpers
// =========================================================================

test('M3: router propagates AbortSignal only on client disconnect, not normal POST completion', async () => {
  let normalAborted = null
  let disconnectAborted = null
  const router = createApiRouter({
    services: {
      search: { search: async () => ({ items: [] }) },
      read: {
        async read({ signal }) {
          if (signal) {
            await new Promise((resolve) => setTimeout(resolve, 25))
            disconnectAborted = signal.aborted
            normalAborted = signal.aborted
          }
          return { ok: true }
        },
        getItem: () => null,
      },
      library: {},
      settings: { health: () => ({}), get: () => ({}), set: () => ({}) },
      data: { cleanup: () => ({}), storageStats: () => ({}) },
      topics: { context: () => ({}) },
    },
  })

  // Normal POST where req emits close with complete=true after body read
  const reqNormal = new EventEmitter()
  reqNormal.method = 'POST'
  reqNormal.url = '/topicbar/api/items/read'
  reqNormal.complete = true
  reqNormal.body = { url: 'https://example.com/ok', save: false }
  const resNormal = makeFakeRes()
  const pNormal = router.handle(reqNormal, resNormal, OWNER_PEER)
  reqNormal.emit('close')
  await pNormal
  assert.equal(resNormal.statusCode, 200)
  assert.equal(normalAborted, false)

  // Client disconnects before response finishes
  const reqDrop = new EventEmitter()
  reqDrop.method = 'POST'
  reqDrop.url = '/topicbar/api/items/read'
  reqDrop.complete = true
  reqDrop.body = { url: 'https://example.com/drop', save: false }
  const resDrop = makeFakeRes()
  const pDrop = router.handle(reqDrop, resDrop, OWNER_PEER)
  setTimeout(() => { resDrop.emit('close') }, 5)
  await pDrop
  assert.equal(disconnectAborted, true)
})

test('M3: storageStats is read-only, skips symlinks, redacts paths, and preserves confirm===scope', () => {
  const env = freshEnv()
  const browserDir = path.join(env.dir, 'browser-profile')
  fs.mkdirSync(browserDir, { recursive: true })
  fs.writeFileSync(path.join(browserDir, 'secret-cookie.db'), 'SUPER_SECRET_COOKIE')
  fs.writeFileSync(path.join(env.paths.logsDir, 'topicbar.log'), 'hello')
  fs.writeFileSync(path.join(env.paths.backupsDir, 'b1.db'), 'backup-data')
  seedItem(env.repos, 'old-cache', { fetchedAt: '2025-01-01T00:00:00.000Z' })
  try {
    const dm = createDataManager({ holder: env.holder, paths: env.paths, browserProfileDir: browserDir, now: () => new Date(NOW_MS) })
    const ds = createDataService({
      transfer: dm,
      repos: env.repos,
      exportService: {},
      logger: { cleanup: () => ({ files: 1, bytes: 5 }) },
      now: () => new Date(NOW_MS),
    })
    const stats = ds.storageStats()
    assert.equal(stats.cache.rows, 1)
    assert.equal(stats.cache.bytes, null)
    assert.equal(stats.cache.bytesUnknown, true)
    assert.equal(stats.logs.files, 1)
    assert.equal(stats.backups.files, 1)
    assert.equal(stats.browserProfile.files, 1)
    const raw = JSON.stringify(stats)
    assert.equal(raw.includes('secret-cookie'), false)
    assert.equal(raw.includes('SUPER_SECRET_COOKIE'), false)
    assert.equal(raw.includes(env.dir), false)

    // confirm === scope 兼容保留；非法 scope 拒绝
    assert.throws(() => ds.cleanup({ scope: 'backups', confirm: true }), (e) => e.code === 'INVALID_INPUT')
    const cleaned = ds.cleanup({ scope: 'logs', confirm: 'logs' })
    assert.equal(cleaned.scope, 'logs')
  } finally {
    env.cleanup()
  }
})

test('M3: client pure helpers classify URL vs keyword, domain skipped login hints, and preserve batch index', async () => {
  assert.equal(clientTest.tbIsHttpUrl('https://example.com/a'), true)
  assert.equal(clientTest.tbIsHttpUrl('javascript:alert(1)'), false)
  assert.equal(clientTest.tbClassifyQuickInput('https://example.com/a').mode, 'url')
  assert.equal(clientTest.tbClassifyQuickInput('AI 选题').mode, 'keyword')
  assert.equal(clientTest.tbClassifyQuickInput('   ').mode, 'empty')

  const skipped = clientTest.tbDomainLoginSkippedList([
    { id: 'd1', name: 'AI', lastSearchStatus: 'skipped_not_logged_in' },
    { id: 'd2', name: 'Tech', lastSearchStatus: 'ok' },
  ], '')
  assert.equal(skipped.length, 1)
  assert.equal(skipped[0].id, 'd1')

  const files = [
    { name: 'bad.md', lastModified: 100, async arrayBuffer() { return new Uint8Array([0xff, 0xfe]).buffer } },
    { name: 'ok.md', lastModified: 200, async arrayBuffer() { return new TextEncoder().encode('合法文本').buffer } },
  ]
  const prepared = await clientTest.tbPrepareBatchImportFiles(files)
  assert.equal(prepared.clientSkipped.length, 1)
  assert.equal(prepared.clientSkipped[0].index, 0)
  assert.equal(prepared.items.length, 1)
  assert.equal(prepared.items[0].index, 1)
  assert.equal(prepared.items[0].content, '合法文本')
})

// =========================================================================
// Acceptance Review Round 1 Regressions (6 P1 + 5 P2)
// =========================================================================

test('R1 P1-1: 400 domains + real topicbar_topics tool render stays within 8000 and keeps quotable evidence', async () => {
  const env = freshEnv()
  try {
    seedItem(env.repos, 'i1', { title: 'Short Candidate', summary: 'Short verified quote' })
    const insertDomain = env.db.prepare(
      'INSERT INTO domains (id, name, rule, keywords_json, platforms_json, enabled, auto_search, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, 0, ?, ?)',
    )
    for (let i = 0; i < 400; i += 1) {
      const id = `dom_${String(i).padStart(12, '0')}`
      insertDomain.run(id, `Domain ${i}`, `kw${i}`, JSON.stringify([`kw${i}`]), '[]', NOW_ISO, NOW_ISO)
    }
    env.db.prepare("INSERT INTO domain_items (domain_id, item_id, origins_json, first_seen_at, matched_terms_json, state) VALUES (?, 'i1', '[\"hot\"]', ?, '[\"kw0\"]', 'unread')")
      .run('dom_000000000000', NOW_ISO)
    const candidateService = createCandidateService({ repos: env.repos })
    const ideationService = createIdeationService({ repos: env.repos, clock: () => new Date(NOW_MS), candidateService })
    const tools = createToolDefinitions({
      services: {
        topics: { context: (p) => ideationService.context({ ...p, now: NOW_MS }) },
      },
    })
    const topicsTool = tools.find((t) => t.name === 'topicbar_topics')
    const execOut = await topicsTool.execute({ action: 'context', windowHours: 72, candidateLimit: 10 })
    assert.equal(execOut.ok, true)
    assert.equal(execOut.data.limits.nextCandidateOffset, null)
    const rendered = topicsTool.output.render({ action: 'context' }, execOut)
    const parsed = JSON.parse(rendered[0].text)
    assert.equal(parsed.truncated, undefined, 'must NOT fall back to tool truncated summary')
    assert.equal(parsed.ok, true)
    assert.ok(parsed.data.hot.items.length >= 1)
    assert.equal(parsed.data.hot.items[0].quotable, true)
    assert.ok(rendered[0].text.length <= 8000)

    // 空池显式 nextCandidateOffset: null
    const emptyCtx = buildIdeationContext({ now: NOW_MS, candidates: [] })
    assert.equal(Object.hasOwn(emptyCtx.limits, 'nextCandidateOffset'), true)
    assert.equal(emptyCtx.limits.nextCandidateOffset, null)
  } finally {
    env.cleanup()
  }
})

test('R1 P1-2: bulkImportMarkdown checks hashMap inside BEGIN IMMEDIATE write lock with SAVEPOINT isolation', () => {
  const env = freshEnv()
  try {
    let injected = false
    const origTx = env.repos.transaction.bind(env.repos)
    const wrappedRepos = {
      ...env.repos,
      transaction(fn) {
        return origTx(() => {
          if (!injected) {
            injected = true
            env.repos.materials.create({
              type: 'text',
              title: 'Concurrent General',
              textContent: '竞态正文内容测试',
              origin: 'general',
              now: NOW_ISO,
            })
          }
          return fn()
        })
      },
    }
    const lib = createLibraryService({ repos: wrappedRepos })
    const res = lib.bulkImportMarkdown({
      files: [{ index: 0, name: 'race.md', content: '竞态正文内容测试' }],
    })
    assert.equal(res.created, 0)
    assert.equal(res.skippedConflictGeneral, 1)
    assert.equal(res.conflicts.length, 1)
  } finally {
    env.cleanup()
  }
})

test('R1 P1-3: computeGroupStats conserves workCount when two accounts share the same itemId', () => {
  const sample = [
    { accountId: 'accA', id: 'shared-1', relation: 'work', title: 'AI 编程实践指南', publishedAt: '2026-12-20T00:00:00Z', stats: { likes: 10, views: 100 } },
    { accountId: 'accB', id: 'shared-1', relation: 'work', title: 'AI 编程实践指南', publishedAt: '2026-12-20T00:00:00Z', stats: { likes: 20, views: 200 } },
    { accountId: 'accA', id: 'other-2', relation: 'work', title: 'AI 编程实践手册', publishedAt: '2026-12-19T00:00:00Z', stats: { likes: 30, views: 300 } },
  ]
  const groups = computeGroupStats({ sampledWorks: sample })
  assert.equal(groups.reduce((s, g) => s + g.workCount, 0), 3)
})

test('R1 P1-4: preference errors degrade gracefully, domainId filters windowHitCounts', () => {
  const env = freshEnv()
  try {
    seedItem(env.repos, 'i1', { title: 'Hit Item', summary: 'Q' })
    const dA = env.repos.domains.create({ name: 'A', rule: 'hit' })
    const dB = env.repos.domains.create({ name: 'B', rule: 'other' })
    env.db.prepare("INSERT INTO domain_items (domain_id, item_id, origins_json, first_seen_at, matched_terms_json, state) VALUES (?, 'i1', '[\"hot\"]', ?, '[\"hit\"]', 'unread')")
      .run(dA, NOW_ISO)
    env.db.prepare("INSERT INTO domain_items (domain_id, item_id, origins_json, first_seen_at, matched_terms_json, state) VALUES (?, 'i1', '[\"hot\"]', ?, '[\"other\"]', 'unread')")
      .run(dB, NOW_ISO)

    const brokenPrefsRepos = {
      ...env.repos,
      preferences: {
        ...env.repos.preferences,
        listRules() { throw new Error('boom') },
      },
    }
    const candidateService = createCandidateService({ repos: brokenPrefsRepos })
    const ideationService = createIdeationService({ repos: brokenPrefsRepos, clock: () => new Date(NOW_MS), candidateService })
    const ctx = ideationService.context({ now: NOW_MS, domainId: dA })
    assert.ok(ctx.coverage.unavailableSections.includes('preferences'))
    assert.deepEqual(Object.keys(ctx.coverage.windowHitCounts), [dA])
    assert.equal(ctx.coverage.windowHitCounts[dA], 1)
  } finally {
    env.cleanup()
  }
})

test('R1 P1-5: GET /library?exactUrl matches source_url beyond top-20 and when title/body omit URL', async () => {
  const env = freshEnv()
  try {
    const library = createLibraryService({ repos: env.repos })
    const targetUrl = 'https://example.com/unique-article-xyz'
    const savedId = env.repos.materials.create({
      type: 'link',
      title: '标题里完全没有链接',
      textContent: '正文里也没有任何地址',
      sourceUrl: targetUrl,
      origin: 'general',
      now: '2026-01-01T00:00:00.000Z',
    })
    for (let i = 0; i < 25; i += 1) {
      env.repos.materials.create({
        type: 'text',
        title: `较新素材 ${i}`,
        textContent: `content ${i}`,
        origin: 'general',
        now: `2026-12-${String(Math.min(28, i + 1)).padStart(2, '0')}T00:00:00.000Z`,
      })
    }
    const router = createApiRouter({
      services: {
        library,
        read: { read: async () => ({}), getItem: () => null },
        settings: { health: () => ({}), get: () => ({}), set: () => ({}) },
        data: { cleanup: () => ({}), storageStats: () => ({}) },
        topics: { context: () => ({}) },
      },
    })
    const res = await callRouter(router, {
      method: 'GET',
      url: `/topicbar/api/library?exactUrl=${encodeURIComponent(targetUrl + '/')}`,
    })
    assert.equal(res.status, 200)
    assert.equal(res.json.data.match.id, savedId)
  } finally {
    env.cleanup()
  }
})

test('R1 P1-6: ideation + candidates use batched account works queries and scale cleanly across 0/1/501 topics', () => {
  for (const topicCount of [0, 1, 501]) {
    const env = freshEnv()
    try {
      for (let i = 0; i < 10; i += 1) {
        env.repos.accounts.create({ platform: 'bilibili', handle: `b_${i}`, displayName: `B${i}`, isSelf: false })
      }
      for (let i = 0; i < 3; i += 1) {
        env.repos.accounts.create({ platform: 'zhihu', handle: `self_${i}`, displayName: `S${i}`, isSelf: true })
      }
      const dId = env.repos.domains.create({ name: 'D1', rule: 'tech' })
      for (let i = 0; i < topicCount; i += 1) {
        const tid = env.repos.topics.create({ title: `Tech Topic ${i}`, evidence: [] })
        env.repos.topicDomains.setManual(tid, [dId], NOW_ISO)
      }
      let singleCalls = 0
      let batchListCalls = 0
      let batchCountCalls = 0
      const spyAccounts = {
        ...env.repos.accounts,
        listWorks(...args) { singleCalls += 1; return env.repos.accounts.listWorks(...args) },
        listWorksByAccounts(...args) { batchListCalls += 1; return env.repos.accounts.listWorksByAccounts(...args) },
        countWorksByAccounts(...args) { batchCountCalls += 1; return env.repos.accounts.countWorksByAccounts(...args) },
      }
      const spyRepos = { ...env.repos, accounts: spyAccounts }
      const candidateService = createCandidateService({ repos: spyRepos })
      const ideationService = createIdeationService({ repos: spyRepos, clock: () => new Date(NOW_MS), candidateService })
      ideationService.context({ now: NOW_MS })
      assert.equal(singleCalls, 0)
      assert.equal(batchListCalls, 2)
      assert.equal(batchCountCalls, 1)
    } finally {
      env.cleanup()
    }
  }
})

test('R1 P2-1/P2-2/P2-3/P2-4: strict metrics, referenceId URL, compact skips excerpt, YAML alias & filename surrogate, skill wording', () => {
  // P2-1: booleans/blank/arrays must NOT count as valid 0
  const b = computeDualBaseline({
    works: [
      { id: 'x1', title: 'Bool Stats', publishedAt: NOW_ISO, stats: { likes: false, views: true } },
      { id: 'x2', title: 'Blank Array Stats', publishedAt: NOW_ISO, stats: { likes: '  ', views: [] } },
    ],
    now: NOW_MS,
  })
  assert.equal(b.performanceProfile.sampleSize, 0)
  assert.equal(b.performanceProfile.validInteractionCount, 0)
  assert.equal(b.performanceProfile.validViewsCount, 0)

  // P2-1: referenceId=1 vs referenceId=2 must NOT collide during dedupe
  const dupCheck = computeDualBaseline({
    works: [{ id: 'w1', title: 'Title A', url: 'https://example.com:8080/post?referenceId=1&utm_source=x', publishedAt: NOW_ISO }],
    ownMaterials: [{ id: 'm1', title: 'Title B', url: 'https://example.com:8080/post?referenceId=2', publishedAt: NOW_ISO }],
    now: NOW_MS,
  })
  assert.equal(dupCheck.topicProfile.totalCount, 2)

  // P2-2: compact skips excerpt batch-read and strips excerpt
  const env = freshEnv()
  try {
    env.repos.materials.create({ type: 'text', title: 'My Post', textContent: '正文内容不应出现在 compact 模式', origin: 'own_article', now: NOW_ISO })
    const candidateService = createCandidateService({ repos: env.repos })
    const ideationService = createIdeationService({ repos: env.repos, clock: () => new Date(NOW_MS), candidateService })
    const compactCtx = ideationService.context({ now: NOW_MS, compact: true, includeExcerpt: true })
    assert.equal(compactCtx.ownArticles.fromMaterials.recent[0].excerpt, undefined)

    // P2-3: YAML alias in tags list & lone surrogate in filename
    assert.equal(parseLimitedFrontmatter('---\ntags: [one, *alias]\n---\nBody').ok, false)
    const lib = createLibraryService({ repos: env.repos })
    const badNameOut = lib.bulkImportMarkdown({ files: [{ index: 0, name: 'bad\uD800.md', content: 'valid body' }] })
    assert.equal(badNameOut.created, 0)
    assert.equal(badNameOut.failed[0].reason, 'invalid_utf8_surrogate')
  } finally {
    env.cleanup()
  }

  // P2-4: updated skill wording
  const ideation = getSkill('topicbar-topic-ideation').content
  const review = getSkill('topicbar-topic-review').content
  const benchmark = getSkill('topicbar-benchmark-analysis').content
  assert.ok(ideation.includes('renderBudget'))
  assert.ok(ideation.includes('**合计**最多 5 篇'))
  assert.ok(ideation.includes('**仅摘要**'))
  assert.ok(review.includes('renderBudget'))
  assert.ok(benchmark.includes('discover`/`sync`/`analyze'))
  assert.equal(benchmark.includes('没有联网'), false)
})

test('R2 P1: QuickCommandPalette resets busy when closed during exactUrl or items/read and ignores aborted completion', async () => {
  const source = fs.readFileSync(fileURLToPath(new URL('../client/src/index.js', import.meta.url)), 'utf8')
  const makeHarness = (fetchImpl) => {
    const states = []
    const refs = []
    const effects = []
    let sIdx = 0
    let rIdx = 0
    let eIdx = 0
    const React = {
      createElement(type, props, ...children) {
        return { type, props: props || {}, children }
      },
      useState(init) {
        const i = sIdx++
        if (!(i in states)) states[i] = typeof init === 'function' ? init() : init
        const set = (v) => { states[i] = typeof v === 'function' ? v(states[i]) : v }
        return [states[i], set]
      },
      useRef(init) {
        const i = rIdx++
        if (!(i in refs)) refs[i] = { current: init }
        return refs[i]
      },
      useEffect(fn, deps) {
        const i = eIdx++
        const prev = effects[i]
        const changed = !prev || !deps || deps.length !== prev.deps.length || deps.some((d, k) => d !== prev.deps[k])
        if (changed) {
          if (prev && typeof prev.cleanup === 'function') prev.cleanup()
          effects[i] = { fn, deps, cleanup: null }
          effects[i].pending = true
        }
      },
    }
    const module = { exports: {} }
    vm.runInNewContext(source, {
      module,
      exports: module.exports,
      require: (id) => (id === 'react' ? React : {}),
      console,
      URL,
      URLSearchParams,
      TextDecoder,
      TextEncoder,
      Uint8Array,
      AbortController,
      setTimeout,
      clearTimeout,
      fetch: fetchImpl,
    }, { filename: 'client/src/index.js' })
    const Comp = module.exports.__test.QuickCommandPalette
    const findNode = (node, pred) => {
      if (!node || typeof node !== 'object') return null
      if (pred(node)) return node
      for (const ch of node.children || []) {
        const hit = findNode(ch, pred)
        if (hit) return hit
      }
      return null
    }
    const render = (props) => {
      sIdx = 0; rIdx = 0; eIdx = 0
      const tree = Comp(props)
      for (const ef of effects) {
        if (ef && ef.pending) {
          ef.pending = false
          ef.cleanup = ef.fn() || null
        }
      }
      return tree
    }
    return { render, findNode }
  }

  for (const cancelStage of ['exactUrl', 'itemsRead']) {
    let openedLibrary = 0
    let closedCount = 0
    let abortedSeen = false
    const pendingResolvers = []
    const fetchMock = (url, opts = {}) => {
      const isExact = String(url).includes('exactUrl=')
      const isRead = String(url).includes('/items/read')
      if (opts.signal) {
        opts.signal.addEventListener('abort', () => { abortedSeen = true })
      }
      if ((cancelStage === 'exactUrl' && isExact) || (cancelStage === 'itemsRead' && isRead)) {
        return new Promise((resolve, reject) => {
          pendingResolvers.push({ resolve, reject })
          if (opts.signal) {
            opts.signal.addEventListener('abort', () => {
              const e = new Error('aborted')
              e.name = 'AbortError'
              reject(e)
            })
          }
        })
      }
      return Promise.resolve({
        status: 200,
        json: async () => ({ ok: true, data: isExact ? { match: null } : { saved: true } }),
      })
    }
    const h = makeHarness(fetchMock)
    const baseProps = {
      t: (k) => k,
      open: true,
      onClose: () => { closedCount += 1 },
      onSubmitSearch: () => {},
      onOpenLibrary: () => { openedLibrary += 1 },
    }
    let tree = h.render(baseProps)
    const input = h.findNode(tree, (n) => n.type === 'input')
    input.props.onChange({ target: { value: 'https://example.com/test-cancel' } })
    tree = h.render(baseProps)
    const form = h.findNode(tree, (n) => n.type === 'form')
    const btnBefore = h.findNode(tree, (n) => n.type === 'button' && n.props.type === 'submit')
    assert.equal(btnBefore.props.disabled, false)

    const pSubmit = form.props.onSubmit({ preventDefault() {} })
    await new Promise((r) => setTimeout(r, 10))
    // 确认已进入请求等待且按钮被禁用
    tree = h.render(baseProps)
    const btnBusy = h.findNode(tree, (n) => n.type === 'button' && n.props.type === 'submit')
    assert.equal(btnBusy.props.disabled, true)

    // 等待中关闭面板 -> 中止并复位 busy
    h.render({ ...baseProps, open: false })
    await pSubmit
    assert.equal(abortedSeen, true)
    assert.equal(openedLibrary, 0)
    assert.equal(closedCount, 0)

    // 重新打开后输入新 URL，提交按钮必须恢复可用
    tree = h.render(baseProps)
    const input2 = h.findNode(tree, (n) => n.type === 'input')
    input2.props.onChange({ target: { value: 'https://example.com/test-retry' } })
    tree = h.render(baseProps)
    const btnAfter = h.findNode(tree, (n) => n.type === 'button' && n.props.type === 'submit')
    assert.equal(btnAfter.props.disabled, false)
  }
})
