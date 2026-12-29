// 内容寻址文件库（M4）：路径 = <root>/<sha256[0:2]>/<sha256[2:4]>/<sha256>。
// 同一内容天然去重；写入先落临时文件再原子 rename，单文件默认上限 100MB。
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

export const DEFAULT_MAX_BYTES = 100 * 1024 * 1024

function asBuffer(data) {
  if (Buffer.isBuffer(data)) return data
  if (data instanceof Uint8Array) return Buffer.from(data)
  if (typeof data === 'string') return Buffer.from(data, 'utf8')
  throw Object.assign(new Error('file store data must be Buffer, Uint8Array or string'), { code: 'INVALID_INPUT' })
}

function fail(code, message) {
  throw Object.assign(new Error(message), { code })
}

export function createFileStore({ root, filesDir, maxBytes = DEFAULT_MAX_BYTES } = {}) {
  const base = path.resolve(root ?? filesDir ?? '')
  if (!root && !filesDir) fail('INVALID_INPUT', 'file store root is required')
  fs.mkdirSync(base, { recursive: true })

  function resolveRel(rel) {
    if (typeof rel !== 'string' || !rel.trim()) fail('INVALID_INPUT', 'file path is required')
    const norm = rel.replaceAll('\\', '/').replace(/^\/+/, '')
    if (norm.split('/').some((s) => s === '..' || s === '')) fail('INVALID_INPUT', 'invalid file path')
    const abs = path.resolve(base, norm)
    if (abs !== base && !abs.startsWith(base + path.sep)) fail('INVALID_INPUT', 'file path escapes file store')
    return { abs, rel: norm }
  }

  return {
    root: base,
    put(data, { maxBytes: limit = maxBytes } = {}) {
      const buf = asBuffer(data)
      if (buf.length > limit) fail('PAYLOAD_TOO_LARGE', `file exceeds ${limit} bytes`)
      const sha256 = crypto.createHash('sha256').update(buf).digest('hex')
      const rel = [sha256.slice(0, 2), sha256.slice(2, 4), sha256].join('/')
      const abs = path.join(base, ...rel.split('/'))
      if (fs.existsSync(abs)) return { sha256, bytes: buf.length, path: rel, deduped: true }
      fs.mkdirSync(path.dirname(abs), { recursive: true })
      const tmp = `${abs}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`
      fs.writeFileSync(tmp, buf)
      fs.renameSync(tmp, abs)
      return { sha256, bytes: buf.length, path: rel, deduped: false }
    },
    get(rel) {
      const { abs } = resolveRel(rel)
      try { return fs.readFileSync(abs) } catch { return null }
    },
    has(rel) {
      try { return fs.existsSync(resolveRel(rel).abs) } catch { return false }
    },
    remove(rel) {
      const { abs } = resolveRel(rel)
      try { fs.unlinkSync(abs); return true } catch { return false }
    },
    stat(rel) {
      try { const s = fs.statSync(resolveRel(rel).abs); return { bytes: s.size, mtimeMs: s.mtimeMs } } catch { return null }
    },
  }
}
