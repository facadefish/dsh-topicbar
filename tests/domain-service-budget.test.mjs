// 领域自动搜索预算的 fail-closed 语义（方案 §5.6）：
// 计数必须先落盘再发起搜索；落盘失败 → 不搜索、不计已用、记错误、中止本轮；
// 读不到计数 → 同样 fail-closed（预算不可知即不搜索）。
import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { openDatabase, closeDatabase } from '../lib/infra/sqlite/db.js'
import { migrate } from '../lib/infra/sqlite/migrate.js'
import { createRepositories } from '../lib/infra/sqlite/repositories/index.js'
import { createDomainService } from '../lib/app/domain-service.js'

const T0 = '2026-03-01T02:00:00.000Z'

function freshDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-domain-budget-'))
  const dbPath = path.join(dir, 'topicbar.db')
  const db = openDatabase(dbPath)
  migrate(db, { dbPath, backupsDir: path.join(dir, 'backups') })
  const repos = createRepositories(db)
  const cleanup = () => { closeDatabase(db); fs.rmSync(dir, { recursive: true, force: true }) }
  return { db, repos, cleanup }
}

function makeSettings(overrides = {}) {
  const stored = { ...overrides }
  return {
    stored,
    get() { return { rateLimitProfile: 'standard', disabledSources: [], autoSync: false, uiPrefs: {}, domainSearch: { dailyBudget: 60 }, ...stored } },
    set(patch) { Object.assign(stored, patch); return this.get() },
  }
}

function payloadsOf(repos, limit = 50) {
  return repos.events.list({ limit })
    .map((e) => (e.payload_json ? JSON.parse(e.payload_json) : null))
    .filter((p) => p && typeof p === 'object')
}

test('domain-service: 预算计数落盘失败 → fail-closed（不搜索、不计已用、记错误、中止本轮，下一轮可恢复）', async () => {
  const { repos, cleanup } = freshDb()
  const calls = []
  let failWrites = true
  const brokenRepos = {
    ...repos,
    settings: {
      ...repos.settings,
      setValue(key, value, now) {
        if (failWrites) throw Object.assign(new Error('disk full'), { code: 'STORAGE_ERROR' })
        return repos.settings.setValue(key, value, now)
      },
    },
  }
  try {
    const svc = createDomainService({
      repos: brokenRepos,
      settings: makeSettings({ domainSearch: { dailyBudget: 5 } }),
      searchPlatforms: ['bilibili'],
      clock: () => T0,
      runSearch: async ({ platform, domainId }) => {
        calls.push({ platform, domainId })
        return { statuses: [{ platform, status: 'ok', count: 0 }], items: [] }
      },
    })
    const d = svc.createDomain({ name: 'AI 效率', rule: 'AI', platforms: ['bilibili'], autoSearch: true, backfill: false })

    const r = await svc.runAutoSearch({ now: T0 })
    // 不发起搜索
    assert.equal(calls.length, 0)
    // 不把该次请求记成已用（内存与库里都不计）
    assert.equal(r.used, 0)
    assert.equal(repos.settings.getValue('domainSearchBudget'), undefined)
    // 中止本轮并写明停止原因
    assert.equal(r.stopped, 'budget_persist_failed')
    assert.equal(r.error?.code, 'STORAGE_ERROR')
    assert.equal(r.searched.length, 0)
    // 不产生成功事件，有错误记录
    const payloads = payloadsOf(repos)
    assert.equal(payloads.some((p) => p.status === 'ok'), false)
    assert.equal(payloads.some((p) => p.status === 'skipped_budget'), false)
    const errPayload = payloads.find((p) => p.status === 'budget_persist_failed')
    assert.ok(errPayload)
    assert.equal(errPayload.domainId, d.id)
    assert.equal(errPayload.errorCode, 'STORAGE_ERROR')
    // 本领域未发起请求 → 不推进 last_attempt_at / 不写状态（不因系统级故障不公平地跳过该领域）
    const row = repos.domains.getById(d.id)
    assert.equal(row.last_attempt_at, null)
    assert.equal(row.last_search_status, null)
    assert.equal(row.last_searched_at, null)

    // 下一轮恢复正常：计数落盘成功 → 正常搜索、正常记状态
    failWrites = false
    const r2 = await svc.runAutoSearch({ now: T0 })
    assert.equal(calls.length, 1)
    assert.equal(r2.stopped, null)
    assert.equal(r2.used, 1)
    assert.equal(r2.searched.length, 1)
    assert.equal(r2.searched[0].status, 'ok')
    assert.equal(repos.settings.getValue('domainSearchBudget').used, 1)
    assert.equal(repos.domains.getById(d.id).last_attempt_at, T0)
    assert.equal(repos.domains.getById(d.id).last_search_status, 'ok')
  } finally { cleanup() }
})

