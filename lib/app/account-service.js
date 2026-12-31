// M5.4 账号与对标服务门面：依赖全部由组合根注入（零 adapters/accounts/infra import）。
// 说明：不读取 Cookie/Storage；登录态只通过账号适配器的 status() 判断。
import { assertInput, TopicBarError } from '../domain/errors.js'
import { classifyViral } from '../domain/scoring.js'
import { cooldownMinutes } from '../domain/cooldown.js'
import {
  DEFAULT_SYNC_LIMIT, SORT_ALIASES, VIRAL_RANK, WORK_SORTS,
  clampInt, createAccountDto, errorInfo, interactionsOf, isRateLimited,
  medianOf, normalizeGroup, normalizeRole, parseJsonObject, parseMeta,
  snapshotDto, stripShareTokens, timeValue,
} from './accounts/dto.js'
import { createSelfSync } from './accounts/self-sync.js'
import { createBenchmarkSync } from './accounts/benchmark-sync.js'
import { createSessionManager } from './accounts/session-manager.js'
import { createDiscover } from './accounts/discover.js'
import { createAccountAnalysis } from './accounts/analysis.js'

const DEFAULT_ACCOUNT_PLATFORMS = Object.freeze(['bilibili', 'zhihu', 'weibo', 'xiaohongshu', 'douyin', 'wechat', 'x', 'kuaishou'])
const DEFAULT_BENCHMARK_PLATFORMS = Object.freeze(DEFAULT_ACCOUNT_PLATFORMS.filter((p) => p !== 'kuaishou'))

