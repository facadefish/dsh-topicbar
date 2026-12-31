import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { openDatabase, closeDatabase } from '../lib/infra/sqlite/db.js'
import { migrate } from '../lib/infra/sqlite/migrate.js'
import { createRepositories } from '../lib/infra/sqlite/repositories/index.js'
import { createDomainService } from '../lib/app/domain-service.js'
import { createSettingsService } from '../lib/app/settings-service.js'
import { createLibraryService } from '../lib/app/library-service.js'

function freshDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-domain-svc-'))
  const dbPath = path.join(dir, 'topicbar.db')
  const db = openDatabase(dbPath)
  migrate(db, { dbPath, backupsDir: path.join(dir, 'backups') })
  const repos = createRepositories(db)
  const cleanup = () => { closeDatabase(db); fs.rmSync(dir, { recursive: true, force: true }) }
  return { db, repos, cleanup, dir }
}

function seedItem(db, { id, platform = 'bilibili', title, summary = '', author = '', authorId = `au-${id}`, tags = null, publishedAt = '2026-01-01T00:00:00.000Z', fetchedAt = '2026-01-02T00:00:00.000Z' }) {
  db.prepare(`INSERT INTO content_items (id, platform, kind, url, canonical_url, title, summary, author_id, author_name, published_at, fetched_at, content_hash, tags_json)
    VALUES (?, ?, 'video', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, platform, `https://x.com/${id}`, `https://x.com/${id}`, title, summary, authorId, author, publishedAt, fetchedAt, `h-${id}`, tags ? JSON.stringify(tags) : null)
}

function makeSettings(repos, overrides = {}) {
  const stored = { ...overrides }
  return {
    stored,
    get() { return { rateLimitProfile: 'standard', disabledSources: [], autoSync: false, uiPrefs: {}, domainSearch: { dailyBudget: 60 }, ...stored } },
    set(patch) { Object.assign(stored, patch); return this.get() },
  }
}

const T0 = '2026-03-01T02:00:00.000Z'

test('domain-service: createDomain 默认字段、校验与 domain.create 事件', () => {
  const { repos, cleanup } = freshDb()
  try {
    const svc = createDomainService({ repos, settings: makeSettings(repos), searchPlatforms: [] })
    const d = svc.createDomain({ name: 'AI 效率', rule: 'AI 工具 +效率', platforms: ['bilibili'], backfill: false })
    assert.match(d.id, /^dom_/)
    assert.equal(d.name, 'AI 效率')
    assert.equal(d.rule, 'AI 工具 +效率')
    assert.equal(d.autoSearch, false)
    assert.equal(d.enabled, true)
    assert.equal(d.maxHitsPerRun, null)
    assert.equal(d.lastMatchedAt, null)
    assert.equal(d.lastAttemptAt, null)
    assert.equal(d.lastSearchStatus, null)
    assert.equal(d.lastSearchedAt, null)
    assert.equal(d.unreadCount, 0)
    assert.equal(d.totalHits, 0)
    assert.deepEqual(d.platforms, ['bilibili'])
    assert.deepEqual(d.keywords.sort(), ['ai', '工具', '效率'].sort())
    assert.ok(d.createdAt && d.updatedAt)
    const ev = repos.events.list({ limit: 10 }).find((e) => e.type === 'domain.create')
    assert.ok(ev)
    assert.equal(ev.entity_id, d.id)
    // 校验
    assert.throws(() => svc.createDomain({ name: '', rule: 'AI' }), (e) => e.code === 'INVALID_INPUT')
    assert.throws(() => svc.createDomain({ name: 'x', rule: '!!!' }), (e) => e.code === 'INVALID_INPUT')
    assert.throws(() => svc.createDomain({ name: 'x', rule: 'AI', maxHitsPerRun: 0 }), (e) => e.code === 'INVALID_INPUT')
    // 列表/获取
    const list = svc.listDomains()
    assert.equal(list.total, 1)
    assert.equal(list.items[0].id, d.id)
    assert.equal(svc.getDomain(d.id).name, 'AI 效率')
    assert.throws(() => svc.getDomain('missing'), (e) => e.code === 'NOT_FOUND')
  } finally { cleanup() }
})

test('domain-service: updateDomain 局部更新、空更新不变、deleteDomain 清理领域但保留条目与素材', () => {
  const { repos, cleanup } = freshDb()
  try {
    const db = repos.db ?? null
    void db
    const svc = createDomainService({ repos, settings: makeSettings(repos), searchPlatforms: [] })
    const d = svc.createDomain({ name: '前端', rule: 'React', backfill: false })
    const u = svc.updateDomain(d.id, { name: '前端工程', enabled: false, autoSearch: true, maxHitsPerRun: 4 })
    assert.equal(u.name, '前端工程')
    assert.equal(u.enabled, false)
    assert.equal(u.autoSearch, true)
    assert.equal(u.maxHitsPerRun, 4)
    assert.ok(u.updatedAt >= d.updatedAt)
    const same = svc.updateDomain(d.id, { name: '前端工程' })
    assert.equal(same.updatedAt, u.updatedAt)
    assert.ok(repos.events.list({ limit: 20 }).some((e) => e.type === 'domain.update' && e.entity_id === d.id))
    assert.deepEqual(svc.listDomains({ enabled: true }).items.map((x) => x.id), [])
    assert.deepEqual(svc.listDomains({ enabled: false }).items.map((x) => x.id), [d.id])
    assert.throws(() => svc.updateDomain(d.id, { bogus: 1 }), (e) => e.code === 'INVALID_INPUT')

    // domain_items.item_id 有外键，先落一条 content_items
    repos.items.upsert({ id: 'it1', platform: 'bilibili', kind: 'video', url: 'https://x.com/it1', canonicalUrl: 'https://x.com/it1', title: '条目一', fetchedAt: '2026-03-01T00:00:00.000Z', contentHash: 'h-it1' })
    repos.domains.addItem(d.id, 'it1', { origin: 'hot', firstSeenAt: '2026-03-01T00:00:00.000Z' })
    const del = svc.deleteDomain(d.id)
    assert.deepEqual(del, { id: d.id, deleted: true })
    assert.equal(repos.domains.getById(d.id), null)
    assert.equal(repos.domains.countItems(d.id), 0)
    assert.ok(repos.events.list({ limit: 20 }).some((e) => e.type === 'domain.remove' && e.entity_id === d.id))
    assert.throws(() => svc.deleteDomain(d.id), (e) => e.code === 'NOT_FOUND')
  } finally { cleanup() }
})

test('domain-service: backfillDomain 扫描热榜条目并幂等', () => {
  const { db, repos, cleanup } = freshDb()
  try {
    seedItem(db, { id: 'a1', title: 'AI 工具 提升效率' })
    seedItem(db, { id: 'a2', title: 'AI 工具推荐', summary: '效率神器' })
    seedItem(db, { id: 'b1', title: '完全无关的内容' })
    const svc = createDomainService({ repos, settings: makeSettings(repos), searchPlatforms: [], clock: () => T0 })
    const d = svc.createDomain({ name: 'AI 效率', rule: 'AI +效率', backfill: true })
    assert.deepEqual(d.backfill, { scanned: 3, matched: 2, skipped: 0 })
    assert.equal(d.totalHits, 2)
    assert.equal(d.unreadCount, 2)
    assert.equal(d.lastMatchedAt, T0)
    const row = repos.domains.getItem(d.id, 'a1')
    assert.ok(row)
    assert.equal(row.state, 'unread')
    // 无来源关联的条目回填为 unknown（来源按 content_item_sources → sources.kind 推导，见 tests/domain-service-backfill.test.mjs）
    assert.deepEqual(JSON.parse(row.origins_json), ['unknown'])

    const again = svc.backfillDomain(d.id)
    assert.deepEqual(again, { scanned: 3, matched: 0, skipped: 2 })
    assert.equal(svc.getDomain(d.id).totalHits, 2)

    // 回填按 limit 限制扫描量
    const d2 = svc.createDomain({ name: 'AI', rule: 'AI', backfill: true, backfillLimit: 1 })
    assert.equal(d2.backfill.scanned, 1)
  } finally { cleanup() }
})

test('domain-service: listFeed 分页、unread、domainId/state 过滤与扁平字段', () => {
  const { db, repos, cleanup } = freshDb()
  try {
    seedItem(db, { id: 'i1', title: 'AI 工具 一', tags: ['效率', 'AI'], publishedAt: '2026-01-03T00:00:00.000Z' })
    seedItem(db, { id: 'i2', platform: 'zhihu', title: 'AI 工具 二', summary: '摘要二', publishedAt: '2026-01-02T00:00:00.000Z' })
    seedItem(db, { id: 'i3', title: 'AI 工具 三', publishedAt: '2026-01-01T00:00:00.000Z' })
    const svc = createDomainService({ repos, settings: makeSettings(repos), searchPlatforms: [], clock: () => T0 })
    const d1 = svc.createDomain({ name: 'AI 效率', rule: 'AI', backfill: true })
    const d2 = svc.createDomain({ name: 'AI 工具', rule: 'AI', platforms: ['zhihu'], backfill: true })
    assert.equal(d1.totalHits, 3)
    assert.equal(d2.totalHits, 1)

    // 跨全部领域：i1/i2/i3 各在 d1 一条 + i2 在 d2 一条 = 4 条链接
    const all = svc.listFeed({ limit: 10, offset: 0 })
    assert.equal(all.total, 4)
    assert.equal(all.unreadTotal, 4)
    assert.equal(all.limit, 10)
    assert.equal(all.offset, 0)
    assert.equal(all.hasMore, false)
    const d1Feed = svc.listFeed({ domainId: d1.id, limit: 10, offset: 0 })
    const one = d1Feed.items[0]
    for (const k of ['itemId', 'platform', 'title', 'summary', 'url', 'authorId', 'authorName', 'tags', 'publishedAt', 'fetchedAt', 'stats', 'state', 'note', 'matchedAt', 'domainId', 'domainName', 'domainRule', 'origins', 'matchedTerms']) {
      assert.ok(k in one, `missing ${k}`)
    }
    assert.equal(one.itemId, 'i1')
    assert.equal(one.domainId, d1.id)
    assert.equal(one.domainName, 'AI 效率')
    assert.equal(one.domainRule, 'AI')
    assert.deepEqual(one.tags, ['效率', 'AI'])
    assert.deepEqual(one.origins, ['unknown']) // 条目无来源关联 → 回填为 unknown
    assert.equal(one.state, 'unread')

    const page = svc.listFeed({ domainId: d1.id, limit: 1, offset: 1 })
    assert.equal(page.total, 3)
    assert.equal(page.items.length, 1)
    assert.equal(page.hasMore, true)

    const forD2 = svc.listFeed({ domainId: d2.id })
    assert.equal(forD2.total, 1)
    assert.equal(forD2.items[0].itemId, 'i2')
    assert.equal(forD2.items[0].platform, 'zhihu')
    assert.equal(forD2.items[0].summary, '摘要二')
    assert.equal(forD2.items[0].domainId, d2.id)

    // 标已读后 unread 变化与 state 过滤
    const mk = svc.markItem({ domainId: d1.id, itemId: 'i1', state: 'read' })
    assert.equal(mk.unreadTotal, 3) // 4 条链接中 1 条已读
    assert.deepEqual(svc.unread(), { unreadTotal: 3 })
    assert.deepEqual(svc.unread(d1.id), { unreadTotal: 2 })
    assert.equal(svc.listFeed({ domainId: d1.id, state: 'read' }).total, 1)
    assert.equal(svc.listFeed({ state: 'unread' }).total, 3)
    assert.throws(() => svc.listFeed({ state: 'bogus' }), (e) => e.code === 'INVALID_INPUT')
  } finally { cleanup() }
})

test('domain-service: markItem 各状态副作用（unchanged/read 不覆盖 saved/favoriteItem/dismiss 信号）', () => {
  const { db, repos, cleanup } = freshDb()
  const signals = []
  try {
    seedItem(db, { id: 'i1', title: 'AI 工具 提升效率' })
    seedItem(db, { id: 'i2', title: 'AI 工具 实战' })
    seedItem(db, { id: 'i3', title: 'AI 工具 推荐' })
    seedItem(db, { id: 'i4', title: 'AI 工具 清单' })
    const library = createLibraryService({ repos, onCreatorSignal: (s) => signals.push({ ...s, via: 'library' }) })
    const svc = createDomainService({
      repos, settings: makeSettings(repos), searchPlatforms: [], library, clock: () => T0,
      onCreatorSignal: (s) => signals.push({ ...s, via: 'domain' }),
    })
    const d = svc.createDomain({ name: 'AI 效率', rule: 'AI', backfill: true })
    assert.equal(d.totalHits, 4)

    // 同状态重放
    const first = svc.markItem({ domainId: d.id, itemId: 'i1', state: 'read' })
    assert.equal(first.state, 'read')
    assert.equal(first.unreadTotal, 3)
    assert.equal(first.unchanged, undefined)
    const replay = svc.markItem({ domainId: d.id, itemId: 'i1', state: 'read' })
    assert.equal(replay.unchanged, true)
    assert.equal(replay.state, 'read')
    assert.equal(replay.unreadTotal, 3)

    // saved 经 library.favoriteItem 创建素材并回传 materialId
    const saved = svc.markItem({ domainId: d.id, itemId: 'i2', state: 'saved', note: '值得看' })
    assert.equal(saved.state, 'saved')
    assert.ok(saved.materialId)
    assert.equal(saved.unreadTotal, 2)
    const mat = repos.materials.getById(saved.materialId)
    assert.ok(mat)
    assert.equal(mat.item_id, 'i2')
    assert.equal(mat.note, '值得看')

    // read 不覆盖 saved
    const tryRead = svc.markItem({ domainId: d.id, itemId: 'i2', state: 'read' })
    assert.equal(tryRead.unchanged, true)
    assert.equal(tryRead.state, 'saved')
    assert.equal(repos.domains.getItem(d.id, 'i2').state, 'saved')

    // saved 再次 replay 不重复建素材/发信号
    const savedReplay = svc.markItem({ domainId: d.id, itemId: 'i2', state: 'saved' })
    assert.equal(savedReplay.unchanged, true)
    assert.equal(repos.materials.count({}), 1)
    assert.equal(signals.filter((s) => s.action === 'save').length, 1)

    // dismissed 经 onCreatorSignal 记 dismiss
    const dis = svc.markItem({ domainId: d.id, itemId: 'i3', state: 'dismissed' })
    assert.equal(dis.state, 'dismissed')
    assert.equal(dis.unreadTotal, 1)
    const dismissSignals = signals.filter((s) => s.action === 'dismiss')
    assert.equal(dismissSignals.length, 1)
    assert.equal(dismissSignals[0].itemId, 'i3')
    assert.equal(dismissSignals[0].dedupeKey, 'dismiss:i3')
    // dismissed 不覆盖
    const readDismissed = svc.markItem({ domainId: d.id, itemId: 'i3', state: 'read' })
    assert.equal(readDismissed.state, 'dismissed')
    assert.equal(readDismissed.unchanged, true)

    // 非法状态/不存在
    assert.throws(() => svc.markItem({ domainId: d.id, itemId: 'i4', state: 'bogus' }), (e) => e.code === 'INVALID_INPUT')
    assert.throws(() => svc.markItem({ domainId: d.id, itemId: 'missing', state: 'read' }), (e) => e.code === 'NOT_FOUND')
  } finally { cleanup() }
})

test('domain-service: matchItems 按领域规则匹配、合并 origins 去重排序、仅启用领域与 maxHitsPerRun 上限', () => {
  const { db, repos, cleanup } = freshDb()
  try {
    seedItem(db, { id: 'm1', platform: 'zhihu', title: 'AI 工具 提升效率', publishedAt: '2026-01-03T00:00:00.000Z' })
    seedItem(db, { id: 'm2', title: 'AI 工具 实战', publishedAt: '2026-01-02T00:00:00.000Z' })
    seedItem(db, { id: 'm3', title: 'AI 工具 推荐', publishedAt: '2026-01-01T00:00:00.000Z' })
    seedItem(db, { id: 'm4', platform: 'zhihu', title: 'AI 工具 知乎', publishedAt: '2026-01-01T00:00:00.000Z' })
    seedItem(db, { id: 'm5', platform: 'bilibili', title: '普通标题', summary: '没有关键词', publishedAt: '2026-01-01T00:00:00.000Z' })
    const svc = createDomainService({ repos, settings: makeSettings(repos), searchPlatforms: [], clock: () => T0 })
    const d1 = svc.createDomain({ name: 'AI 效率', rule: 'AI +效率', backfill: false })
    const d2 = svc.createDomain({ name: 'AI 工具', rule: 'AI 工具', platforms: ['zhihu'], backfill: false })
    const dOff = svc.createDomain({ name: '停用', rule: 'AI', enabled: false, backfill: false })
    const dCap = svc.createDomain({ name: '限流', rule: 'AI 工具', maxHitsPerRun: 1, backfill: false })

    const r1 = svc.matchItems([{ id: 'm1', platform: 'zhihu', title: 'AI 工具 提升效率' }], 'search')
    assert.equal(r1.matched, 3) // d1, d2, dCap；dOff 不计
    const per = Object.fromEntries(r1.perDomain.map((p) => [p.domainId, p.matched]))
    assert.equal(per[d1.id], 1)
    assert.equal(per[d2.id], 1)
    assert.equal(per[dCap.id], 1)
    assert.equal(per[dOff.id], undefined)
    assert.deepEqual(JSON.parse(repos.domains.getItem(d1.id, 'm1').origins_json), ['search'])
    assert.equal(repos.domains.getItem(d1.id, 'm1').state, 'unread')

    // 再次以 read 来源命中：合并 origins 且不重复计数
    const r2 = svc.matchItems([{ id: 'm1', platform: 'zhihu', title: 'AI 工具 提升效率' }], 'read')
    assert.equal(r2.matched, 0)
    assert.equal(r2.skipped, 3) // d1/d2 已存在 + dCap 达上限前已存在
    // 仓储按加入顺序去重合并（P1 契约），不重排
    assert.deepEqual(JSON.parse(repos.domains.getItem(d1.id, 'm1').origins_json), ['search', 'read'])
    assert.deepEqual(JSON.parse(repos.domains.getItem(d2.id, 'm1').origins_json), ['search', 'read'])
    assert.equal(repos.domains.getItem(d1.id, 'm1').state, 'unread')

    // 标签参与匹配（条目内容本身无关键词，仅入参 tags 带关键词）
    const r3 = svc.matchItems([{ id: 'm5', platform: 'bilibili', title: '普通标题', tags: ['效率', 'AI'] }], 'account')
    assert.equal(r3.perDomain.find((p) => p.domainId === d1.id).matched, 1)
    assert.equal(r3.perDomain.find((p) => p.domainId === d2.id).matched, 0) // d2 仅限 zhihu

    // 已存在 item 再次命中 skipped 计数
    const r4 = svc.matchItems([{ id: 'm1', platform: 'zhihu', title: 'AI 工具 提升效率' }], 'hot')
    assert.ok(r4.skipped >= 1)

    // 非法 origin / 非数组
    assert.throws(() => svc.matchItems([], 'bogus'), (e) => e.code === 'INVALID_INPUT')
    assert.throws(() => svc.matchItems('x', 'hot'), (e) => e.code === 'INVALID_INPUT')
    // 空数组无副作用
    assert.deepEqual(svc.matchItems([], 'hot'), { matched: 0, skipped: 0, perDomain: [] })
  } finally { cleanup() }
})

function makeSearchStub(db, log, behavior) {
  return async ({ query, platform, domainId }) => {
    log.push({ query, platform, domainId })
    const res = behavior(platform, query, log.length)
    if (res && res.persist !== false && Array.isArray(res.items)) {
      for (const it of res.items) {
        if (!db.prepare('SELECT 1 FROM content_items WHERE id=?').get(it.id)) seedItem(db, it)
      }
    }
    return res
  }
}

test('domain-service: runAutoSearch 基本流程、平台状态映射与预算计数', async () => {
  const { db, repos, cleanup } = freshDb()
  const calls = []
  try {
    seedItem(db, { id: 's1', title: 'AI 工具 新发现' })
    const settings = makeSettings(repos, { domainSearch: { dailyBudget: 10 } })
    const svc = createDomainService({
      repos, settings, searchPlatforms: ['bilibili', 'zhihu', 'github'], clock: () => T0,
      runSearch: makeSearchStub(db, calls, (platform) => {
        if (platform === 'bilibili') return { statuses: [{ platform, status: 'ok', count: 1 }], items: [{ id: 's1', platform: 'bilibili', title: 'AI 工具 新发现' }] }
        if (platform === 'zhihu') return { statuses: [{ platform, status: 'skipped', error: { code: 'NOT_LOGGED_IN' } }], items: [] }
        return { statuses: [{ platform, status: 'error', error: { code: 'INTERNAL' } }], items: [] }
      }),
    })
    const d = svc.createDomain({ name: 'AI 效率', rule: 'AI', platforms: ['bilibili', 'zhihu', 'github'], autoSearch: true, backfill: false })
    const res = await svc.runAutoSearch({ now: T0 })
    assert.equal(res.used, 3)
    assert.equal(res.budget, 10)
    assert.equal(res.stopped, null)
    assert.equal(res.searched.length, 1)
    assert.equal(res.searched[0].domainId, d.id)
    assert.equal(res.searched[0].status, 'ok')
    assert.equal(res.searched[0].matched, 1)
    assert.deepEqual(res.searched[0].platforms, ['bilibili', 'zhihu', 'github'])
    assert.deepEqual(res.searched[0].platformStatuses.map((p) => p.status), ['ok', 'not_logged_in', 'failed'])
    assert.equal(calls.length, 3)
    // 查询词来自领域关键词
    assert.equal(calls[0].query, 'ai') // 规则解析归一化为小写
    assert.equal(calls[0].query, calls[1].query)
    assert.equal(calls.every((c) => c.domainId === d.id), true)

    const after = svc.getDomain(d.id)
    assert.equal(after.lastAttemptAt, T0)
    assert.equal(after.lastSearchedAt, T0)
    assert.equal(after.lastSearchStatus, 'ok')
    assert.equal(after.totalHits, 1)
    assert.equal(after.unreadCount, 1)
    // 预算持久化在内部键
    assert.deepEqual(repos.settings.getValue('domainSearchBudget'), { date: '2026-03-01', used: 3 })
    const ev = repos.events.list({ limit: 20 }).find((e) => e.type === 'domain.search')
    assert.ok(ev)
    const payload = JSON.parse(ev.payload_json)
    assert.equal(payload.domainId, d.id)
    assert.equal(payload.status, 'ok')
    assert.equal(payload.matched, 1)
    assert.equal(payload.used, 3)
    assert.deepEqual(payload.platforms, ['bilibili', 'zhihu', 'github'])
  } finally { cleanup() }
})

test('domain-service: runAutoSearch 预算跨重启持久化、耗尽停止并记 skipped_budget、跨天重置', async () => {
  const { db, repos, cleanup } = freshDb()
  const calls = []
  try {
    const settings = makeSettings(repos, { domainSearch: { dailyBudget: 2 } })
    const build = () => createDomainService({
      repos, settings, searchPlatforms: ['bilibili', 'zhihu'], clock: () => T0,
      runSearch: makeSearchStub(db, calls, (platform) => ({ statuses: [{ platform, status: 'ok', count: 0 }], items: [] })),
    })
    const svc = build()
    const d = svc.createDomain({ name: 'AI 效率', rule: 'AI +效率', platforms: ['bilibili', 'zhihu'], autoSearch: true, backfill: false })
    // 模拟之前已用 1 次
    repos.settings.setValue('domainSearchBudget', { date: '2026-03-01', used: 1 })
    const r1 = await svc.runAutoSearch({ now: T0 })
    assert.equal(r1.used, 2)
    assert.equal(r1.stopped, 'budget_exhausted')
    assert.equal(calls.length, 1) // 只剩 1 次额度
    assert.equal(r1.searched.length, 1)
    assert.equal(r1.searched[0].platforms.length, 1)
    assert.equal(r1.searched[0].status, 'ok') // 一个平台成功即 ok
    assert.equal(r1.searched[0].platforms[0], 'bilibili')
    assert.equal(svc.getDomain(d.id).lastSearchedAt, T0)

    // 模拟重启：重新建服务实例，预算仍为 2/2，且当天不再查询
    const svc2 = build()
    svc2.updateDomain(d.id, { enabled: false })
    svc2.updateDomain(d.id, { enabled: true })
    // 清掉 last_attempt_at 让它重新到期
    db.prepare("UPDATE domains SET last_attempt_at = NULL WHERE id = ?").run(d.id)
    const r2 = await svc2.runAutoSearch({ now: T0 })
    assert.equal(r2.used, 2)
    assert.equal(r2.stopped, 'budget_exhausted')
    assert.equal(calls.length, 1)
    assert.equal(r2.searched.length, 0)
    const row = repos.domains.getById(d.id)
    assert.equal(row.last_attempt_at, null) // 预算未执行不计
    assert.equal(row.last_search_status, 'ok') // 未覆盖状态
    const evs = repos.events.list({ limit: 20 }).map((e) => JSON.parse(e.payload_json))
    assert.ok(evs.some((p) => p.status === 'skipped_budget' && p.domainId === d.id))

    // 跨天：预算重置为 0，可再次查询
    const svc3 = build()
    const nextDay = '2026-03-02T01:00:00.000Z'
    const r3 = await svc3.runAutoSearch({ now: nextDay })
    assert.equal(r3.used, 2)
    assert.equal(calls.length, 3)
    assert.equal(r3.searched.length, 1)
    assert.equal(r3.searched[0].platforms.length, 2)
    assert.equal(repos.settings.getValue('domainSearchBudget').date, '2026-03-02')
    assert.equal(repos.settings.getValue('domainSearchBudget').used, 2)
  } finally { cleanup() }
})

test('domain-service: runAutoSearch 6h 间隔、每轮最多 3 领域、公平调度与失败不写 searchedAt', async () => {
  const { db, repos, cleanup } = freshDb()
  const calls = []
  try {
    const settings = makeSettings(repos, { domainSearch: { dailyBudget: 100 } })
    let behavior = () => ({ statuses: [{ status: 'skipped', error: { code: 'NOT_LOGGED_IN' } }], items: [] })
    const svc = createDomainService({
      repos, settings, searchPlatforms: ['bilibili'], clock: () => T0,
      searchService: { search: async (input) => { calls.push(input); return behavior(input.platforms[0]) } },
    })
    const d1 = svc.createDomain({ name: 'D1', rule: 'alpha', platforms: ['bilibili'], autoSearch: true, backfill: false })
    const d2 = svc.createDomain({ name: 'D2', rule: 'beta', platforms: ['bilibili'], autoSearch: true, backfill: false })
    const d3 = svc.createDomain({ name: 'D3', rule: 'gamma', platforms: ['bilibili'], autoSearch: true, backfill: false })
    const d4 = svc.createDomain({ name: 'D4', rule: 'delta', platforms: ['bilibili'], autoSearch: true, backfill: false })
    // 固定创建顺序下 id 排序不可控：通过设置 last_attempt_at 控制公平顺序
    const old = '2026-02-01T00:00:00.000Z'
    for (const d of [d1, d2, d3]) repos.domains.recordAttempt(d.id, { at: old, status: 'ok', searchedAt: old })

    // 第一轮：d1..d3 已到期且 last_attempt_at 最旧，d4 尚未到期（last_attempt_at NULL 其实最先！）
    // 说明：NULL 最先 —— 因此 d4 会进入本轮候选，共 4 个到期但每轮只选 3 个。
    const r1 = await svc.runAutoSearch({ now: T0 })
    assert.equal(r1.searched.length, 3)
    const ids1 = r1.searched.map((s) => s.domainId)
    assert.ok(ids1.includes(d4.id)) // NULL 优先
    const notSelected = [d1, d2, d3, d4].find((d) => !ids1.includes(d.id))
    assert.ok(notSelected)
    // 前 3 个全为未登录：写 last_attempt_at，不写 last_searched_at
    for (const id of ids1) {
      const row = repos.domains.getById(id)
      assert.equal(row.last_attempt_at, T0)
      assert.equal(row.last_search_status, 'skipped_not_logged_in')
      assert.equal(row.last_searched_at, id === d1.id || id === d2.id || id === d3.id ? old : null)
    }
    const untouched = repos.domains.getById(notSelected.id)
    assert.equal(untouched.last_attempt_at, untouched.id === d4.id ? null : old)

    // 第二轮 1 小时后：刚尝试过的 3 个 6h 内不再到期；未选中的那个若 NULL 则仍到期，否则等 6h
    const t1 = '2026-03-01T03:00:00.000Z'
    behavior = (platform) => ({ statuses: [{ platform, status: 'ok', count: 0 }], items: [] })
    const r2 = await svc.runAutoSearch({ now: t1 })
    if (notSelected.id === d4.id) {
      assert.deepEqual(r2.searched.map((s) => s.domainId), [d4.id])
    } else {
      // notSelected 是旧 last_attempt_at 的领域之一，仍在 6h 外 → 到期
      assert.deepEqual(r2.searched.map((s) => s.domainId), [notSelected.id])
    }
    const okRow = repos.domains.getById(r2.searched[0].domainId)
    assert.equal(okRow.last_search_status, 'ok')
    assert.equal(okRow.last_searched_at, t1)
    assert.equal(okRow.last_attempt_at, t1)

    // 6 小时后（t1+6h）：第一轮尝试的领域都重新到期，但每轮只选 3 个且按 last_attempt_at 公平排序；
    // r2 刚尝试过的领域 last_attempt_at 最新，本轮让位给更久未尝试的 3 个领域。
    const t2 = '2026-03-01T09:00:00.000Z'
    const r3 = await svc.runAutoSearch({ now: t2 })
    assert.equal(r3.searched.length, 3)
    assert.equal(r3.searched.some((s) => s.domainId === r2.searched[0].domainId), false)
    // 所有尝试都写 last_attempt_at
    for (const s of r3.searched) {
      assert.equal(repos.domains.getById(s.domainId).last_attempt_at, t2)
    }
  } finally { cleanup() }
})

test('domain-service: runAutoSearch 全平台冷却/未登录只写 last_attempt_at 与状态，不写 searchedAt；预算耗尽事件', async () => {
  const { db, repos, cleanup } = freshDb()
  try {
    const settings = makeSettings(repos, { domainSearch: { dailyBudget: 5 } })
    const svc = createDomainService({
      repos, settings, searchPlatforms: ['bilibili'], clock: () => T0,
      runSearch: async ({ platform }) => ({ statuses: [{ platform, status: 'skipped', error: { code: 'RATE_LIMITED' } }], items: [] }),
    })
    const d = svc.createDomain({ name: '冷却', rule: 'alpha', platforms: ['bilibili'], autoSearch: true, backfill: false })
    const r = await svc.runAutoSearch({ now: T0 })
    assert.equal(r.searched[0].status, 'skipped_cooldown')
    assert.deepEqual(r.searched[0].platformStatuses.map((p) => p.status), ['cooling'])
    const row = repos.domains.getById(d.id)
    assert.equal(row.last_search_status, 'skipped_cooldown')
    assert.equal(row.last_searched_at, null)
    assert.equal(row.last_attempt_at, T0)
    // 6h 内不再被选中
    const r2 = await svc.runAutoSearch({ now: '2026-03-01T07:59:59.000Z' })
    assert.equal(r2.searched.length, 0)
    assert.equal(r2.stopped, null)
    // 6h 后重新到期
    const r3 = await svc.runAutoSearch({ now: '2026-03-01T08:00:01.000Z' })
    assert.equal(r3.searched.length, 1)
    assert.equal(r3.searched[0].domainId, d.id)
  } finally { cleanup() }
})

test('domain-service: runAutoSearch 禁用来源不参与、无平台/无查询记 skipped_disabled、failed 不写 searchedAt', async () => {
  const { db, repos, cleanup } = freshDb()
  try {
    const settings = makeSettings(repos, { domainSearch: { dailyBudget: 5 }, disabledSources: ['bilibili.search'] })
    const svc = createDomainService({
      repos, settings, searchPlatforms: () => [{ platform: 'bilibili', kind: 'search' }, { platform: 'zhihu', kind: 'search' }], clock: () => T0,
      runSearch: async ({ platform }) => {
        if (platform === 'zhihu') throw Object.assign(new Error('boom'), { code: 'INTERNAL' })
        return { statuses: [{ platform, status: 'ok', count: 0 }], items: [] }
      },
    })
    // bilibili 在 disabledSources → 排除，仅剩 zhihu 失败
    const dFail = svc.createDomain({ name: '失败', rule: 'alpha', platforms: ['bilibili', 'zhihu'], autoSearch: true, backfill: false })
    const r = await svc.runAutoSearch({ now: T0 })
    assert.equal(r.searched.length, 1)
    assert.deepEqual(r.searched[0].platforms, ['zhihu'])
    assert.equal(r.searched[0].status, 'failed')
    assert.equal(repos.domains.getById(dFail.id).last_searched_at, null)
    assert.equal(repos.domains.getById(dFail.id).last_search_status, 'failed')

    // 全部平台被禁用 → skipped_disabled，不耗预算
    const usedBefore = r.used
    const dNone = svc.createDomain({ name: '无平台', rule: 'beta', platforms: ['bilibili'], autoSearch: true, backfill: false })
    const t1 = '2026-03-01T07:00:00.000Z'
    const r2 = await svc.runAutoSearch({ now: t1 })
    assert.equal(r2.searched.length, 1)
    assert.equal(r2.searched[0].domainId, dNone.id)
    assert.equal(r2.searched[0].status, 'skipped_disabled')
    assert.equal(r2.used, usedBefore)
    assert.equal(repos.domains.getById(dNone.id).last_searched_at, null)
    assert.equal(repos.domains.getById(dNone.id).last_attempt_at, t1)

    // 每领域最多 6 个平台（即使更多）
    const sevenPlatforms = ['bilibili', 'zhihu', 'weibo', 'xiaohongshu', 'douyin', 'youtube', 'github']
    const many = svc.createDomain({ name: '多平台', rule: 'gamma', platforms: sevenPlatforms, autoSearch: true, maxHitsPerRun: 9, backfill: false })
    const svc2 = createDomainService({
      repos, settings: makeSettings(repos, { domainSearch: { dailyBudget: 50 } }), searchPlatforms: sevenPlatforms, clock: () => T0,
      runSearch: async ({ platform }) => ({ statuses: [{ platform, status: 'ok', count: 0 }], items: [] }),
    })
    // 让旧领域都不到期（last_attempt_at 设为本次 now）
    const now3 = '2026-03-02T01:00:00.000Z'
    db.prepare("UPDATE domains SET last_attempt_at = ? WHERE id != ?").run(now3, many.id)
    const r3 = await svc2.runAutoSearch({ now: now3 })
    assert.equal(r3.searched.length, 1)
    assert.equal(r3.searched[0].domainId, many.id)
    assert.equal(r3.searched[0].platforms.length, 6)
  } finally { cleanup() }
})
