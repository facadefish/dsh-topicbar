// SearchService：并行调用多个公开搜索源，汇总逐平台状态并做有界内存缓存/排序分页（M3）。
import { assertInput } from '../domain/errors.js'
import { normalizePlatform } from '../domain/value-objects.js'
import { normalizeRawItem } from '../domain/normalize.js'
import { pickPrimary } from '../domain/dedupe.js'
import { withTimeout } from './async-utils.js'

const SORTS = new Set(['relevance', 'latest', 'hot'])
const CACHE_TTL_MS = 10 * 60 * 1000
const DEFAULT_MAX_CACHE_ENTRIES = 200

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
  settings = null, onItemsIngested = null,
  lookup = null, maxConcurrency = 4, timeoutMs = 45_000,
  cacheTtlMs = CACHE_TTL_MS, maxCacheEntries = DEFAULT_MAX_CACHE_ENTRIES, nowMs = () => Date.now(),
} = {}) {
  const cache = new Map()
  const nowIso = () => (clock?.nowIso ? clock.nowIso() : new Date(nowMs()).toISOString())

  function pruneExpired(now) {
    for (const [k, v] of cache) {
      if (now - v.at > cacheTtlMs) cache.delete(k)
    }
  }

  function cacheGet(key) {
    const v = cache.get(key)
    if (!v) return null
    if (nowMs() - v.at > cacheTtlMs) { cache.delete(key); return null }
    // LRU：命中后移至队尾
    cache.delete(key)
    cache.set(key, v)
    return v
  }

  function cacheSet(key, rows) {
    const now = nowMs()
    if (cache.size >= maxCacheEntries) pruneExpired(now)
    while (cache.size >= maxCacheEntries) {
      const oldestKey = cache.keys().next().value
      if (oldestKey === undefined) break
      cache.delete(oldestKey)
    }
    if (cache.has(key)) cache.delete(key)
    cache.set(key, { at: now, rows })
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
      const raw = await withTimeout(
        Promise.resolve().then(() => adapter.search(query, { limit: opts.fetchLimit, sort: opts.sort }, { http, logger, clock, config, signal: opts.signal, browser, accountRegistry, lookup })),
        timeoutMs,
        opts.signal,
        { timeoutMessage: 'search timeout', abortMessage: 'search aborted' },
      )
      if (!Array.isArray(raw)) throw Object.assign(new Error('adapter returned non-array'), { code: 'PARSE_ERROR' })
      const out = []
      let invalid = 0
      const ts = nowIso()
      for (const r of raw) {
        try { out.push(normalizeRawItem(r, meta.platform, ts)) } catch { invalid++ }
      }
      // 源返回非空列表但全部条目无法归一化时视为解析失败，禁止标成功/清冷却/写入空缓存。
      if (raw.length > 0 && out.length === 0) {
        throw Object.assign(new Error(`adapter returned ${raw.length} invalid item(s)`), { code: 'PARSE_ERROR' })
      }
      if (repos && runId !== null) {
        repos.transaction(() => out.forEach((row, i) => {
          repos.items.upsert(row)
          repos.items.linkSource({ itemId: row.id, sourceId: meta.id, fetchRunId: runId, rank: i + 1, now: ts })
        }))
        repos.fetchRuns.finish(runId, { status: invalid > 0 ? 'partial' : 'ok', itemsCount: out.length, durationMs: nowMs() - started, errorCode: invalid > 0 ? 'PARSE_ERROR' : null, errorMessage: invalid > 0 ? `${invalid} invalid item(s) skipped` : null, finishedAt: nowIso() })
        repos.sources.markSuccess(meta.id, nowIso())
      }
      // 数据已经成功落库：回读合并后的持久化结果，保持缓存/返回值与数据库一致。
      let rowsOut = out
      if (repos?.items?.getByIds && out.length) {
        const persisted = repos.items.getByIds(out.map((r) => r.id), { light: true })
        const byId = new Map(persisted.map((r) => [r.id, r]))
        rowsOut = out.map((r) => {
          const saved = byId.get(r.id)
          if (!saved) return r
          const { raw_json: _raw, ...rest } = r
          return { ...rest, ...saved }
        })
      }
      try { if (cooldown?.clear) cooldown.clear(meta.platform) } catch { /* ignore */ }
      if (typeof onItemsIngested === 'function' && rowsOut.length) {
        try {
          const fullRows = repos?.items?.getByIds ? repos.items.getByIds(rowsOut.map((r) => r.id)) : rowsOut
          onItemsIngested(fullRows.length ? fullRows : rowsOut)
        } catch { /* ignore subscription hook errors */ }
      }
      if (!loginSource) cacheSet(cacheKey, rowsOut)
      return { ok: true, sourceId: meta.id, platform: meta.platform, name: meta.name, ...loginFields, status: 'ok', cached: false, count: rowsOut.length, rows: rowsOut }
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
    // 翻页时按页扩大单源取数上限（源端最多 50 条），避免单源首屏只取 limit 条时误判无下一页。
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
    const anySourceAtFetchCap = fetchLimit < 50 && results.some((r) => r.ok && r.count >= fetchLimit)
    return {
      query, sort, page, pageSize: limit, total, items,
      hasMore: offset + items.length < total || anySourceAtFetchCap,
      statuses, platforms: statuses,
      partial: statuses.some((s) => !s.ok) && statuses.some((s) => s.ok),
      tookMs: nowMs() - started, at: nowIso(),
    }
  }

  return { search, clearCache() { cache.clear() } }
}
