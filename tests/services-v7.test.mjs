import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { openDatabase, closeDatabase } from '../lib/infra/sqlite/db.js'
import { migrate } from '../lib/infra/sqlite/migrate.js'
import { createRepositories } from '../lib/infra/sqlite/repositories/index.js'
import { createSettingsService } from '../lib/app/settings-service.js'
import { createLibraryService } from '../lib/app/library-service.js'
import { createReadService } from '../lib/app/read-service.js'
import { createSubscriptionService } from '../lib/app/subscription-service.js'
import { createSignalService } from '../lib/app/signal-service.js'
import { createDomainService } from '../lib/app/domain-service.js'
import { createRegistry } from '../lib/adapters/registry.js'
import { createRuntime } from '../lib/index.js'

function freshDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-svc-v7-'))
  const dbPath = path.join(dir, 'topicbar.db')
  const db = openDatabase(dbPath)
  migrate(db, { dbPath, backupsDir: path.join(dir, 'backups') })
  const repos = createRepositories(db)
  const cleanup = () => { closeDatabase(db); fs.rmSync(dir, { recursive: true, force: true }) }
  return { db, repos, cleanup }
}

function seedItem(db, { id, platform = 'bilibili', title, summary = '', publishedAt = '2026-01-01T00:00:00.000Z' }) {
  db.prepare(`INSERT INTO content_items (id, platform, kind, url, canonical_url, title, summary, published_at, fetched_at, content_hash)
    VALUES (?, ?, 'video', ?, ?, ?, ?, ?, '2026-01-02T00:00:00.000Z', ?)`)
    .run(id, platform, `https://x.com/${id}`, `https://x.com/${id}`, title, summary, publishedAt, `h-${id}`)
}

// ---------------- settings ----------------

function makeDiagnostics() {
  return {
    migrationStatus: () => ({ version: 7, count: 7 }),
    integrityOk: () => true,
    probeFts: () => ({ available: true }),
    dbPath: '/tmp/topicbar-test.db',
    databaseSizeBytes: () => 4096,
  }
}

test('settings-service v7: get 不暴露内部键，set 走白名单校验且不部分写入', () => {
  const { repos, cleanup } = freshDb()
  try {
    const svc = createSettingsService({
      config: { domainSearchBudget: { date: '2026-01-01', used: 99 }, disabledSources: [] },
      repo: repos.settings,
      diagnostics: makeDiagnostics(),
      sourceIds: () => ['a.hot', 'b.search'],
    })
    const initial = svc.get()
    assert.deepEqual(initial.domainSearch, { dailyBudget: 60 })
    assert.equal('domainSearchBudget' in initial, false)
    assert.equal(initial.rateLimitProfile, 'standard')
    assert.deepEqual(initial.uiPrefs, {})
    assert.deepEqual(initial.disabledSources, [])
    assert.equal(initial.autoSync, false)

    // 正常写入
    const next = svc.set({ rateLimitProfile: 'loose', domainSearch: { dailyBudget: 20 }, autoSync: true })
    assert.equal(next.rateLimitProfile, 'loose')
    assert.deepEqual(next.domainSearch, { dailyBudget: 20 })
    assert.equal(next.autoSync, true)
    assert.equal(repos.settings.getValue('rateLimitProfile'), 'loose')
    assert.equal(repos.settings.getValue('domainSearch').dailyBudget, 20)
    const ev = repos.events.list({ limit: 20 })
    assert.ok(ev.some((e) => e.type === 'settings.set' && e.entity_id === 'rateLimitProfile'))

    // 未知字段整包拒绝且不部分写入
    assert.throws(() => svc.set({ autoSync: false, bogus: 1 }), (e) => e.code === 'INVALID_INPUT')
    assert.equal(svc.get().autoSync, true)
    assert.equal(repos.settings.getValue('autoSync'), true)

    // domainSearch 其它键（budget）拒绝、dailyBudget 范围/类型校验
    for (const bad of [{ domainSearch: { dailyBudget: 10, budget: 5 } }, { domainSearch: { dailyBudget: 0 } }, { domainSearch: { dailyBudget: 201 } }, { domainSearch: { dailyBudget: 1.5 } }, { domainSearch: 5 }]) {
      assert.throws(() => svc.set(bad), (e) => e.code === 'INVALID_INPUT')
    }
    assert.deepEqual(repos.settings.getValue('domainSearch'), { dailyBudget: 20 })
    // 内部键无法经 set 写入，也不出现在 get
    assert.throws(() => svc.set({ domainSearchBudget: { date: '2026-01-01', used: 1 } }), (e) => e.code === 'INVALID_INPUT')
    repos.settings.setValue('domainSearchBudget', { date: '2026-01-01', used: 5 })
    assert.equal('domainSearchBudget' in svc.get(), false)
  } finally { cleanup() }
})

