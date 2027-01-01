// 对标账号分析（v7 5.5）：按需同步作品 → 计算作品/话题/节奏/爆款洞察 → 缓存到 account_analyses。
// 缓存过期后重算；账号同步成功、更新或删除时由 account-service 失效缓存。
import { assertInput, TopicBarError } from '../../domain/errors.js'
import { analyzeWorks, computeBaseline, computeDualBaseline } from '../../domain/benchmark-analysis.js'

const ANALYSIS_TTL_MS = 7 * 24 * 60 * 60 * 1000
const MIN_SAMPLE = 3

function parseStats(raw) {
  if (!raw) return {}
  if (typeof raw === 'object') return raw
  try {
    const obj = JSON.parse(raw)
    return obj && typeof obj === 'object' ? obj : {}
  } catch { return {} }
}

function parseSummary(raw) {
  if (!raw) return null
  if (typeof raw === 'object') return raw
  try { return JSON.parse(raw) } catch { return null }
}

function workRowToWork(row, account) {
  const stats = parseStats(row.stats_json)
  return {
    id: row.id,
    itemId: row.id,
    workItemId: row.id,
    accountId: account.id,
    platform: row.platform ?? account.platform,
    title: row.title ?? '',
    url: row.url ?? row.canonical_url ?? null,
    publishedAt: row.published_at ?? null,
    fetchedAt: row.fetched_at ?? null,
    stats,
    interactions: undefined,
  }
}

