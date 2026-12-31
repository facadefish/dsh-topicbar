import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { openDatabase, closeDatabase } from '../lib/infra/sqlite/db.js'
import { migrate } from '../lib/infra/sqlite/migrate.js'
import { createRepositories } from '../lib/infra/sqlite/repositories/index.js'

function freshDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-repos-v7-'))
  const dbPath = path.join(dir, 'topicbar.db')
  const db = openDatabase(dbPath)
  migrate(db, { dbPath, backupsDir: path.join(dir, 'backups') })
  const repos = createRepositories(db)
  const cleanup = () => { closeDatabase(db); fs.rmSync(dir, { recursive: true, force: true }) }
  return { db, repos, cleanup }
}

function seedItems(db, ids) {
  for (const id of ids) {
    db.prepare(`INSERT INTO content_items (id, platform, kind, url, canonical_url, title, summary, fetched_at, content_hash)
      VALUES (?, 'bilibili', 'video', ?, ?, ?, '摘要', '2026-01-01T00:00:00.000Z', ?)`)
      .run(id, `https://x.com/${id}`, `https://x.com/${id}`, `标题 ${id}`, `h-${id}`)
  }
}

test('repos v7: createRepositories 注册新仓储', () => {
  const { repos, cleanup } = freshDb()
  for (const key of ['domains', 'profile', 'topicDomains', 'accountAnalyses']) {
    assert.equal(typeof repos[key], 'object', key)
  }
  assert.equal(typeof repos.transaction, 'function')
  cleanup()
})

test('repos v7: domains CRUD、列表过滤与更新', () => {
  const { db, repos, cleanup } = freshDb()
  const id1 = repos.domains.create({ id: 'd1', name: 'AI 效率', rule: 'AI 工具 +效率', keywords: ['AI', '效率'], platforms: ['bilibili'], autoSearch: false, enabled: true, maxHitsPerRun: 5, createdAt: '2026-01-01T00:00:00.000Z' })
  assert.equal(id1, 'd1')
  const id2 = repos.domains.create({ name: '独立开发', rule: '独立开发', platforms: [], enabled: false, createdAt: '2026-01-02T00:00:00.000Z' })
  assert.match(id2, /^dom_/)
  const d1 = repos.domains.getById('d1')
  assert.equal(d1.name, 'AI 效率')
  assert.equal(d1.keywords_json, '["AI","效率"]')
  assert.equal(d1.platforms_json, '["bilibili"]')
  assert.equal(d1.auto_search, 0)
  assert.equal(d1.enabled, 1)
  assert.equal(d1.max_hits_per_run, 5)
  const d2 = repos.domains.getById(id2)
  assert.equal(d2.platforms_json, null)
  assert.equal(d2.enabled, 0)
  assert.equal(repos.domains.getById('missing'), null)
  assert.deepEqual(repos.domains.list().map((d) => d.id), ['d1', id2])
  assert.deepEqual(repos.domains.list({ enabled: true }).map((d) => d.id), ['d1'])
  assert.deepEqual(repos.domains.list({ enabled: false }).map((d) => d.id), [id2])
  assert.deepEqual(repos.domains.list({ autoSearch: false }).length, 2)

  assert.equal(repos.domains.update('d1', { name: 'AI 提效', keywords_json: '["AI"]', platforms_json: '["bilibili","zhihu"]', auto_search: 1, enabled: false, max_hits_per_run: 9 }), 1)
  const u = repos.domains.getById('d1')
  assert.equal(u.name, 'AI 提效')
  assert.equal(u.rule, 'AI 工具 +效率')
  assert.equal(u.keywords_json, '["AI"]')
  assert.equal(u.platforms_json, '["bilibili","zhihu"]')
  assert.equal(u.auto_search, 1)
  assert.equal(u.enabled, 0)
  assert.equal(u.max_hits_per_run, 9)
  // 数组入参兼容：keywords 数组 / platforms 空数组 → NULL
  repos.domains.update('d1', { keywords: ['A', 'B'], platforms: [] })
  const u2 = repos.domains.getById('d1')
  assert.equal(u2.keywords_json, '["A","B"]')
  assert.equal(u2.platforms_json, null)
  assert.equal(repos.domains.update('missing', { name: 'x' }), 0)

  const events = db.prepare("SELECT type FROM events WHERE entity_type='domain' ORDER BY id").all().map((r) => r.type)
  assert.deepEqual(events, ['domain.create', 'domain.create', 'domain.update', 'domain.update'])
  assert.equal(repos.domains.remove('d1'), 1)
  assert.equal(repos.domains.getById('d1'), null)
  assert.equal(repos.domains.remove('d1'), 0)
  cleanup()
})