test('settings-service v7: setSourceEnabled / hasSource / health / export', () => {
  const { repos, cleanup } = freshDb()
  try {
    const svc = createSettingsService({
      config: {}, repo: repos.settings, diagnostics: makeDiagnostics(), sourceIds: () => ['a.hot', 'b.search'],
    })
    assert.equal(svc.hasSource('a.hot'), true)
    assert.equal(svc.hasSource('missing'), false)
    const off = svc.setSourceEnabled('a.hot', false)
    assert.deepEqual(off.disabledSources, ['a.hot'])
    assert.equal(svc.hasSource('a.hot'), true)
    assert.throws(() => svc.setSourceEnabled('missing', false), (e) => e.code === 'INVALID_INPUT')
    assert.throws(() => svc.setSourceEnabled('a.hot', 'yes'), (e) => e.code === 'INVALID_INPUT')
    const on = svc.setSourceEnabled('a.hot', true)
    assert.deepEqual(on.disabledSources, [])
    assert.throws(() => svc.set({ disabledSources: ['unknown.src'] }), (e) => e.code === 'INVALID_INPUT')

    const health = svc.health()
    assert.equal(health.ok, true)
    assert.equal(health.db.schemaVersion, 7)
    assert.equal(health.fts.available, true)
    const exp = svc.export()
    assert.deepEqual(exp.settings, svc.get())
    assert.equal(exp.health.ok, true)
  } finally { cleanup() }
})

// ---------------- library ----------------

test('library-service v7: create/update 接受 origin/platform/publishedAt，list 按 origin 过滤，stats 含 byOrigin', () => {
  const { repos, cleanup } = freshDb()
  try {
    const lib = createLibraryService({ repos })
    const m1 = lib.createText({ text: '普通素材正文', title: '普通' })
    assert.equal(m1.origin, 'general')
    assert.equal(m1.platform, null)
    assert.equal(m1.published_at, null)

    const m2 = lib.createText({
      text: '我的旧文章', title: '旧文', origin: 'own_article', platform: 'wechat', publishedAt: '2025-06-01T00:00:00.000Z',
    })
    assert.equal(m2.origin, 'own_article')
    assert.equal(m2.platform, 'wechat')
    assert.equal(m2.published_at, '2025-06-01T00:00:00.000Z')

    assert.throws(() => lib.createText({ text: 'x', origin: 'bad' }), (e) => e.code === 'INVALID_INPUT')
    assert.throws(() => lib.createText({ text: 'x', publishedAt: 'not-a-date' }), (e) => e.code === 'INVALID_INPUT')
    assert.throws(() => lib.createText({ text: 'x', platform: 'no-such-platform' }), (e) => e.code === 'INVALID_INPUT')

    // update 局部更新，不重置未传字段
    const u = lib.update(m1.id, { origin: 'own_article', publishedAt: '2025-01-01T00:00:00.000Z' })
    assert.equal(u.origin, 'own_article')
    assert.equal(u.published_at, '2025-01-01T00:00:00.000Z')
    assert.equal(u.platform, null)
    assert.equal(u.title, '普通')
    assert.throws(() => lib.update(m1.id, { origin: 'nope' }), (e) => e.code === 'INVALID_INPUT')

    const all = lib.list()
    assert.equal(all.total, 2)
    const own = lib.list({ origin: 'own_article' })
    assert.equal(own.total, 2)
    const general = lib.list({ origin: 'general' })
    assert.equal(general.total, 0)
    assert.throws(() => lib.list({ origin: 'bad' }), (e) => e.code === 'INVALID_INPUT')

    const stats = lib.stats()
    assert.ok(stats && typeof stats === 'object')
    assert.equal(typeof stats.total, 'number')
    assert.ok(stats.byType && typeof stats.byType === 'object')
    assert.equal(typeof stats.withText, 'number')
    assert.deepEqual(stats.byOrigin, { general: 0, own_article: 2 })
  } finally { cleanup() }
})

