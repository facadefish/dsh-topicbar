// 浏览器受控出口代理：把 Chrome 的普通 HTTP 与 CONNECT 请求都收敛到这里。
// 每个目标都先按公网策略解析，再用已审核 IP 建立连接；HTTPS 仍由 Chrome 端到端做
// 原主机名的 SNI/证书校验，因此不会引入证书宽松或二次 DNS 解析窗口。
import http from 'node:http'
import net from 'node:net'
import dns from 'node:dns/promises'
import {
  resolvePublicTarget,
  envProxyFor,
  openProxyTunnel,
} from '../infra/http/client.js'
import { TopicBarError } from '../domain/errors.js'

const ALLOWED_PORTS = new Set([80, 443])

function stripBrackets(host) {
  return String(host ?? '').replace(/^\[|\]$/g, '')
}

function originFor(host, port, protocol = 'https:') {
  const h = net.isIPv6(host) ? `[${host}]` : host
  return `${protocol}//${h}:${port}/`
}

function parseConnectAuthority(authority) {
  const raw = String(authority ?? '').trim()
  const m = /^(\[[0-9a-fA-F:.]+\]|[^:/\s@]+):(\d{1,5})$/.exec(raw)
  if (!m) throw new TopicBarError('INVALID_INPUT', `代理 CONNECT 目标无效：${raw.slice(0, 80)}`)
  const host = stripBrackets(m[1])
  const port = Number(m[2])
  if (!host || !Number.isInteger(port) || !ALLOWED_PORTS.has(port)) {
    throw new TopicBarError('INVALID_INPUT', `代理 CONNECT 端口不允许：${raw.slice(0, 80)}`)
  }
  return { host, port }
}

