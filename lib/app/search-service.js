// SearchService：并行调用多个公开搜索源，汇总逐平台状态并做内存缓存/排序分页（M3）。
import { assertInput, TopicBarError } from '../domain/errors.js'
import { normalizePlatform } from '../domain/value-objects.js'
import { normalizeRawItem } from '../adapters/normalizer.js'
import { pickPrimary } from '../domain/dedupe.js'

const SORTS = new Set(['relevance', 'latest', 'hot'])
const CACHE_TTL_MS = 10 * 60 * 1000

function codeOf(e) { return typeof e?.code === 'string' ? e.code : 'SOURCE_DOWN' }
function messageOf(e) { return String(e?.message ?? e).slice(0, 300) }

function parsePlatforms(value) {
  if (value === null || value === undefined || value === '') return null
  const raw = Array.isArray(value) ? value : String(value).split(',')
  const out = new Set()
  for (const v of raw) {
    if (!String(v).trim()) continue
    const p = normalizePlatform(String(v).trim())
    assertInput(p, `unknown platform: ${v}`)
    out.add(p)
  }
  return out
}

function clampInt(value, fallback, min, max) {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, Math.floor(n)))
}

function relevance(row, query) {
  const q = String(query).toLowerCase()
  const title = String(row.title ?? '').toLowerCase()
  let score = 0
  if (title === q) score += 100
  if (title.includes(q)) score += 30
  const summary = String(row.summary ?? '').toLowerCase()
  if (summary.includes(q)) score += 5
  return score
}

function statsNumber(row) {
  try {
    const s = JSON.parse(row.stats_json ?? '{}')
    return Number(s.views ?? s.likes ?? s.hot ?? s.comments ?? 0) || 0
  } catch { return 0 }
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await fn(items[i], i)
    }
  })
  await Promise.all(workers)
  return out
}