test('repos v7: domains 自动搜索到期公平调度与尝试记录', () => {
  const { repos, cleanup } = freshDb()
  for (const id of ['a', 'b', 'c', 'd']) repos.domains.create({ id, name: id, rule: 'AI', autoSearch: true, createdAt: `2026-01-0${'abcd'.indexOf(id) + 1}T00:00:00.000Z` })
  repos.domains.create({ id: 'off', name: 'off', rule: 'AI', autoSearch: true, enabled: false, createdAt: '2026-01-01T00:00:00.000Z' })
  repos.domains.create({ id: 'noauto', name: 'noauto', rule: 'AI', autoSearch: false, createdAt: '2026-01-01T00:00:00.000Z' })

  const t0 = '2026-03-01T00:00:00.000Z'
  assert.deepEqual(repos.domains.dueForAutoSearch(t0).map((d) => d.id), ['a', 'b', 'c'])
  // 记录 a 被尝试（跳过状态）后：a 6 小时内不再到期，d 补位
  repos.domains.recordAttempt('a', { at: t0, status: 'skipped_cooldown' })
  const a1 = repos.domains.getById('a')
  assert.equal(a1.last_attempt_at, t0)
  assert.equal(a1.last_search_status, 'skipped_cooldown')
  assert.equal(a1.last_searched_at, null)
  assert.deepEqual(repos.domains.dueForAutoSearch('2026-03-01T01:00:00.000Z').map((d) => d.id), ['b', 'c', 'd'])
  assert.deepEqual(repos.domains.dueForAutoSearch('2026-03-01T05:59:59.999Z', 6 * 3600e3, 10).map((d) => d.id), ['b', 'c', 'd'])
  // 6 小时后 a 恢复到期；NULL 排在前，a 排在最后
  assert.deepEqual(repos.domains.dueForAutoSearch('2026-03-01T06:00:00.000Z', 6 * 3600e3, 10).map((d) => d.id), ['b', 'c', 'd', 'a'])
  assert.deepEqual(repos.domains.dueForAutoSearch('2026-03-01T06:00:00.000Z', 6 * 3600e3, 2).map((d) => d.id), ['b', 'c'])
  // 实际搜索时写 last_searched_at；后续 skipped 尝试不覆盖已有 last_searched_at
  repos.domains.recordAttempt('b', { at: '2026-03-01T06:00:00.000Z', status: 'ok', searchedAt: '2026-03-01T06:00:00.000Z' })
  assert.equal(repos.domains.getById('b').last_searched_at, '2026-03-01T06:00:00.000Z')
  repos.domains.recordAttempt('b', { at: '2026-03-01T13:00:00.000Z', status: 'skipped_budget' })
  const b2 = repos.domains.getById('b')
  assert.equal(b2.last_attempt_at, '2026-03-01T13:00:00.000Z')
  assert.equal(b2.last_search_status, 'skipped_budget')
  assert.equal(b2.last_searched_at, '2026-03-01T06:00:00.000Z')
  assert.throws(() => repos.domains.dueForAutoSearch('not-a-date'), /invalid now/)
  repos.domains.setLastMatched('a', '2026-03-02T00:00:00.000Z')
  assert.equal(repos.domains.getById('a').last_matched_at, '2026-03-02T00:00:00.000Z')
  cleanup()
})

