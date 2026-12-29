// 每日保留任务调度：启动后检查一次并每 24h 执行；retentionDays=0 时缓存清理由任务内部跳过。
import { createIntervalScheduler } from '../scheduler/interval-scheduler.js'

export function createRetentionScheduler({ runCleanup, intervalMs, initialDelayMs, setTimer, clearTimer } = {}) {
  return createIntervalScheduler({ task: runCleanup, intervalMs, initialDelayMs, setTimer, clearTimer })
}