export function createAccountService({
  repos, browser = null, http = null, logger = null, lookup = null,
  guardFactory = null, guardUrl = null, enqueue = null,
  clock = null, nowMs = () => Date.now(),
  accountRegistry = null, adapters = null,
  accountPlatforms = null, benchmarkPlatforms = null,
  fetchPublic = null, parsePublic = null,
  searchService = null, searchPlatforms = null, settings = null, domainService = null,
} = {}) {
  assertInput(repos?.accounts && repos?.items && repos?.metrics, 'AccountService 需要 repos')
  // 安全与串行契约 fail-closed：禁止用 no-op 降级守卫或队列。
  assertInput(typeof guardFactory === 'function', 'AccountService 需要 guardFactory')
  assertInput(typeof guardUrl === 'function', 'AccountService 需要 guardUrl')
  assertInput(typeof enqueue === 'function', 'AccountService 需要 enqueue')

  const platforms = accountPlatforms ?? accountRegistry?.platforms ?? DEFAULT_ACCOUNT_PLATFORMS
  const benchPlatforms = benchmarkPlatforms ?? accountRegistry?.benchmarkPlatforms ?? DEFAULT_BENCHMARK_PLATFORMS
  const getAdapter = (platform) => {
    if (adapters) return adapters[platform] ?? null
    return accountRegistry?.get ? (accountRegistry.get(platform) ?? null) : null
  }
  const nowIso = () => (clock?.nowIso ? clock.nowIso() : new Date(nowMs()).toISOString())
  const accountDto = createAccountDto(getAdapter)

  function resolvePlatform(value, { benchmark = false } = {}) {
    const platform = String(value ?? '').trim()
    assertInput(platforms.includes(platform), `不支持的账号平台：${platform || '空'}`)
    if (benchmark) assertInput(benchPlatforms.includes(platform), `${platform} 不支持对标账号（无公开入口）`)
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
    meta.lastError = { ...errorInfo(error, at), at }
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

  // 同步成功后清理该账号的分析缓存，保证下一次 analyze 重新计算。
  function invalidateAnalysis(accountId) {
    if (!accountId) return
    try { repos.accountAnalyses?.remove?.(accountId) } catch { /* 缓存清理失败不影响同步结果 */ }
  }

  const selfSync = createSelfSync({
    repos, browser, lookup, guardFactory, enqueue,
    resolvePlatform, getAdapter, assertNotCooling, markAccountError,
    ensureBrowserAvailable, accountDto, nowIso,
  })

  const benchmarkSync = createBenchmarkSync({
    repos, browser, http, lookup, guardFactory, enqueue,
    fetchPublic, parsePublic, resolvePlatform, assertNotCooling, markAccountError,
    ensureBrowserAvailable, browserAvailable, accountDto, nowIso,
  })

  const sessions = createSessionManager({
    repos, browser, lookup, guardFactory, guardUrl, enqueue,
    accountPlatforms: platforms, resolvePlatform, getAdapter, myAccount,
    ensureBrowserAvailable, requireBrowser, markAccountError,
    syncSelfWithPage: selfSync.syncSelfWithPage, accountDto, nowIso,
  })

  async function sync({ id = null, accountId: accountIdAlias = null, platform = null, limit = DEFAULT_SYNC_LIMIT } = {}) {
    const targetId = id ?? accountIdAlias
    if (targetId !== null && targetId !== undefined && targetId !== '') {
      const row = repos.accounts.getById(String(targetId))
      if (!row) throw new TopicBarError('NOT_FOUND', `账号不存在：${targetId}`)
      const result = row.is_self
        ? await selfSync.syncSelfAccount(row, { limit })
        : await benchmarkSync.syncBenchmarkAccount(row, { limit })
      invalidateAnalysis(row.id)
      return result
    }
    if (platform !== null && platform !== undefined && platform !== '') {
      const p = resolvePlatform(platform)
      const row = myAccount(p)
      if (!row) throw new TopicBarError('NOT_LOGGED_IN', `${p} 尚未登录`, { platform: p, loginUrl: getAdapter(p)?.meta?.loginUrl ?? null })
      const result = await selfSync.syncSelfAccount(row, { limit })
      invalidateAnalysis(row.id)
      return result
    }
    throw new TopicBarError('INVALID_INPUT', '同步需要 id 或 platform')
  }

  async function list({ role = null, platform = null, group = null } = {}) {
    const normalizedRole = normalizeRole(role)
    const normalizedPlatform = platform !== null && platform !== undefined && platform !== ''
      ? resolvePlatform(platform) : null
    const groupFilter = group === null || group === undefined ? null : (normalizeGroup(group) ?? '未分组')
    const rows = repos.accounts.list({ role: normalizedRole, platform: normalizedPlatform, group: groupFilter })
    const items = rows.map((row) => {
      const dto = accountDto(row)
      let analysisRow = null
      try { analysisRow = repos.accountAnalyses?.get?.(row.id) ?? null } catch { analysisRow = null }
      return {
        ...dto,
        hasAnalysis: Boolean(analysisRow),
        analysisGeneratedAt: analysisRow?.generated_at ?? null,
      }
    })
    return { items, total: rows.length }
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
      // 账号被任意选题证据引用时禁止移除，避免证据悬空（work 证据是复合外键）。
      const evidenceRefs = repos.topics?.listEvidenceByAccount?.(current.id) ?? []
      if (evidenceRefs.length) {
        const topicIds = [...new Set(evidenceRefs.map((e) => e.topic_id ?? e.topicId).filter(Boolean))]
        throw new TopicBarError('CONFLICT', '该账号的作品已被选题证据引用，不能移除', {
          accountId: current.id, topicIds, count: evidenceRefs.length,
        })
      }
      if (current.is_self && current.login_state === 'logged_in') {
        throw new TopicBarError('CONFLICT', '请先退出登录，再移除“我的账号”', { platform: current.platform, accountId: current.id })
      }
      if (current.is_self) {
        await sessions.closeLoginGuard(current.platform)
        try { await browser?.stop?.(current.platform) } catch { /* ignore */ }
      }
      repos.accounts.remove(current.id)
      invalidateAnalysis(current.id)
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

  // 账号发现与分析：委托子模块；discover 添加账号复用 benchmarkSync.add。
  const discoverService = createDiscover({
    repos, clock, searchService, searchPlatforms, settings, domainService,
    accountsService: { add: benchmarkSync.add },
    parseTarget: parsePublic,
  })
  const analysisService = createAccountAnalysis({ repos, clock, accountsService: { sync } })

  async function discover(params = {}) {
    return discoverService.discover(params)
  }

  async function analyze(accountId, opts = {}) {
    return analysisService.analyze(accountId, opts)
  }

  function baseline(opts = {}) {
    return analysisService.baseline(opts)
  }

  return {
    list,
    add: benchmarkSync.add,
    get,
    update,
    remove,
    login: sessions.login,
    status: sessions.status,
    logout: sessions.logout,
    clearCooldown: sessions.clearCooldown,
    sync,
    refreshBenchmark: benchmarkSync.refreshBenchmark,
    benchmark: benchmarkSync.benchmark,
    works,
    snapshots,
    platforms,
    dto: accountDto,
    discover,
    analyze,
    baseline,
  }
}
