// 每平台令牌桶（顺序式）：capacity 固定 1，按 rateProfile 的 intervalMs 补充。
export const DEFAULT_RATE_PROFILES = Object.freeze({
  default: { intervalMs: 1000 },
  hot: { intervalMs: 10 * 60 * 1000 },
  search: { intervalMs: 30 * 1000 },
  read: { intervalMs: 5000 },
})

// 设置页限速档：保守=间隔×2，标准=×1，宽松=×0.5。
export const RATE_LIMIT_MULTIPLIERS = Object.freeze({ conservative: 2, standard: 1, loose: 0.5 })

export function createRateLimiter({ now = () => Date.now(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), profiles = DEFAULT_RATE_PROFILES, profileMultiplier = null } = {}) {
  const lastAt = new Map()
  const queues = new Map()
  const abortError = () => Object.assign(new Error('rate limit wait aborted'), { code: 'ABORTED' })
  function waitWithSignal(ms, signal) {
    if (!signal) return sleep(ms)
    if (signal.aborted) return Promise.reject(abortError())
    return new Promise((resolve, reject) => {
      let settled = false
      const onAbort = () => { if (!settled) { settled = true; reject(abortError()) } }
      signal.addEventListener('abort', onAbort, { once: true })
      Promise.resolve(sleep(ms)).then(() => {
        if (settled) return
        settled = true
        signal.removeEventListener('abort', onAbort)
        resolve()
      }, (e) => {
        if (settled) return
        settled = true
        signal.removeEventListener('abort', onAbort)
        reject(e)
      })
    })
  }
  function acquire(platform, profile = 'default', options = {}) {
    const signal = options?.signal
    if (signal?.aborted) return Promise.reject(abortError())
    const previous = queues.get(platform) ?? Promise.resolve()
    const job = previous.catch(() => {}).then(async () => {
      if (signal?.aborted) throw abortError()
      const cfg = profiles[profile] ?? profiles.default
      const rawInterval = Number(cfg?.intervalMs ?? 0)
      const multiplier = typeof profileMultiplier === 'function' ? Number(profileMultiplier(profile)) : Number(profileMultiplier ?? 1)
      const intervalMs = Math.max(0, rawInterval * (Number.isFinite(multiplier) && multiplier > 0 ? multiplier : 1))
      const last = lastAt.get(platform) ?? -Infinity
      const wait = Math.max(0, last + intervalMs - now())
      if (wait > 0) await waitWithSignal(wait, signal)
      if (signal?.aborted) throw abortError()
      lastAt.set(platform, now())
      return { waitedMs: wait }
    })
    queues.set(platform, job)
    void job.then(
      () => { if (queues.get(platform) === job) queues.delete(platform) },
      () => { if (queues.get(platform) === job) queues.delete(platform) },
    )
    return job
  }
  return { acquire, reset() { lastAt.clear(); queues.clear() } }
}
