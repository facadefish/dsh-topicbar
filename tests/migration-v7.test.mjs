import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { openDatabase, closeDatabase, tableCount, integrityOk } from '../lib/infra/sqlite/db.js'
import { migrate, migrationStatus, readMigrations } from '../lib/infra/sqlite/migrate.js'
import { backfillTopicDomains } from '../lib/infra/sqlite/migrations/0007_topic_core.backfill.mjs'
import { createRuntime } from '../lib/index.js'

const SRC_MIGRATIONS = path.join(process.cwd(), 'lib/infra/sqlite/migrations')
const BOOTSTRAP = `CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  checksum TEXT NOT NULL,
  applied_at TEXT NOT NULL
) STRICT;`

function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'tb-migv7-')) }

const SIGNALS_URL = pathToFileURL(path.join(process.cwd(), 'lib/domain/signals.js')).href

// 钩子里的相对 import 依赖迁移目录层级；复制到临时目录时改写为仓库 signals.js 的绝对 URL。
function writeRepoHook(dest) {
  const source = fs.readFileSync(path.join(SRC_MIGRATIONS, '0007_topic_core.backfill.mjs'), 'utf8')
  fs.writeFileSync(dest, source.replaceAll("'../../../domain/signals.js'", `'${SIGNALS_URL}'`))
}

// 把 0001..0007（含伴随钩子）复制到临时目录，供迁移执行/校验测试使用。
function copyMigrations(dest, { versions = [1, 2, 3, 4, 5, 6, 7], hook = true } = {}) {
  fs.mkdirSync(dest, { recursive: true })
  for (const f of fs.readdirSync(SRC_MIGRATIONS)) {
    const m = /^(\d+)_.*\.sql$/.exec(f)
    if (m && versions.includes(Number(m[1]))) {
      fs.copyFileSync(path.join(SRC_MIGRATIONS, f), path.join(dest, f))
    }
    if (hook && f === '0007_topic_core.backfill.mjs' && versions.includes(7)) {
      writeRepoHook(path.join(dest, f))
    }
  }
}

// 构造 v6 样例库：只应用 0001..0006，并写入覆盖回填五种来源情形、证据 id、素材、订阅的数据。
function buildV6(dir, { migrationsDir = SRC_MIGRATIONS } = {}) {
  const dbPath = path.join(dir, 'topicbar.db')
  const db = openDatabase(dbPath)
  db.exec(BOOTSTRAP)
  for (const m of readMigrations(migrationsDir).filter((x) => x.version <= 6)) {
    db.exec(m.sql)
    db.prepare('INSERT INTO schema_migrations (version, name, checksum, applied_at) VALUES (?, ?, ?, ?)')
      .run(m.version, m.name, m.checksum, '2026-01-01T00:00:00.000Z')
  }
  seedV6(db)
  return { db, dbPath }
}

