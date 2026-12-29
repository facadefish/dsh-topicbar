// 性能基准判据与运行参数：供 seed-perf 与测试共用，避免验收口径散落在脚本里。
export const LIVE_MIN_OK = 40

// 与生产一致的重试策略：热榜/详情 httpTimeout 10s、重试 1 次、重试间隔 300ms；
// 单源预算覆盖完整重试链，read 侧再用 20s 硬上限兜底 PRD 的“详情 ≤20s（含重试）”。
export const PERF_NETWORK_OPTIONS = Object.freeze({
  httpTimeoutMs: 10_000,
  httpRetries: 1,
  httpRetryDelayMs: 300,
  adapterTimeoutMs: 21_300,
  readTimeoutMs: 20_000,
})

export function evaluateLiveRefresh({ live, expectedResults, maxMs, minOk = LIVE_MIN_OK } = {}) {
  const l = live ?? {}
  const expected = Number(expectedResults)
  const limitOk = Number.isFinite(maxMs) && maxMs > 0
  if (!limitOk) return { passed: false, reason: 'invalid maxMs' }
  if (l.error) return { passed: false, reason: 'live refresh error' }
  if (!Number.isFinite(l.results) || l.results !== expected) {
    return { passed: false, reason: `expected ${expected} results, got ${l.results}` }
  }
  if (!Number.isFinite(l.ok) || l.ok < minOk) {
    return { passed: false, reason: `expected >=${minOk} healthy sources, got ${l.ok}` }
  }
  if (!Number.isFinite(l.ms) || l.ms < 0 || l.ms > maxMs) {
    return { passed: false, reason: `live refresh time ${l.ms}ms exceeds ${maxMs}ms` }
  }
  return { passed: true, reason: null }
}
