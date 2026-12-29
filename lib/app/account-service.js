// M5.4 账号与对标服务：登录会话（平台级）、我的账号同步、对标账号公开同步、爆款/趋势与 API 契约。
// 说明：这里不读取 Cookie/Storage；登录态只通过账号适配器的 status() 判断。
import { assertInput, TopicBarError } from '../domain/errors.js'
import { accountId } from '../domain/ids.js'
import { normalizeRawItem } from '../adapters/normalizer.js'
import { classifyViral } from '../domain/scoring.js'
import { cooldownMinutes } from '../domain/cooldown.js'
import {
  accountPlatforms, benchmarkPlatforms, fetchPublicBenchmark, getAccountAdapter,
  parsePublicTarget,
} from '../accounts/index.js'
import {
  enqueue, guardNavigationUrl, installRequestGuard,
} from '../adapters/sources/login/shared.js'

const DEFAULT_SYNC_LIMIT = 20
const MAX_BENCHMARK_LIMIT = 20
const PUBLIC_PROFILE_SUFFIX = '__public'
const WORK_SORTS = new Set(['latest', 'published', 'hot', 'interactions', 'viral', 'likes', 'comments', 'shares'])
const SORT_ALIASES = Object.freeze({ recent: 'latest', likes: 'likes', comments: 'comments', shares: 'shares' })
const VIRAL_RANK = Object.freeze({ 现象级: 5, 爆款: 4, 潜力: 3, 普通: 2, 数据偏低: 1, 样本不足: 0 })

function parseMeta(raw) {
  if (!raw) return {}
  try {
    const v = JSON.parse(raw)
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {}
  } catch { return {} }
}

function parseJsonObject(raw) {
  if (!raw) return {}
  try {
    const v = JSON.parse(raw)
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {}
  } catch { return {} }
}

function clampInt(value, fallback, min, max) {
  if (value === null || value === undefined || value === '') return fallback
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, Math.floor(n)))
}

function pick(...values) {
  for (const value of values) {
    if (value !== null && value !== undefined && value !== '') return value
  }
  return null
}

function normalizeGroup(value) {
  if (value === null || value === undefined) return null
  const text = String(value).trim()
  if (!text || text === '未分组') return null
  return text.slice(0, 60)
}

function stripShareTokens(value) {
  if (!value || typeof value !== 'string') return value
  const input = value.trim()
  const protocolRelative = input.startsWith('//')
  try {
    const url = new URL(protocolRelative ? `https:${input}` : input)
    url.searchParams.delete('xsec_token')
    url.searchParams.delete('xsec_source')
    if (protocolRelative) return `//${url.host}${url.pathname}${url.search}${url.hash}`
    return url.toString()
  } catch { return value }
}

function publicTarget(target) {
  if (!target || typeof target !== 'object') return target ?? null
  const copy = { ...target }
  delete copy.token
  if (copy.url) copy.url = stripShareTokens(copy.url)
  return copy
}

function normalizeRole(role) {
  if (role === null || role === undefined || role === '') return null
  const value = String(role)
  if (value === 'my' || value === 'self') return 'my'
  if (value === 'benchmark') return 'benchmark'
  throw new TopicBarError('INVALID_INPUT', `role 只能是 my 或 benchmark：${value}`)
}

function errorInfo(error) {
  return {
    code: typeof error?.code === 'string' && error.code ? error.code : 'INTERNAL',
    message: String(error?.message ?? error).slice(0, 500),
    at: new Date().toISOString(),
  }
}

function isRateLimited(error) {
  return error?.code === 'RATE_LIMITED'
}

function interactionsOf(stats) {
  return ['likes', 'comments', 'shares', 'favorites']
    .reduce((sum, key) => sum + (Number(stats?.[key]) || 0), 0)
}