test('repos v7: domains 命中流 domain_items 合并来源、状态与列表查询', () => {
  const { db, repos, cleanup } = freshDb()
  seedItems(db, ['i1', 'i2', 'i3'])
  repos.domains.create({ id: 'd1', name: 'AI 效率', rule: 'AI' })
  repos.domains.create({ id: 'd2', name: '开发', rule: '开发' })
  const first = repos.domains.addItem('d1', 'i1', { origin: 'hot', firstSeenAt: '2026-01-01T00:00:00.000Z', matchedTerms: ['AI'] })
  assert.equal(first.state, 'unread')
  assert.equal(first.origins_json, '["hot"]')
  assert.equal(first.first_seen_at, '2026-01-01T00:00:00.000Z')
  assert.equal(first.matched_terms_json, '["AI"]')
  // 合并：不同来源并集，保留 state/first_seen_at；新来源追加
  repos.domains.setItemState('d1', 'i1', 'saved')
  const merged = repos.domains.addItem('d1', 'i1', { origin: 'search', matchedTerms: ['AI', '工具'] })
  assert.equal(merged.origins_json, '["hot","search"]')
  assert.equal(merged.state, 'saved')
  assert.equal(merged.first_seen_at, '2026-01-01T00:00:00.000Z')
  assert.equal(merged.matched_terms_json, '["AI","工具"]')
  // 重复来源去重
  assert.equal(repos.domains.addItem('d1', 'i1', { origin: 'hot' }).origins_json, '["hot","search"]')
  // unknown 占位在得到真实来源时被移除
  repos.domains.addItem('d1', 'i2', { origin: 'unknown', firstSeenAt: '2026-01-02T00:00:00.000Z' })
  assert.equal(repos.domains.getItem('d1', 'i2').origins_json, '["unknown"]')
  repos.domains.addItem('d1', 'i2', { origin: 'read' })
  assert.equal(repos.domains.getItem('d1', 'i2').origins_json, '["read"]')
  repos.domains.addItem('d2', 'i1', { origin: 'hot', firstSeenAt: '2026-01-03T00:00:00.000Z' })
  repos.domains.addItem('d2', 'i3', { origin: 'unknown', firstSeenAt: '2026-01-04T00:00:00.000Z' })

  assert.equal(repos.domains.setItemState('d1', 'i2', 'dismissed'), 1)
  assert.equal(repos.domains.getItem('d1', 'i2').state, 'dismissed')
  assert.throws(() => repos.domains.setItemState('d1', 'i2', 'bogus'), /invalid domain_items state/)

  assert.equal(repos.domains.countItems('d1'), 2)
  assert.equal(repos.domains.countItems('d1', { state: 'unread' }), 0)
  assert.equal(repos.domains.countItems('d1', { state: 'saved' }), 1)
  assert.equal(repos.domains.countUnread('d1'), 0)
  assert.equal(repos.domains.countUnread(), 2)
  assert.deepEqual(repos.domains.listDomainIdsForItem('i1'), ['d1', 'd2'])
  assert.deepEqual(repos.domains.listDomainIdsForItem('nope'), [])

  const items = repos.domains.listItems('d1')
  assert.deepEqual(items.map((r) => r.item_id), ['i2', 'i1'])
  const it = items[0]
  for (const key of ['domain_id', 'domain_name', 'domain_rule', 'item_id', 'matched_at', 'matched_terms_json', 'state', 'origins_json', 'platform', 'title', 'summary', 'url', 'canonical_url', 'author_name', 'published_at', 'fetched_at', 'tags_json', 'stats_json']) {
    assert.ok(key in it, key)
  }
  assert.equal(it.domain_name, 'AI 效率')
  assert.equal(it.domain_rule, 'AI')
  assert.equal(it.title, '标题 i2')
  assert.equal(it.platform, 'bilibili')
  assert.deepEqual(repos.domains.listItems('d1', { state: 'unread' }).map((r) => r.item_id), [])
  assert.deepEqual(repos.domains.listItems('d1', { state: 'saved' }).map((r) => r.item_id), ['i1'])
  assert.deepEqual(repos.domains.listItems('d1', { limit: 1, offset: 1 }).map((r) => r.item_id), ['i1'])

  const links = repos.domains.listLinks({ domainId: 'd1', states: ['saved'] })
  assert.deepEqual(links.map((l) => l.item_id), ['i1'])
  for (const key of ['domain_id', 'item_id', 'origins_json', 'matched_terms_json', 'state', 'first_seen_at', 'domain_name', 'domain_rule', 'domain_keywords_json', 'domain_platforms_json', 'domain_enabled']) {
    assert.ok(key in links[0], key)
  }
  assert.equal(links[0].domain_name, 'AI 效率')
  assert.deepEqual(repos.domains.listLinks().map((l) => `${l.domain_id}:${l.item_id}`), ['d2:i3', 'd2:i1', 'd1:i2', 'd1:i1'])
  assert.equal(repos.domains.listLinks({ states: [] }).length, 4)
  cleanup()
})