test('domain-service: 预算计数读取失败 → fail-closed（本轮不搜索并记错误）', async () => {
  const { repos, cleanup } = freshDb()
  const calls = []
  const brokenRepos = {
    ...repos,
    settings: {
      ...repos.settings,
      getValue() { throw new Error('database is locked') },
    },
  }
  try {
    const svc = createDomainService({
      repos: brokenRepos,
      settings: makeSettings({ domainSearch: { dailyBudget: 5 } }),
      searchPlatforms: ['bilibili'],
      clock: () => T0,
      runSearch: async ({ platform }) => {
        calls.push({ platform })
        return { statuses: [{ platform, status: 'ok', count: 0 }], items: [] }
      },
    })
    svc.createDomain({ name: 'AI 效率', rule: 'AI', platforms: ['bilibili'], autoSearch: true, backfill: false })
    const r = await svc.runAutoSearch({ now: T0 })
    assert.equal(calls.length, 0)
    assert.equal(r.stopped, 'budget_read_failed')
    assert.equal(r.used, 0)
    assert.equal(r.searched.length, 0)
    const errPayload = payloadsOf(repos).find((p) => p.status === 'budget_read_failed')
    assert.ok(errPayload)
    assert.equal(errPayload.errorCode, 'STORAGE_ERROR')
  } finally { cleanup() }
})

test('domain-service: 预算落盘失败发生在第二个平台时，已发请求照常记账并中止本轮', async () => {
  const { repos, cleanup } = freshDb()
  const calls = []
  let writeCount = 0
  const brokenRepos = {
    ...repos,
    settings: {
      ...repos.settings,
      setValue(key, value, now) {
        writeCount += 1
        // 第二个平台的计数写入失败（存储在第一笔之后失效）
        if (writeCount === 2) throw Object.assign(new Error('disk full'), { code: 'STORAGE_ERROR' })
        return repos.settings.setValue(key, value, now)
      },
    },
  }
  try {
    const svc = createDomainService({
      repos: brokenRepos,
      settings: makeSettings({ domainSearch: { dailyBudget: 5 } }),
      searchPlatforms: ['bilibili', 'zhihu'],
      clock: () => T0,
      runSearch: async ({ platform }) => {
        calls.push({ platform })
        return { statuses: [{ platform, status: 'ok', count: 0 }], items: [] }
      },
    })
    const d = svc.createDomain({ name: 'AI 效率', rule: 'AI', platforms: ['bilibili', 'zhihu'], autoSearch: true, backfill: false })
    const r = await svc.runAutoSearch({ now: T0 })
    // 第一个平台的请求已发出并计数落盘；第二个平台写入失败 → 不搜索、不计数
    assert.equal(calls.length, 1)
    assert.equal(calls[0].platform, 'bilibili')
    assert.equal(r.used, 1)
    assert.equal(repos.settings.getValue('domainSearchBudget').used, 1)
    // 本轮中止并写明停止原因；已发出的请求照常记状态
    assert.equal(r.stopped, 'budget_persist_failed')
    assert.equal(r.error?.code, 'STORAGE_ERROR')
    assert.equal(r.searched.length, 1)
    assert.equal(r.searched[0].status, 'ok')
    assert.equal(repos.domains.getById(d.id).last_attempt_at, T0)
    const payloads = payloadsOf(repos)
    assert.ok(payloads.some((p) => p.status === 'budget_persist_failed' && p.domainId === d.id))
  } finally { cleanup() }
})
