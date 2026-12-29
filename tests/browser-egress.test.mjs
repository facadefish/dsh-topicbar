import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import net from 'node:net'
import { createEgressProxy } from '../lib/browser/egress-proxy.js'
import { BrowserRuntime, buildChromeArgs } from '../lib/browser/browser-runtime.js'
import { openProxyTunnel } from '../lib/infra/http/client.js'

const PUBLIC = { address: '203.0.113.10', family: 4 }
const resolvePublic = async (raw) => ({ url: new URL(raw), addresses: [PUBLIC] })

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject)
      resolve(server.address().port)
    })
  })
}

function proxyRawRequest(port, method, path, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path, headers }, (res) => {
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString('utf8') }))
    })
    req.on('error', reject)
    req.end()
  })
}

function connectRaw(port, authority) {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host: '127.0.0.1', port })
    let buf = ''
    const onData = (chunk) => {
      buf += chunk.toString('latin1')
      if (!buf.includes('\r\n\r\n')) return
      socket.off('data', onData)
      socket.off('error', reject)
      resolve({ socket, head: buf.split('\r\n\r\n')[0], rest: buf.split('\r\n\r\n').slice(1).join('\r\n\r\n') })
    }
    socket.on('data', onData)
    socket.once('error', reject)
    socket.once('connect', () => socket.write(`CONNECT ${authority} HTTP/1.1\r\nHost: ${authority}\r\n\r\n`))
  })
}

function waitData(socket, count = 1) {
  return new Promise((resolve, reject) => {
    let buf = ''
    const onData = (c) => {
      buf += c.toString('utf8')
      if (buf.length >= count) {
        socket.off('data', onData)
        resolve(buf)
      }
    }
    socket.on('data', onData)
    socket.once('error', reject)
  })
}

test('egress proxy: 拒绝私网 HTTP 目标、私网 CONNECT 与非常用端口', async () => {
  const proxy = createEgressProxy({ lookup: async () => [PUBLIC] })
  await proxy.start()
  try {
    const httpRes = await proxyRawRequest(proxy.port, 'GET', 'http://127.0.0.1/admin')
    assert.equal(httpRes.status, 403)

    // 公网域名解析结果变成私网：同样拒绝
    const privateProxy = createEgressProxy({ lookup: async () => [{ address: '10.0.0.8', family: 4 }] })
    await privateProxy.start()
    try {
      const res = await proxyRawRequest(privateProxy.port, 'GET', 'http://public.test/')
      assert.equal(res.status, 403)
      const tunnel = await connectRaw(privateProxy.port, 'public.test:443')
      assert.match(tunnel.head, /^HTTP\/1\.1 403/)
      tunnel.socket.destroy()
    } finally {
      await privateProxy.close()
    }

    const badPort = await connectRaw(proxy.port, 'public.test:22')
    assert.match(badPort.head, /^HTTP\/1\.1 403/)
    badPort.socket.destroy()
  } finally {
    await proxy.close()
  }
})

test('egress proxy: HTTP 请求按审核 IP 连接并保留 Host/路径', async () => {
  let seenHost = null
  let seenPath = null
  const upstream = http.createServer((req, res) => {
    seenHost = req.headers.host
    seenPath = req.url
    res.writeHead(200, { 'content-type': 'text/plain' })
    res.end('upstream-ok')
  })
  const upstreamPort = await listen(upstream)
  const connects = []
  const proxy = createEgressProxy({
    resolveTarget: resolvePublic,
    envProxy: () => null,
    connect: async (address, port) => {
      connects.push([address.address, port])
      return await new Promise((resolve, reject) => {
        const socket = net.connect({ host: '127.0.0.1', port: upstreamPort })
        socket.once('connect', () => resolve(socket))
        socket.once('error', reject)
      })
    },
  })
  await proxy.start()
  try {
    const res = await proxyRawRequest(proxy.port, 'GET', 'http://public.test/a?b=1', { host: 'public.test' })
    assert.equal(res.status, 200)
    assert.equal(res.text, 'upstream-ok')
    assert.deepEqual(connects, [[PUBLIC.address, 80]])
    assert.equal(seenHost, 'public.test')
    assert.equal(seenPath, '/a?b=1')
  } finally {
    await proxy.close()
    await new Promise((resolve) => upstream.close(resolve))
  }
})

test('egress proxy: CONNECT 隧道固定审核 IP，且环境代理路径传入已审核地址', async () => {
  const echo = net.createServer((socket) => socket.on('data', (d) => socket.write(d)))
  const echoPort = await listen(echo)
  const connects = []
  const tunnels = []
  const proxy = createEgressProxy({
    resolveTarget: resolvePublic,
    envProxy: () => ({ protocol: 'http:', hostname: 'proxy.test', port: 8080, auth: null }),
    connect: async (address, port) => {
      connects.push([address.address, port])
      return net.connect({ host: '127.0.0.1', port: echoPort })
    },
    openTunnel: async (args) => {
      tunnels.push(args)
      return net.connect({ host: '127.0.0.1', port: echoPort })
    },
  })
  await proxy.start()
  try {
    const direct = await connectRaw(proxy.port, 'public.test:80')
    assert.match(direct.head, /^HTTP\/1\.1 200/)
    direct.socket.write('ping')
    assert.equal(await waitData(direct.socket, 4), 'ping')
    direct.socket.destroy()
    assert.deepEqual(connects, [[PUBLIC.address, 80]])

    const viaProxy = await connectRaw(proxy.port, 'public.test:443')
    assert.match(viaProxy.head, /^HTTP\/1\.1 200/)
    assert.equal(tunnels.length, 1)
    assert.equal(tunnels[0].targetUrl, 'https://public.test:443/')
    assert.deepEqual(tunnels[0].addresses.map((a) => a.address), [PUBLIC.address])
    assert.equal(tunnels[0].proxy.port, 8080)
    viaProxy.socket.write('tls-bytes')
    assert.equal(await waitData(viaProxy.socket, 9), 'tls-bytes')
    viaProxy.socket.destroy()
  } finally {
    await proxy.close()
    await new Promise((resolve) => echo.close(resolve))
  }
})

