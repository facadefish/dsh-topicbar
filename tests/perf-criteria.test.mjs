import test from 'node:test'
import assert from 'node:assert/strict'
import { createHttpClient } from '../lib/infra/http/client.js'
import { evaluateLiveRefresh, LIVE_MIN_OK, PERF_NETWORK_OPTIONS } from '../scripts/perf-criteria.mjs'

test('M6.4 live 判定：全失败、39/57、40/57、结果数不符与超时', () => {
  const base = { error: null, results: 57, ok: 56, ms: 30000 }
  assert.equal(evaluateLiveRefresh({ live: base, expectedResults: 57, maxMs: 90000 }).passed, true)
  assert.equal(evaluateLiveRefresh({ live: { ...base, ok: 0 }, expectedResults: 57, maxMs: 90000 }).passed, false, '全失败不得通过')
  assert.equal(evaluateLiveRefresh({ live: { ...base, ok: 39 }, expectedResults: 57, maxMs: 90000 }).passed, false)
  assert.equal(evaluateLiveRefresh({ live: { ...base, ok: LIVE_MIN_OK }, expectedResults: 57, maxMs: 90000 }).passed, true)
  assert.equal(evaluateLiveRefresh({ live: { ...base, results: 56 }, expectedResults: 57, maxMs: 90000 }).passed, false)
  assert.equal(evaluateLiveRefresh({ live: { ...base, error: { code: 'SOURCE_DOWN' } }, expectedResults: 57, maxMs: 90000 }).passed, false)
  assert.equal(evaluateLiveRefresh({ live: { ...base, ms: 90001 }, expectedResults: 57, maxMs: 90000 }).passed, false)
  assert.equal(evaluateLiveRefresh({ live: { ...base, ms: null }, expectedResults: 57, maxMs: 90000 }).passed, false)
  assert.equal(evaluateLiveRefresh({ live: { ...base, ok: 56, results: 57, ms: 30000 }, expectedResults: 57, maxMs: 0 }).passed, false)
})

test('M6.4 基准口径保留生产重试：10s 超时、重试 1 次、21.3s 单源预算与 20s 详情硬上限', () => {
  assert.equal(PERF_NETWORK_OPTIONS.httpRetries, 1)
  assert.equal(PERF_NETWORK_OPTIONS.httpTimeoutMs, 10_000)
  assert.equal(PERF_NETWORK_OPTIONS.httpRetryDelayMs, 300)
  assert.equal(PERF_NETWORK_OPTIONS.adapterTimeoutMs, 21_300)
  assert.equal(PERF_NETWORK_OPTIONS.readTimeoutMs, 20_000)
})

test('M6.4 重试路径：首试超时后重试成功，预算覆盖完整重试链', async () => {
  let calls = 0
  const okRes = () => ({ status: 200, headers: new Headers({ 'content-type': 'application/json' }), arrayBuffer: async () => new TextEncoder().encode('{"ok":1}').buffer })
  const client = createHttpClient({
    lookup: async () => [{ address: '93.184.216.34', family: 4 }],
    timeoutMs: 10, retries: PERF_NETWORK_OPTIONS.httpRetries, retryDelayMs: 1,
    fetchImpl: async () => {
      calls += 1
      if (calls === 1) return new Promise(() => {})
      return okRes()
    },
  })
  const response = await client.get('https://example.com/retry-success')
  assert.equal(calls, 2)
  assert.equal(response.json.ok, 1)
})