test('repos v7: profile 单行读取与部分更新', () => {
  const { repos, cleanup } = freshDb()
  const p0 = repos.profile.get()
  assert.equal(p0.id, 1)
  assert.equal(p0.positioning, null)
  assert.equal(p0.audience, null)
  assert.equal(p0.platforms_json, null)
  assert.equal(p0.notes, null)
  assert.equal(p0.onboarding_done, 0)
  assert.ok(p0.created_at && p0.updated_at)
  const p1 = repos.profile.update({ positioning: 'AI 工具测评', audience: '开发者' })
  assert.equal(p1.positioning, 'AI 工具测评')
  assert.equal(p1.audience, '开发者')
  assert.equal(p1.onboarding_done, 0)
  const p2 = repos.profile.update({ platforms: ['bilibili', 'zhihu'], notes: '周更', onboarding_done: 1 })
  assert.equal(p2.positioning, 'AI 工具测评')
  assert.equal(p2.platforms_json, '["bilibili","zhihu"]')
  assert.equal(p2.notes, '周更')
  assert.equal(p2.onboarding_done, 1)
  const p3 = repos.profile.update({ onboardingDone: false, platforms_json: null })
  assert.equal(p3.onboarding_done, 0)
  assert.equal(p3.platforms_json, null)
  assert.equal(p3.audience, '开发者')
  cleanup()
})

test('repos v7: topicDomains 人工/自动归属、人工不降级与同领域统计', () => {
  const { db, repos, cleanup } = freshDb()
  for (const id of ['d1', 'd2', 'd3']) repos.domains.create({ id, name: id, rule: 'AI' })
  const addTopic = (id, status, createdAt) => db.prepare(`INSERT INTO topics (id, title, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`).run(id, `选题 ${id}`, status, createdAt, createdAt)
  addTopic('t1', 'idea', '2026-01-10T00:00:00.000Z')
  addTopic('t2', 'archived', '2026-01-20T00:00:00.000Z')
  addTopic('t3', 'used', '2026-01-25T00:00:00.000Z')
  addTopic('t4', 'idea', '2025-01-01T00:00:00.000Z')

  // replaceAuto：自动行增删；人工行保留 manual 且不降级
  repos.topicDomains.replaceAuto('t1', ['d1', 'd2'], '2026-02-01T00:00:00.000Z')
  assert.deepEqual(repos.topicDomains.listByTopic('t1').map((r) => `${r.domain_id}:${r.source}`), ['d1:auto', 'd2:auto'])
  repos.topicDomains.setManual('t1', ['d2', 'd3'], '2026-02-02T00:00:00.000Z')
  assert.deepEqual(repos.topicDomains.listByTopic('t1').map((r) => `${r.domain_id}:${r.source}`), ['d1:auto', 'd2:manual', 'd3:manual'])
  // auto 重算命中 d2：仍为 manual 且 matched_at 更新；移除 d1 的 auto 行
  repos.topicDomains.replaceAuto('t1', ['d2'], '2026-02-03T00:00:00.000Z')
  const t1 = repos.topicDomains.listByTopic('t1')
  assert.deepEqual(t1.map((r) => `${r.domain_id}:${r.source}`), ['d2:manual', 'd3:manual'])
  assert.equal(t1[0].matched_at, '2026-02-03T00:00:00.000Z')
  assert.equal(t1[1].matched_at, '2026-02-02T00:00:00.000Z')
  // 人工移除 d3；auto 空集合清除 auto 行不影响 manual
  repos.topicDomains.setManual('t1', ['d2'], '2026-02-04T00:00:00.000Z')
  repos.topicDomains.replaceAuto('t1', [], '2026-02-05T00:00:00.000Z')
  assert.deepEqual(repos.topicDomains.listByTopic('t1').map((r) => r.domain_id), ['d2'])

  // 同领域近 30 天选题统计：排除 archived 与本题、跨领域去重
  repos.topicDomains.replaceAuto('t2', ['d1', 'd2'], '2026-02-01T00:00:00.000Z')
  repos.topicDomains.replaceAuto('t3', ['d2'], '2026-02-01T00:00:00.000Z')
  repos.topicDomains.replaceAuto('t4', ['d2'], '2026-02-01T00:00:00.000Z')
  assert.equal(repos.topicDomains.countRecentTopicsByDomains(['d1', 'd2'], '2026-01-01T00:00:00.000Z'), 2)
  assert.equal(repos.topicDomains.countRecentTopicsByDomains(['d1', 'd2'], '2026-01-01T00:00:00.000Z', 't3'), 1)
  assert.equal(repos.topicDomains.countRecentTopicsByDomains(['d1'], '2026-01-01T00:00:00.000Z'), 0)
  assert.equal(repos.topicDomains.countRecentTopicsByDomains(['d2'], '2026-01-01T00:00:00.000Z', 't1'), 1)
  assert.equal(repos.topicDomains.countRecentTopicsByDomains([], '2026-01-01T00:00:00.000Z'), 0)
  assert.equal(repos.topicDomains.countRecentTopicsByDomains(['d3'], '2026-01-01T00:00:00.000Z'), 0)

  // listByTopics 去重 + 排序
  assert.deepEqual(repos.topicDomains.listByTopics(['t3', 't2', 't3']).map((r) => `${r.topic_id}:${r.domain_id}`), ['t2:d1', 't2:d2', 't3:d2'])
  assert.deepEqual(repos.topicDomains.listByTopics([]), [])
  assert.deepEqual(repos.topicDomains.listDomainLastTopicAt().map((r) => `${r.domain_id}:${r.last_topic_at}`), ['d2:2026-01-25T00:00:00.000Z'])
  // 删领域级联删除归属行
  repos.domains.remove('d2')
  assert.deepEqual(repos.topicDomains.listByTopics(['t2', 't3', 't4']).map((r) => `${r.topic_id}:${r.domain_id}`), ['t2:d1'])
  cleanup()
})

