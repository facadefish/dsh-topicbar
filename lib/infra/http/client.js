// HttpPort 的零依赖实现：超时、重试、UA、错误映射、脱敏与 SSRF 防护。
import dns from 'node:dns/promises'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import tls from 'node:tls'

export class HttpError extends Error {
  constructor(code, message, meta = {}) {
    super(message)
    this.name = 'HttpError'
    this.code = code
    Object.assign(this, meta)
  }
}

/** 内部超时通过 AbortController 传递 TIMEOUT reason；不要把自家超时误报成 ABORTED（不可重试）。 */
function abortError(signal) {
  return signal?.reason instanceof HttpError ? signal.reason : new HttpError('ABORTED', 'request aborted')
}

function ipv4Octets(host) {
  const p = host.split('.').map(Number)
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null
  return p
}

function isPrivateIPv4([a, b, c]) {
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127)
    || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19))
    || (a === 192 && b === 0) || (a === 192 && b === 88 && c === 99)
    || (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113)
    || a >= 224
}

/** 解析 IPv6（含压缩形式、内嵌 IPv4、IPv4-mapped 十六进制）为 8 个 16 位分组。 */
function parseIPv6(address) {
  let s = String(address).toLowerCase().replace(/%.*$/, '')
  if (!s.includes(':')) return null
  const lastColon = s.lastIndexOf(':')
  const tail = s.slice(lastColon + 1)
  if (tail.includes('.')) {
    const oct = ipv4Octets(tail)
    if (!oct) return null
    s = `${s.slice(0, lastColon + 1)}${((oct[0] << 8) | oct[1]).toString(16)}:${((oct[2] << 8) | oct[3]).toString(16)}`
  }
  const chunks = s.split('::')
  if (chunks.length > 2) return null
  const parse = (part) => (part ? part.split(':').filter((x) => x !== '').map((x) => parseInt(x, 16)) : [])
  const left = parse(chunks[0])
  const right = chunks.length === 2 ? parse(chunks[1]) : []
  if (left.some((n) => Number.isNaN(n) || n < 0 || n > 0xffff) || right.some((n) => Number.isNaN(n) || n < 0 || n > 0xffff)) return null
  if (chunks.length === 2) {
    const missing = 8 - left.length - right.length
    if (missing < 1) return null
    return [...left, ...new Array(missing).fill(0), ...right]
  }
  return left.length === 8 ? left : null
}

function isPrivateIPv6(g) {
  if (g.every((x) => x === 0)) return true
  if (g.slice(0, 7).every((x) => x === 0) && g[7] === 1) return true
  // ::ffff:0:0/96（包括 Node/URL 归一化后的 ::ffff:7f00:1）按内嵌 IPv4 判断。
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) {
    const oct = [g[6] >> 8, g[6] & 0xff, g[7] >> 8, g[7] & 0xff]
    return isPrivateIPv4(oct)
  }
  const first = g[0]
  // 仅允许 2000::/3 全球单播；链路本地/ULA/组播/环回/etc 全部拒绝。
  if ((first & 0xe000) !== 0x2000) return true
  if (first === 0x2002) return true // 6to4 可内嵌私网 IPv4
  if (first === 0x2001 && g[1] === 0) return true // Teredo ::/32
  if (first === 0x2001 && [0x0002, 0x0010, 0x0020, 0x0db8].includes(g[1])) return true
  return false
}

export function isPrivateAddress(address) {
  if (typeof address !== 'string') return true
  const host = address.toLowerCase().replace(/^\[|\]$/g, '').replace(/%.*$/, '')
  if (host === 'localhost') return true
  if (net.isIPv4(host)) {
    const oct = ipv4Octets(host)
    return oct ? isPrivateIPv4(oct) : true
  }
  if (net.isIPv6(host)) {
    const g = parseIPv6(host)
    return g ? isPrivateIPv6(g) : true
  }
  return false
}

function blocked(message) {
  return new HttpError('INVALID_INPUT', `SSRF blocked: ${message}`)
}

