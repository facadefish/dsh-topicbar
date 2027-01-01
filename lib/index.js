// 选题吧 TopicBar — 组合根（host 入口被 index.js 再导出）。
import fs from 'node:fs'
import { normalizeConfig, ensureDataDirs } from './config.js'
import { openDatabase, createDatabaseHolder } from './infra/sqlite/db.js'
import { migrate } from './infra/sqlite/migrate.js'
import { createSqliteDiagnostics } from './infra/sqlite/diagnostics.js'
import { createRepositories } from './infra/sqlite/repositories/index.js'
import { createHttpClient } from './infra/http/client.js'
import { createRateLimiter, RATE_LIMIT_MULTIPLIERS } from './infra/http/rate-limiter.js'
import { createCooldownStore } from './infra/http/cooldown.js'
import { createLogger } from './infra/logger.js'
import { createRegistry } from './adapters/registry.js'
import { createAdapterRunner } from './adapters/runner.js'
import { createScheduler } from './adapters/scheduler.js'
import { hotAdapters } from './adapters/sources/index.js'
import { searchAdapters } from './adapters/sources/search/index.js'
import { readAdapters } from './adapters/sources/read/index.js'
import { loginSearchAdapters } from './adapters/sources/login/search.js'
import { loginReadAdapters } from './adapters/sources/login/read.js'
import { enqueue, guardNavigationUrl, installRequestGuard } from './adapters/sources/login/shared.js'
import {
  accountAdapters, accountPlatforms, benchmarkPlatforms,
  fetchPublicBenchmark, getAccountAdapter, parsePublicTarget,
} from './accounts/index.js'
import { createSettingsService } from './app/settings-service.js'
import { createDiagnosticsService } from './app/diagnostics-service.js'
import { createHotService } from './app/hot-service.js'
import { createLibraryService } from './app/library-service.js'
import { createSearchService } from './app/search-service.js'
import { createReadService } from './app/read-service.js'
import { createExportService } from './app/export-service.js'
import { createTopicService } from './app/topic-service.js'
import { createAccountService } from './app/account-service.js'
import { createSignalService } from './app/signal-service.js'
import { createSubscriptionService } from './app/subscription-service.js'
import { createProfileService } from './app/profile-service.js'
import { createDomainService } from './app/domain-service.js'
import { createCapabilityService } from './app/capability-service.js'
import { createCandidateService } from './app/candidate-service.js'
import { createIdeationService } from './app/ideation-service.js'
import { registerSkillDefinitions } from './skills/register.js'
import { createFileStore } from './infra/files/store.js'
import { extractText } from './infra/files/text-extract.js'
import { createZip } from './infra/files/zip.js'
import { createDataManager } from './infra/backup/data-manager.js'
import { createBackupScheduler } from './infra/backup/backup-scheduler.js'
import { createRetentionScheduler } from './infra/maintenance/retention-scheduler.js'
import { createIntervalScheduler } from './infra/scheduler/interval-scheduler.js'
import { createDataService } from './app/data-service.js'
import { createApiRouter } from './api/router.js'
import { createToolDefinitions } from './tools/index.js'
import { createBrowserRuntime } from './browser/runtime.js'
import { PUBLIC_BENCHMARK_META } from './accounts/public-benchmark.js'

export const name = 'dsh-topicbar'
export const inject = ['tools']

/**
 * 组装并启动一个 runtime（不依赖 DSH context；单测/冒烟可直接调用）。
 */
