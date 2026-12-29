// 每日保留任务调度：启动后检查一次并每 24h 执行；retentionDays=0 时缓存清理由任务内部跳过。
export function createRetentionScheduler({
  runCleanup,
  intervalMs = 24 * 60 * 60 * 1000,
  initialDelayMs = 60 * 1000,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
} = {}) {
  let timer = null
  let active = false
  let running = false
  let lastRunAt = null
  let lastResult = null
  let lastError = null
  let inFlight = null

  async function tick() {
    if (running) return null
    running = true
    const p = (async () => {
      try {
        lastRunAt = new Date().toISOString()
        lastError = null
        lastResult = await runCleanup()
        return lastResult
      } catch (error) {
        lastError = { message: error?.message ?? String(error), at: new Date().toISOString() }
        throw error
      } finally {
        running = false
        inFlight = null
      }
    })()
    inFlight = p
    return p
  }

  function schedule(ms) {
    if (!active) return
    timer = setTimer(async () => {
      timer = null
      if (!active) return
      try { await tick() } catch { /* 失败已记录，下个周期重试 */ } finally { if (active) schedule(intervalMs) }
    }, ms)
    timer?.unref?.()
  }

  return {
    start() {
      if (active || !(Number(intervalMs) > 0)) return
      active = true
      schedule(initialDelayMs)
    },
    async stop() {
      active = false
      if (timer) { clearTimer(timer); timer = null }
      if (inFlight) { try { await inFlight } catch { /* ignore */ } }
    },
    tick,
    getStatus() { return { running: active || running, busy: running, intervalMs, initialDelayMs, lastRunAt, lastResult, lastError } },
  }
}