/** 校验待抓取 URL 并返回已审核的解析结果：真实连接必须固定使用这些地址。 */
export async function resolvePublicTarget(raw, { lookup = dns.lookup } = {}) {
  let u
  try { u = new URL(String(raw)) } catch { throw blocked('invalid URL') }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw blocked(`scheme ${u.protocol}`)
  if (u.username || u.password) throw blocked('credentials in URL are not allowed')
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (host === 'localhost' || host.endsWith('.localhost')) throw blocked('localhost')
  if (net.isIP(host)) {
    if (isPrivateAddress(host)) throw blocked(`private address ${host}`)
    return { url: u, addresses: [{ address: host, family: net.isIP(host) }] }
  }
  let rows
  try { rows = await lookup(host, { all: true }) } catch (e) { throw new HttpError('SOURCE_DOWN', `DNS lookup failed: ${e?.message ?? e}`) }
  const list = Array.isArray(rows) ? rows : [rows]
  if (!list.length) throw new HttpError('SOURCE_DOWN', 'DNS lookup returned no address')
  const addresses = list.map((row) => {
    const addr = typeof row === 'string' ? row : row?.address
    const family = typeof addr === 'string' ? net.isIP(addr) : 0
    if (!family) throw blocked(`DNS returned non-IP address ${String(addr)}`)
    const declared = typeof row === 'object' && row?.family !== undefined && row?.family !== null
      ? Number(row.family)
      : null
    if (declared !== null && declared !== family) throw blocked(`DNS family mismatch for ${addr}`)
    if (isPrivateAddress(addr)) throw blocked(`DNS resolved to private address ${addr}`)
    return { address: addr, family }
  })
  // 优先 IPv4：单 IP 固定连接时兼容性更好；所有地址都已通过公网校验。
  addresses.sort((a, b) => (a.family === 4 ? 0 : 1) - (b.family === 4 ? 0 : 1))
  return { url: u, addresses }
}

/** 校验一个待抓取 URL：仅 http(s)、无凭据、主机解析结果不得为私网地址。 */
export async function assertPublicUrl(raw, { lookup = dns.lookup } = {}) {
  return (await resolvePublicTarget(raw, { lookup })).url
}

/** 用于日志/错误文案的 URL 脱敏：去掉用户信息，并隐藏敏感 query 的值。 */
export function sanitizeUrl(raw) {
  try {
    const u = new URL(String(raw))
    u.username = ''; u.password = ''
    for (const k of [...u.searchParams.keys()]) {
      if (/token|secret|cookie|key|auth|session/i.test(k)) u.searchParams.set(k, '[redacted]')
    }
    return u.toString()
  } catch { return String(raw).replace(/(token|secret|cookie|key|auth|session)=[^&]+/ig, '$1=[redacted]') }
}

function getHeader(res, name) {
  if (!res?.headers) return null
  if (typeof res.headers.get === 'function') return res.headers.get(name)
  return res.headers[name] ?? res.headers[name.toLowerCase()] ?? null
}

function headersObject(res) {
  if (!res?.headers) return {}
  if (typeof res.headers.forEach === 'function') {
    const out = {}
    res.headers.forEach((v, k) => { out[k] = v })
    // Fetch Headers 会把多条 Set-Cookie 合并；能取原始列表时优先保留数组。
    if (typeof res.headers.getSetCookie === 'function') {
      const cookies = res.headers.getSetCookie()
      if (cookies.length) out['set-cookie'] = cookies
    }
    return out
  }
  return { ...res.headers }
}

function isRedirect(status) { return [301, 302, 303, 307, 308].includes(status) }

function responseHeaders(headers) {
  const out = new Headers()
  for (const [key, value] of Object.entries(headers ?? {})) {
    if (value === undefined || value === null) continue
    if (Array.isArray(value)) {
      for (const item of value) out.append(key, String(item))
    } else {
      out.set(key, String(value))
    }
  }
  return out
}

function bareHost(host) {
  return String(host).toLowerCase().replace(/^\[|\]$/g, '')
}

/** Node 连接层专用 lookup：无论调用几次，只返回已审核的地址，不让二次解析换成私网。 */
function makePinnedLookup(hostname, addresses) {
  const expected = bareHost(hostname)
  return (host, lookupOptions, callback) => {
    if (bareHost(host) !== expected) {
      callback(new Error(`pinned DNS host mismatch: ${host}`))
      return
    }
    if (lookupOptions && lookupOptions.all) {
      callback(null, addresses.map((a) => ({ address: a.address, family: a.family })))
      return
    }
    callback(null, addresses[0].address, addresses[0].family)
  }
}