export function createSearchService({
  searchRegistry = null, repos = null, http = null, rateLimiter = null, cooldown = null,
  config = {}, clock = null, logger = null, browser = null, accountRegistry = null,
  settings = null,
  lookup = null, maxConcurrency = 4, timeoutMs = 45_000,
  cacheTtlMs = CACHE_TTL_MS, nowMs = () => Date.now(),
} = {}) {
  const cache = new Map()
  const nowIso = () => (clock?.nowIso ? clock.nowIso() : new Date(nowMs()).toISOString())

  function withTimeout(promise, ms, signal) {
    if (signal?.aborted) return Promise.reject(Object.assign(new Error('search aborted'), { code: 'ABORTED' }))
    let timer; let onAbort
    const timeout = new Promise((_, rej) => {
      timer = setTimeout(() => rej(Object.assign(new Error('search timeout'), { code: 'TIMEOUT' })), ms)
      if (signal) { onAbort = () => rej(Object.assign(new Error('search aborted'), { code: 'ABORTED' })); signal.addEventListener('abort', onAbort, { once: true }) }
    })
    return Promise.race([promise, timeout]).finally(() => { clearTimeout(timer); if (signal && onAbort) signal.removeEventListener('abort', onAbort) })
  }

  function cacheGet(key) {
    const v = cache.get(key)
    if (!v) return null
    if (nowMs() - v.at > cacheTtlMs) { cache.delete(key); return null }
    return v
  }

  async function runAdapter(adapter, query, opts) {
    const meta = adapter.meta
    const loginFields = { auth: meta.auth ?? 'none', loginRequired: meta.auth === 'login', loginUrl: meta.loginUrl ?? null }
    const loginSource = meta.auth === 'login'
    const cacheKey = `${meta.id}\u0000${query}\u0000${opts.sort ?? 'relevance'}\u0000${opts.fetchLimit}`
    // 登录态结果不能走匿名缓存：用户退出登录后必须重新校验登录态，不能被旧缓存冒充可用。
    const cached = loginSource ? null : cacheGet(cacheKey)
    if (cached) return { ok: true, sourceId: meta.id, platform: meta.platform, name: meta.name, ...loginFields, status: 'cached', cached: true, count: cached.rows.length, rows: cached.rows }
    if (cooldown?.isCooling?.(meta.platform)) {
      return { ok: false, sourceId: meta.id, platform: meta.platform, name: meta.name, ...loginFields, status: 'skipped', cached: false, count: 0, error: { code: 'RATE_LIMITED', message: 'platform cooling down', loginUrl: meta.loginUrl ?? null } }
    }
    const started = nowMs()
    let runId = null
    try {
      if (rateLimiter) await rateLimiter.acquire(`search:${meta.platform}`, meta.rateProfile ?? 'search', { signal: opts.signal })
      if (repos) runId = repos.fetchRuns.start({ sourceId: meta.id, startedAt: nowIso() })
      const rows = await withTimeout(Promise.resolve().then(() => adapter.search(query, { limit: opts.fetchLimit, sort: opts.sort, signal: opts.signal }, { http, logger, clock, config, signal: opts.signal, browser, accountRegistry, lookup })), timeoutMs, opts.signal)
      if (!Array.isArray(rows)) throw Object.assign(new Error('search adapter returned non-array'), { code: 'PARSE_ERROR' })
      const out = []
      let invalid = 0
      for (const raw of rows) {
        try { const { raw_json: _raw, ...row } = normalizeRawItem(raw, meta.platform, nowIso()); out.push(row) } catch { invalid++ }
      }
      if (out.length === 0) throw Object.assign(new Error(`search returned no valid items (${invalid} invalid / ${rows.length} raw)`), { code: 'PARSE_ERROR' })
      if (repos) {
        repos.transaction(() => out.forEach((row, i) => {
          repos.items.upsert(row)
          repos.items.linkSource({ itemId: row.id, sourceId: meta.id, fetchRunId: runId, rank: i + 1, now: nowIso() })
        }))
        repos.fetchRuns.finish(runId, { status: invalid > 0 ? 'partial' : 'ok', itemsCount: out.length, durationMs: nowMs() - started, errorCode: invalid > 0 ? 'PARSE_ERROR' : null, errorMessage: invalid > 0 ? `${invalid} invalid item(s) skipped` : null, finishedAt: nowIso() })
        repos.sources.markSuccess(meta.id, nowIso())
      }
      // 数据已经成功落库：冷却存储清理失败不得把成功结果改判为失败。
      try { if (cooldown?.clear) cooldown.clear(meta.platform) } catch { /* ignore */ }
      if (!loginSource) cache.set(cacheKey, { at: nowMs(), rows: out })
      return { ok: true, sourceId: meta.id, platform: meta.platform, name: meta.name, ...loginFields, status: 'ok', cached: false, count: out.length, rows: out }
    } catch (e) {
      const code = codeOf(e)
      if (repos && runId !== null) {
        repos.fetchRuns.finish(runId, { status: 'error', itemsCount: 0, errorCode: code, errorMessage: messageOf(e), durationMs: nowMs() - started, finishedAt: nowIso() })
        if (code !== 'ABORTED') repos.sources.markFailure(meta.id, nowIso())
      }
      if (code === 'RATE_LIMITED' && cooldown?.recordRateLimited) cooldown.recordRateLimited(meta.platform)
      return { ok: false, sourceId: meta.id, platform: meta.platform, name: meta.name, ...loginFields, status: 'error', cached: false, count: 0, error: { code, message: messageOf(e), loginUrl: e?.details?.loginUrl ?? meta.loginUrl ?? null } }
    }
  }

  async function search(input = {}) {
    const query = String(input.query ?? input.q ?? '').trim()
    assertInput(query.length > 0, 'query is required')
    assertInput(query.length <= 200, 'query is too long (max 200)')
    const sort = input.sort ?? 'relevance'
    assertInput(SORTS.has(sort), `invalid sort: ${sort}`)
    const limit = clampInt(input.limit ?? input.pageSize, 10, 1, 50)
    const page = clampInt(input.page, 1, 1, 10_000)
    // 翻页时按页扩大单源取数上限（源端最多 50 条），否则第 2 页以后只能切到当前批次。
    const fetchLimit = Math.min(50, limit * page)
    const platforms = parsePlatforms(input.platforms ?? input.platform ?? null)
    const disabled = new Set(settings?.get?.().disabledSources ?? [])
    const all = searchRegistry ? searchRegistry.list({ kind: 'search' }).filter((a) => !disabled.has(a.meta.id)) : []
    const targets = platforms ? all.filter((a) => platforms.has(a.meta.platform)) : all
    assertInput(!platforms || targets.length > 0, 'no search adapter for the requested platform')
    const started = nowMs()
    const results = await mapLimit(targets, maxConcurrency, (adapter) => runAdapter(adapter, query, { fetchLimit, sort, signal: input.signal }))
    const statuses = results.map(({ rows: _rows, ...s }) => s)
    const seen = new Set()
    const flat = []
    for (const r of results) {
      if (!r.rows) continue
      r.rows.forEach((row, idx) => {
        if (seen.has(row.id)) return
        seen.add(row.id)
        flat.push({ ...row, sourceId: r.sourceId, sourceName: r.name, rank: idx + 1, _relevance: relevance(row, query) })
      })
    }
    const groups = new Map()
    for (const row of flat) {
      const key = row.dedupe_group || row.content_hash || row.id
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(row)
    }
    const merged = []
    for (const group of groups.values()) {
      const primary = pickPrimary(group)
      const bestRelevance = Math.max(...group.map((x) => x._relevance ?? 0))
      const bestRank = Math.min(...group.map((x) => x.rank ?? 99))
      merged.push({ ...primary, duplicate_count: group.length - 1, rank: bestRank, _relevance: bestRelevance })
    }
    if (sort === 'latest') merged.sort((a, b) => String(b.published_at ?? b.fetched_at ?? '').localeCompare(String(a.published_at ?? a.fetched_at ?? '')))
    else if (sort === 'hot') merged.sort((a, b) => statsNumber(b) - statsNumber(a) || (a.rank ?? 99) - (b.rank ?? 99))
    else merged.sort((a, b) => b._relevance - a._relevance || (a.rank ?? 99) - (b.rank ?? 99))
    const total = merged.length
    const offset = (page - 1) * limit
    const items = merged.slice(offset, offset + limit).map(({ _relevance, ...it }) => it)
    return {
      query, sort, page, pageSize: limit, total, items,
      hasMore: offset + items.length < total,
      statuses, platforms: statuses,
      partial: statuses.some((s) => !s.ok) && statuses.some((s) => s.ok),
      tookMs: nowMs() - started, at: nowIso(),
    }
  }

  return { search, clearCache() { cache.clear() } }
}