test('egress proxy: 目标解析失败或连接失败返回 403/502，不泄露目标详情', async () => {
  let connectCalls = 0
  const proxy = createEgressProxy({
    resolveTarget: async () => { throw new Error('private address') },
    connect: async () => { connectCalls += 1; return net.connect({ port: 1 }) },
  })
  await proxy.start()
  try {
    const res = await proxyRawRequest(proxy.port, 'GET', 'http://public.test/')
    assert.equal(res.status, 403)
    assert.equal(res.text, 'blocked')
    const tunnel = await connectRaw(proxy.port, 'public.test:443')
    assert.match(tunnel.head, /^HTTP\/1\.1 403/)
    tunnel.socket.destroy()
    assert.equal(connectCalls, 0)
  } finally {
    await proxy.close()
  }

  const failing = createEgressProxy({
    resolveTarget: resolvePublic,
    envProxy: () => null,
    connect: async () => { throw new Error('refused') },
  })
  await failing.start()
  try {
    const tunnel = await connectRaw(failing.port, 'public.test:443')
    assert.match(tunnel.head, /^HTTP\/1\.1 502/)
    tunnel.socket.destroy()
  } finally {
    await failing.close()
  }
})

test('Chrome 受控出口 flags：全部请求经本地代理、禁用回环绕过与 QUIC', () => {
  const args = buildChromeArgs({
    profileDir: 'C:/tmp/profile',
    headless: true,
    proxyUrl: 'http://127.0.0.1:5555',
  })
  assert.ok(args.includes('--proxy-server=http://127.0.0.1:5555'))
  assert.ok(args.includes('--proxy-bypass-list=<-loopback>'))
  assert.ok(args.includes('--disable-quic'))
  assert.ok(args.includes('--dns-prefetch-disable'))
  assert.ok(args.includes('--force-webrtc-ip-handling-policy=disable_non_proxied_udp'))
})

test('egress proxy: 上游 CONNECT 长时间不响应时按独立超时失败', async () => {
  const sockets = new Set()
  const hangingProxy = net.createServer((socket) => { sockets.add(socket); socket.on('close', () => sockets.delete(socket)) })
  const port = await listen(hangingProxy)
  try {
    await assert.rejects(
      () => openProxyTunnel({
        targetUrl: 'https://public.test:443/',
        addresses: [PUBLIC],
        proxy: { protocol: 'http:', hostname: '127.0.0.1', port, auth: null },
        timeoutMs: 60,
      }),
      (e) => e.code === 'TIMEOUT',
    )
  } finally {
    for (const socket of sockets) socket.destroy()
    await new Promise((resolve) => hangingProxy.close(resolve))
  }
})

test('browser runtime: 共享出口代理启动/停止按引用计数串行，不误关其他启动中的浏览器', async () => {
  let starts = 0
  let closes = 0
  let releaseStart = null
  let listening = false
  const fakeProxy = {
    get url() { return 'http://127.0.0.1:4567' },
    async start() {
      if (listening) return
      listening = true
      starts += 1
      await new Promise((resolve) => { releaseStart = resolve })
    },
    async close() { closes += 1; listening = false },
  }
  const runtime = new BrowserRuntime({
    spikeRoot: 'C:/tmp/topicbar-test',
    browser: { path: 'fake' },
    egressProxy: fakeProxy,
  })
  const first = runtime.acquireEgressProxy()
  const second = runtime.acquireEgressProxy()
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.equal(starts, 1, '两个并发 launch 只启动一次代理')
  releaseStart()
  await Promise.all([first, second])
  await runtime.releaseEgressProxy()
  assert.equal(closes, 0, '仍有第二个浏览器持有代理引用时不关闭')
  await runtime.releaseEgressProxy()
  assert.equal(closes, 1, '最后一个引用释放后才关闭代理')
})

test('browser runtime: 代理启动中释放最后一个引用后，acquire 不得返回已关闭代理', async () => {
  let starts = 0
  let closes = 0
  let releaseStart = null
  let listening = false
  const fakeProxy = {
    get url() { return listening ? 'http://127.0.0.1:4568' : null },
    async start() {
      starts += 1
      await new Promise((resolve) => { releaseStart = resolve })
      listening = true
    },
    async close() { closes += 1; listening = false },
  }
  const runtime = new BrowserRuntime({
    spikeRoot: 'C:/tmp/topicbar-test',
    browser: { path: 'fake' },
    egressProxy: fakeProxy,
  })
  const acquiring = runtime.acquireEgressProxy()
  await new Promise((resolve) => setTimeout(resolve, 20))
  const releasing = runtime.releaseEgressProxy()
  releaseStart()
  await assert.rejects(acquiring, (e) => e.code === 'PROXY_START_CANCELLED')
  await releasing
  assert.equal(starts, 1)
  assert.equal(closes, 1, '代理只关闭一次')
  assert.equal(listening, false)
  assert.equal(runtime.proxyRefs, 0)
})