function seedV6(db) {
  const ins = (sql, ...args) => db.prepare(sql).run(...args)
  // 来源：热榜 / 搜索 / 阅读 / 账号
  ins(`INSERT INTO sources (id, platform, kind, name, auth, rate_profile) VALUES ('s-hot','bilibili','hot','热榜','none','hot')`)
  ins(`INSERT INTO sources (id, platform, kind, name, auth, rate_profile) VALUES ('s-search','bilibili','search','搜索','none','search')`)
  ins(`INSERT INTO sources (id, platform, kind, name, auth, rate_profile) VALUES ('s-read','bilibili','read','阅读','none','read')`)
  ins(`INSERT INTO sources (id, platform, kind, name, auth, rate_profile) VALUES ('s-acct','bilibili','account','账号','none','account')`)
  ins(`INSERT INTO accounts (id, platform, native_id, is_self) VALUES ('acc1','bilibili','u1',1)`)
  const item = (id, title, summary = null, body = null, tags = null) => ins(
    `INSERT INTO content_items (id, platform, kind, url, canonical_url, title, summary, body_md, tags_json, fetched_at, content_hash)
     VALUES (?, 'bilibili', 'video', ?, ?, ?, ?, ?, ?, '2026-01-01T00:00:00.000Z', ?)`,
    id, `https://x.com/${id}`, `https://x.com/${id}`, title, summary, body, tags, `h-${id}`)
  item('i1', 'AI 工具效率指南', '工具合集', '正文 效率', '["AI"]') // hot + search + read
  item('i2', 'AI 绘画提示词', '绘画', '正文 绘画') // hot
  item('i3', '账号作品：独立开发日志') // account only
  item('i4', '独立开发周报') // 无来源
  item('i5', 'AI 工具实测', '实测', '正文') // read + search
  const cis = (itemId, sourceId) => ins(
    `INSERT INTO content_item_sources (item_id, source_id, first_seen_at, last_seen_at) VALUES (?, ?, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
    itemId, sourceId)
  cis('i1', 's-hot'); cis('i1', 's-search'); cis('i1', 's-read')
  cis('i2', 's-hot')
  cis('i3', 's-acct')
  cis('i5', 's-search'); cis('i5', 's-read')
  ins(`INSERT INTO account_works (account_id, item_id, relation, first_seen_at, last_seen_at) VALUES ('acc1','i5','work','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z')`)
  ins(`INSERT INTO keyword_subscriptions (id, name, rule, platforms_json, enabled, max_hits_per_run, last_matched_at, created_at, updated_at)
       VALUES ('sub1','AI 效率','AI 工具 +效率','["bilibili"]',1,5,'2026-02-01T00:00:00.000Z','2026-01-01T00:00:00.000Z','2026-01-02T00:00:00.000Z')`)
  ins(`INSERT INTO keyword_subscriptions (id, name, rule, platforms_json, enabled, max_hits_per_run, last_matched_at, created_at, updated_at)
       VALUES ('sub2','','独立开发',NULL,0,NULL,NULL,'2026-01-03T00:00:00.000Z','2026-01-04T00:00:00.000Z')`)
  const hit = (sub, itemId, at, terms, state) => ins(
    `INSERT INTO subscription_hits (subscription_id, item_id, matched_at, matched_terms_json, state) VALUES (?, ?, ?, ?, ?)`,
    sub, itemId, at, terms, state)
  hit('sub1', 'i1', '2026-02-01T00:00:00.000Z', '["AI","效率"]', 'unread')
  hit('sub1', 'i2', '2026-02-02T00:00:00.000Z', '["AI"]', 'saved')
  hit('sub1', 'i4', '2026-02-03T00:00:00.000Z', null, 'dismissed')
  hit('sub2', 'i3', '2026-02-04T00:00:00.000Z', '["独立开发"]', 'read')
  hit('sub2', 'i5', '2026-02-05T00:00:00.000Z', '["独立开发"]', 'read')
  ins(`INSERT INTO topics (id, title, status, score_json, created_at, updated_at) VALUES ('t1','选题一','idea','{"total":80}','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z')`)
  ins(`INSERT INTO topics (id, title, status, created_at, updated_at) VALUES ('t2','选题二','archived','2026-01-02T00:00:00.000Z','2026-01-02T00:00:00.000Z')`)
  ins(`INSERT INTO materials (id, type, title, text_content, note, created_at, updated_at) VALUES ('mat1','text','素材一','AI 工具效率 正文','备注','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z')`)
  ins(`INSERT INTO materials (id, type, title, created_at, updated_at) VALUES ('mat2','link','素材二','2026-01-02T00:00:00.000Z','2026-01-02T00:00:00.000Z')`)
  // 证据 id 显式不连续：5 / 9 / 12，迁移后必须原样保留且自增序列延续。
  ins(`INSERT INTO topic_evidence (id, topic_id, item_id, quote, weight) VALUES (5,'t1','i1','引用一',1.5)`)
  ins(`INSERT INTO topic_evidence (id, topic_id, material_id, quote, weight) VALUES (9,'t1','mat1','引用二',1.0)`)
  ins(`INSERT INTO topic_evidence (id, topic_id, item_id, quote, weight) VALUES (12,'t2','i2','引用三',1.0)`)
  ins(`INSERT INTO settings (key, value_json, updated_at) VALUES ('uiPrefs','{"theme":"dark"}','2026-01-01T00:00:00.000Z')`)
}

function planDetails(db, sql, ...params) {
  return db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...params).map((r) => String(r.detail)).join('\n')
}

test('migrate v7: readMigrations 忽略 .mjs 且 checksum = sha256(sql + 钩子)', () => {
  const ms = readMigrations()
  assert.deepEqual(ms.map((m) => m.version), [1, 2, 3, 4, 5, 6, 7])
  assert.ok(ms.every((m) => m.file.endsWith('.sql')))
  const m7 = ms[6]
  assert.equal(m7.file, '0007_topic_core.sql')
  assert.equal(m7.hookFile, '0007_topic_core.backfill.mjs')
  assert.match(m7.hookSource, /export function up\(db\)/)
  assert.equal(m7.checksum, createHash('sha256').update(m7.sql + m7.hookSource).digest('hex'))
  assert.equal(ms[0].hookFile, null)
  assert.equal(ms[0].checksum, createHash('sha256').update(ms[0].sql).digest('hex'))
})

test('migrate v7: v6 样例库升级行数/索引/CHECK/触发器/外键/素材 RESTRICT/证据 id 保留', () => {
  const dir = tmpDir()
  const { db, dbPath } = buildV6(dir)
  const backupsDir = path.join(dir, 'backups')
  const result = migrate(db, { dbPath, backupsDir, now: '2026-03-01T00:00:00.000Z' })
  assert.deepEqual(result.applied, [7])
  assert.equal(result.currentVersion, 7)
  assert.equal(integrityOk(db), true)
  assert.equal(tableCount(db), 26)
  assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1)
  assert.equal(db.prepare('PRAGMA recursive_triggers').get().recursive_triggers, 1)
  const backupFiles = fs.readdirSync(backupsDir)
  assert.ok(backupFiles.some((f) => f.startsWith('pre-migrate-6-to-7-')), backupFiles.join(','))
  const bdb = openDatabase(path.join(backupsDir, backupFiles[0]))
  assert.equal(migrationStatus(bdb).version, 6)
  closeDatabase(bdb)

  // 行数：domains 来自 keyword_subscriptions，domain_items 来自 subscription_hits，creator_profile 默认行 1 条
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM domains').get().n, 2)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM domain_items').get().n, 5)
  const profile = db.prepare('SELECT * FROM creator_profile').all()
  assert.equal(profile.length, 1)
  assert.equal(profile[0].id, 1)
  assert.equal(profile[0].onboarding_done, 0)
  assert.equal(profile[0].positioning, null)

  // topics 新列：旧行 score_version=1，新行默认 2
  assert.deepEqual(db.prepare('SELECT id, score_version, reasons_json, brief_json, origin_json FROM topics ORDER BY id').all().map((r) => ({ ...r })), [
    { id: 't1', score_version: 1, reasons_json: null, brief_json: null, origin_json: null },
    { id: 't2', score_version: 1, reasons_json: null, brief_json: null, origin_json: null },
  ])
  db.prepare(`INSERT INTO topics (id, title, created_at, updated_at) VALUES ('t3','选题三','2026-03-01T00:00:00.000Z','2026-03-01T00:00:00.000Z')`).run()
  assert.equal(db.prepare("SELECT score_version FROM topics WHERE id='t3'").get().score_version, 2)

  // materials 新列默认值与 CHECK
  assert.deepEqual(db.prepare('SELECT id, origin, platform, published_at FROM materials ORDER BY id').all().map((r) => ({ ...r })), [
    { id: 'mat1', origin: 'general', platform: null, published_at: null },
    { id: 'mat2', origin: 'general', platform: null, published_at: null },
  ])
  db.prepare(`INSERT INTO materials (id, type, title, origin, platform, published_at, created_at, updated_at)
    VALUES ('mat3','link','历史文章','own_article','wechat','2025-12-01T00:00:00.000Z','2026-03-01T00:00:00.000Z','2026-03-01T00:00:00.000Z')`).run()
  assert.equal(db.prepare("SELECT origin FROM materials WHERE id='mat3'").get().origin, 'own_article')
  assert.throws(() => db.prepare(`INSERT INTO materials (id, type, title, origin, created_at, updated_at)
    VALUES ('mat-bad','link','坏来源','draft','2026-03-01T00:00:00.000Z','2026-03-01T00:00:00.000Z')`).run(), /CHECK constraint failed/)

  // 索引齐备
  const indexes = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='index'").all().map((r) => r.name))
  for (const name of [
    'idx_topics_created_at', 'idx_domain_items_item', 'idx_topic_domains_domain',
    'idx_evidence_item', 'idx_evidence_material', 'idx_evidence_work', 'idx_evidence_work_ref',
    'idx_evidence_item_ref', 'idx_evidence_material_ref', 'idx_evidence_topic', 'idx_materials_origin',
  ]) assert.ok(indexes.has(name), `missing index ${name}`)
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='trigger' AND name='trg_evidence_min_one'").get().n, 1)

  // 证据 id 保留 + 自增序列延续
  assert.deepEqual(db.prepare('SELECT id, topic_id, item_id, material_id, quote, weight, account_id, work_item_id, work_relation FROM topic_evidence ORDER BY id').all().map((r) => ({ ...r })), [
    { id: 5, topic_id: 't1', item_id: 'i1', material_id: null, quote: '引用一', weight: 1.5, account_id: null, work_item_id: null, work_relation: null },
    { id: 9, topic_id: 't1', item_id: null, material_id: 'mat1', quote: '引用二', weight: 1.0, account_id: null, work_item_id: null, work_relation: null },
    { id: 12, topic_id: 't2', item_id: 'i2', material_id: null, quote: '引用三', weight: 1.0, account_id: null, work_item_id: null, work_relation: null },
  ])

  // 复合外键声明（account_works(account_id, item_id, relation) ON DELETE RESTRICT）
  const fks = db.prepare('PRAGMA foreign_key_list(topic_evidence)').all().filter((r) => r.table === 'account_works')
  assert.equal(fks.length, 3)
  assert.deepEqual(fks.map((r) => `${r.from}->${r.to}:${r.on_delete}`).sort(), [
    'account_id->account_id:RESTRICT', 'work_item_id->item_id:RESTRICT', 'work_relation->relation:RESTRICT',
  ])

  // 三选一 CHECK
  assert.throws(() => db.prepare(`INSERT INTO topic_evidence (topic_id, item_id, material_id) VALUES ('t2','i3','mat2')`).run(), /CHECK constraint failed/)
  assert.throws(() => db.prepare(`INSERT INTO topic_evidence (topic_id, quote) VALUES ('t2','无证据类型')`).run(), /CHECK constraint failed/)
  assert.throws(() => db.prepare(`INSERT INTO topic_evidence (topic_id, account_id, work_item_id, work_relation) VALUES ('t2','acc1','i5',NULL)`).run(), /CHECK constraint failed/)
  assert.throws(() => db.prepare(`INSERT INTO topic_evidence (topic_id, account_id) VALUES ('t2','acc1')`).run(), /CHECK constraint failed/)
  // 复合外键必须存在对应 account_works 行
  assert.throws(() => db.prepare(`INSERT INTO topic_evidence (topic_id, account_id, work_item_id, work_relation) VALUES ('t2','acc1','i1','work')`).run(), /FOREIGN KEY constraint failed/)
  // 合法 work 证据 + 唯一索引
  db.prepare(`INSERT INTO topic_evidence (topic_id, account_id, work_item_id, work_relation, quote) VALUES ('t1','acc1','i5','work','作品证据')`).run()
  assert.throws(() => db.prepare(`INSERT INTO topic_evidence (topic_id, account_id, work_item_id, work_relation) VALUES ('t1','acc1','i5','work')`).run(), /UNIQUE constraint failed/)

  // 素材被证据引用：删除被 RESTRICT
  assert.throws(() => db.prepare("DELETE FROM materials WHERE id='mat1'").run(), /FOREIGN KEY constraint failed/)
  // 账号作品被证据引用：删除 account_works / 级联删除 content_items 均被复合外键 RESTRICT
  assert.throws(() => db.prepare("DELETE FROM account_works WHERE account_id='acc1' AND item_id='i5' AND relation='work'").run(), /FOREIGN KEY constraint failed/)
  assert.throws(() => db.prepare("DELETE FROM content_items WHERE id='i5'").run(), /FOREIGN KEY constraint failed/)

  // 最少一条证据触发器：直接删除拦截
  db.prepare('DELETE FROM topic_evidence WHERE id = 5').run()
  db.prepare('DELETE FROM topic_evidence WHERE id = 9').run()
  assert.throws(() => db.prepare('DELETE FROM topic_evidence WHERE id = 13').run(), /topic must keep at least one evidence/)
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM topic_evidence WHERE topic_id='t1'").get().n, 1)

  // 删除选题本身：父行已删，级联清理不拦截
  db.prepare("DELETE FROM topics WHERE id='t1'").run()
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM topic_evidence WHERE topic_id='t1'").get().n, 0)

  // 删除被引用内容导致级联删除最后一条证据：拦截
  db.prepare(`INSERT INTO topic_evidence (topic_id, item_id) VALUES ('t3','i4')`).run()
  const t3EvidenceId = db.prepare("SELECT id FROM topic_evidence WHERE topic_id='t3'").get().id
  assert.ok(t3EvidenceId > 13, `expected AUTOINCREMENT to continue past 13, got ${t3EvidenceId}`)
  assert.throws(() => db.prepare("DELETE FROM content_items WHERE id='i4'").run(), /topic must keep at least one evidence/)
  db.prepare("DELETE FROM topics WHERE id='t3'").run()
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM topic_evidence WHERE topic_id='t3'").get().n, 0)
  // t2 仍有 1 条（id 12）：删除最后一条拦截；删除选题成功
  assert.throws(() => db.prepare('DELETE FROM topic_evidence WHERE id = 12').run(), /topic must keep at least one evidence/)
  db.prepare("DELETE FROM topics WHERE id='t2'").run()
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM topic_evidence').get().n, 0)

  closeDatabase(db)
  fs.rmSync(dir, { recursive: true, force: true })
})

test('migrate v7: 来源回填五种情形（hot/search/read 去重排序、account 不计、无来源 unknown、状态/命中词保留）', () => {
  const dir = tmpDir()
  const { db, dbPath } = buildV6(dir)
  migrate(db, { dbPath, backupsDir: path.join(dir, 'backups') })
  const rows = db.prepare('SELECT domain_id, item_id, origins_json, first_seen_at, matched_terms_json, state FROM domain_items ORDER BY domain_id, item_id').all()
  assert.deepEqual(rows.map((r) => ({ ...r })), [
    { domain_id: 'sub1', item_id: 'i1', origins_json: '["hot","read","search"]', first_seen_at: '2026-02-01T00:00:00.000Z', matched_terms_json: '["AI","效率"]', state: 'unread' },
    { domain_id: 'sub1', item_id: 'i2', origins_json: '["hot"]', first_seen_at: '2026-02-02T00:00:00.000Z', matched_terms_json: '["AI"]', state: 'saved' },
    { domain_id: 'sub1', item_id: 'i4', origins_json: '["unknown"]', first_seen_at: '2026-02-03T00:00:00.000Z', matched_terms_json: null, state: 'dismissed' },
    { domain_id: 'sub2', item_id: 'i3', origins_json: '["unknown"]', first_seen_at: '2026-02-04T00:00:00.000Z', matched_terms_json: '["独立开发"]', state: 'read' },
    { domain_id: 'sub2', item_id: 'i5', origins_json: '["read","search"]', first_seen_at: '2026-02-05T00:00:00.000Z', matched_terms_json: '["独立开发"]', state: 'read' },
  ])
  // domains 回填字段与 name 回退
  const domains = db.prepare('SELECT * FROM domains ORDER BY id').all()
  assert.equal(domains.length, 2)
  assert.equal(domains[0].id, 'sub1')
  assert.equal(domains[0].name, 'AI 效率')
  assert.equal(domains[0].rule, 'AI 工具 +效率')
  assert.equal(domains[0].platforms_json, '["bilibili"]')
  assert.equal(domains[0].auto_search, 0)
  assert.equal(domains[0].enabled, 1)
  assert.equal(domains[0].max_hits_per_run, 5)
  assert.equal(domains[0].last_matched_at, '2026-02-01T00:00:00.000Z')
  assert.equal(domains[0].last_attempt_at, null)
  assert.equal(domains[0].last_searched_at, null)
  assert.equal(domains[0].last_search_status, null)
  assert.equal(domains[0].created_at, '2026-01-01T00:00:00.000Z')
  assert.equal(domains[0].updated_at, '2026-01-02T00:00:00.000Z')
  assert.equal(domains[1].id, 'sub2')
  assert.equal(domains[1].name, '独立开发') // name 为空回退到 rule
  assert.equal(domains[1].enabled, 0)
  assert.equal(domains[1].platforms_json, null)
  // 旧表冻结保留
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM keyword_subscriptions').get().n, 2)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM subscription_hits').get().n, 5)
  // 迁移钩子同事务回填 topic_domains：t1 的证据文本（item i1 / material mat1）命中 sub1；t2 无命中
  assert.deepEqual(db.prepare('SELECT topic_id, domain_id, source FROM topic_domains ORDER BY topic_id, domain_id').all().map((r) => ({ ...r })), [
    { topic_id: 't1', domain_id: 'sub1', source: 'auto' },
  ])
  closeDatabase(db)
  fs.rmSync(dir, { recursive: true, force: true })
})

test('migrate v7: 钩子 backfillTopicDomains 按证据文本匹配（item/material/work、禁用跳过、人工保留、幂等）', () => {
  const dir = tmpDir()
  const { db, dbPath } = buildV6(dir)
  const result = migrate(db, { dbPath, backupsDir: path.join(dir, 'backups') })
  assert.deepEqual(result.applied, [7])
  const links = () => db.prepare('SELECT topic_id, domain_id, source, matched_at FROM topic_domains ORDER BY topic_id, domain_id').all().map((r) => ({ ...r }))
  const initial = links()
  assert.equal(initial.length, 1)
  assert.deepEqual({ topic_id: initial[0].topic_id, domain_id: initial[0].domain_id, source: initial[0].source }, { topic_id: 't1', domain_id: 'sub1', source: 'auto' })
  assert.match(initial[0].matched_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/)
  const t1MatchedAt = initial[0].matched_at

  // 迁移后新增选题与各类型证据（v6 无 work 证据列，work 证据只能迁移后出现）
  db.prepare(`INSERT INTO domains (id, name, rule, enabled, created_at, updated_at) VALUES ('sub3','实测','实测',1,'2026-01-05T00:00:00.000Z','2026-01-05T00:00:00.000Z')`).run()
  // sub4 无平台限制，供无平台素材（mat1）匹配；sub1 限制 bilibili，素材 platform 为 NULL 不命中（与 matchSubscription 平台过滤一致）
  db.prepare(`INSERT INTO domains (id, name, rule, platforms_json, enabled, created_at, updated_at) VALUES ('sub4','效率','效率',NULL,1,'2026-01-05T00:00:00.000Z','2026-01-05T00:00:00.000Z')`).run()
  const addTopic = (id) => db.prepare(`INSERT INTO topics (id, title, status, created_at, updated_at) VALUES (?, ?, 'idea', '2026-01-04T00:00:00.000Z', '2026-01-04T00:00:00.000Z')`).run(id, `选题 ${id}`)
  for (const id of ['t4', 't5', 't6', 't7']) addTopic(id)
  // t4：work 证据（i5 标题含「实测」）命中 sub3
  db.prepare(`INSERT INTO topic_evidence (id, topic_id, account_id, work_item_id, work_relation) VALUES (20,'t4','acc1','i5','work')`).run()
  // t5：material 证据（mat1 文本含「效率」）命中 sub4（无平台限制）；不命中限制 bilibili 的 sub1
  db.prepare(`INSERT INTO topic_evidence (id, topic_id, material_id) VALUES (21,'t5','mat1')`).run()
  // t6：item 证据 i3 含「独立开发」仅命中禁用的 sub2 → 不写归属
  db.prepare(`INSERT INTO topic_evidence (id, topic_id, item_id) VALUES (22,'t6','i3')`).run()
  // t7：item 证据 i1 命中 sub1 与 sub4
  db.prepare(`INSERT INTO topic_evidence (id, topic_id, item_id) VALUES (23,'t7','i1')`).run()
  assert.deepEqual(backfillTopicDomains(db, { now: '2026-03-02T00:00:00.000Z' }), { scanned: 6, matched: 5 })
  assert.deepEqual(links(), [
    { topic_id: 't1', domain_id: 'sub1', source: 'auto', matched_at: t1MatchedAt },
    { topic_id: 't1', domain_id: 'sub4', source: 'auto', matched_at: '2026-03-02T00:00:00.000Z' },
    { topic_id: 't4', domain_id: 'sub3', source: 'auto', matched_at: '2026-03-02T00:00:00.000Z' },
    { topic_id: 't5', domain_id: 'sub4', source: 'auto', matched_at: '2026-03-02T00:00:00.000Z' },
    { topic_id: 't7', domain_id: 'sub1', source: 'auto', matched_at: '2026-03-02T00:00:00.000Z' },
    { topic_id: 't7', domain_id: 'sub4', source: 'auto', matched_at: '2026-03-02T00:00:00.000Z' },
  ])

  // 人工归属保留：t1 人工挂 sub3，重算不改写 source/matched_at，且不重复
  db.prepare(`INSERT INTO topic_domains (topic_id, domain_id, source, matched_at) VALUES ('t1','sub3','manual','2026-02-01T00:00:00.000Z')`).run()
  const again = backfillTopicDomains(db, { now: '2026-04-01T00:00:00.000Z' })
  assert.deepEqual(again, { scanned: 6, matched: 0 })
  assert.deepEqual(links(), [
    { topic_id: 't1', domain_id: 'sub1', source: 'auto', matched_at: t1MatchedAt },
    { topic_id: 't1', domain_id: 'sub3', source: 'manual', matched_at: '2026-02-01T00:00:00.000Z' },
    { topic_id: 't1', domain_id: 'sub4', source: 'auto', matched_at: '2026-03-02T00:00:00.000Z' },
    { topic_id: 't4', domain_id: 'sub3', source: 'auto', matched_at: '2026-03-02T00:00:00.000Z' },
    { topic_id: 't5', domain_id: 'sub4', source: 'auto', matched_at: '2026-03-02T00:00:00.000Z' },
    { topic_id: 't7', domain_id: 'sub1', source: 'auto', matched_at: '2026-03-02T00:00:00.000Z' },
    { topic_id: 't7', domain_id: 'sub4', source: 'auto', matched_at: '2026-03-02T00:00:00.000Z' },
  ])
  // 新增命中的选题：只补新行
  addTopic('t8')
  db.prepare(`INSERT INTO topic_evidence (id, topic_id, material_id) VALUES (24,'t8','mat1')`).run()
  assert.deepEqual(backfillTopicDomains(db, { now: '2026-05-02T00:00:00.000Z' }), { scanned: 7, matched: 1 })
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM topic_domains WHERE topic_id='t8' AND domain_id='sub4' AND source='auto' AND matched_at='2026-05-02T00:00:00.000Z'").get().n, 1)
  // 素材 platform 明确为 bilibili 后，补命中限制 bilibili 的 sub1（t5、t8 各补 1 行）
  db.prepare("UPDATE materials SET platform='bilibili' WHERE id='mat1'").run()
  assert.deepEqual(backfillTopicDomains(db, { now: '2026-06-02T00:00:00.000Z' }), { scanned: 7, matched: 2 })
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM topic_domains WHERE domain_id='sub1' AND topic_id IN ('t5','t8') AND source='auto'").get().n, 2)
  closeDatabase(db)
  fs.rmSync(dir, { recursive: true, force: true })
})

test('migrate v7: 钩子抛错整事务回滚且不记 0007，重跑成功', () => {
  const dir = tmpDir()
  const migrationsDir = path.join(dir, 'migrations')
  copyMigrations(migrationsDir, { versions: [1, 2, 3, 4, 5, 6, 7], hook: false })
  const hookPath = path.join(migrationsDir, '0007_topic_core.backfill.mjs')
  fs.writeFileSync(hookPath, `export function up(db) {
  db.prepare("INSERT INTO settings (key, value_json, updated_at) VALUES ('hook_probe', '1', '2026-01-01T00:00:00.000Z')").run()
  throw new Error('hook boom')
}
`)
  const { db, dbPath } = buildV6(dir, { migrationsDir })
  const backupsDir = path.join(dir, 'backups')
  assert.throws(() => migrate(db, { migrationsDir, dbPath, backupsDir, now: '2026-03-01T00:00:00.000Z' }),
    /migration 7 \(0007_topic_core\.sql\) failed and was rolled back/)
  // 整事务回滚：版本仍为 6，0007 的 DDL/DML 与钩子写入全部撤销
  assert.equal(migrationStatus(db).version, 6)
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM schema_migrations WHERE version = 7").get().n, 0)
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name IN ('domains','domain_items','topic_domains','creator_profile','account_analyses')").get().n, 0)
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM settings WHERE key='hook_probe'").get().n, 0)
  assert.deepEqual(db.prepare('SELECT id FROM topic_evidence ORDER BY id').all().map((r) => r.id), [5, 9, 12])
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM pragma_table_info('topics') WHERE name='score_version'").get().n, 0)
  assert.ok(fs.readdirSync(backupsDir).some((f) => f.startsWith('pre-migrate-6-to-7-')))

  // 修正钩子后重跑成功
  writeRepoHook(hookPath)
  const second = migrate(db, { migrationsDir, dbPath, backupsDir })
  assert.deepEqual(second.applied, [7])
  assert.equal(second.currentVersion, 7)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM domains').get().n, 2)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM domain_items').get().n, 5)
  assert.equal(integrityOk(db), true)
  closeDatabase(db)
  fs.rmSync(dir, { recursive: true, force: true })
})

test('migrate v7: checksum 随 SQL 或钩子任一变化失配', () => {
  const dir = tmpDir()
  const migrationsDir = path.join(dir, 'migrations')
  copyMigrations(migrationsDir)
  const dbPath = path.join(dir, 'topicbar.db')
  const db = openDatabase(dbPath)
  const first = migrate(db, { migrationsDir, dbPath, backupsDir: path.join(dir, 'backups') })
  assert.deepEqual(first.applied, [1, 2, 3, 4, 5, 6, 7])
  const sqlPath = path.join(migrationsDir, '0007_topic_core.sql')
  const hookPath = path.join(migrationsDir, '0007_topic_core.backfill.mjs')
  const baseSql = fs.readFileSync(sqlPath, 'utf8')
  const baseHook = fs.readFileSync(hookPath, 'utf8')
  const baseChecksum = readMigrations(migrationsDir).find((m) => m.version === 7).checksum

  // 仅钩子变化 → checksum 变化且重跑失配
  fs.writeFileSync(hookPath, `${baseHook}\n// hook changed\n`)
  assert.notEqual(readMigrations(migrationsDir).find((m) => m.version === 7).checksum, baseChecksum)
  assert.throws(() => migrate(db, { migrationsDir, dbPath }), /migration checksum mismatch for version 7 \(0007_topic_core\.sql\)/)
  // 恢复钩子，仅 SQL 变化 → checksum 变化且重跑失配
  fs.writeFileSync(hookPath, baseHook)
  fs.writeFileSync(sqlPath, `${baseSql}\n-- sql changed\n`)
  assert.notEqual(readMigrations(migrationsDir).find((m) => m.version === 7).checksum, baseChecksum)
  assert.throws(() => migrate(db, { migrationsDir, dbPath }), /migration checksum mismatch for version 7 \(0007_topic_core\.sql\)/)
  // 全部还原 → 幂等跳过
  fs.writeFileSync(sqlPath, baseSql)
  const ok = migrate(db, { migrationsDir, dbPath })
  assert.deepEqual(ok.applied, [])
  assert.deepEqual(ok.skipped, [1, 2, 3, 4, 5, 6, 7])
  closeDatabase(db)
  fs.rmSync(dir, { recursive: true, force: true })
})

