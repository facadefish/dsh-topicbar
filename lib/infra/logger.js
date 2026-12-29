// 本地文件日志：按天切割，30 天保留；写入前统一做敏感信息脱敏。
import fs from 'node:fs'
import path from 'node:path'
import { redactLogMeta, sanitizeLogText } from '../domain/redact.js'

export { redactLogMeta, sanitizeLogText }

export function createLogger({ logsDir, now = () => new Date(), maxDays = 30, mirror = null } = {}) {
  if (!logsDir) throw Object.assign(new Error('logger requires logsDir'), { code: 'INVALID_INPUT' })
  fs.mkdirSync(logsDir, { recursive: true })
  const active = path.join(logsDir, 'topicbar.log')
  let currentDate = null

  const dateStamp = (d) => new Date(d).toISOString().slice(0, 10)

  function rotateIfNeeded(stamp) {
    if (currentDate === null) {
      // 恢复上次运行留下的活跃日志：按 mtime 归属历史日期。
      try {
        const stat = fs.statSync(active)
        const old = dateStamp(stat.mtimeMs)
        if (old !== stamp) {
          const target = path.join(logsDir, `topicbar-${old}.log`)
          if (!fs.existsSync(target)) fs.renameSync(active, target)
          else fs.rmSync(active, { force: true })
        }
      } catch { /* 无旧日志 */ }
      currentDate = stamp
      return
    }
    if (currentDate !== stamp) {
      const target = path.join(logsDir, `topicbar-${currentDate}.log`)
      try {
        if (fs.existsSync(active)) {
          if (fs.existsSync(target)) fs.rmSync(active, { force: true })
          else fs.renameSync(active, target)
        }
      } catch { /* 轮转失败不阻止新日志写入 */ }
      currentDate = stamp
    }
  }

  function write(level, message, meta) {
    const d = now()
    const stamp = dateStamp(d)
    rotateIfNeeded(stamp)
    const safeMessage = sanitizeLogText(message)
    const safeMeta = meta === undefined ? '' : ' ' + sanitizeLogText(JSON.stringify(redactLogMeta(meta)))
    const line = `${d.toISOString()} ${String(level || 'INFO').toUpperCase()} ${safeMessage}${safeMeta}\n`
    try { fs.appendFileSync(active, line, 'utf8') } catch { /* 日志失败不影响业务 */ }
    if (typeof mirror === 'function') { try { mirror(line.trimEnd()) } catch { /* ignore */ } }
    return line.trimEnd()
  }

  function list() {
    let names = []
    try { names = fs.readdirSync(logsDir) } catch { return [] }
    return names.filter((n) => /^topicbar(?:-\d{4}-\d{2}-\d{2})?\.log$/.test(n)).map((name) => {
      try {
        const st = fs.statSync(path.join(logsDir, name))
        return { name, sizeBytes: st.size, mtime: st.mtime.toISOString() }
      } catch { return { name, sizeBytes: 0, mtime: null } }
    }).sort((a, b) => String(a.name).localeCompare(String(b.name)))
  }

  function recent(lineCount = 100) {
    try {
      const lines = fs.readFileSync(active, 'utf8').split(/\r?\n/).filter(Boolean)
      return lines.slice(-Math.max(1, Math.min(1000, lineCount))).join('\n')
    } catch { return '' }
  }

  // 清理日志：keepDays 保留最近 N 天的轮转日志；all=true 删除全部日志（含活跃文件）。
  function cleanup({ keepDays = maxDays, all = false } = {}) {
    const cutoff = Date.now() - Math.max(0, Number(keepDays) || 0) * 24 * 60 * 60 * 1000
    const removed = []
    let bytes = 0
    for (const item of list()) {
      const full = path.join(logsDir, item.name)
      const isActive = item.name === 'topicbar.log'
      let keep = false
      if (!all) {
        if (isActive) keep = true
        else {
          try { keep = fs.statSync(full).mtimeMs >= cutoff } catch { keep = false }
        }
      }
      if (keep) continue
      try {
        const size = fs.statSync(full).size
        fs.rmSync(full, { force: true })
        removed.push(item.name)
        bytes += size
      } catch { /* ignore */ }
    }
    return { files: removed.length, bytes, names: removed }
  }

  return {
    info: (msg, meta) => write('INFO', msg, meta),
    warn: (msg, meta) => write('WARN', msg, meta),
    error: (msg, meta) => write('ERROR', msg, meta),
    debug: (msg, meta) => write('DEBUG', msg, meta),
    list,
    recent,
    cleanup,
    path: active,
  }
}