function parseProxyUrl(raw) {
  if (!raw) return null
  let u
  try { u = new URL(String(raw)) } catch { return null }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
  const protocol = u.protocol
  const hostname = bareHost(u.hostname)
  const port = Number(u.port || (protocol === 'https:' ? 443 : 80))
  if (!hostname || !Number.isInteger(port) || port <= 0) return null
  let auth = null
  if (u.username || u.password) {
    auth = `Basic ${Buffer.from(`${decodeURIComponent(u.username)}:${decodeURIComponent(u.password)}`).toString('base64')}`
  }
  return { protocol, hostname, port, auth }
}

function bypassProxy(hostname, port, noProxy) {
  const host = String(hostname).toLowerCase()
  for (let entry of String(noProxy ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)) {
    if (entry === '*') return true
    let entryPort = null
    if (entry.startsWith('[')) {
      const end = entry.indexOf(']')
      if (end === -1) continue
      const rest = entry.slice(end + 1)
      entry = entry.slice(1, end)
      if (rest.startsWith(':')) entryPort = Number(rest.slice(1))
    } else {
      const colon = entry.lastIndexOf(':')
      if (colon !== -1 && entry.indexOf(':') === colon) {
        const candidate = entry.slice(colon + 1)
        if (/^\d+$/.test(candidate)) {
          entryPort = Number(candidate)
          entry = entry.slice(0, colon)
        }
      }
    }
    if (entryPort !== null && entryPort !== Number(port)) continue
    if (host === entry) return true
    if (host.endsWith(entry.startsWith('.') ? entry : `.${entry}`)) return true
  }
  return false
}

export function envProxyFor(rawUrl) {
  let u
  try { u = new URL(String(rawUrl)) } catch { return null }
  const noProxy = process.env.NO_PROXY ?? process.env.no_proxy ?? ''
  const port = Number(u.port || (u.protocol === 'https:' ? 443 : 80))
  if (noProxy && bypassProxy(u.hostname, port, noProxy)) return null
  const raw = u.protocol === 'https:'
    ? (process.env.HTTPS_PROXY || process.env.https_proxy || process.env.ALL_PROXY || process.env.all_proxy)
    : (process.env.HTTP_PROXY || process.env.http_proxy || process.env.ALL_PROXY || process.env.all_proxy)
  return parseProxyUrl(raw)
}

const DOH_URL = 'https://cloudflare-dns.com/dns-query'
const DOH_ADDRESSES = [{ address: '1.1.1.1', family: 4 }]

/** 校验 DoH JSON 的 A/AAAA 答案：只接受与记录类型一致的 IP 字面量。 */
export function parseDohAnswers(json) {
  const rows = []
  for (const answer of json?.Answer ?? []) {
    if (answer?.type !== 1 && answer?.type !== 28) continue
    const family = answer.type === 1 ? 4 : 6
    if (typeof answer.data !== 'string' || net.isIP(answer.data) !== family) {
      throw new Error(`DoH returned invalid address for type ${answer.type}`)
    }
    rows.push({ address: answer.data, family })
  }
  return rows
}

/**
 * 经代理时用 DoH 解析主机名，避免本地 DNS 被污染后把固定连接导向错误/内网地址。
 * DoH 请求本身固定连接 Cloudflare 1.1.1.1（TLS SNI 仍为 cloudflare-dns.com），
 * 不递归走系统 DNS；解析结果仍会逐条经过 isPrivateAddress 审核。
 */