test('cleanupCache 保留被 domain_items 引用的旧条目（含 dismissed），删除无引用旧条目', async () => {
  const dir = tmpDir()
  const rt = createRuntime({ dataDir: dir })
  const old = '2020-01-01T00:00:00.000Z'
  const addItem = (id, fetchedAt = old) => rt.db.prepare(
    `INSERT INTO content_items (id, platform, kind, url, canonical_url, title, fetched_at, content_hash) VALUES (?, 'bilibili', 'video', ?, ?, ?, ?, ?)`,
  ).run(id, `https://x.com/${id}`, `https://x.com/${id}`, id, fetchedAt, `h-${id}`)
  addItem('keep-unread')
  addItem('keep-dismissed')
  addItem('drop-me')
  addItem('keep-fresh', '2099-01-01T00:00:00.000Z')
  const domainId = rt.repos.domains.create({ id: 'd1', name: 'AI', rule: 'AI' })
  assert.equal(domainId, 'd1')
  rt.repos.domains.addItem('d1', 'keep-unread', { origin: 'hot' })
  rt.repos.domains.addItem('d1', 'keep-dismissed', { origin: 'search' })
  rt.repos.domains.setItemState('d1', 'keep-dismissed', 'dismissed')
  const res = rt.services.data.cleanup({ scope: 'cache', confirm: true })
  assert.equal(res.scope, 'cache')
  assert.equal(res.deleted, 1)
  const remaining = rt.db.prepare('SELECT id FROM content_items ORDER BY id').all().map((r) => r.id)
  assert.deepEqual(remaining, ['keep-dismissed', 'keep-fresh', 'keep-unread'])
  assert.equal(rt.repos.domains.getItem('d1', 'keep-dismissed').state, 'dismissed')
  await rt.dispose()
  fs.rmSync(dir, { recursive: true, force: true })
})