export function createRuntime(rawConfig = {}, options = {}) {
  const config = normalizeConfig(rawConfig, options)
  const paths = ensureDataDirs(config.dataDir)
  const logger = createLogger({ logsDir: paths.logsDir, ...(options.loggerOptions || {}) })
  const browser = createBrowserRuntime({ config, ...(options.browserOptions || {}) })
  const db = openDatabase(paths.dbPath)
  const migration = migrate(db, { dbPath: paths.dbPath, backupsDir: paths.backupsDir })
  const holder = createDatabaseHolder(db)
  const liveDb = holder.db
  const repos = createRepositories(liveDb)
  const diagnostics = createSqliteDiagnostics({ db: liveDb, dbPath: paths.dbPath })
  const registry = createRegistry(hotAdapters)
  const searchRegistry = createRegistry([...searchAdapters, ...loginSearchAdapters])
  // 登录态读取必须先于通用 web.read（其 canHandle 恒为 true，必须保持最后兜底）。
  const readRegistry = createRegistry([...loginReadAdapters, ...readAdapters])
  const accountRegistry = {
    get: (platform) => getAccountAdapter(platform),
    list: () => accountAdapters,
    all: () => accountAdapters,
    platforms: accountPlatforms,
    benchmarkPlatforms,
  }
  const settings = createSettingsService({
    config, repo: repos.settings, diagnostics,
    sourceIds: () => [...registry.all(), ...searchRegistry.all(), ...readRegistry.all()].map((a) => a.meta.id),
  })
  for (const adapter of [...registry.all(), ...searchRegistry.all(), ...readRegistry.all()]) {
    const meta = adapter.meta
    repos.sources.upsert({
      id: meta.id, platform: meta.platform, kind: meta.kind, category: meta.category ?? null,
      name: meta.name, auth: meta.auth ?? 'none', rate_profile: meta.rateProfile ?? meta.id,
    })
  }
  // PRD: 热榜单源超时 10s、详情含重试不超过 20s；生产默认必须与基准口径一致。
  const httpTimeoutMs = options.httpTimeoutMs ?? 10000
  const httpRetries = options.httpRetries ?? 1
  const httpRetryDelayMs = options.httpRetryDelayMs ?? 300
  const adapterBudgetMs = httpTimeoutMs * (httpRetries + 1) + httpRetryDelayMs * httpRetries + 1000
  const detailTimeoutMs = options.readTimeoutMs ?? 20000
  const http = createHttpClient({ timeoutMs: httpTimeoutMs, retries: httpRetries, retryDelayMs: httpRetryDelayMs })
  const rateLimiter = createRateLimiter({
    ...(options.rateLimiter || {}),
    profileMultiplier: (profile) => RATE_LIMIT_MULTIPLIERS[settings.get().rateLimitProfile] ?? 1,
  })
  const cooldown = createCooldownStore({ repo: repos.settings })
  let signalsRef = null
  let domainsRef = null
  // 热榜/搜索/阅读入库统一走领域匹配（旧订阅已由领域取代，不再双触发）。
  const onItemsIngested = (rows) => { if (domainsRef) domainsRef.matchItems(rows, 'hot') }
  const onSearchItemsIngested = (rows) => { if (domainsRef) domainsRef.matchItems(rows, 'search') }
  const onReadItemsIngested = (rows) => { if (domainsRef) domainsRef.matchItems(rows, 'read') }
  const onCreatorSignal = (sig) => { if (signalsRef) signalsRef.recordSignal(sig) }
  const runner = createAdapterRunner({
    registry, repos, http, rateLimiter, cooldown, config,
    maxConcurrency: config.maxConcurrency,
    logger,
    isDisabled: (sourceId) => (settings.get().disabledSources ?? []).includes(sourceId),
    // runner 的预算必须覆盖 HTTP 客户端的完整重试链，不能首试尚未超时就被 runner 抢先判超时。
    timeoutMs: options.adapterTimeoutMs ?? adapterBudgetMs,
    onItemsIngested,
  })
  const intervalMin = Number(config.refreshIntervalMin ?? 30)
  const scheduler = createScheduler({
    runner,
    intervalMs: Number.isFinite(intervalMin) && intervalMin > 0 ? intervalMin * 60 * 1000 : 0,
    initialDelayMs: options.schedulerInitialDelayMs ?? 5000,
  })
  const hot = createHotService({ repos, runner, registry, scheduler, cooldown, settings })
  const fileStore = createFileStore({ root: paths.filesDir })
  const library = createLibraryService({ repos, fileStore, textExtractor: extractText, onCreatorSignal })
  const search = createSearchService({ searchRegistry, repos, http, rateLimiter, cooldown, config, browser, accountRegistry, settings, onItemsIngested: onSearchItemsIngested, timeoutMs: options.searchTimeoutMs ?? adapterBudgetMs })
  const read = createReadService({ readRegistry, repos, http, rateLimiter, cooldown, config, browser, accountRegistry, settings, onItemsIngested: onReadItemsIngested, onCreatorSignal, timeoutMs: detailTimeoutMs })
  const exportService = createExportService({ repos, fileStore, createZip })
  const tx = (fn) => repos.transaction(fn)
  const profile = createProfileService({ repos, tx })
  const searchPlatforms = () => searchRegistry.all().map((a) => ({ platform: a.meta.platform, sourceId: a.meta.id }))
  const domains = createDomainService({
    repos, tx, settings, profile, library, onCreatorSignal,
    searchService: search, searchPlatforms,
  })
  domainsRef = domains
  const signals = createSignalService({ repos, registry, settings, cooldown, domainService: domains })
  signalsRef = signals
  const subscriptions = createSubscriptionService({ repos, domainService: domains, library, onCreatorSignal, settings, tx })
  const capabilities = createCapabilityService({
    settings, repos, cooldown,
    registries: { hot: registry, search: searchRegistry, read: readRegistry },
    accountRegistry, accountPlatforms, benchmarkPlatforms,
    benchmarkMeta: PUBLIC_BENCHMARK_META,
  })
  const candidateService = createCandidateService({ repos, settings, profile, signals })
  const ideationService = createIdeationService({ repos, candidateService, settings, hotRegistry: registry })
  const topics = createTopicService({ repos, onCreatorSignal, settings, capabilities, candidateService, ideationService })
  const accounts = createAccountService({
    repos,
    browser,
    http,
    logger,
    accountRegistry,
    accountPlatforms,
    benchmarkPlatforms,
    fetchPublic: fetchPublicBenchmark,
    parsePublic: parsePublicTarget,
    guardFactory: installRequestGuard,
    guardUrl: guardNavigationUrl,
    enqueue,
    searchService: search,
    searchPlatforms,
    settings,
    domainService: domains,
  })
  const backupRetention = options.backupRetention ?? 7
  const dataManager = createDataManager({
    holder,
    paths,
    retention: backupRetention,
    browserProfileDir: config.browserProfileDir,
    ...(options.dataManagerOptions || {}),
  })
  const data = createDataService({
    transfer: dataManager, repos, exportService, retention: backupRetention,
    logger, retentionDays: config.retentionDays,
    onDataChanged: () => search.clearCache(),
  })
  const countFiles = (dir) => {
    try { return fs.readdirSync(dir, { withFileTypes: true, recursive: true }).filter((e) => e.isFile()).length } catch { return 0 }
  }
  const healthDiagnostics = createDiagnosticsService({
    settings, repos, paths, log: logger, cooldown, fileCount: () => countFiles(paths.filesDir),
  })
  const backupScheduler = createBackupScheduler({
    createDailyBackup: () => data.autoBackup(),
    intervalMs: options.backupIntervalMs ?? 24 * 60 * 60 * 1000,
    initialDelayMs: options.backupInitialDelayMs ?? 60 * 1000,
  })
  const retentionScheduler = createRetentionScheduler({
    runCleanup: () => data.cleanupRetention({ retentionDays: config.retentionDays }),
    intervalMs: options.retentionIntervalMs ?? 24 * 60 * 60 * 1000,
    initialDelayMs: options.retentionInitialDelayMs ?? 60 * 1000,
  })
  const autoSyncScheduler = createIntervalScheduler({
    task: async () => {
      if (settings.get().autoSync !== true) return { skipped: true, synced: 0, at: new Date().toISOString() }
      const result = await accounts.list({ role: 'my' })
      const now = Date.now()
      const targets = (result.items ?? []).filter((a) => a.autoSync !== false
        && a.loginState === 'logged_in'
        && !(a.cooldownUntil && Date.parse(a.cooldownUntil) > now))
      let synced = 0
      for (const account of targets) {
        try {
          await accounts.sync({ id: account.id })
          synced += 1
        } catch (error) {
          try { logger.warn('account.autosync', { accountId: account.id, code: error?.code ?? 'ERROR', message: error?.message ?? String(error) }) } catch { /* ignore */ }
        }
      }
      return { skipped: false, synced, total: targets.length, at: new Date().toISOString() }
    },
    intervalMs: options.autoSyncIntervalMs ?? 30 * 60 * 1000,
    initialDelayMs: options.autoSyncInitialDelayMs ?? 5 * 60 * 1000,
  })
  // 领域自动搜索调度器（设计 5.6）：每 30 分钟检查一次到期领域；失败只记 warn，不影响其它调度。
  const domainSearchScheduler = createIntervalScheduler({
    task: async () => {
      try {
        return await domains.runAutoSearch()
      } catch (error) {
        try { logger.warn('domain.autosearch', { code: error?.code ?? 'ERROR', message: error?.message ?? String(error) }) } catch { /* ignore */ }
        return { searched: [], used: 0, budget: 0, stopped: 'error' }
      }
    },
    intervalMs: options.domainSearchIntervalMs ?? 30 * 60 * 1000,
    initialDelayMs: options.domainSearchInitialDelayMs ?? 5 * 60 * 1000,
  })
  const services = {
    settings, hot, library, search, read, export: exportService, topics, accounts, signals, subscriptions,
    domains, profile, capabilities, data, diagnostics: healthDiagnostics, cooldown,
  }
  const router = createApiRouter({ services })
  const tools = createToolDefinitions({ services })
  let disposed = false
  async function stop() {
    const pending = []
    try {
      const stopped = scheduler.stop()
      if (stopped && typeof stopped.then === 'function') pending.push(stopped)
    } catch { /* 调度停止失败不阻止备份调度停止 */ }
    try { await backupScheduler.stop() } catch { /* ignore */ }
    try { await retentionScheduler.stop() } catch { /* ignore */ }
    try { await autoSyncScheduler.stop() } catch { /* ignore */ }
    try { await domainSearchScheduler.stop() } catch { /* ignore */ }
    if (pending.length) await Promise.allSettled(pending)
  }
  return {
    config, paths, db: liveDb, migration, repos, services, router, tools, registry, searchRegistry, readRegistry, accountRegistry, http, runner, scheduler, backupScheduler, retentionScheduler, autoSyncScheduler, domainSearchScheduler, logger, browser, holder,
    timeouts: { httpTimeoutMs, httpRetries, httpRetryDelayMs, hotTimeoutMs: adapterBudgetMs, detailTimeoutMs },
    handle(req, res, peer) { return router.handle(req, res, peer) },
    start() { scheduler.start(); backupScheduler.start(); retentionScheduler.start(); autoSyncScheduler.start(); domainSearchScheduler.start() },
    stop,
    async dispose() {
      if (disposed) return Promise.resolve()
      disposed = true
      // 插件热卸载必须先停调度与浏览器（含子进程清理），最后再关库；
      // finally 保证即使 stop 抛错也不会遗留 SQLite 句柄。
      try {
        try { await stop() } catch { /* ignore */ }
        try { await browser.stopAll() } catch {}
      } finally {
        holder.close()
      }
    },
  }
}