async function dohResolve(host, { proxy, timeoutMs, userAgent }) {
  const rows = []
  for (const type of ['A', 'AAAA']) {
    const url = `${DOH_URL}?name=${encodeURIComponent(host)}&type=${type}`
    const ac = new AbortController()
    const timer = setTimeout(() => ac.abort(), timeoutMs)
    let res
    try {
      res = await nodeRequest({
        url,
        headers: { accept: 'application/dns-json', 'user-agent': userAgent },
        lookup: makePinnedLookup('cloudflare-dns.com', DOH_ADDRESSES),
        addresses: DOH_ADDRESSES,
        proxy,
        maxBytes: 64 * 1024,
        signal: ac.signal,
      })
    } finally {
      clearTimeout(timer)
    }
    const body = Buffer.from(await res.arrayBuffer()).toString('utf8')
    if (res.status !== 200) throw new Error(`DoH HTTP ${res.status}`)
    const json = JSON.parse(body)
    rows.push(...parseDohAnswers(json))
  }
  if (!rows.length) throw new Error('DoH returned no address')
  return rows
}

/**
 * 通过 HTTP(S) 代理建立 CONNECT 隧道。默认 CONNECT 目标是已审核 IP（不是主机名），
 * 这样代理侧也无法通过二次解析把连接切到内网；仅 `proxyHostname` 为部分固定、
 * 可信且对 IP CONNECT 返回访问拒绝的源（如 Fastbull）启用主机名 CONNECT。
 * TLS 的 SNI/证书校验始终使用原主机名。
 */
export function openProxyTunnel({ targetUrl, addresses, proxy, signal, timeoutMs = 15_000, proxyHostname = false }) {
  const u = new URL(targetUrl)
  const address = addresses[0]
  if (!address) return Promise.reject(new HttpError('SOURCE_DOWN', 'no validated address for proxy tunnel'))
  const host = bareHost(u.hostname)
  const port = Number(u.port || (u.protocol === 'https:' ? 443 : 80))
  const targetHost = proxyHostname && !net.isIP(host) ? host : address.address
  const authority = `${net.isIPv6(targetHost) ? `[${targetHost}]` : targetHost}:${port}`
  return new Promise((resolve, reject) => {
    let done = false
    const transport = proxy.protocol === 'https:' ? https : http
    const headers = { host: authority, connection: 'keep-alive' }
    if (proxy.auth) headers['proxy-authorization'] = proxy.auth
    const req = transport.request({
      protocol: proxy.protocol,
      hostname: proxy.hostname,
      port: proxy.port,
      method: 'CONNECT',
      path: authority,
      headers,
      agent: false,
    })
    const timer = Number.isFinite(timeoutMs) && timeoutMs > 0
      ? setTimeout(() => {
        const error = new HttpError('TIMEOUT', 'proxy CONNECT timeout', { retryable: true })
        req.destroy(error)
        fail(error)
      }, timeoutMs)
      : null
    const cleanup = () => {
      if (timer) clearTimeout(timer)
      if (signal) signal.removeEventListener('abort', onAbort)
    }
    const fail = (error) => {
      if (done) return
      done = true
      cleanup()
      reject(error)
    }
    const onAbort = () => {
      const error = abortError(signal)
      req.destroy(error)
      fail(error)
    }
    req.on('connect', (res, socket, head) => {
      if (done) { socket.destroy(); return }
      if (res.statusCode !== 200) {
        socket.destroy()
        fail(new HttpError('SOURCE_DOWN', `proxy CONNECT failed with HTTP ${res.statusCode}`, { retryable: true }))
        return
      }
      if (head && head.length) socket.unshift(head)
      done = true
      cleanup()
      resolve(socket)
    })
    req.on('error', (e) => {
      fail(e instanceof HttpError ? e : new HttpError('SOURCE_DOWN', `proxy CONNECT failed: ${e?.message ?? e}`, { retryable: true }))
    })
    if (signal) {
      if (signal.aborted) { onAbort(); return }
      signal.addEventListener('abort', onAbort, { once: true })
    }
    req.end()
  })
}

function connectTls(socket, hostname, signal) {
  return new Promise((resolve, reject) => {
    let done = false
    const cleanup = () => { if (signal) signal.removeEventListener('abort', onAbort) }
    const fail = (error) => {
      if (done) return
      done = true
      cleanup()
      reject(error)
    }
    const tlsSocket = tls.connect({ socket, servername: hostname, rejectUnauthorized: true })
    tlsSocket.on('error', (e) => fail(e instanceof HttpError ? e : new HttpError('SOURCE_DOWN', `TLS failed: ${e?.message ?? e}`, { retryable: true })))
    const onAbort = () => {
      const error = abortError(signal)
      tlsSocket.destroy(error)
      fail(error)
    }
    if (signal) {
      if (signal.aborted) { onAbort(); return }
      signal.addEventListener('abort', onAbort, { once: true })
    }
    tlsSocket.once('secureConnect', () => {
      if (done) return
      done = true
      cleanup()
      resolve(tlsSocket)
    })
  })
}

