// 每日备份调度：启动后 initialDelayMs 检查当天备份，此后每 intervalMs 一次，不重叠。
import { createIntervalScheduler } from '../scheduler/interval-scheduler.js'

export function createBackupScheduler({ createDailyBackup, intervalMs, initialDelayMs, setTimer, clearTimer } = {}) {
  return createIntervalScheduler({ task: createDailyBackup, intervalMs, initialDelayMs, setTimer, clearTimer })
}