test('repos v7: accountAnalyses 保存/覆盖/删除', () => {
  const { db, repos, cleanup } = freshDb()
  db.prepare(`INSERT INTO accounts (id, platform, native_id, is_self) VALUES ('acc1','bilibili','u1',1)`).run()
  db.prepare(`INSERT INTO accounts (id, platform, native_id, is_self) VALUES ('acc2','zhihu','u2',0)`).run()
  assert.equal(repos.accountAnalyses.get('acc1'), null)
  const saved = repos.accountAnalyses.save('acc1', { generatedAt: '2026-03-01T00:00:00.000Z', sampleSize: 5, summary: { themes: ['AI'], tone: '干练' } })
  assert.equal(saved.account_id, 'acc1')
  assert.equal(saved.sample_size, 5)
  assert.equal(saved.summary_json, '{"themes":["AI"],"tone":"干练"}')
  const upserted = repos.accountAnalyses.save('acc1', { generatedAt: '2026-03-02T00:00:00.000Z', sampleSize: 8, summary: '{"themes":["开发"]}' })
  assert.equal(upserted.generated_at, '2026-03-02T00:00:00.000Z')
  assert.equal(upserted.sample_size, 8)
  assert.equal(upserted.summary_json, '{"themes":["开发"]}')
  assert.equal(repos.accountAnalyses.remove('acc1'), 1)
  assert.equal(repos.accountAnalyses.get('acc1'), null)
  assert.equal(repos.accountAnalyses.remove('acc1'), 0)
  // 删除账号级联删除分析
  repos.accountAnalyses.save('acc2', { generatedAt: '2026-03-01T00:00:00.000Z', sampleSize: 1, summary: {} })
  db.prepare("DELETE FROM accounts WHERE id='acc2'").run()
  assert.equal(repos.accountAnalyses.get('acc2'), null)
  cleanup()
})