test('library-service v7: bulk set_origin 事务批量与 favoriteItem 默认 general', () => {
  const { db, repos, cleanup } = freshDb()
  try {
    const lib = createLibraryService({ repos })
    const a = lib.createText({ text: 'A', title: 'A' })
    const b = lib.createText({ text: 'B', title: 'B' })
    const res = lib.bulk({ ids: [a.id, b.id, 'missing-id'], action: 'set_origin', origin: 'own_article' })
    assert.equal(res.affected, 2)
    assert.equal(res.skipped.length, 1)
    assert.equal(res.skipped[0].id, 'missing-id')
    assert.equal(lib.get(a.id).origin, 'own_article')
    assert.equal(lib.get(b.id).origin, 'own_article')
    assert.throws(() => lib.bulk({ ids: [a.id], action: 'set_origin', origin: 'bad' }), (e) => e.code === 'INVALID_INPUT')
    assert.throws(() => lib.bulk({ ids: [a.id], action: 'set_origin' }), (e) => e.code === 'INVALID_INPUT')
    assert.throws(() => lib.bulk({ ids: [], action: 'set_origin', origin: 'general' }), (e) => e.code === 'INVALID_INPUT')

    seedItem(db, { id: 'fi1', title: '可收藏条目' })
    const fav = lib.favoriteItem({ itemId: 'fi1', note: '备注' })
    assert.equal(fav.created, true)
    assert.equal(fav.itemId, 'fi1')
    assert.ok(fav.materialId)
    assert.ok(Array.isArray(fav.tags))
    const mat = repos.materials.getById(fav.materialId)
    assert.equal(mat.origin, 'general')
    assert.equal(mat.note, '备注')
    // 再次收藏同一条目返回既有素材
    const fav2 = lib.favoriteItem({ itemId: 'fi1' })
    assert.equal(fav2.created, false)
    assert.equal(fav2.materialId, fav.materialId)
  } finally { cleanup() }
})

// ---------------- read ----------------