function medianOf(values) {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

function timeValue(value) {
  const t = Date.parse(value ?? '')
  return Number.isFinite(t) ? t : 0
}

export function createAccountService({
  repos, browser = null, http = null, logger = null, lookup = null,
  guardFactory = installRequestGuard, clock = null, nowMs = () => Date.now(),
  adapters = null, fetchPublic = fetchPublicBenchmark, parsePublic = parsePublicTarget,
  guardUrl = guardNavigationUrl,
} = {}) {
  assertInput(repos?.accounts && repos?.items && repos?.metrics, 'AccountService 需要 repos')
  const nowIso = () => (clock?.nowIso ? clock.nowIso() : new Date(nowMs()).toISOString())
  const loginGuards = new Map()
  const getAdapter = (platform) => (adapters ? (adapters[platform] ?? null) : getAccountAdapter(platform))

  function resolvePlatform(value, { benchmark = false } = {}) {
    const platform = String(value ?? '').trim()
    assertInput(accountPlatforms.includes(platform), `不支持的账号平台：${platform || '空'}`)
    if (benchmark) assertInput(benchmarkPlatforms.includes(platform), `${platform} 不支持对标账号（无公开入口）`)
    return platform
  }

  function requireBrowser() {
    if (!browser || typeof browser.newSession !== 'function') {
      throw new TopicBarError('BROWSER_UNAVAILABLE', '浏览器运行时不可用，无法执行账号操作')
    }
    return browser
  }

  async function ensureBrowserAvailable() {
    requireBrowser()
    if (typeof browser.isAvailable === 'function') {
      let available = false
      try { available = await browser.isAvailable() } catch { available = false }
      if (!available) throw new TopicBarError('BROWSER_UNAVAILABLE', '未检测到可用的系统 Chrome/Edge')
    }
  }

  async function browserAvailable() {
    if (!browser || typeof browser.newSession !== 'function') return false
    if (typeof browser.isAvailable === 'function') {
      try { return Boolean(await browser.isAvailable()) } catch { return false }
    }
    return true
  }

  function myAccount(platform) {
    return repos.accounts.list({ role: 'my', platform })[0] ?? null
  }

  function accountDto(row) {
    if (!row) return null
    const meta = parseMeta(row.meta_json)
    const adapter = getAdapter(row.platform)
    const group = row.group_name ?? null
    return {
      id: row.id,
      platform: row.platform,
      platformName: adapter?.meta?.name ?? row.platform,
      nativeId: row.native_id,
      handle: row.handle ?? null,
      displayName: row.display_name ?? null,
      avatarPath: row.avatar_path ?? null,
      avatarUrl: meta.avatarUrl ?? null,
      isSelf: Boolean(row.is_self),
      role: row.is_self ? 'my' : 'benchmark',
      group,
      groupName: group,
      loginState: row.login_state,
      lastSyncAt: row.last_sync_at ?? null,
      loginUrl: row.is_self ? (meta.loginUrl ?? adapter?.meta?.loginUrl ?? null) : null,
      profile: {
        bio: meta.bio ?? null,
        profileUrl: stripShareTokens(meta.profileUrl ?? meta.target?.url ?? null),
        followers: meta.followers ?? null,
        following: meta.following ?? null,
        worksCount: meta.worksCount ?? null,
        verified: Boolean(meta.verified),
      },
      // 公开 DTO 不返回小红书分享令牌（xsec_token）及其携带 URL；刷新所需令牌只留在内部 meta。
      target: publicTarget(meta.target),
      note: meta.note ?? null,
      autoSync: meta.autoSync !== false,
      limitations: Array.isArray(meta.limitations) ? meta.limitations : [],
      worksStopReason: meta.worksStopReason ?? null,
      worksRequested: meta.worksRequested ?? null,
      worksSynced: meta.worksSynced ?? null,
      favoritesCount: meta.favoritesCount ?? null,
      favoritesSynced: meta.favoritesSynced ?? null,
      favoritesSupported: meta.favoritesSupported ?? Boolean(adapter?.meta?.capabilities?.favorites),
      capabilities: { ...(adapter?.meta?.capabilities ?? {}) },
      partialErrors: Array.isArray(meta.partialErrors) ? meta.partialErrors : [],
      lastError: meta.lastError ?? null,
      cooldownUntil: meta.cooldownUntil ?? null,
      cooldownLevel: meta.cooldownLevel ?? 0,
      loginAt: meta.loginAt ?? null,
      syncedAt: meta.syncedAt ?? null,
    }
  }

  function snapshotDto(row) {
    return {
      accountId: row.account_id,
      capturedAt: row.captured_at,
      followers: row.followers ?? null,
      following: row.following ?? null,
      posts: row.posts ?? null,
      likes: row.likes ?? null,
      extra: parseJsonObject(row.extra_json),
    }
  }

  async function closeGuard(guard) {
    try { await guard?.close?.() } catch { /* ignore */ }
  }

  async function closePage(page) {
    try { await page?.close?.() } catch { /* ignore */ }
  }

  async function closeLoginGuard(platform) {
    const guard = loginGuards.get(platform)
    loginGuards.delete(platform)
    await closeGuard(guard)
  }

  function assertNotCooling(row) {
    const meta = parseMeta(row.meta_json)
    if (meta.cooldownUntil && timeValue(meta.cooldownUntil) > nowMs()) {
      throw new TopicBarError('RATE_LIMITED', `${row.platform} 同步冷却中，请稍后再试`, {
        platform: row.platform, retryAt: meta.cooldownUntil,
      })
    }
  }

  function markAccountError(row, error) {
    if (!row) return null
    const meta = parseMeta(row.meta_json)
    const at = nowIso()
    meta.lastError = { ...errorInfo(error), at }
    let loginState = row.login_state
    if (error?.code === 'NOT_LOGGED_IN') loginState = 'expired'
    if (isRateLimited(error)) {
      const level = Math.min((Number(meta.cooldownLevel) || 0) + 1, 5)
      const minutes = cooldownMinutes(level)
      meta.cooldownLevel = level
      meta.cooldownUntil = new Date(nowMs() + minutes * 60_000).toISOString()
    }
    return repos.accounts.update(row.id, { meta, loginState })
  }

  function assertStatusLoggedIn(status, platform, adapter) {
    if (status?.state === 'logged_in') return
    throw new TopicBarError('NOT_LOGGED_IN', `${adapter?.meta?.name ?? platform}需要登录`, {
      platform,
      loginUrl: adapter?.meta?.loginUrl ?? null,
      state: status?.state ?? 'unknown',
      reason: status?.reason ?? null,
    })
  }

  function persistWorks(accountKey, works, platform, now, relation = 'work') {
    const out = { count: 0, errors: [] }
    for (const work of works) {
      let row
      try {
        row = normalizeRawItem(work, platform, now)
      } catch (error) {
        out.errors.push({ title: work?.title ?? null, message: String(error?.message ?? error).slice(0, 200) })
        continue
      }
      // 归一化失败属于单条数据问题，记录后跳过；数据库写入失败必须向上抛出并回滚事务。
      repos.items.upsert(row)
      repos.accounts.linkWork({ accountId: accountKey, itemId: row.id, relation, now })
      if (work.stats && typeof work.stats === 'object') {
        repos.metrics.add(row.id, { capturedAt: now, ...work.stats })
      }
      out.count += 1
    }
    return out
  }

  async function syncSelfWithPage(existing, page, status, { limit = DEFAULT_SYNC_LIMIT, checkBlocked = null } = {}) {
    const platform = resolvePlatform(existing?.platform ?? status?.platform ?? page?.platform)
    const adapter = getAdapter(platform)
    assertStatusLoggedIn(status, platform, adapter)
    const now = nowIso()
    const existingMeta = existing ? parseMeta(existing.meta_json) : {}
    const profileCap = adapter?.meta?.capabilities?.profile !== false
    const worksCap = adapter?.meta?.capabilities?.works !== false
    const favoritesCap = adapter?.meta?.capabilities?.favorites === true && typeof adapter.favorites === 'function'
    const partialErrors = []
    const recordPartial = (scope, error) => {
      if (isRateLimited(error) || error?.code === 'NOT_LOGGED_IN') throw error
      partialErrors.push({ scope, ...errorInfo(error), at: now })
    }

    let profile = null
    let profileSynced = false
    let profileSupported = profileCap
    if (profileCap) {
      try {
        profile = await adapter.profile({ page, precomputedStatus: status })
        profileSynced = true
      } catch (error) {
        if (error?.code === 'NOT_IMPLEMENTED') profileSupported = false
        else recordPartial('profile', error)
      }
    }
    await checkBlocked?.()

    let works = []
    let worksError = null
    let worksSupported = worksCap
    if (worksCap) {
      try {
        const result = await adapter.works({ page, precomputedStatus: status, limit })
        works = Array.isArray(result) ? result : (Array.isArray(result?.items) ? result.items : [])
      } catch (error) {
        if (isRateLimited(error) || error?.code === 'NOT_LOGGED_IN') throw error
        if (error?.code === 'NOT_IMPLEMENTED') worksSupported = false
        else { worksError = error; recordPartial('works', error) }
      }
    }
    await checkBlocked?.()

    let favorites = []
    let favoritesError = null
    let favoritesSupported = favoritesCap
    if (favoritesCap) {
      try {
        const result = await adapter.favorites({ page, precomputedStatus: status, limit })
        favorites = Array.isArray(result) ? result : (Array.isArray(result?.items) ? result.items : [])
      } catch (error) {
        if (isRateLimited(error) || error?.code === 'NOT_LOGGED_IN') throw error
        if (error?.code === 'NOT_IMPLEMENTED') favoritesSupported = false
        else { favoritesError = error; recordPartial('favorites', error) }
      }
    }
    await checkBlocked?.()

    const statusAccount = status?.account ?? {}
    const nativeId = String(pick(
      profile?.nativeId, statusAccount.mid, statusAccount.id, statusAccount.nativeId,
      existing?.native_id, 'self',
    ))
    const id = existing?.id ?? accountId(platform, nativeId)
    const conflict = existing ? null : repos.accounts.getById(id)
    if (conflict && !conflict.is_self) {
      throw new TopicBarError('CONFLICT', '该账号已作为对标账号存在', { platform, accountId: id })
    }
    const handle = pick(profile?.handle, statusAccount.urlToken, statusAccount.handle, existing?.handle, nativeId)
    const displayName = pick(
      profile?.displayName, statusAccount.uname, statusAccount.name, statusAccount.nickname,
      statusAccount.displayName, existing?.display_name,
    )
    const followers = pick(profile?.followers, existingMeta.followers)
    const following = pick(profile?.following, existingMeta.following)
    const worksCount = pick(profile?.worksCount, existingMeta.worksCount, worksSupported ? works.length : null)
    // 收藏读取失败或平台不支持时保留上次成功同步的数量，不能用空数组覆盖旧值。
    const favoritesCount = pick(
      favoritesSupported && !favoritesError ? favorites.length : null,
      existingMeta.favoritesCount,
    )
    const limitations = []
    if (!profileSupported) limitations.push('该平台暂不支持资料同步')
    if (!worksSupported) limitations.push('该平台暂不支持作品同步')
    if (!favoritesSupported) limitations.push('该平台暂不支持收藏同步')
    else if (favoritesError) limitations.push('收藏同步失败，已保留上次收藏数据')
    const meta = {
      ...existingMeta,
      loginUrl: adapter?.meta?.loginUrl ?? existingMeta.loginUrl ?? null,
      loginAt: now,
      syncedAt: now,
      avatarUrl: pick(profile?.avatarUrl, existingMeta.avatarUrl),
      bio: pick(profile?.bio, existingMeta.bio),
      profileUrl: pick(profile?.profileUrl, existingMeta.profileUrl),
      followers,
      following,
      worksCount,
      favoritesCount,
      favoritesSupported,
      verified: Boolean(pick(profile?.verified, existingMeta.verified, false)),
      limitations,
      worksStopReason: worksSupported ? (worksError ? 'error' : (works.length >= limit ? 'limit' : 'partial')) : 'unsupported',
      worksRequested: limit,
      worksSynced: null,
      favoritesSynced: null,
      favoritesError: favoritesError ? { ...errorInfo(favoritesError), at: now } : null,
      partialErrors,
      lastError: worksError
        ? { ...errorInfo(worksError), at: now }
        : (partialErrors[0] ? { code: partialErrors[0].code, message: partialErrors[0].message, at: now } : null),
      cooldownUntil: null,
      cooldownLevel: 0,
    }

    let accountRow = null
    let stored = { count: 0, errors: [] }
    let storedFavorites = { count: 0, errors: [] }
    repos.transaction(() => {
      const accountKey = repos.accounts.create({
        id,
        platform,
        nativeId,
        handle,
        displayName,
        avatarPath: existing?.avatar_path ?? null,
        isSelf: true,
        groupName: existing?.group_name ?? null,
        loginState: 'logged_in',
        lastSyncAt: now,
        meta,
      })
      stored = persistWorks(accountKey, works, platform, now)
      meta.worksSynced = stored.count
      if (favoritesSupported && !favoritesError) {
        storedFavorites = persistWorks(accountKey, favorites, platform, now, 'favorite')
        meta.favoritesSynced = storedFavorites.count
        meta.favoritesCount = storedFavorites.count
      } else {
        meta.favoritesSynced = favoritesError ? (existingMeta.favoritesSynced ?? null) : null
      }
      const shouldSnapshot = followers !== null || following !== null || worksCount !== null || stored.count > 0
      if (shouldSnapshot) {
        repos.accounts.addSnapshot({
          accountId: accountKey,
          capturedAt: now.slice(0, 10),
          followers: followers === null ? null : Number(followers),
          following: following === null ? null : Number(following),
          posts: worksCount === null ? null : Number(worksCount),
          likes: null,
          extra: {
            source: 'sync', worksSynced: stored.count, worksTotal: works.length,
            worksStopReason: meta.worksStopReason, favoritesSynced: storedFavorites.count,
          },
        })
      }
      if (stored.errors.length > 0 && !meta.lastError) {
        meta.lastError = { code: 'PARSE_ERROR', message: `部分作品未能保存：${stored.errors.length} 条`, at: now }
      }
      if (storedFavorites.errors.length > 0 && !meta.lastError) {
        meta.lastError = { code: 'PARSE_ERROR', message: `部分收藏未能保存：${storedFavorites.errors.length} 条`, at: now }
      }
      repos.accounts.update(accountKey, { meta })
      accountRow = repos.accounts.getById(accountKey)
    })

    return {
      account: accountDto(accountRow),
      synced: {
        profile: profileSynced,
        works: worksSupported && !worksError,
        worksCount: stored.count,
        totalWorks: works.length,
        skippedWorks: stored.errors.length,
        favorites: favoritesSupported && !favoritesError,
        favoritesCount: storedFavorites.count,
        totalFavorites: favorites.length,
        skippedFavorites: storedFavorites.errors.length,
      },
      worksError: worksError ? errorInfo(worksError) : null,
      favoritesError: favoritesError ? errorInfo(favoritesError) : null,
      partialErrors: partialErrors.map(({ scope, code, message, at }) => ({ scope, code, message, at })),
      limitations: meta.limitations,
    }
  }

  async function syncSelfAccount(account, { limit = DEFAULT_SYNC_LIMIT } = {}) {
    const platform = resolvePlatform(account.platform)
    const adapter = getAdapter(platform)
    assertInput(adapter, `未找到账号适配器：${platform}`)
    const safeLimit = clampInt(limit, DEFAULT_SYNC_LIMIT, 1, 100)
    return enqueue(platform, async () => {
      const latest = repos.accounts.getById(account.id)
      if (!latest) throw new TopicBarError('NOT_FOUND', `账号不存在：${account.id}`)
      assertInput(latest.is_self, '该账号不是“我的账号”')
      assertNotCooling(latest)
      await ensureBrowserAvailable()
      const inst = browser?.get?.(platform) ?? null
      const headless = inst?.headless !== false
      let page = null
      let guard = null
      try {
        page = await browser.newSession({ platform, headless, timeoutMs: 30_000 })
        guard = await guardFactory(page, { platform, lookup })
        const status = await adapter.status({ page })
        const checkBlocked = async () => {
          const blocked = await guard.takeBlocked()
          if (blocked) throw blocked
        }
        await checkBlocked()
        assertStatusLoggedIn(status, platform, adapter)
        const result = await syncSelfWithPage(latest, page, status, { limit: safeLimit, checkBlocked })
        return result
      } catch (error) {
        markAccountError(repos.accounts.getById(account.id) ?? latest, error)
        throw error
      } finally {
        await closeGuard(guard)
        await closePage(page)
      }
    })
  }

  function benchmarkTarget(row) {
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
      lastError: result.worksError ? { ...errorInfo(result.worksError), at: now } : null,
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
      stored = persistWorks(accountKey, works, platform, now)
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
        worksError: result.worksError ? errorInfo(result.worksError) : null,
        enoughWorks: Boolean(result.enoughWorks),
        syncedAt: now,
      },
    }
  }

  async function fetchBenchmarkResult(platform, target, { limit = DEFAULT_SYNC_LIMIT } = {}) {
    const safeLimit = clampInt(limit, DEFAULT_SYNC_LIMIT, 1, MAX_BENCHMARK_LIMIT)
    // B站/抖音/X 的公开资料可走纯 HTTP；无系统浏览器时仍允许创建对标账号并读取资料，
    // 公开作品列表请求浏览器时再降级为 worksError/limitations。微博/小红书整条路径依赖浏览器。
    const profileWithoutBrowser = ['bilibili', 'douyin', 'x'].includes(platform)
    const available = await browserAvailable()
    if (!profileWithoutBrowser) await ensureBrowserAvailable()
    let page = null
    let guard = null
    try {
      // 公开对标必须使用独立匿名 profile，不能与登录 profile 共用（否则会带登录 Cookie/个性化结果，
      // 且 headless 切换会关闭用户正在操作的登录窗口）。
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
    let result
    try {
      result = await fetchBenchmarkResult(platform, target, { limit })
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

  async function sync({ id = null, accountId: accountIdAlias = null, platform = null, limit = DEFAULT_SYNC_LIMIT } = {}) {
    const targetId = id ?? accountIdAlias
    if (targetId !== null && targetId !== undefined && targetId !== '') {
      const row = repos.accounts.getById(String(targetId))
      if (!row) throw new TopicBarError('NOT_FOUND', `账号不存在：${id}`)
      if (row.is_self) return syncSelfAccount(row, { limit })
      return syncBenchmarkAccount(row, { limit })
    }
    if (platform !== null && platform !== undefined && platform !== '') {
      const p = resolvePlatform(platform)
      const row = myAccount(p)
      if (!row) throw new TopicBarError('NOT_LOGGED_IN', `${p} 尚未登录`, { platform: p, loginUrl: getAdapter(p)?.meta?.loginUrl ?? null })
      return syncSelfAccount(row, { limit })
    }
    throw new TopicBarError('INVALID_INPUT', '同步需要 id 或 platform')
  }

  async function login(rawPlatform) {
    const platform = resolvePlatform(rawPlatform)
    const adapter = getAdapter(platform)
    assertInput(adapter, `未找到账号适配器：${platform}`)
    await ensureBrowserAvailable()
    return enqueue(platform, async () => {
      await closeLoginGuard(platform)
      try { await browser.stop?.(platform) } catch { /* ignore */ }
      let page = null
      let guard = null
      try {
        page = await browser.newSession({ platform, headless: false, timeoutMs: 45_000 })
        guard = await guardFactory(page, { platform, lookup })
        const loginUrl = adapter.meta.loginUrl
        await guardUrl(loginUrl, { platform, lookup })
        await page.goto(loginUrl, { timeoutMs: 30_000 })
        if (typeof page.currentUrl === 'function') {
          const current = await page.currentUrl()
          if (current) await guardUrl(current, { platform, lookup })
        }
        const blocked = await guard.takeBlocked()
        if (blocked) throw blocked
        loginGuards.set(platform, guard)
        guard = null
        page = null
        const existing = myAccount(platform)
        return {
          platform,
          state: 'pending',
          loggedIn: false,
          running: true,
          windowOpen: true,
          loginUrl,
          account: existing ? accountDto(existing) : null,
          message: '请在已打开的浏览器窗口中完成登录，完成后保存状态等待同步。',
        }
      } catch (error) {
        await closeGuard(guard)
        await closePage(page)
        try { await browser.stop?.(platform) } catch { /* ignore */ }
        if (error instanceof TopicBarError) throw error
        throw new TopicBarError('SOURCE_DOWN', `打开登录窗口失败：${String(error?.message ?? error).slice(0, 200)}`, { platform })
      }
    })
  }

  async function sessionStatus(rawPlatform) {
    const platform = resolvePlatform(rawPlatform)
    const adapter = getAdapter(platform)
    assertInput(adapter, `未找到账号适配器：${platform}`)
    // 与 login/logout/sync 共用平台串行队列，避免轮询和显式同步并发写账号/快照。
    return enqueue(platform, async () => {
      const existing = myAccount(platform)
      const loginUrl = adapter.meta.loginUrl ?? parseMeta(existing?.meta_json).loginUrl ?? null
      const inst = browser?.get?.(platform) ?? null
      if (!inst || inst.headless !== false) {
        const state = existing?.login_state === 'logged_in' ? 'logged_in' : (existing?.login_state === 'expired' ? 'expired' : 'logged_out')
        return {
          platform, state, loggedIn: state === 'logged_in', running: false, windowOpen: false,
          loginUrl, account: existing ? accountDto(existing) : null,
        }
      }
      let page = null
      let guard = null
      try {
        page = await browser.newSession({ platform, headless: false, timeoutMs: 30_000 })
        guard = await guardFactory(page, { platform, lookup })
        const status = await adapter.status({ page })
        const checkBlocked = async () => {
          const blocked = await guard.takeBlocked()
          if (blocked) throw blocked
        }
        await checkBlocked()
        if (status?.state === 'logged_in') {
          const result = await syncSelfWithPage(existing, page, status, { limit: DEFAULT_SYNC_LIMIT, checkBlocked })
          await closeGuard(guard); guard = null
          await closePage(page); page = null
          await closeLoginGuard(platform)
          try { await browser.stop?.(platform) } catch { /* ignore */ }
          return {
            platform, state: 'logged_in', loggedIn: true, running: false, windowOpen: false,
            loginUrl, account: result.account, synced: result.synced, limitations: result.limitations ?? [],
          }
        }
        const state = status?.state === 'unknown' ? 'failed' : (status?.state ?? 'logged_out')
        let current = existing
        if (existing && existing.login_state === 'logged_in' && state !== 'logged_in') {
          const oldMeta = parseMeta(existing.meta_json)
          const meta = {
            ...oldMeta,
            lastError: status?.reason ? { code: 'NOT_LOGGED_IN', message: status.reason, at: nowIso() } : oldMeta.lastError ?? null,
          }
          current = repos.accounts.update(existing.id, { loginState: 'expired', meta })
        }
        const failed = state === 'failed'
        if (failed) {
          // 无法判定登录状态时停止轮询并关闭登录窗口，前端据此显示失败原因，而不是继续等到超时。
          await closeGuard(guard); guard = null
          await closePage(page); page = null
          await closeLoginGuard(platform)
          try { await browser.stop?.(platform) } catch { /* ignore */ }
        }
        return {
          platform,
          state,
          loggedIn: false,
          running: !failed,
          windowOpen: !failed,
          loginUrl,
          account: current ? accountDto(current) : null,
          reason: status?.reason ?? null,
        }
      } catch (error) {
        // 记录错误失败不能跳过清理，否则会遗留浏览器窗口与 profile 占用；原错误始终向上抛出。
        if (existing) {
          try { markAccountError(repos.accounts.getById(existing.id) ?? existing, error) } catch { /* keep original error */ }
        }
        // 状态查询异常同样属于登录会话失败：停止浏览器、清理登录 guard，避免遗留窗口继续占用 profile。
        try { await closeGuard(guard) } catch { /* ignore */ }
        guard = null
        try { await closePage(page) } catch { /* ignore */ }
        page = null
        try { await closeLoginGuard(platform) } catch { /* ignore */ }
        try { await browser.stop?.(platform) } catch { /* ignore */ }
        throw error
      } finally {
        await closeGuard(guard)
        await closePage(page)
      }
    })
  }

  async function status(platform = null) {
    if (platform !== null && platform !== undefined && platform !== '') return sessionStatus(platform)
    const items = []
    for (const p of accountPlatforms) items.push(await sessionStatus(p))
    return { items }
  }

  async function logout(rawPlatform) {
    const platform = resolvePlatform(rawPlatform)
    requireBrowser()
    return enqueue(platform, async () => {
      await closeLoginGuard(platform)
      try { await browser.stop?.(platform) } catch { /* ignore */ }
      const publicProfile = `${platform}${PUBLIC_PROFILE_SUFFIX}`
      try { await browser.stop?.(publicProfile) } catch { /* ignore */ }
      try { await browser.removeProfileDir?.(platform) } catch (error) {
        if (error?.code !== 'BROWSER_UNAVAILABLE') throw error
      }
      try { await browser.removeProfileDir?.(publicProfile) } catch (error) {
        if (error?.code !== 'BROWSER_UNAVAILABLE') throw error
      }
      const rows = repos.accounts.list({ role: 'my', platform })
      for (const row of rows) {
        const meta = { ...parseMeta(row.meta_json), cooldownUntil: null, cooldownLevel: 0, lastError: null, loggedOutAt: nowIso() }
        repos.accounts.update(row.id, { loginState: 'logged_out', meta })
      }
      return {
        platform,
        loggedOut: true,
        profileRemoved: true,
        accounts: rows.map((row) => accountDto(repos.accounts.getById(row.id))),
      }
    })
  }

  async function clearCooldown(rawPlatform = null) {
    const platform = rawPlatform === null || rawPlatform === undefined || rawPlatform === ''
      ? null : resolvePlatform(rawPlatform)
    const rows = repos.accounts.list()
    const targets = platform ? rows.filter((row) => row.platform === platform) : rows
    let cleared = 0
    for (const row of targets) {
      const meta = parseMeta(row.meta_json)
      if (meta.cooldownUntil || meta.cooldownLevel) {
        repos.accounts.update(row.id, { meta: { ...meta, cooldownUntil: null, cooldownLevel: 0 } })
        cleared++
      }
    }
    return { platform, cleared }
  }

  async function list({ role = null, platform = null, group = null } = {}) {
    const normalizedRole = normalizeRole(role)
    const normalizedPlatform = platform !== null && platform !== undefined && platform !== ''
      ? resolvePlatform(platform) : null
    const groupFilter = group === null || group === undefined ? null : (normalizeGroup(group) ?? '未分组')
    const rows = repos.accounts.list({ role: normalizedRole, platform: normalizedPlatform, group: groupFilter })
    return { items: rows.map(accountDto), total: rows.length }
  }

  function get(id) {
    const row = repos.accounts.getById(String(id ?? ''))
    if (!row) throw new TopicBarError('NOT_FOUND', `账号不存在：${id}`)
    return accountDto(row)
  }

  async function update(id, patch = {}) {
    const initial = repos.accounts.getById(String(id ?? ''))
    if (!initial) throw new TopicBarError('NOT_FOUND', `账号不存在：${id}`)
    // 与同步共用平台串行队列，避免旧的 meta 覆盖同步结果。
    return enqueue(initial.platform, async () => {
      const row = repos.accounts.getById(initial.id)
      if (!row) throw new TopicBarError('NOT_FOUND', `账号不存在：${id}`)
      const meta = parseMeta(row.meta_json)
      let groupName = row.group_name ?? null
      if (Object.hasOwn(patch, 'group') || Object.hasOwn(patch, 'groupName')) {
        groupName = normalizeGroup(patch.group ?? patch.groupName)
      }
      if (Object.hasOwn(patch, 'note')) meta.note = patch.note === null || patch.note === undefined ? null : String(patch.note).trim().slice(0, 1000)
      if (Object.hasOwn(patch, 'autoSync')) meta.autoSync = Boolean(patch.autoSync)
      const updated = repos.accounts.update(row.id, { groupName, meta })
      return accountDto(updated)
    })
  }

  async function remove(id) {
    const row = repos.accounts.getById(String(id ?? ''))
    if (!row) throw new TopicBarError('NOT_FOUND', `账号不存在：${id}`)
    // 删除也进入平台串行队列：同步结束时会重读账号，避免已删除账号被重新写回。
    return enqueue(row.platform, async () => {
      const current = repos.accounts.getById(String(id ?? ''))
      if (!current) throw new TopicBarError('NOT_FOUND', `账号不存在：${id}`)
      if (current.is_self && current.login_state === 'logged_in') {
        throw new TopicBarError('CONFLICT', '请先退出登录，再移除“我的账号”', { platform: current.platform, accountId: current.id })
      }
      if (current.is_self) {
        await closeLoginGuard(current.platform)
        try { await browser?.stop?.(current.platform) } catch { /* ignore */ }
      }
      repos.accounts.remove(current.id)
      return { id: current.id, removed: true }
    })
  }

  function works(id, { sort = 'latest', limit = 50, offset = 0 } = {}) {
    const row = repos.accounts.getById(String(id ?? ''))
    if (!row) throw new TopicBarError('NOT_FOUND', `账号不存在：${id}`)
    const requestedSort = sort === null || sort === undefined || sort === '' ? 'latest' : String(sort)
    const selected = SORT_ALIASES[requestedSort] ?? requestedSort
    if (!WORK_SORTS.has(selected)) {
      throw new TopicBarError('INVALID_INPUT', `不支持的排序：${requestedSort}`, { sort: requestedSort })
    }
    const safeLimit = clampInt(limit, 50, 1, 200)
    const safeOffset = clampInt(offset, 0, 0, 100000)
    const rows = repos.accounts.listWorks(row.id)
    const base = rows.map((item) => {
      const stats = parseJsonObject(item.stats_json)
      const interactions = interactionsOf(stats)
      return {
        id: item.id,
        platform: item.platform,
        nativeId: item.native_id,
        kind: item.kind,
          // 作品链接也可能携带平台分享令牌（如小红书 xsec_token）；公共 DTO 一律清理，
          // 原始值仍保留在数据库中供内部刷新/读取使用。
          url: stripShareTokens(item.url),
          canonicalUrl: stripShareTokens(item.canonical_url),
        title: item.title,
        summary: item.summary ?? null,
        bodyMd: item.body_md ?? null,
        authorId: item.author_id ?? null,
        authorName: item.author_name ?? null,
        publishedAt: item.published_at ?? null,
        fetchedAt: item.fetched_at ?? null,
        coverPath: item.cover_path ?? null,
        stats,
        interactions,
        relation: item.relation ?? 'work',
        firstSeenAt: item.first_seen_at ?? null,
        lastSeenAt: item.last_seen_at ?? null,
      }
    })
    const sampleSize = base.length
    const median = medianOf(base.map((item) => item.interactions))
    const items = base.map((item) => ({ ...item, viralLevel: classifyViral(item.interactions, sampleSize, median) }))
    if (selected === 'latest' || selected === 'published') {
      items.sort((a, b) => timeValue(b.publishedAt ?? b.fetchedAt) - timeValue(a.publishedAt ?? a.fetchedAt) || b.id.localeCompare(a.id))
    } else if (selected === 'hot' || selected === 'interactions') {
      items.sort((a, b) => b.interactions - a.interactions || timeValue(b.publishedAt) - timeValue(a.publishedAt))
    } else if (selected === 'likes' || selected === 'comments' || selected === 'shares') {
      items.sort((a, b) => (Number(b.stats[selected]) || 0) - (Number(a.stats[selected]) || 0) || b.interactions - a.interactions)
    } else if (selected === 'viral') {
      items.sort((a, b) => (VIRAL_RANK[b.viralLevel] ?? 0) - (VIRAL_RANK[a.viralLevel] ?? 0) || b.interactions - a.interactions)
    }
    return {
      account: accountDto(row),
      items: items.slice(safeOffset, safeOffset + safeLimit),
      total: items.length,
      sort: selected,
      limit: safeLimit,
      offset: safeOffset,
      median,
      sampleSize,
    }
  }

  function snapshots(id, { limit = 90 } = {}) {
    const row = repos.accounts.getById(String(id ?? ''))
    if (!row) throw new TopicBarError('NOT_FOUND', `账号不存在：${id}`)
    const safeLimit = clampInt(limit, 90, 1, 90)
    const items = repos.accounts.listSnapshots(row.id, { limit: safeLimit }).map(snapshotDto)
    return { accountId: row.id, items, total: items.length }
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
          refreshed.push({ id: row.id, ok: false, error: errorInfo(error) })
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

  return {
    list,
    add,
    get,
    update,
    remove,
    login,
    status,
    logout,
    clearCooldown,
    sync,
    refreshBenchmark,
    benchmark,
    works,
    snapshots,
    platforms: accountPlatforms,
    // 供 API/工具与测试使用的辅助映射
    dto: accountDto,
  }
}