test('repos v7: topics 新列、delete 级联、lastStatusEventAt、三类证据查询', () => {
  const { db, repos, cleanup } = freshDb()
  seedItems(db, ['i1', 'i2', 'i3'])
  db.prepare(`INSERT INTO accounts (id, platform, native_id, is_self) VALUES ('acc1','bilibili','u1',1)`).run()
  db.prepare(`INSERT INTO accounts (id, platform, native_id, is_self) VALUES ('acc2','zhihu','u2',0)`).run()
  db.prepare(`INSERT INTO account_works (account_id, item_id, relation, first_seen_at, last_seen_at) VALUES ('acc1','i3','work','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z')`).run()
  db.prepare(`INSERT INTO account_works (account_id, item_id, relation, first_seen_at, last_seen_at) VALUES ('acc2','i3','work','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z')`).run()
  repos.domains.create({ id: 'd1', name: 'AI', rule: 'AI' })
  const matId = repos.materials.create({ id: 'mat1', type: 'text', title: '素材', text_content: '正文' })

  const t1 = repos.topics.create({ id: 't1', title: '选题一', keywords: ['AI'], score: { total: 80 }, reasons: [{ type: 'domain', text: '理由' }], brief: { format: '图文' }, origin: { candidateKey: 'item:i1' } })
  const row = repos.topics.getById(t1)
  assert.equal(row.score_version, 2)
  assert.equal(row.reasons_json, '[{"type":"domain","text":"理由"}]')
  assert.equal(row.brief_json, '{"format":"图文"}')
  assert.equal(row.origin_json, '{"candidateKey":"item:i1"}')
  // 默认 score_version 2、新列 NULL
  const t2 = repos.topics.create({ id: 't2', title: '选题二' })
  const row2 = repos.topics.getById(t2)
  assert.equal(row2.score_version, 2)
  assert.equal(row2.reasons_json, null)
  assert.equal(row2.origin_json, null)
  // 显式 scoreVersion / score_version
  repos.topics.create({ id: 't3', title: '历史', scoreVersion: 1 })
  assert.equal(repos.topics.getById('t3').score_version, 1)

  // update 新列
  repos.topics.update('t1', { title: '选题一改', reasons: [{ type: 'heat', text: '热' }], brief_json: '{"format":"长文"}', origin: { candidateKey: 'material:mat1' }, score_version: 2 })
  const up = repos.topics.getById('t1')
  assert.equal(up.title, '选题一改')
  assert.equal(up.reasons_json, '[{"type":"heat","text":"热"}]')
  assert.equal(up.brief_json, '{"format":"长文"}')
  assert.equal(up.origin_json, '{"candidateKey":"material:mat1"}')
  assert.equal(up.score_version, 2)
  // updateScore 同步快照
  repos.topics.updateScore('t1', { total: 91 }, { reasons: [{ type: 'freshness', text: '新' }], brief: { format: '短视频' }, scoreVersion: 2 })
  const us = repos.topics.getById('t1')
  assert.equal(us.score_json, '{"total":91}')
  assert.equal(us.reasons_json, '[{"type":"freshness","text":"新"}]')
  assert.equal(us.brief_json, '{"format":"短视频"}')
  assert.equal(us.score_version, 2)

  // listAllIds 排序
  assert.deepEqual(repos.topics.listAllIds(), [t2, t1, 't3'].sort((a, b) => {
    const ra = repos.topics.getById(a); const rb = repos.topics.getById(b)
    return rb.created_at.localeCompare(ra.created_at) || b.localeCompare(a)
  }))
  assert.equal(repos.topics.listAllIds().length, 3)

  // lastStatusEventAt：取最近一条 topic.status 事件
  assert.equal(repos.topics.lastStatusEventAt('t1', 'used'), null)
  repos.events.add('topic.status', 'topic', 't1', { status: 'used' }, '2026-01-01T00:00:00.000Z')
  repos.events.add('topic.status', 'topic', 't1', { status: 'used' }, '2026-02-01T00:00:00.000Z')
  repos.events.add('topic.status', 'topic', 't1', { status: 'archived' }, '2026-03-01T00:00:00.000Z')
  repos.events.add('topic.status', 'topic', 't2', { status: 'used' }, '2026-04-01T00:00:00.000Z')
  assert.equal(repos.topics.lastStatusEventAt('t1', 'used'), '2026-02-01T00:00:00.000Z')
  assert.equal(repos.topics.lastStatusEventAt('t1', 'archived'), '2026-03-01T00:00:00.000Z')
  assert.equal(repos.topics.lastStatusEventAt('t1', 'idea'), null)
  assert.equal(repos.topics.lastStatusEventAt('t2', 'used'), '2026-04-01T00:00:00.000Z')
  repos.topics.updateStatus('t3', 'ready')
  assert.ok(repos.topics.lastStatusEventAt('t3', 'ready'))

  // 三类证据
  const eItem = repos.topics.addEvidence('t1', { itemId: 'i1', quote: 'q1', weight: 1.5 })
  const eMat = repos.topics.addEvidence('t1', { material_id: matId, quote: 'q2' })
  const eWork = repos.topics.addEvidence('t1', { accountId: 'acc1', workItemId: 'i3', workRelation: 'work', quote: 'q3' })
  assert.ok(Number.isInteger(eItem) && eItem > 0)
  assert.deepEqual(repos.topics.listEvidence('t1').map((e) => e.id), [eItem, eMat, eWork])
  const evItem = repos.topics.getEvidence('t1', eItem)
  assert.equal(evItem.item_id, 'i1')
  assert.equal(evItem.weight, 1.5)
  const evWork = repos.topics.getEvidence('t1', eWork)
  assert.equal(evWork.account_id, 'acc1')
  assert.equal(evWork.work_item_id, 'i3')
  assert.equal(evWork.work_relation, 'work')
  assert.equal(evWork.material_id, null)
  // updateEvidence 新签名 / 兼容旧签名
  assert.equal(repos.topics.updateEvidence(eItem, { quote: 'q1b', weight: 2 }).quote, 'q1b')
  assert.equal(repos.topics.updateEvidence('t1', eItem, { quote: 'q1c' }).quote, 'q1c')
  assert.equal(repos.topics.updateEvidence(eItem, { quote: 'q1c' }).weight, 2)
  assert.equal(repos.topics.updateEvidence(99999, { quote: 'x' }), null)
  // 计数
  assert.equal(repos.topics.countEvidence('t1'), 3)
  assert.equal(repos.topics.countEvidenceByMaterial(matId), 1)
  // 批量
  assert.deepEqual([...repos.topics.listEvidenceByTopics(['t1', 't2']).keys()], ['t1'])
  assert.equal(repos.topics.listEvidenceByTopics(['t1']).get('t1').length, 3)
  assert.deepEqual(repos.topics.listAllEvidence().map((e) => e.topic_id), ['t1', 't1', 't1'])
  // 账号作品证据查询
  repos.topics.addEvidence('t2', { accountId: 'acc1', workItemId: 'i3', workRelation: 'work' })
  repos.topics.addEvidence('t2', { itemId: 'i2' })
  repos.topics.addEvidence('t2', { materialId: matId })
  assert.deepEqual(repos.topics.listEvidenceByAccount('acc1').map((e) => e.topic_id), ['t1', 't2'])
  assert.equal(repos.topics.listEvidenceByAccount('acc1', { workItemId: 'i3' }).length, 2)
  assert.equal(repos.topics.listEvidenceByAccount('acc1', { workItemId: 'i1' }).length, 0)
  assert.equal(repos.topics.listEvidenceByAccount('acc1', { workItemId: 'i3', workRelation: 'work' }).length, 2)
  assert.equal(repos.topics.listEvidenceByAccount('acc1', { workItemId: 'i3', workRelation: 'benchmark' }).length, 0)
  assert.equal(repos.topics.listEvidenceByAccount('acc2').length, 0)
  // 删除选题：级联清理证据与领域归属，不触发最少证据触发器
  repos.topicDomains.replaceAuto('t1', ['d1'], '2026-02-01T00:00:00.000Z')
  assert.equal(repos.topics.delete('t1'), 1)
  assert.equal(repos.topics.getById('t1'), null)
  assert.equal(repos.topics.listEvidence('t1').length, 0)
  assert.deepEqual(repos.topicDomains.listByTopic('t1'), [])
  assert.equal(repos.topics.delete('t1'), 0)
  // 删最后一条证据（直接删）被触发器拦截
  const only = repos.topics.listEvidence('t2')
  assert.equal(only.length, 3)
  repos.topics.removeEvidence(only[0].id)
  repos.topics.removeEvidence('t2', only[1].id)
  assert.throws(() => repos.topics.removeEvidence(only[2].id), /at least one evidence/)
  cleanup()
})