/** 零依赖 Node HTTP(S) 传输：连接时固定使用已审核 IP，保留 Host/SNI/证书校验；支持环境代理（CONNECT 固定 IP）。 */
function nodeRequest({ url, method = 'GET', headers = {}, body, signal, lookup, maxBytes, addresses, proxy, proxyHostname = false, timeoutMs }) {
  return new Promise((resolve, reject) => {
    const u = new URL(url)
    const transport = u.protocol === 'https:' ? https : http
    const hostname = bareHost(u.hostname)
    const port = Number(u.port || (u.protocol === 'https:' ? 443 : 80))
    const path = `${u.pathname}${u.search}`
    let settled = false
    let req = null
    let tunnelSocket = null
    const fail = (error) => {
      if (settled) return
      settled = true
      if (signal) signal.removeEventListener('abort', onAbort)
      reject(error)
    }
    const onAbort = () => {
      const error = abortError(signal)
      try { req?.destroy(error) } catch { /* ignore */ }
      try { tunnelSocket?.destroy(error) } catch { /* ignore */ }
      fail(error)
    }
    const onResponse = (res) => {
      const chunks = []
      let bytes = 0
      res.on('data', (chunk) => {
        bytes += chunk.length
        if (bytes > maxBytes) {
          const error = new HttpError('PARSE_ERROR', 'response exceeds size limit')
          fail(error)
          req.destroy(error)
          res.destroy?.()
          return
        }
        chunks.push(chunk)
      })
      res.on('error', fail)
      res.on('end', () => {
        if (settled) return
        const buf = Buffer.concat(chunks)
        settled = true
        resolve({
          status: Number(res.statusCode ?? 0),
          headers: { ...res.headers },
          arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
        })
      })
    }
    if (signal) {
      if (signal.aborted) {
        fail(abortError(signal))
        return
      }
      signal.addEventListener('abort', onAbort, { once: true })
    }
    ;(async () => {
      try {
        if (proxy) {
          tunnelSocket = await openProxyTunnel({ targetUrl: url, addresses, proxy, signal, proxyHostname, timeoutMs })
          if (settled) { tunnelSocket.destroy(); return }
          const connectionSocket = u.protocol === 'https:'
            ? await connectTls(tunnelSocket, hostname, signal)
            : tunnelSocket
          if (settled) { connectionSocket.destroy(); return }
          tunnelSocket = connectionSocket
          const agent = new http.Agent({ keepAlive: false })
          agent.createConnection = () => connectionSocket
          req = http.request({
            hostname,
            port,
            path,
            method,
            headers: { ...headers, host: u.host },
            agent,
          }, onResponse)
        } else {
          req = transport.request({
            protocol: u.protocol,
            hostname,
            port: u.port || undefined,
            path,
            method,
            headers,
            agent: false,
            lookup,
            servername: u.protocol === 'https:' ? hostname : undefined,
          }, onResponse)
        }
        req.on('error', (e) => fail(e instanceof HttpError ? e : new HttpError('SOURCE_DOWN', String(e?.message ?? e), { retryable: true })))
        if (body !== undefined && body !== null) req.write(body)
        req.end()
      } catch (e) {
        fail(e instanceof HttpError ? e : new HttpError('SOURCE_DOWN', String(e?.message ?? e), { retryable: true }))
      }
    })()
  })
}

