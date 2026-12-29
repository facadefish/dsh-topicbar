// 热榜适配器共用小工具（纯函数，无 I/O）。
export function sourceError(code, message) {
  return Object.assign(new Error(message), { code })
}

export function assertOk(cond, message) {
  if (!cond) throw sourceError('PARSE_ERROR', message)
}

export function toIso(seconds) {
  if (seconds === null || seconds === undefined || seconds === '') return null
  const n = Number(seconds)
  if (!Number.isFinite(n)) return null
  const ms = n < 1e12 ? n * 1000 : n
  const d = new Date(ms)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

export function num(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v !== 'string') return null
  const s = v.trim().replace(/,/g, '')
  if (!s) return null
  const m = s.match(/-?\d+(?:\.\d+)?/)
  if (!m) return null
  let n = Number(m[0])
  if (!Number.isFinite(n)) return null
  if (s.includes('亿')) n *= 100000000
  else if (s.includes('万')) n *= 10000
  return n
}