test('repos v7: materials 新列默认值、CHECK、origin 过滤、更新与 listUnused', () => {
  const { db, repos, cleanup } = freshDb()
  const m1 = repos.materials.create({ id: 'm1', type: 'text', title: '普通素材', createdAt: '2026-01-01T00:00:00.000Z' })
  const m2 = repos.materials.create({ id: 'm2', type: 'link', title: '历史文章', origin: 'own_article', platform: 'wechat', publishedAt: '2025-12-01T00:00:00.000Z', createdAt: '2026-01-02T00:00:00.000Z' })
  const m3 = repos.materials.create({ id: 'm3', type: 'text', title: '普通素材二', createdAt: '2026-01-03T00:00:00.000Z' })
  assert.equal(repos.materials.getById(m1).origin, 'general')
  assert.equal(repos.materials.getById(m1).platform, null)
  assert.equal(repos.materials.getById(m1).published_at, null)
  const r2 = repos.materials.getById(m2)
  assert.equal(r2.origin, 'own_article')
  assert.equal(r2.platform, 'wechat')
  assert.equal(r2.published_at, '2025-12-01T00:00:00.000Z')
  assert.throws(() => repos.materials.create({ type: 'text', title: '非法', origin: 'bad' }), /CHECK constraint failed/)
  assert.throws(() => db.prepare("UPDATE materials SET origin='bad' WHERE id='m1'").run(), /CHECK constraint failed/)

  // list origin 过滤 + 返回新列
  const all = repos.materials.list({ limit: 50 })
  assert.deepEqual(all.map((m) => m.id), ['m3', 'm2', 'm1'])
  assert.equal(all[0].origin, 'general')
  assert.ok('platform' in all[0] && 'published_at' in all[0])
  assert.deepEqual(repos.materials.list({ origin: 'own_article' }).map((m) => m.id), ['m2'])
  assert.deepEqual(repos.materials.list({ origin: 'general', limit: 1 }).map((m) => m.id), ['m3'])
  assert.deepEqual(repos.materials.listAll({ origin: 'general' }).map((m) => m.id), ['m3', 'm1'])
  assert.equal(repos.materials.count({ origin: 'own_article' }), 1)
  assert.deepEqual(repos.materials.listIds({ origin: 'own_article' }), ['m2'])
  assert.equal(repos.materials.listAllLight({ origin: 'own_article' })[0].platform, 'wechat')

  // update 新列（可空与更新）
  const u = repos.materials.update('m1', { origin: 'own_article', platform: 'zhihu', published_at: '2026-01-05T00:00:00.000Z', note: '备注' })
  assert.equal(u.origin, 'own_article')
  assert.equal(u.platform, 'zhihu')
  assert.equal(u.published_at, '2026-01-05T00:00:00.000Z')
  const u2 = repos.materials.update('m1', { origin: 'general', platform: null, publishedAt: null })
  assert.equal(u2.origin, 'general')
  assert.equal(u2.platform, null)
  assert.equal(u2.published_at, null)
  assert.throws(() => repos.materials.update('m1', { origin: 'bad' }), /CHECK constraint failed/)

  // listUnused：排除 own_article 与被 topic_evidence 引用的素材；created_at DESC
  repos.topics.create({ id: 't1', title: '选题' })
  repos.topics.addEvidence('t1', { materialId: 'm3' })
  assert.deepEqual(repos.materials.listUnused({ limit: 10 }).map((m) => m.id), ['m1'])
  repos.materials.update('m1', { origin: 'own_article' })
  assert.deepEqual(repos.materials.listUnused(), [])
  repos.materials.update('m1', { origin: 'general' })
  repos.materials.update('m2', { origin: 'general' })
  assert.deepEqual(repos.materials.listUnused({ limit: 10 }).map((m) => m.id), ['m2', 'm1'])
  assert.deepEqual(repos.materials.listUnused({ limit: 1 }).map((m) => m.id), ['m2'])
  cleanup()
})