test('migrate v7: EXPLAIN QUERY PLAN 命中 idx_topics_created_at / idx_topic_domains_domain / idx_domain_items_item / idx_evidence_work_ref / idx_materials_origin', () => {
  const dir = tmpDir()
  const dbPath = path.join(dir, 'topicbar.db')
  const db = openDatabase(dbPath)
  migrate(db, { dbPath })

  const sameDomain = planDetails(db, `SELECT COUNT(DISTINCT t.id) AS n
    FROM topics t INDEXED BY idx_topics_created_at
    WHERE t.created_at >= ? AND t.status <> 'archived' AND t.id <> ?
      AND t.id IN (SELECT td.topic_id FROM topic_domains td INDEXED BY idx_topic_domains_domain
        WHERE td.domain_id IN (?, ?))`, '2026-01-01', 'x', 'd1', 'd2')
  assert.match(sameDomain, /idx_topics_created_at/)
  assert.match(sameDomain, /idx_topic_domains_domain/)

  const cleanupGuard = planDetails(db, `DELETE FROM content_items
    WHERE fetched_at < ?
      AND NOT EXISTS (SELECT 1 FROM materials m WHERE m.item_id = content_items.id)
      AND NOT EXISTS (SELECT 1 FROM topic_evidence te WHERE te.item_id = content_items.id)
      AND NOT EXISTS (SELECT 1 FROM account_works aw WHERE aw.item_id = content_items.id)
      AND NOT EXISTS (SELECT 1 FROM subscription_hits h WHERE h.item_id = content_items.id)
      AND NOT EXISTS (SELECT 1 FROM domain_items di WHERE di.item_id = content_items.id)`, '2026-01-01')
  assert.match(cleanupGuard, /idx_domain_items_item/)

  const workEq = planDetails(db, 'SELECT * FROM topic_evidence WHERE account_id = ? AND work_item_id = ? AND work_relation = ?', 'a', 'i', 'work')
  assert.match(workEq, /idx_evidence_work_ref/)
  const accountOnly = planDetails(db, 'SELECT * FROM topic_evidence WHERE account_id = ? AND work_item_id IS NOT NULL', 'a')
  assert.match(accountOnly, /idx_evidence_work_ref/)

  const materialsOrigin = planDetails(db, 'SELECT * FROM materials WHERE origin = ? ORDER BY created_at DESC', 'general')
  assert.match(materialsOrigin, /idx_materials_origin/)

  closeDatabase(db)
  fs.rmSync(dir, { recursive: true, force: true })
})