function rejectSocket(socket, status, reason) {
  try {
    socket.end(`HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
  } catch { /* ignore */ }
}

function connectDirect(address, port, timeoutMs = 12_000) {
  return new Promise((resolve, reject) => {
    let done = false
    const socket = net.connect({ host: address.address, port, family: address.family })
    const timer = setTimeout(() => {
      if (done) return
      done = true
      socket.destroy()
      reject(new TopicBarError('SOURCE_DOWN', `连接已审核地址超时：${address.address}:${port}`))
    }, timeoutMs)
    socket.once('connect', () => {
      if (done) return
      done = true
      clearTimeout(timer)
      resolve(socket)
    })
    socket.once('error', (error) => {
      if (done) return
      done = true
      clearTimeout(timer)
      reject(new TopicBarError('SOURCE_DOWN', `连接已审核地址失败：${error?.message ?? error}`))
    })
  })
}

function createProxyServer({ lookup, resolveTarget, envProxy, openTunnel, connect, logger }) {
  const sockets = new Set()
  const server = http.createServer()

  server.on('connection', (socket) => {
    sockets.add(socket)
    socket.once('close', () => sockets.delete(socket))
  })

  async function handleHttpRequest(req, res) {
    let url
    try {
      url = new URL(String(req.url ?? ''))
    } catch {
      res.writeHead(400); res.end('bad request'); return
    }
    if (url.protocol !== 'http:' || url.username || url.password) {
      res.writeHead(403); res.end('blocked'); return
    }
    const port = Number(url.port || 80)
    if (!ALLOWED_PORTS.has(port)) {
      res.writeHead(403); res.end('blocked'); return
    }
    let target
    try {
      target = await resolveTarget(url.href, { lookup })
    } catch (error) {
      logger?.(`[egress] blocked HTTP ${url.hostname}: ${error?.message ?? error}`)
      res.writeHead(403); res.end('blocked'); return
    }
    const address = target.addresses?.[0]
    if (!address) { res.writeHead(502); res.end('no address'); return }
    let socket
    try {
      socket = await connect(address, port)
    } catch (error) {
      logger?.(`[egress] connect HTTP ${url.hostname} -> ${address.address} failed: ${error?.message ?? error}`)
      res.writeHead(502); res.end('bad gateway'); return
    }
    const headers = { ...req.headers, host: url.host }
    delete headers['proxy-connection']
    delete headers['proxy-authorization']
    const agent = new http.Agent({ keepAlive: false })
    agent.createConnection = () => socket
    const upstreamReq = http.request({
      hostname: address.address,
      port,
      path: `${url.pathname}${url.search}`,
      method: req.method,
      headers,
      agent,
    }, (upstreamRes) => {
      res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers)
      upstreamRes.pipe(res)
    })
    upstreamReq.on('error', () => {
      if (!res.headersSent) res.writeHead(502)
      res.end('bad gateway')
      socket.destroy()
    })
    req.on('error', () => upstreamReq.destroy())
    res.on('close', () => {
      if (!res.writableEnded) upstreamReq.destroy()
    })
    req.pipe(upstreamReq)
  }

  server.on('request', (req, res) => {
    handleHttpRequest(req, res).catch((error) => {
      logger?.(`[egress] HTTP handler failed: ${error?.message ?? error}`)
      if (!res.headersSent) res.writeHead(502)
      res.end('bad gateway')
    })
  })

  server.on('connect', async (req, clientSocket, head) => {
    clientSocket.on('error', () => {})
    let authority
    try {
      authority = parseConnectAuthority(req.url)
    } catch {
      rejectSocket(clientSocket, 403, 'Forbidden'); return
    }
    const origin = originFor(authority.host, authority.port, 'https:')
    let target
    try {
      target = await resolveTarget(origin, { lookup })
    } catch (error) {
      logger?.(`[egress] blocked CONNECT ${authority.host}:${authority.port}: ${error?.message ?? error}`)
      rejectSocket(clientSocket, 403, 'Forbidden'); return
    }
    const address = target.addresses?.[0]
    if (!address) { rejectSocket(clientSocket, 502, 'Bad Gateway'); return }
    let upstream
    try {
      // HTTPS 代理仍把 CONNECT 目标写成已审核 IP，上游代理无法再解析到内网。
      const upstreamProxy = authority.port === 443 ? envProxy(origin) : null
      upstream = upstreamProxy
        ? await openTunnel({ targetUrl: origin, addresses: [address], proxy: upstreamProxy })
        : await connect(address, authority.port)
    } catch (error) {
      logger?.(`[egress] connect CONNECT ${authority.host} -> ${address.address} failed: ${error?.message ?? error}`)
      rejectSocket(clientSocket, 502, 'Bad Gateway'); return
    }
    clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
    if (head?.length) upstream.write(head)
    upstream.on('error', () => clientSocket.destroy())
    clientSocket.on('error', () => upstream.destroy())
    clientSocket.on('close', () => upstream.destroy())
    upstream.on('close', () => clientSocket.destroy())
    upstream.pipe(clientSocket)
    clientSocket.pipe(upstream)
  })

  return { server, sockets }
}

/**
 * 启动监听在 127.0.0.1 的受控出口代理。Chrome 通过 --proxy-server 指向它；
 * 任何非公网目标或非 80/443 端口都会被拒绝，公网目标固定连接已审核 IP。
 */
export function createEgressProxy({
  lookup = dns.lookup,
  resolveTarget = resolvePublicTarget,
  envProxy = envProxyFor,
  openTunnel = openProxyTunnel,
  connect = connectDirect,
  logger = null,
} = {}) {
  const { server, sockets } = createProxyServer({ lookup, resolveTarget, envProxy, openTunnel, connect, logger })
  let listening = false
  let addressInfo = null

  function closeAllSockets() {
    for (const socket of sockets) {
      try { socket.destroy() } catch { /* ignore */ }
    }
  }

  return {
    get url() {
      return addressInfo ? `http://127.0.0.1:${addressInfo.port}` : null
    },
    get port() { return addressInfo?.port ?? null },
    async start() {
      if (listening) return
      await new Promise((resolve, reject) => {
        const onError = (error) => { server.off('error', onError); reject(error) }
        server.once('error', onError)
        server.listen(0, '127.0.0.1', () => {
          server.off('error', onError)
          addressInfo = server.address()
          listening = true
          resolve()
        })
      })
    },
    async close() {
      if (!listening) return
      listening = false
      closeAllSockets()
      await new Promise((resolve) => server.close(() => resolve()))
      addressInfo = null
    },
  }
}