/**
 * DSH 插件入口：注册 9 个工具 + 3 个选题运行时技能 + /topicbar/api prefix 路由。
 * webServer 是可选服务：ctx.inject(['webServer']) 在 headless profile 下可以不注入。
 */
export function apply(ctx, config = {}) {
  const runtime = createRuntime(config)
  let toolsReady = false
  let started = false
  // 调度器不依赖 webServer：headless profile 没有路由也必须启动定时热榜。
  const maybeStart = () => { if (!started && toolsReady) { started = true; runtime.start() } }
  ctx.effect(() => {
    const disposers = runtime.tools.map((def) => ctx.tools.register(def))
    toolsReady = true
    maybeStart()
    return () => {
      for (const d of disposers) { try { typeof d === 'function' ? d() : d?.dispose?.() } catch { /* ignore */ } }
      return runtime.dispose()
    }
  }, 'dsh-topicbar: runtime')
  // 选题方法技能：内部 ctx.inject(['skills'], ...) 绑定插件 fiber，卸载随 fiber 清理。
  ctx.effect(() => {
    try { registerSkillDefinitions(ctx) } catch { /* skills 服务不可用不影响工具注册 */ }
    return () => {}
  }, 'dsh-topicbar: skills')
  ctx.inject(['webServer'], (sctx) => {
    sctx.effect(() => {
      const dispose = sctx.get('webServer').register({
        kind: 'prefix', path: '/topicbar/api', auth: 'required',
        handler: (req, res, peer) => runtime.handle(req, res, peer),
      })
      return dispose
    }, 'dsh-topicbar: api routes')
  })
  return runtime
}