export function createHttpClient(options = {}) {
  const fetchImpl = options.fetchImpl ?? null
  const lookup = options.lookup ?? dns.lookup
  const timeoutMs = options.timeoutMs ?? 15000
  const retries = options.retries ?? 1
  const retryDelayMs = options.retryDelayMs ?? 300
  const maxRedirects = options.maxRedirects ?? 5
  const maxBytes = options.maxBytes ?? 2 * 1024 * 1024
  const userAgent = options.userAgent ?? 'Mozilla/5.0 (compatible; TopicBar/1.0; +local)'
  const sleep = options.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)))
  const proxyOption = options.proxy
  const proxyFor = (targetUrl) => {
    if (proxyOption === false) return null
    if (typeof proxyOption === 'string') return parseProxyUrl(proxyOption)
    if (proxyOption && typeof proxyOption === 'object') return proxyOption
    return envProxyFor(targetUrl)
  }
  const baseLookup = lookup
  const lookupFor = (targetUrl) => {
    if (options.lookup) return options.lookup
    if (options.doh === false) return baseLookup
    const proxy = proxyFor(targetUrl)
    if (!proxy) return baseLookup
    return async (host, lookupOptions) => {
      try {
        return await dohResolve(host, { proxy, timeoutMs, userAgent })
      } catch {
        // DoH 不可用时退回系统解析，保留真实请求的错误信息；解析结果仍会被公网校验。
        return baseLookup(host, lookupOptions)
      }
    }
  }

  async function delay(ms, signal) {
    if (!signal) return sleep(ms)
    if (signal.aborted) throw new HttpError('ABORTED', 'request aborted')
    let onAbort
    try {
      await Promise.race([
        sleep(ms),
        new Promise((_, reject) => {
          onAbort = () => reject(new HttpError('ABORTED', 'request aborted'))
          signal.addEventListener('abort', onAbort, { once: true })
        }),
      ])
    } finally {
      if (onAbort) signal.removeEventListener('abort', onAbort)
    }
  }

  function upstreamErrorCode(text) {
    try {
      const j = JSON.parse(text)
      if (Number(j?.error_code ?? j?.errorCode) === 400016) return 'NOT_LOGGED_IN'
      const named = String(j?.error_code ?? j?.errorCode ?? j?.code ?? '').toUpperCase()
      if (named === 'NOT_LOGGED_IN') return 'NOT_LOGGED_IN'
    } catch { /* non-JSON body */ }
    return null
  }

  async function fetchOnce(target, opts, signal) {
    if (signal?.aborted) throw new HttpError('ABORTED', 'request aborted')
    const targetUrl = target.url
    const addresses = target.addresses
    const ac = new AbortController()
    let timer
    let onAbort
    const timeout = new Promise((_, reject) => {
      const timeoutError = new HttpError('TIMEOUT', 'request timeout', { retryable: true })
      timer = setTimeout(() => { ac.abort(timeoutError); reject(timeoutError) }, opts.timeoutMs ?? timeoutMs)
      if (signal) {
        onAbort = () => { ac.abort(signal.reason); reject(new HttpError('ABORTED', 'request aborted')) }
        signal.addEventListener('abort', onAbort, { once: true })
      }
    })
    try {
      const headers = { 'user-agent': userAgent, ...(opts.headers ?? {}) }
      const host = new URL(targetUrl).hostname
      const pinnedLookup = makePinnedLookup(host, addresses)
      const pending = fetchImpl
        ? fetchImpl(targetUrl, {
          method: opts.method ?? 'GET', headers, body: opts.body, redirect: 'manual', signal: ac.signal,
          lookup: pinnedLookup, pinnedAddress: addresses[0]?.address, pinnedAddresses: addresses.map((a) => a.address),
        })
        : (options.requestImpl ?? nodeRequest)({
          url: targetUrl, method: opts.method ?? 'GET', headers, body: opts.body, signal: ac.signal,
          lookup: pinnedLookup, maxBytes: opts.maxBytes ?? maxBytes,
          addresses,
          proxy: fetchImpl || options.requestImpl ? null : proxyFor(targetUrl),
          proxyHostname: opts.proxyHostname === true,
          timeoutMs: opts.timeoutMs ?? timeoutMs,
        })
      // 超时/取消竞态赢了之后，底层请求仍可能稍后拒绝；先挂一个空处理器，避免未处理拒绝击穿宿主进程。
      pending.catch(() => {})
      const res = await Promise.race([pending, timeout])
      let buf
      try { buf = Buffer.from(await res.arrayBuffer()) } catch { buf = Buffer.from(await res.text()) }
      if (buf.length > (opts.maxBytes ?? maxBytes)) throw new HttpError('PARSE_ERROR', 'response exceeds size limit')
      return { res, text: buf.toString('utf8'), bytes: buf.length, buffer: buf }
    } catch (e) {
      if (e instanceof HttpError) throw e
      if (signal?.aborted) throw new HttpError('ABORTED', 'request aborted')
      const aborted = e?.name === 'AbortError' || /timeout/i.test(e?.message ?? '')
      throw new HttpError(aborted ? 'TIMEOUT' : 'SOURCE_DOWN', aborted ? 'request timeout' : String(e?.message ?? e), { retryable: true })
    } finally {
      clearTimeout(timer)
      if (signal && onAbort) signal.removeEventListener('abort', onAbort)
    }
  }

  async function request(rawUrl, opts = {}) {
    if (opts.signal?.aborted) throw new HttpError('ABORTED', 'request aborted')
    let current = String(rawUrl)
    let method = (opts.method ?? 'GET').toUpperCase()
    let body = opts.body
    for (let hop = 0; hop <= maxRedirects; hop++) {
      const target = await resolvePublicTarget(current, { lookup: lookupFor(current) })
      let last
      for (let attempt = 0; attempt <= retries; attempt++) {
        let fetched
        try {
          fetched = await fetchOnce(target, { ...opts, method, body }, opts.signal)
        } catch (e) {
          if (e?.retryable && attempt < retries) { await delay(retryDelayMs * (attempt + 1), opts.signal); continue }
          throw e
        }
        const { res, text, bytes } = fetched
        const status = Number(res.status ?? 0)
        if (isRedirect(status)) {
          const loc = getHeader(res, 'location')
          if (!loc) throw new HttpError('SOURCE_DOWN', `redirect without location (${status})`)
          if (hop === maxRedirects) throw new HttpError('SOURCE_DOWN', 'too many redirects')
          // 重试后的重定向是有效结果，不能被上一次 5xx 的 last 覆盖。
          last = undefined
          current = new URL(loc, current).toString()
          if (status === 303 || ((status === 301 || status === 302) && method === 'POST')) { method = 'GET'; body = undefined }
          break
        }
        if (status === 429) throw new HttpError('RATE_LIMITED', `HTTP 429 for ${sanitizeUrl(current)}`, { status, retryAfter: getHeader(res, 'retry-after') })
        if (status === 403) throw new HttpError('RATE_LIMITED', `HTTP 403 for ${sanitizeUrl(current)}`, { status, blocked: true })
        if (status === 401) throw new HttpError('NOT_LOGGED_IN', `HTTP 401 for ${sanitizeUrl(current)}`, { status })
        if (status === 404) throw new HttpError('NOT_FOUND', `HTTP 404 for ${sanitizeUrl(current)}`, { status })
        if (status >= 500) {
          last = new HttpError('SOURCE_DOWN', `HTTP ${status} for ${sanitizeUrl(current)}`, { status, retryable: true })
          if (attempt < retries) { await delay(retryDelayMs * (attempt + 1), opts.signal); continue }
          throw last
        }
        if (status < 200 || status >= 300) {
          const mapped = upstreamErrorCode(text)
          throw new HttpError(mapped ?? 'INVALID_INPUT', `HTTP ${status} for ${sanitizeUrl(current)}`, { status })
        }
        let json = null
        const ct = String(getHeader(res, 'content-type') ?? '')
        if (ct.includes('json') || /^[\s]*[[{]/.test(text)) {
          try { json = JSON.parse(text) } catch { throw new HttpError('PARSE_ERROR', `invalid JSON from ${sanitizeUrl(current)}`) }
        }
        return { status, ok: true, url: current, headers: headersObject(res), text, json, bytes, buffer: fetched.buffer }
      }
      if (last) throw last
    }
    throw new HttpError('SOURCE_DOWN', 'too many redirects')
  }

  return {
    get(url, opts = {}) { return request(url, { ...opts, method: 'GET' }) },
    postJson(url, data, opts = {}) {
      return request(url, { ...opts, method: 'POST', headers: { 'content-type': 'application/json', ...(opts.headers ?? {}) }, body: JSON.stringify(data) })
    },
    request,
  }
}