test('read-service v7: read({save:true}) 入库素材写 origin=general、platform、publishedAt', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-svc-read-'))
  const rt = createRuntime({ dataDir: dir })
  try {
    const fakeRead = {
      meta: { id: 'web.read', platform: 'web', kind: 'read', name: '假阅读', auth: 'none', rateProfile: 'read', capabilities: ['read'] },
      canHandle(url) { return /example\.com\/read/.test(url) },
      async read(ref) {
        return {
          nativeId: ref, url: ref, kind: 'article', title: '阅读文章',
          bodyMd: '正文内容', authorName: '作者', publishedAt: '2026-01-05T00:00:00.000Z',
        }
      },
    }
    const svc = createReadService({ readRegistry: createRegistry([fakeRead]), repos: rt.repos, http: null })
    const got = await svc.read({ url: 'https://example.com/read/v7', save: true })
    assert.equal(got.saved, true)
    assert.ok(got.materialId)
    const mat = rt.repos.materials.getById(got.materialId)
    assert.equal(mat.origin, 'general')
    assert.equal(mat.platform, 'web')
    assert.equal(mat.published_at, '2026-01-05T00:00:00.000Z')
  } finally {
    await rt.dispose()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

// ---------------- subscription alias ----------------

test('subscription-service 旧别名：CRUD/backfill/inbox/markHit/unreadCount/matchItems 全部委托 domain', () => {
  const { db, repos, cleanup } = freshDb()
  const signals = []
  try {
    const library = createLibraryService({ repos, onCreatorSignal: (s) => signals.push(s) })
    const svc = createSubscriptionService({
      repos, library, onCreatorSignal: (s) => signals.push(s), clock: { nowIso: () => '2026-03-01T02:00:00.000Z' },
    })
    seedItem(db, { id: 'h1', title: 'AI 工具 提升效率', publishedAt: '2026-01-03T00:00:00.000Z' })
    seedItem(db, { id: 'h2', title: 'AI 工具 实战', publishedAt: '2026-01-02T00:00:00.000Z' })

    const created = svc.create({ name: '旧订阅名', rule: 'AI 工具', platforms: ['bilibili'], maxHitsPerRun: 5 })
    assert.match(created.id, /^dom_/)
    assert.equal(created.name, '旧订阅名')
    assert.equal(created.rule, 'AI 工具')
    assert.deepEqual(created.platforms, ['bilibili'])
    assert.equal(created.enabled, true)
    assert.equal(created.maxHitsPerRun, 5)
    assert.equal(created.lastMatchedAt, '2026-03-01T02:00:00.000Z')
    assert.equal(created.unreadCount, 2)
    assert.equal(created.totalHits, 2)
    assert.deepEqual(created.backfill, { scanned: 2, matched: 2, skipped: 0 })
    // 建的是 domain（auto_search=0），旧表不写入
    const grows = repos.domains.getById(created.id)
    assert.equal(grows.auto_search, 0)
    assert.equal(repos.domains.countUnread(), 2)
    // 旧表计数为 0（可通过领域行存在验证不再走旧表）
    const oldSubs = db.prepare('SELECT COUNT(*) AS c FROM keyword_subscriptions').get().c
    assert.equal(oldSubs, 0)

    const list = svc.list({ enabledOnly: true })
    assert.equal(list.total, 1)
    assert.equal(list.unreadTotal, 2)
    assert.equal(list.items[0].id, created.id)
    assert.equal(list.items[0].name, '旧订阅名')
    assert.equal(list.items[0].lastMatchedAt, '2026-03-01T02:00:00.000Z')

    const got = svc.get(created.id)
    assert.equal(got.rule, 'AI 工具')
    const upd = svc.update(created.id, { name: '改名', enabled: false, maxHitsPerRun: 3 })
    assert.equal(upd.name, '改名')
    assert.equal(upd.enabled, false)
    assert.equal(upd.maxHitsPerRun, 3)
    svc.update(created.id, { enabled: true })

    // 新条目经 matchItems 进入 inbox（origin hot）
    seedItem(db, { id: 'h3', title: 'AI 工具 新条目', publishedAt: '2026-01-04T00:00:00.000Z' })
    const match = svc.matchItems([repos.items.getById('h3')], { at: '2026-03-01T03:00:00.000Z' })
    assert.equal(match.matched, 1)
    assert.equal(match.skipped, 0)
    const inbox = svc.inbox({ subscriptionId: created.id, limit: 10, offset: 0 })
    assert.equal(inbox.total, 3)
    assert.equal(inbox.unreadTotal, 3)
    assert.equal(inbox.limit, 10)
    assert.equal(inbox.offset, 0)
    assert.equal(inbox.hasMore, false)
    const first = inbox.items[0]
    assert.equal(first.subscriptionId, created.id)
    assert.equal(first.subscriptionName, '改名')
    assert.equal(first.subscriptionRule, 'AI 工具')
    assert.ok(first.itemId)
    assert.ok('matchedAt' in first && 'matchedTerms' in first)
    assert.ok('state' in first && 'platform' in first && 'title' in first && 'summary' in first)
    assert.ok('url' in first && 'canonicalUrl' in first && 'authorName' in first)
    assert.ok('publishedAt' in first && 'fetchedAt' in first && 'tags' in first)

    assert.deepEqual(svc.unreadCount(), { unreadTotal: 3 })
    assert.deepEqual(svc.unreadCount({ subscriptionId: created.id }), { unreadTotal: 3 })

    // markHit 映射
    const readRes = svc.markHit({ subscriptionId: created.id, itemId: first.itemId, state: 'read' })
    assert.equal(readRes.subscriptionId, created.id)
    assert.equal(readRes.itemId, first.itemId)
    assert.equal(readRes.state, 'read')
    assert.equal(readRes.unreadTotal, 2)
    const replay = svc.markHit({ subscriptionId: created.id, itemId: first.itemId, state: 'read' })
    assert.equal(replay.unchanged, true)
    assert.equal(replay.state, 'read')
    const saved = svc.markHit({ subscriptionId: created.id, itemId: first.itemId, state: 'saved', note: '收藏备注' })
    assert.equal(saved.state, 'saved')
    assert.ok(saved.materialId)
    assert.equal(repos.materials.getById(saved.materialId).origin, 'general')
    const dismissRes = svc.markHit({ subscriptionId: created.id, itemId: 'h2', state: 'dismissed' })
    assert.equal(dismissRes.state, 'dismissed')
    assert.ok(signals.some((s) => s.action === 'dismiss' && s.itemId === 'h2'))
    assert.throws(() => svc.markHit({ subscriptionId: created.id, itemId: 'nope', state: 'read' }), (e) => e.code === 'NOT_FOUND' && /subscription/.test(e.message))
    assert.throws(() => svc.markHit({ subscriptionId: created.id, itemId: 'h1', state: 'bogus' }), (e) => e.code === 'INVALID_INPUT')

    // backfill 幂等
    const bf = svc.backfill(created.id, { limit: 10 })
    assert.equal(bf.matched, 0)
    assert.ok(bf.skipped >= 2)

    // 删除
    const del = svc.remove(created.id)
    assert.deepEqual(del, { id: created.id, deleted: true })
    assert.throws(() => svc.get(created.id), (e) => e.code === 'NOT_FOUND' && e.message === 'subscription not found')
    assert.throws(() => svc.remove(created.id), (e) => e.code === 'NOT_FOUND')
  } finally { cleanup() }
})

test('subscription-service 旧别名：未传 name 时回退规则文本，disabled 订阅不参与 matchItems', () => {
  const { db, repos, cleanup } = freshDb()
  try {
    const svc = createSubscriptionService({ repos, clock: { nowIso: () => '2026-03-01T02:00:00.000Z' } })
    seedItem(db, { id: 'n1', title: '独立开发 周报' })
    const created = svc.create({ rule: '独立开发', backfill: false })
    assert.equal(created.name, '独立开发')
    assert.equal(created.backfill, undefined)
    const off = svc.create({ name: '停用', rule: '独立开发', enabled: false, backfill: false })
    assert.equal(off.enabled, false)
    const res = svc.matchItems([repos.items.getById('n1')], {})
    assert.equal(res.matched, 1)
    const res2 = svc.matchItems([repos.items.getById('n1')], { subscriptionId: off.id })
    assert.deepEqual(res2, { matched: 0, skipped: 0 })
  } finally { cleanup() }
})

// ---------------- signal ----------------

test('signal-service v7: 旧方法保留、profile 增加 domains 与 rules 计数、matchItems 委托 domainService', () => {
  const { db, repos, cleanup } = freshDb()
  try {
    seedItem(db, { id: 's1', title: 'AI 工具 提升效率' })
    const domainService = createDomainService({ repos, clock: () => '2026-03-01T02:00:00.000Z' })
    const svc = createSignalService({ repos, clock: { nowIso: () => '2026-03-01T02:00:00.000Z' }, domainService })
    // 旧方法齐全
    for (const k of ['clusters', 'rising', 'qualityReport', 'recordSignal', 'listSignals', 'deleteSignal', 'clearSignals', 'listRules', 'upsertRule', 'deleteRule', 'profile', 'suggestions', 'matchItems']) {
      assert.equal(typeof svc[k], 'function', k)
    }
    const d = domainService.createDomain({ name: 'AI 效率', rule: 'AI', platforms: ['bilibili'], backfill: true })
    // upsertRule / listRules / deleteRule 旧校验
    const rule = svc.upsertRule({ facet: 'keyword', value: 'AI', stance: 'boost' })
    assert.ok(rule.id)
    assert.equal(svc.listRules().total, 1)
    assert.throws(() => svc.upsertRule({ facet: 'bogus', value: 'x', stance: 'boost' }), (e) => e.code === 'INVALID_INPUT')
    assert.throws(() => svc.upsertRule({ facet: 'keyword', value: 'AI', stance: 'bogus' }), (e) => e.code === 'INVALID_INPUT')

    // recordSignal / listSignals / deleteSignal
    const sig = svc.recordSignal({ action: 'save', itemId: 's1', terms: { keywords: ['AI'] } })
    assert.ok(sig.id)
    assert.equal(svc.listSignals().total, 1)
    assert.ok(svc.deleteSignal(sig.id))
    assert.equal(svc.listSignals().total, 0)

    // profile 保留旧字段并增加 domains / rules 计数
    const prof = svc.profile()
    assert.equal(typeof prof.ruleCount, 'number')
    assert.equal(prof.ruleCount, 1)
    assert.ok(Array.isArray(prof.rules))
    assert.ok(Array.isArray(prof.domains))
    assert.equal(prof.domains.length, 1)
    assert.equal(prof.domains[0].id, d.id)
    assert.equal(prof.domains[0].name, 'AI 效率')
    assert.equal(prof.domains[0].unreadCount, 1)
    assert.equal(prof.domainCount, 1)

    // matchItems 触发领域匹配
    seedItem(db, { id: 's2', title: 'AI 新条目' })
    const mi = svc.matchItems([repos.items.getById('s2')], 'hot')
    assert.equal(mi.matched, 1)
    assert.equal(mi.perDomain[0].domainId, d.id)

    // 未注入 domainService 时返回零判定不报错
    const svc2 = createSignalService({ repos })
    assert.deepEqual(svc2.matchItems([repos.items.getById('s2')], 'hot'), { matched: 0, skipped: 0, perDomain: [] })

    // 空库下 suggestions 形状不回归
    const sug = svc.suggestions({})
    assert.ok(Array.isArray(sug.items))
    assert.equal(typeof sug.total, 'number')
    assert.ok(sug.profileSummary && typeof sug.profileSummary.ruleCount === 'number')
  } finally { cleanup() }
})
