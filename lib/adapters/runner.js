// AdapterRunner：超时→重试/限速/冷却→归一化→upsert→metrics/fetch_runs/events 留痕。
import { normalizeRawItem } from './normalizer.js'

function codeOf(e) { return typeof e?.code === 'string' ? e.code : 'SOURCE_DOWN' }
function messageOf(e) { return String(e?.message ?? e).slice(0, 300) }

export function createAdapterRunner({ registry, repos, http, rateLimiter, cooldown, config = {}, clock = null, logger = null, maxConcurrency = 4, timeoutMs = 10_000, isDisabled = null, onItemsIngested = null }) {
  const now = clock?.nowIso ? () => clock.nowIso() : () => new Date().toISOString()
  const nowMs = clock?.now ? () => clock.now().getTime() : () => Date.now()
  const ctx = { http, browser: null, logger, clock: clock ?? { now: () => new Date(), nowIso: now }, config }

  async function withTimeout(promise, ms = timeoutMs, signal = undefined) {
    if (signal?.aborted) throw Object.assign(new Error('adapter aborted'), { code: 'ABORTED' })
    let timer
    let onAbort
    try {
      const timeout = new Promise((_, rej) => {
        timer = setTimeout(() => rej(Object.assign(new Error('adapter timeout'), { code: 'TIMEOUT' })), ms)
        if (signal) {
          onAbort = () => rej(Object.assign(new Error('adapter aborted'), { code: 'ABORTED' }))
          signal.addEventListener('abort', onAbort, { once: true })
        }
      })
      return await Promise.race([promise, timeout])
    } finally {
      clearTimeout(timer)
      if (signal && onAbort) signal.removeEventListener('abort', onAbort)
    }
  }

  function isFresh(adapter) {
    const s = repos.sources.getById(adapter.meta.id)
    if (!s?.last_success_at) return false
    const interval = Number(config.refreshIntervalMin ?? 30) * 60 * 1000
    return interval > 0 && nowMs() - Date.parse(s.last_success_at) < interval
  }

  async function run(adapter, { force = false, signal = undefined } = {}) {
    const meta = adapter.meta
    if (typeof isDisabled === 'function' && isDisabled(meta.id)) {
      return { ok: true, sourceId: meta.id, skipped: true, reason: 'disabled', count: 0 }
    }
    if (cooldown?.isCooling?.(meta.platform)) {
      return { ok: false, sourceId: meta.id, skipped: true, error: { code: 'RATE_LIMITED', message: 'platform cooling down' } }
    }
    if (!force && isFresh(adapter)) return { ok: true, sourceId: meta.id, skipped: true, reason: 'fresh', count: 0 }
    if (typeof adapter.hot !== 'function') return { ok: false, sourceId: meta.id, error: { code: 'INVALID_INPUT', message: 'adapter has no hot()' } }
    const startedAt = now(); const startedMs = nowMs()
    const runId = repos.fetchRuns.start({ sourceId: meta.id, startedAt })
    try {
      // 热榜限速按源（10 分钟/源），同平台多个 NewsNow 源互不阻塞；
      // 搜索/阅读仍由各自 Service 按平台限速。
      if (rateLimiter) await rateLimiter.acquire(`hot:${meta.id}`, meta.rateProfile, { signal })
      const runCtx = signal ? { ...ctx, signal } : ctx
      const raw = await withTimeout(Promise.resolve().then(() => adapter.hot(runCtx)), timeoutMs, signal)
      if (!Array.isArray(raw)) throw Object.assign(new Error('adapter returned non-array'), { code: 'PARSE_ERROR' })
      const rows = []
      let invalid = 0
      for (const r of raw) {
        try { rows.push(normalizeRawItem(r, meta.platform, now())) } catch { invalid++ }
      }
      if (rows.length === 0) throw Object.assign(new Error(`adapter returned no valid items (${invalid} invalid / ${raw.length} raw)`), { code: 'PARSE_ERROR' })
      const snapAt = now()
      repos.transaction(() => {
        rows.forEach((row, i) => {
          repos.items.upsert(row)
          repos.items.linkSource({ itemId: row.id, sourceId: meta.id, fetchRunId: runId, rank: i + 1, now: snapAt })
          let stats = {}
          if (row.stats_json) {
            try { stats = JSON.parse(row.stats_json) || {} } catch { stats = {} }
          }
          // 即使无 stats 也记录来源与真实名次，后续趋势计算按同 source+指标/单位 比较，绝不从覆盖 rank 反推。
          try {
            repos.metrics.add(row.id, {
              capturedAt: snapAt,
              ...stats,
              extra: { sourceId: meta.id, rank: i + 1, statsPresent: Boolean(row.stats_json) },
            })
          } catch { /* ignore snapshot failure so fetch still commits */ }
        })
      })
      const durationMs = Math.max(0, nowMs() - startedMs)
      const status = invalid > 0 ? 'partial' : 'ok'
      repos.fetchRuns.finish(runId, {
        status, itemsCount: rows.length, durationMs, finishedAt: now(),
        errorCode: invalid > 0 ? 'PARSE_ERROR' : null,
        errorMessage: invalid > 0 ? `${invalid} invalid item(s) skipped` : null,
      })
      repos.sources.markSuccess(meta.id, now())
      // 数据已经成功落库：冷却存储清理与订阅匹配失败不得把成功结果改判为失败。
      try { if (cooldown?.clear) cooldown.clear(meta.platform) } catch { /* ignore */ }
      if (typeof onItemsIngested === 'function' && rows.length) {
        try {
          const persisted = repos.items.getByIds ? repos.items.getByIds(rows.map((r) => r.id)) : rows
          onItemsIngested(persisted.length ? persisted : rows)
        } catch (hookErr) {
          try { logger?.warn?.('subscription.match_failed', { sourceId: meta.id, message: String(hookErr?.message ?? hookErr).slice(0, 200) }) } catch { /* ignore */ }
        }
      }
      try { logger?.info?.('source.fetch', { sourceId: meta.id, platform: meta.platform, ok: true, count: rows.length, status, durationMs }) } catch { /* ignore */ }
      return { ok: true, sourceId: meta.id, count: rows.length, fetchRunId: runId, durationMs, status, invalidCount: invalid }
    } catch (e) {
      const code = codeOf(e)
      const durationMs = Math.max(0, nowMs() - startedMs)
      if (code === 'ABORTED') {
        // 主动停止不是来源失败：留一条 fetch_run 记录，但不累计 error_count、不进入冷却。
        repos.fetchRuns.finish(runId, { status: 'error', itemsCount: 0, errorCode: 'ABORTED', errorMessage: messageOf(e), durationMs, finishedAt: now() })
        return { ok: false, sourceId: meta.id, aborted: true, error: { code: 'ABORTED', message: messageOf(e) }, fetchRunId: runId }
      }
      repos.fetchRuns.finish(runId, { status: 'error', itemsCount: 0, errorCode: code, errorMessage: messageOf(e), durationMs, finishedAt: now() })
      repos.sources.markFailure(meta.id, now())
      if (code === 'RATE_LIMITED' && cooldown?.recordRateLimited) cooldown.recordRateLimited(meta.platform)
      try { logger?.warn?.('source.fetch', { sourceId: meta.id, platform: meta.platform, ok: false, code, message: messageOf(e), durationMs }) } catch { /* ignore */ }
      return { ok: false, sourceId: meta.id, error: { code, message: messageOf(e) }, fetchRunId: runId }
    }
  }

  async function runAll({ platform = null, source = null, force = true, signal = undefined } = {}) {
    let list = registry.list({ kind: 'hot', platform })
    if (source) {
      list = list.filter((a) => a.meta.id === source)
      if (list.length === 0) throw Object.assign(new Error(`unknown source: ${source}`), { code: 'INVALID_INPUT' })
    }
    const results = new Array(list.length)
    let i = 0
    async function worker() { while (i < list.length) { const j = i++; results[j] = await run(list[j], { force, signal }) } }
    await Promise.all(Array.from({ length: Math.min(maxConcurrency, list.length) }, worker))
    return results
  }

  return { run, runAll, isFresh }
}