test('repos v7: settings 内部键 getValue/setValue 不写事件，普通 get/set 保持写事件', () => {
  const { db, repos, cleanup } = freshDb()
  assert.equal(repos.settings.getValue('domainSearchBudget'), undefined)
  repos.settings.setValue('domainSearchBudget', { date: '2026-03-01', used: 59 }, '2026-03-01T00:00:00.000Z')
  assert.deepEqual(repos.settings.getValue('domainSearchBudget'), { date: '2026-03-01', used: 59 })
  repos.settings.setValue('domainSearchBudget', { date: '2026-03-01', used: 60 })
  assert.deepEqual(repos.settings.getValue('domainSearchBudget'), { date: '2026-03-01', used: 60 })
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM events WHERE entity_type='setting'").get().n, 0)
  // 内部键不进入 getAll 白名单语义之外：仍存于 settings 表
  assert.deepEqual(repos.settings.getAll().domainSearchBudget, { date: '2026-03-01', used: 60 })
  repos.settings.set('uiPrefs', { theme: 'dark' })
  assert.deepEqual(repos.settings.get('uiPrefs'), { theme: 'dark' })
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM events WHERE entity_type='setting'").get().n, 1)
  assert.equal(repos.settings.getValue('missing'), undefined)
  cleanup()
})