export function createAccountAnalysis({
  repos, clock = null, accountsService = null, benchmarkSync = null,
  ttlMs = ANALYSIS_TTL_MS, nowMs = () => Date.now(),
} = {}) {
  assertInput(repos?.accounts && repos?.accountAnalyses, 'AccountAnalysis 需要 repos')
  const nowIso = () => (clock?.nowIso ? clock.nowIso() : new Date().toISOString())

  function readWorks(account) {
    const rows = repos.accounts.listWorks(account.id, { relation: 'work' }) ?? []
    return rows.map((row) => workRowToWork(row, account))
  }

  function cacheFresh(cached) {
    if (!cached) return false
    const at = Date.parse(cached.generated_at ?? cached.generatedAt ?? '')
    if (!Number.isFinite(at)) return false
    return nowMs() - at < ttlMs
  }

  function shapeResult(accountId, { cached, generatedAt, sampleSize, analysis }) {
    const result = {
      accountId,
      cached,
      generatedAt: generatedAt ?? null,
      sampleSize: sampleSize ?? analysis?.sampleSize ?? 0,
      insufficient: (sampleSize ?? analysis?.sampleSize ?? 0) < MIN_SAMPLE,
      analysis,
    }
    // 顶层同时展开分析字段，调用方既可读 result.analysis 也可直接读 result.topWorks 等。
    if (analysis && typeof analysis === 'object') Object.assign(result, analysis)
    return result
  }

  function fromCache(accountId, cached) {
    const summary = parseSummary(cached.summary_json) ?? {}
    return shapeResult(accountId, {
      cached: true,
      generatedAt: cached.generated_at ?? cached.generatedAt ?? null,
      sampleSize: cached.sample_size ?? cached.sampleSize ?? summary.sampleSize ?? 0,
      analysis: summary,
    })
  }

  async function analyze(accountId, { refresh = false } = {}) {
    const id = String(accountId ?? '')
    assertInput(id, '缺少账号 id')
    const account = repos.accounts.getById(id)
    if (!account) throw new TopicBarError('NOT_FOUND', `账号不存在：${id}`)

    const cached = repos.accountAnalyses.get(id)
    if (!refresh && cacheFresh(cached)) return fromCache(id, cached)

    // 缓存不存在或已过期：先尝试同步最新作品；同步失败但已有作品时仍用现有数据做分析。
    let syncError = null
    let synced = false
    const doSync = async () => {
      if (accountsService && typeof accountsService.sync === 'function') {
        await accountsService.sync({ id })
        return true
      }
      if (benchmarkSync && !account.is_self && typeof benchmarkSync.syncBenchmarkAccount === 'function') {
        await benchmarkSync.syncBenchmarkAccount(account)
        return true
      }
      if (benchmarkSync && !account.is_self && typeof benchmarkSync.refreshBenchmark === 'function') {
        await benchmarkSync.refreshBenchmark({ accountId: id })
        return true
      }
      return false
    }
    try {
      synced = await doSync()
    } catch (error) {
      const existing = repos.accounts.listWorks(id, { relation: 'work' }) ?? []
      if (!existing.length) throw error
      syncError = { code: error?.code ?? 'FAILED', message: String(error?.message ?? error).slice(0, 300) }
    }

    const latest = repos.accounts.getById(id)
    if (!latest) throw new TopicBarError('NOT_FOUND', `账号不存在：${id}`)
    const works = readWorks(latest)
    const analysis = analyzeWorks({ works, now: nowIso() })
    const generatedAt = nowIso()
    repos.accountAnalyses.save(id, { generatedAt, sampleSize: analysis.sampleSize, summary: analysis })
    const result = shapeResult(id, { cached: false, generatedAt, sampleSize: analysis.sampleSize, analysis })
    if (synced) result.synced = true
    if (syncError) result.syncError = syncError
    return result
  }

  function readOwnArticles() {
    // 素材库「我的历史文章」（origin='own_article'）并入方向基线（取消 limit: 500 硬截断）。
    const repo = repos.materials
    if (!repo) return []
    let rows = []
    try {
      if (typeof repo.listAllLight === 'function') {
        rows = repo.listAllLight({ origin: 'own_article' }) ?? []
      } else if (typeof repo.list === 'function') {
        rows = repo.list({ origin: 'own_article', limit: 5000 }) ?? []
      }
    } catch { return [] }
    return rows.map((row, idx) => ({
      id: String(row.id ?? `material-${idx}`),
      itemId: String(row.id ?? `material-${idx}`),
      title: row.title ?? '',
      url: row.source_url ?? null,
      platform: row.platform ?? null,
      publishedAt: row.published_at ?? null,
      origin: 'own_article',
    }))
  }

  function baseline({ now = null } = {}) {
    // 只读「我的账号」（is_self=1）的作品（relation='work'），不读对标账号。
    const accounts = repos.accounts.list({ role: 'my' }) ?? []
    const myWorks = []
    const perAccount = []
    for (const account of accounts) {
      const rows = readWorks(account)
      for (const w of rows) myWorks.push({ ...w, accountId: account.id })
      perAccount.push({ accountId: account.id, platform: account.platform, name: account.display_name ?? account.handle ?? account.id, works: rows.length })
    }
    const ownArticles = readOwnArticles()
    const currentNow = now ?? nowIso()
    // 保留旧顶层混合样本统计口径（兼容既有测试）；互动统计修正为仅来自 performanceProfile。
    const legacyMixed = computeBaseline({ works: [...myWorks, ...ownArticles], now: currentNow })
    const dual = computeDualBaseline({ works: myWorks, ownMaterials: ownArticles, now: currentNow })
    const perfInteractions = dual.performanceProfile.interactions
    return {
      ...legacyMixed,
      interactions: perfInteractions ?? { median: 0, mean: 0, max: 0, total: 0 },
      avgInteractions: perfInteractions?.mean ?? 0,
      clusters: legacyMixed?.clusters ?? legacyMixed?.topicClusters ?? [],
      topicProfile: dual.topicProfile,
      performanceProfile: dual.performanceProfile,
      accounts: perAccount,
      ownArticles: ownArticles.length,
    }
  }

  return { analyze, baseline, invalidate: (accountId) => repos.accountAnalyses.remove(accountId) }
}

export default { createAccountAnalysis }
