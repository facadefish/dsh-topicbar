import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { openDatabase, closeDatabase } from '../lib/infra/sqlite/db.js'
import { migrate } from '../lib/infra/sqlite/migrate.js'
import { createRepositories } from '../lib/infra/sqlite/repositories/index.js'
import { createProfileService } from '../lib/app/profile-service.js'
import { DOMAIN_TEMPLATES } from '../lib/domain/domain-templates.js'

function fresh(now = '2026-03-01T08:00:00.000Z') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-profile-'))
  const dbPath = path.join(dir, 'topicbar.db')
  const db = openDatabase(dbPath)
  migrate(db, { dbPath, backupsDir: path.join(dir, 'backups') })
  const repos = createRepositories(db)
  const clock = { nowIso: () => now }
  const svc = createProfileService({ repos, clock })
  const cleanup = () => { closeDatabase(db); fs.rmSync(dir, { recursive: true, force: true }) }
  return { db, repos, svc, cleanup }
}

function seedItem(db, id, title = 'DeepSeek Agent 工作流') {
  db.prepare(`INSERT INTO content_items (id, platform, kind, url, canonical_url, title, summary, fetched_at, content_hash)
    VALUES (?, 'bilibili', 'video', ?, ?, ?, '摘要', '2026-03-01T00:00:00.000Z', ?)`)
    .run(id, `https://example.com/${id}`, `https://example.com/${id}`, title, `hash-${id}`)
}

test('profile-service: 初始 get 返回空画像与模板', () => {
  const { svc, cleanup } = fresh()
  try {
    const got = svc.get()
    assert.equal(got.onboardingDone, false)
    assert.equal(got.unreadTotal, 0)
    assert.deepEqual(got.domains, [])
    assert.equal(got.profile.positioning, '')
    assert.deepEqual(got.profile.platforms, [])

    const tpl = svc.templates()
    assert.equal(tpl.length, DOMAIN_TEMPLATES.length)
    assert.ok(tpl.length >= 12)
    assert.ok(tpl[0].name && tpl[0].rule)
    // 返回副本，修改不影响源模板
    tpl[0].platforms.push('hacked')
    assert.ok(!DOMAIN_TEMPLATES[0].platforms.includes('hacked'))
  } finally { cleanup() }
})

test('profile-service: update 写画像字段并记 profile.update 事件，未知字段拒绝', () => {
  const { repos, svc, cleanup } = fresh()
  try {
    const got = svc.update({ positioning: 'AI 工具测评', audience: '独立开发者', platforms: ['bilibili', 'zhihu'], notes: '每周三更' })
    assert.equal(got.profile.positioning, 'AI 工具测评')
    assert.equal(got.profile.audience, '独立开发者')
    assert.deepEqual(got.profile.platforms, ['bilibili', 'zhihu'])
    assert.equal(got.profile.notes, '每周三更')
    assert.equal(got.onboardingDone, false)

    const events = repos.events.list({ limit: 10 })
    const upd = events.find((e) => e.type === 'profile.update')
    assert.ok(upd)
    assert.deepEqual(JSON.parse(upd.payload_json).fields.sort(), ['audience', 'notes', 'platforms', 'positioning'])

    assert.throws(() => svc.update({ unknownField: 1 }), (e) => e.code === 'INVALID_INPUT')
    // 部分更新不覆盖其它字段
    const partial = svc.update({ audience: '内容创作者' })
    assert.equal(partial.profile.positioning, 'AI 工具测评')
    assert.equal(partial.profile.audience, '内容创作者')
  } finally { cleanup() }
})

test('profile-service: onboarding 事务内写画像、启用已有领域、按模板创建领域并派生关键词', () => {
  const { db, repos, svc, cleanup } = fresh()
  try {
    seedItem(db, 'bili:1', 'DeepSeek Agent 工作流实战')
    // 预置一个禁用领域，onboarding 传 id 只启用
    const existingId = repos.domains.create({ name: '旧领域', rule: 'AI 工具', enabled: false, createdAt: '2026-01-01T00:00:00.000Z' })
    repos.domains.addItem(existingId, 'bili:1', { origin: 'hot', firstSeenAt: '2026-01-01T00:00:00.000Z' })

    const done = svc.onboarding({
      positioning: '知识博主',
      audience: '职场人',
      platforms: ['bilibili'],
      domains: [
        { id: existingId },
        { name: 'Agent 监控', rule: 'agent +deepseek !广告', platforms: ['zhihu'] },
      ],
      done: true,
    })
    assert.equal(done.onboardingDone, true)
    assert.equal(done.profile.positioning, '知识博主')
    assert.deepEqual(done.profile.platforms, ['bilibili'])
    assert.equal(done.unreadTotal, 1)

    const list = done.domains
    assert.equal(list.length, 2)
    const old = list.find((d) => d.id === existingId)
    assert.equal(old.enabled, true)
    assert.equal(old.unreadCount, 1)
    assert.equal(old.totalHits, 1)
    const created = list.find((d) => d.name === 'Agent 监控')
    assert.ok(created)
    assert.equal(created.enabled, true)
    assert.equal(created.autoSearch, false)
    assert.deepEqual(created.platforms, ['zhihu'])
    // keywords 缺省从规则派生（must + any）
    assert.deepEqual(created.keywords.sort(), ['agent', 'deepseek'])

    const events = repos.events.list({ limit: 5 })
    assert.ok(events.some((e) => e.type === 'profile.update' && JSON.parse(e.payload_json).onboarding === true))
  } finally { cleanup() }
})

test('profile-service: onboarding 非法领域整体回滚（画像与领域都不写入）', () => {
  const { repos, svc, cleanup } = fresh()
  try {
    assert.throws(() => svc.onboarding({
      positioning: '会被回滚',
      domains: [
        { name: '合法领域', rule: 'AI 工具' },
        { name: '', rule: '' },
      ],
    }), (e) => e.code === 'INVALID_INPUT')
    const got = svc.get()
    assert.equal(got.profile.positioning, '')
    assert.equal(got.onboardingDone, false)
    assert.equal(got.domains.length, 0)
    assert.equal(repos.events.list({ limit: 10 }).filter((e) => e.type === 'profile.update').length, 0)
  } finally { cleanup() }
})

test('profile-service: onboarding 传不存在领域 id 报错且不部分写入', () => {
  const { svc, cleanup } = fresh()
  try {
    assert.throws(() => svc.onboarding({
      positioning: 'x',
      domains: [{ id: 'dom_missing' }],
    }), (e) => e.code === 'INVALID_INPUT')
    assert.equal(svc.get().onboardingDone, false)
  } finally { cleanup() }
})
