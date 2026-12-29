// 自实现 ZIP（store/deflate + CRC32，零外部依赖）及解压限额校验。
import zlib from 'node:zlib'

export const ZIP_LIMITS = Object.freeze({
  maxFiles: 20000,
  maxFileSize: 100 * 1024 * 1024,
  maxDbEntrySize: 2 * 1024 * 1024 * 1024,
  maxTotalSize: 4 * 1024 * 1024 * 1024,
  maxCompressionRatio: 100,
})

function entryLimitFor(name, limits) {
  if (name === 'db/topicbar.db' || (typeof name === 'string' && name.startsWith('data/') && name.endsWith('.jsonl'))) {
    return limits.maxDbEntrySize ?? limits.maxFileSize
  }
  return limits.maxFileSize
}

let TABLE = null
function crcTable() {
  if (TABLE) return TABLE
  TABLE = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
    TABLE[n] = c >>> 0
  }
  return TABLE
}

export function crc32(buf) {
  const t = crcTable()
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = t[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function zipFail(code, message) { throw Object.assign(new Error(message), { code }) }

export function assertZipLimits(entries, limits = ZIP_LIMITS) {
  const list = [...(entries ?? [])]
  if (list.length > limits.maxFiles) zipFail('PAYLOAD_TOO_LARGE', `zip has more than ${limits.maxFiles} files`)
  let total = 0
  for (const e of list) {
    const name = String(e.name ?? '')
    if (!name || name.startsWith('/') || /^[a-zA-Z]:/.test(name) || name.split('/').some((s) => s === '..')) {
      zipFail('INVALID_INPUT', `zip entry path traversal: ${name}`)
    }
    const size = Number(e.size ?? e.uncompressedSize ?? e.data?.length ?? 0)
    const compressed = Number(e.compressedSize ?? e.compressed_bytes ?? size)
    const maxForEntry = entryLimitFor(name, limits)
    if (size > maxForEntry) zipFail('PAYLOAD_TOO_LARGE', `zip entry too large: ${name}`)
    total += size
    if (compressed > 0 && size / compressed > limits.maxCompressionRatio) zipFail('PAYLOAD_TOO_LARGE', `zip compression ratio too high: ${name}`)
  }
  if (total > limits.maxTotalSize) zipFail('PAYLOAD_TOO_LARGE', 'zip total size exceeds limit')
  return true
}

function normalizeEntries(entries, limits = ZIP_LIMITS) {
  let src = entries
  if (src instanceof Map) src = [...src].map(([name, data]) => ({ name, data }))
  else if (!Array.isArray(src) && src && typeof src === 'object') src = Object.entries(src).map(([name, data]) => ({ name, data }))
  const arr = (src ?? []).map((e) => Array.isArray(e) ? { name: e[0], data: e[1] } : e)
  assertZipLimits(arr.map((e) => ({ name: e.name, size: Buffer.byteLength(e.data ?? ''), compressedSize: Buffer.byteLength(e.data ?? '') })), limits)
  return arr.map((e) => ({ name: String(e.name).replaceAll('\\', '/'), data: Buffer.isBuffer(e.data) ? e.data : Buffer.from(e.data ?? '') }))
}

export function createZip(entries, { limits = ZIP_LIMITS } = {}) {
  const list = normalizeEntries(entries, limits)
  const now = new Date()
  const dosTime = ((now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2)) & 0xffff
  const dosDate = (((Math.max(1980, now.getFullYear()) - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xffff
  const parts = []
  const central = []
  let offset = 0
  for (const e of list) {
    const name = Buffer.from(e.name, 'utf8')
    const crc = crc32(e.data)
    const deflated = zlib.deflateRawSync(e.data, { level: 9 })
    // 自产 ZIP 也必须通过 readZip 的压缩比门禁：高压缩比（如重复零字节）改用 STORE。
    const ratioOk = deflated.length === 0 || e.data.length / deflated.length <= limits.maxCompressionRatio
    const useDeflate = deflated.length < e.data.length && ratioOk
    const payload = useDeflate ? deflated : e.data
    const method = useDeflate ? 8 : 0
    const lh = Buffer.alloc(30)
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x800, 6)
    lh.writeUInt16LE(method, 8); lh.writeUInt16LE(dosTime, 10); lh.writeUInt16LE(dosDate, 12)
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(payload.length, 18); lh.writeUInt32LE(e.data.length, 22)
    lh.writeUInt16LE(name.length, 26); lh.writeUInt16LE(0, 28)
    parts.push(lh, name, payload)
    const ch = Buffer.alloc(46)
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x800, 8)
    ch.writeUInt16LE(method, 10); ch.writeUInt16LE(dosTime, 12); ch.writeUInt16LE(dosDate, 14)
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(payload.length, 20); ch.writeUInt32LE(e.data.length, 24)
    ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(offset, 42)
    central.push(ch, name)
    offset += 30 + name.length + payload.length
  }
  const cd = Buffer.concat(central)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(list.length, 8); eocd.writeUInt16LE(list.length, 10)
  eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(offset, 16)
  return Buffer.concat([...parts, cd, eocd])
}

export function readZip(buffer, { limits = ZIP_LIMITS } = {}) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer)
  let eocd = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) zipFail('PARSE_ERROR', 'zip end-of-central-directory not found')
  const count = buf.readUInt16LE(eocd + 10)
  const cdOffset = buf.readUInt32LE(eocd + 16)
  if (count > limits.maxFiles) zipFail('PAYLOAD_TOO_LARGE', 'zip file count exceeds limit')
  if (cdOffset > buf.length) zipFail('PARSE_ERROR', 'zip central directory offset out of range')
  const entries = []
  let p = cdOffset
  for (let i = 0; i < count; i++) {
    if (p + 46 > buf.length) zipFail('PARSE_ERROR', 'zip central directory truncated')
    if (buf.readUInt32LE(p) !== 0x02014b50) zipFail('PARSE_ERROR', 'bad central directory signature')
    const method = buf.readUInt16LE(p + 10)
    const crc = buf.readUInt32LE(p + 16)
    const compSize = buf.readUInt32LE(p + 20)
    const size = buf.readUInt32LE(p + 24)
    const nameLen = buf.readUInt16LE(p + 28); const extraLen = buf.readUInt16LE(p + 30); const commentLen = buf.readUInt16LE(p + 32)
    const localOff = buf.readUInt32LE(p + 42)
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8')
    p += 46 + nameLen + extraLen + commentLen
    if (localOff + 30 > buf.length) zipFail('PARSE_ERROR', `zip local header out of range: ${name}`)
    const lnLen = buf.readUInt16LE(localOff + 26); const leLen = buf.readUInt16LE(localOff + 28)
    const dataStart = localOff + 30 + lnLen + leLen
    if (dataStart < 0 || dataStart + compSize > buf.length) zipFail('PARSE_ERROR', `zip entry data out of range: ${name}`)
    entries.push({ name, size, compressedSize: compSize, method, crc, raw: buf.subarray(dataStart, dataStart + compSize) })
  }
  // 先只用中央目录元数据做数量/路径/大小/压缩比校验，再解压任何内容。
  assertZipLimits(entries.map((e) => ({ name: e.name, size: e.size, compressedSize: e.compressedSize })), limits)
  const out = []
  let inflatedTotal = 0
  for (const entry of entries) {
    const { name, method, crc, raw, size, compressedSize } = entry
    const remainingBudget = limits.maxTotalSize - inflatedTotal
    if (size > remainingBudget) zipFail('PAYLOAD_TOO_LARGE', 'zip total size exceeds limit')
    let data
    if (method === 0) data = Buffer.from(raw)
    else if (method === 8) {
      const maxOutputLength = Math.min(size, entryLimitFor(name, limits), remainingBudget)
      try {
        data = zlib.inflateRawSync(raw, { maxOutputLength })
      } catch (e) {
        if (e?.code === 'ERR_BUFFER_TOO_LARGE') zipFail('PAYLOAD_TOO_LARGE', `zip entry exceeds limit: ${name}`)
        zipFail('PARSE_ERROR', `zip inflate failed: ${name}`)
      }
    } else zipFail('PARSE_ERROR', `unsupported zip method ${method}`)
    inflatedTotal += data.length
    if (data.length !== size || (crc32(data) >>> 0) !== crc) zipFail('PARSE_ERROR', `zip checksum/size mismatch: ${name}`)
    out.push({ name, data, size, compressedSize, method })
  }
  return out
}

export const zipSync = createZip
export const unzipSync = readZip
