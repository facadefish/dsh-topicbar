// 公开对标账号抓取、持久化、总览与刷新（使用独立匿名 __public 浏览器 profile）。
import { assertInput, TopicBarError } from '../../domain/errors.js'
import { accountId } from '../../domain/ids.js'
import {
  DEFAULT_SYNC_LIMIT, MAX_BENCHMARK_LIMIT, PUBLIC_PROFILE_SUFFIX,
  clampInt, errorInfo, normalizeGroup, normalizeRole, parseMeta, pick,
  stripShareTokens, closeGuard, closePage,
} from './dto.js'
import { persistWorks } from './self-sync.js'

export function createBenchmarkSync({
  repos, browser, http, lookup, guardFactory, enqueue,
  fetchPublic, parsePublic, resolvePlatform, assertNotCooling, markAccountError,
  ensureBrowserAvailable, browserAvailable, accountDto, nowIso,
}) {
  function requirePublicBenchmark() {
    if (typeof fetchPublic !== 'function' || typeof parsePublic !== 'function') {
      throw new TopicBarError('INVALID_INPUT', 'public benchmark dependencies (fetchPublic, parsePublic) are required')
    }
  }

  function benchmarkTarget(row) {
    requirePublicBenchmark()
    const meta = parseMeta(row.meta_json)
    if (meta.target && typeof meta.target === 'object') return meta.target
    return parsePublic(row.platform, meta.targetUrl ?? row.handle ?? row.native_id)
  }

  function applyBenchmarkTarget(existing, target, { group = undefined, note = undefined } = {}) {
    const platform = resolvePlatform(target.platform, { benchmark: true })
    const meta = {
      ...parseMeta(existing.meta_json),
      target: { id: target.id, url: target.url ?? null, token: target.token ?? null, platform },
    }
    if (note !== undefined) meta.note = note === null ? null : String(note).trim().slice(0, 1000)
    return repos.accounts.update(existing.id, {
      groupName: group !== undefined ? normalizeGroup(group) : existing.group_name,
      meta,
    })
  }

  async function persistBenchmark(existing, target, result, { group = undefined, note = undefined, limit = DEFAULT_SYNC_LIMIT, requireExisting = false } = {}) {
    const platform = resolvePlatform(target.platform, { benchmark: true })
    const now = nowIso()
    const id = existing?.id ?? accountId(platform, target.id)
    const current = repos.accounts.getById(id)
    if (current?.is_self) throw new TopicBarError('CONFLICT', '该账号已被添加为“我的账号”', { platform, accountId: id })
    const accountExisting = current ?? existing
    const existingMeta = accountExisting ? parseMeta(accountExisting.meta_json) : {}
    const profile = result.profile ?? {}
    const nativeId = String(pick(target.id, profile.nativeId, accountExisting?.native_id, 'self'))
    const works = Array.isArray(result.works) ? result.works : []
    const worksCount = pick(profile.worksCount, result.worksCount, existingMeta.worksCount, works.length)
    const groupName = group !== undefined ? normalizeGroup(group) : (accountExisting?.group_name ?? null)
    const meta = {
      ...existingMeta,
      target: { id: target.id, url: target.url ?? null, token: target.token ?? null, platform },
      avatarUrl: pick(profile.avatarUrl, existingMeta.avatarUrl),
      bio: pick(profile.bio, existingMeta.bio),
      profileUrl: stripShareTokens(pick(profile.profileUrl, target.url, existingMeta.profileUrl)),
      followers: pick(profile.followers, existingMeta.followers),
      following: pick(profile.following, existingMeta.following),
      worksCount,
      verified: Boolean(pick(profile.verified, existingMeta.verified, false)),
      limitations: Array.isArray(result.limitations) ? result.limitations : [],
      worksStopReason: result.worksStopReason ?? null,
      worksRequested: result.worksRequested ?? limit,
      worksSynced: null,
      lastError: result.worksError ? { ...errorInfo(result.worksError, now), at: now } : null,
      cooldownUntil: null,
      cooldownLevel: 0,
      lastProfileAt: now,
      lastWorksAt: now,
      syncedAt: now,
    }
    if (note !== undefined) meta.note = note === null ? null : String(note).trim().slice(0, 1000)
    let accountRow = null
    let stored = { count: 0, errors: [] }
    repos.transaction(() => {
      const again = repos.accounts.getById(id)
      if (requireExisting && !again) throw new TopicBarError('NOT_FOUND', `账号不存在：${id}`)
      if (again?.is_self) throw new TopicBarError('CONFLICT', '该账号已被添加为“我的账号”', { platform, accountId: id })
      const accountBase = again ?? accountExisting
      const accountKey = repos.accounts.create({
        id,
        platform,
        nativeId,
        handle: pick(profile.handle, accountBase?.handle, target.id),
        displayName: pick(profile.displayName, accountBase?.display_name, target.id),
        avatarPath: accountBase?.avatar_path ?? null,
        isSelf: false,
        groupName,
        loginState: 'unverified',
        lastSyncAt: now,
        meta,
      })
      stored = persistWorks(repos, accountKey, works, platform, now)
      meta.worksSynced = stored.count
      repos.accounts.addSnapshot({
        accountId: accountKey,
        capturedAt: now.slice(0, 10),
        followers: meta.followers === null ? null : Number(meta.followers),
        following: meta.following === null ? null : Number(meta.following),
        posts: worksCount === null ? null : Number(worksCount),
        likes: null,
        extra: {
          source: 'benchmark', worksSynced: stored.count, worksTotal: works.length,
          worksStopReason: meta.worksStopReason, enoughWorks: Boolean(result.enoughWorks),
        },
      })
      if (stored.errors.length > 0 && !meta.lastError) {
        meta.lastError = { code: 'PARSE_ERROR', message: `部分作品未能保存：${stored.errors.length} 条`, at: now }
      }
      repos.accounts.update(accountKey, { meta })
      accountRow = repos.accounts.getById(accountKey)
    })
    return {
      account: accountDto(accountRow),
      benchmark: {
        worksCount: stored.count,
        fetchedWorks: works.length,
        worksStopReason: meta.worksStopReason,
        worksRequested: meta.worksRequested,
        limitations: meta.limitations,
        worksError: result.worksError ? errorInfo(result.worksError, now) : null,
        enoughWorks: Boolean(result.enoughWorks),
        syncedAt: now,
      },
    }
  }

  async function fetchBenchmarkResult(platform, target, { limit = DEFAULT_SYNC_LIMIT } = {}) {
    requirePublicBenchmark()
    const safeLimit = clampInt(limit, DEFAULT_SYNC_LIMIT, 1, MAX_BENCHMARK_LIMIT)
    // B站/抖音/X 的公开资料可走纯 HTTP；无系统浏览器时仍允许创建对标账号并读取资料，
    // 公开作品列表请求浏览器时再降级为 worksError/limitations。微博/小红书整条路径依赖浏览器。
    const profileWithoutBrowser = ['bilibili', 'douyin', 'x'].includes(platform)
    const available = await browserAvailable()
    if (!profileWithoutBrowser) await ensureBrowserAvailable()
    let page = null
    let guard = null
    try {
      // 公开对标必须使用独立匿名 profile，不能与登录 profile 共用。
      if (available) {
        try {
          page = await browser.newSession({ platform: `${platform}${PUBLIC_PROFILE_SUFFIX}`, headless: true, timeoutMs: 30_000 })
        } catch (error) {
          if (!profileWithoutBrowser || error?.code !== 'BROWSER_UNAVAILABLE') throw error
        }
        if (page) guard = await guardFactory(page, { platform, lookup })
      }
      const result = await fetchPublic({ platform, target, http, page, limit: safeLimit })
      if (guard) {
        const blocked = await guard.takeBlocked()
        if (blocked) throw blocked
      }
      return result
    } finally {
      await closeGuard(guard)
      await closePage(page)
    }
  }

  async function syncBenchmarkUnlocked(account, { limit = DEFAULT_SYNC_LIMIT } = {}) {
    const latest = repos.accounts.getById(account.id)
    if (!latest) throw new TopicBarError('NOT_FOUND', `账号不存在：${account.id}`)
    assertInput(!latest.is_self, 'syncBenchmarkAccount 只用于对标账号')
    assertNotCooling(latest)
    const platform = resolvePlatform(latest.platform, { benchmark: true })
    const target = benchmarkTarget(latest)
    try {
      const result = await fetchBenchmarkResult(platform, target, { limit })
      const current = repos.accounts.getById(account.id)
      if (!current) throw new TopicBarError('NOT_FOUND', `账号不存在：${account.id}`)
      return await persistBenchmark(current, target, result, { limit, requireExisting: true })
    } catch (error) {
      // 同步期间账号被移除时不重新创建，也不给已删除的账号写错误状态。
      const current = repos.accounts.getById(account.id)
      if (current) markAccountError(current, error)
      throw error
    }
  }

  async function syncBenchmarkAccount(account, { limit = DEFAULT_SYNC_LIMIT } = {}) {
    const platform = resolvePlatform(account.platform, { benchmark: true })
    assertInput(!account.is_self, 'syncBenchmarkAccount 只用于对标账号')
    return enqueue(platform, () => syncBenchmarkUnlocked(account, { limit }))
  }

  async function add({ platform: rawPlatform, url = null, handle = null, role = 'benchmark', group = undefined, note = undefined, limit = DEFAULT_SYNC_LIMIT } = {}) {
    requirePublicBenchmark()
    const platform = resolvePlatform(rawPlatform, { benchmark: true })
    const normalizedRole = normalizeRole(role) ?? 'benchmark'
    if (normalizedRole === 'my') {
      throw new TopicBarError('INVALID_INPUT', '“我的账号”通过登录流程创建，请使用 /account-sessions/:platform/login')
    }
    const rawTarget = pick(url, handle)
    assertInput(rawTarget, '添加对标账号需要主页链接或 handle')
    const target = parsePublic(platform, rawTarget)
    const id = accountId(platform, target.id)
    const groupName = normalizeGroup(group)
    // 整个“查重/更新目标/抓取/落库”在同一平台串行队列内完成，避免并发 add 或登录建号互相覆盖。
    return enqueue(platform, async () => {
      let existing = repos.accounts.getById(id)
      if (existing?.is_self) throw new TopicBarError('CONFLICT', '该账号已被添加为“我的账号”', { platform, accountId: id })
      if (existing) {
        existing = applyBenchmarkTarget(existing, target, { group, note })
        return syncBenchmarkUnlocked(existing, { limit })
      }
      const result = await fetchBenchmarkResult(platform, target, { limit })
      const fresh = repos.accounts.getById(id)
      if (fresh?.is_self) throw new TopicBarError('CONFLICT', '该账号已被添加为“我的账号”', { platform, accountId: id })
      return persistBenchmark(fresh, target, result, { group: groupName, note, limit })
    })
  }

  function benchmarkOverview(rows) {
    const map = new Map()
    for (const row of rows) {
      const name = row.group_name || '未分组'
      if (!map.has(name)) map.set(name, [])
      map.get(name).push(accountDto(row))
    }
    const names = [...map.keys()].sort((a, b) => (a === '未分组' ? 1 : 0) - (b === '未分组' ? 1 : 0) || a.localeCompare(b, 'zh-CN'))
    const groups = names.map((name) => ({ name, accounts: map.get(name) }))
    const accounts = rows.map(accountDto)
    return { groups, accounts, items: accounts, total: accounts.length }
  }

  async function benchmark({ group = null, refresh = false } = {}) {
    const explicitGroup = group !== null && group !== undefined
    const groupFilter = explicitGroup ? (normalizeGroup(group) ?? '未分组') : null
    let rows = repos.accounts.list({ role: 'benchmark', group: groupFilter })
    const refreshed = []
    if (refresh) {
      for (const row of rows) {
        try {
          await syncBenchmarkAccount(row, { limit: DEFAULT_SYNC_LIMIT })
          refreshed.push({ id: row.id, ok: true, error: null })
        } catch (error) {
          refreshed.push({ id: row.id, ok: false, error: errorInfo(error, nowIso()) })
        }
      }
      rows = repos.accounts.list({ role: 'benchmark', group: groupFilter })
    }
    const overview = benchmarkOverview(rows)
    return refresh ? { ...overview, refreshed } : overview
  }

  async function refreshBenchmark(id, { limit = DEFAULT_SYNC_LIMIT } = {}) {
    const row = repos.accounts.getById(String(id ?? ''))
    if (!row) throw new TopicBarError('NOT_FOUND', `账号不存在：${id}`)
    assertInput(!row.is_self, '该账号不是对标账号')
    return syncBenchmarkAccount(row, { limit: clampInt(limit, DEFAULT_SYNC_LIMIT, 1, MAX_BENCHMARK_LIMIT) })
  }

  return { add, syncBenchmarkAccount, benchmark, refreshBenchmark }
}
