// 热榜定时调度：start 后先延迟 5s 首跑，此后每 refreshIntervalMin 分钟一次（不重叠）。
export function createScheduler({ runner, intervalMs = 30 * 60 * 1000, initialDelayMs = 5000, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  let timer = null
  let active = false
  let running = false
  let lastRunAt = null
  let lastResult = null
  let inFlight = null
  let controller = null

  async function tick() {
    if (running) return null
    running = true
    controller = new AbortController()
    const p = (async () => {
      try {
        lastRunAt = new Date().toISOString()
        lastResult = await runner.runAll({ force: false, signal: controller.signal })
        return lastResult
      } finally { running = false; inFlight = null; controller = null }
    })()
    inFlight = p
    return p
  }

  function schedule(ms) {
    if (!active) return
    timer = setTimer(async () => {
      timer = null
      if (!active) return
      try { await tick() } finally { if (active) schedule(intervalMs) }
    }, ms)
    timer?.unref?.()
  }

  return {
    start() { if (active || !(Number(intervalMs) > 0)) return; active = true; schedule(initialDelayMs) },
    stop() {
      active = false
      if (timer) { clearTimer(timer); timer = null }
      controller?.abort()
      return inFlight?.catch(() => {})
    },
    tick,
    getStatus() { return { running: active || running, busy: running, intervalMs, lastRunAt, lastResult } },
  }
}
