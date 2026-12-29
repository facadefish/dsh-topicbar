import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { assertPublicUrl, createHttpClient, isPrivateAddress, parseDohAnswers, resolvePublicTarget, sanitizeUrl } from '../lib/infra/http/client.js'
import { createRateLimiter } from '../lib/infra/http/rate-limiter.js'
import { cooldownMinutes, createCooldownStore } from '../lib/infra/http/cooldown.js'

const publicLookup = async () => [{ address: '93.184.216.34', family: 4 }]

test('SSRF: 拒绝回环、私网、非 http(s) 与非公网 DNS 解析', async () => {
  assert.equal(isPrivateAddress('127.0.0.1'), true)
  assert.equal(isPrivateAddress('10.0.0.1'), true)
  assert.equal(isPrivateAddress('8.8.8.8'), false)
  await assert.rejects(() => assertPublicUrl('ftp://example.com/x', { lookup: publicLookup }), /SSRF blocked/)
  await assert.rejects(() => assertPublicUrl('http://127.0.0.1/x', { lookup: publicLookup }), /SSRF blocked/)
  await assert.rejects(() => assertPublicUrl('http://localhost/x', { lookup: publicLookup }), /SSRF blocked/)
  await assert.rejects(() => assertPublicUrl('http://example.com/x', { lookup: async () => [{ address: '192.168.1.3' }] }), /SSRF blocked/)
  const ok = await assertPublicUrl('https://example.com/a', { lookup: publicLookup })
  assert.equal(ok.hostname, 'example.com')
})

test('SSRF: IPv4-mapped/压缩 IPv6 与特殊范围私网地址全部拒绝', async () => {
  for (const address of [
    '::1', '::', '::ffff:127.0.0.1', '::ffff:7f00:1',
    'fe80::1', 'fe90::1', 'fc00::1', 'fd12::1', 'ff02::1',
    '2002:7f00:1::1', '2001:db8::1',
  ]) {
    assert.equal(isPrivateAddress(address), true, address)
  }
  assert.equal(isPrivateAddress('::ffff:8.8.8.8'), false)
  assert.equal(isPrivateAddress('2606:4700:4700::1111'), false)
  for (const url of [
    'http://[::1]/', 'http://[::ffff:127.0.0.1]/', 'http://[::ffff:7f00:1]/',
    'http://[fe90::1]/', 'http://[ff02::1]/',
  ]) {
    await assert.rejects(() => assertPublicUrl(url, { lookup: publicLookup }), (e) => /SSRF blocked/.test(e.message))
  }
})

test('SSRF: DNS 结果必须是 IP，非 IP/家族不符/非法 DoH 数据一律拒绝', async () => {
  // 形似 IP 的主机名不是 IP：旧实现会交给连接层再次解析成 127.0.0.1。
  await assert.rejects(
    () => resolvePublicTarget('http://127.0.0.1.nip.io/', { lookup: async () => [{ address: '127.0.0.1.nip.io', family: 4 }] }),
    (e) => e.code === 'INVALID_INPUT' && /non-IP/.test(e.message),
  )
  await assert.rejects(
    () => resolvePublicTarget('http://example.com/', { lookup: async () => [{ address: '93.184.216.34', family: 6 }] }),
    (e) => e.code === 'INVALID_INPUT' && /family mismatch/.test(e.message),
  )
  await assert.rejects(
    () => resolvePublicTarget('http://example.com/', { lookup: async () => [{ address: 'not-an-ip', family: 4 }] }),
    (e) => e.code === 'INVALID_INPUT',
  )
  await assert.rejects(
    () => resolvePublicTarget('http://example.com/', { lookup: async () => [{ address: '127.0.0.1', family: 4 }] }),
    (e) => e.code === 'INVALID_INPUT',
  )
  assert.deepEqual(parseDohAnswers({ Answer: [{ type: 1, data: '93.184.216.34' }, { type: 28, data: '2606:2800:220:1:248:1893:25c8:1946' }] }), [
    { address: '93.184.216.34', family: 4 }, { address: '2606:2800:220:1:248:1893:25c8:1946', family: 6 },
  ])
  assert.throws(() => parseDohAnswers({ Answer: [{ type: 1, data: '127.0.0.1.nip.io' }] }), /invalid address/)
  assert.throws(() => parseDohAnswers({ Answer: [{ type: 1, data: '2606:2800:220:1:248:1893:25c8:1946' }] }), /invalid address/)
})

test('SSRF: 直连与代理路径都在连接前拒绝非 IP DNS 结果', async () => {
  let requested = 0
  const lookup = async () => [{ address: '127.0.0.1.nip.io', family: 4 }]
  const direct = createHttpClient({ lookup, retries: 0, requestImpl: async () => { requested += 1; throw new Error('should not connect') } })
  await assert.rejects(() => direct.get('http://example.com/direct'), (e) => e.code === 'INVALID_INPUT')
  const proxied = createHttpClient({ lookup, proxy: 'http://127.0.0.1:9', retries: 0, requestImpl: async () => { requested += 1; throw new Error('should not connect') } })
  await assert.rejects(() => proxied.get('http://example.com/via-proxy'), (e) => e.code === 'INVALID_INPUT')
  assert.equal(requested, 0)
})

test('HTTP client: 连接层固定审核 IP，DNS rebinding 不会被二次解析绕过', async () => {
  let lookupCalls = 0
  const lookup = async () => {
    lookupCalls += 1
    return lookupCalls === 1
      ? [{ address: '93.184.216.34', family: 4 }]
      : [{ address: '127.0.0.1', family: 4 }]
  }
  let seenAddresses = null
  const client = createHttpClient({ lookup, retries: 0, requestImpl: async (opts) => {
    seenAddresses = await new Promise((resolve, reject) => {
      opts.lookup('example.com', { all: true }, (error, addresses) => error ? reject(error) : resolve(addresses))
    })
    return {
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      arrayBuffer: async () => new TextEncoder().encode('{"ok":1}').buffer,
    }
  } })
  const response = await client.get('https://example.com/rebinding')
  assert.equal(response.json.ok, 1)
  assert.equal(lookupCalls, 1)
  assert.deepEqual(seenAddresses, [{ address: '93.184.216.34', family: 4 }])
})

test('HTTP client: 5xx 重试、429 映射、超时映射、重定向到私网拒绝', async () => {
  let calls = 0
  const okRes = () => ({ status: 200, headers: new Headers({ 'content-type': 'application/json' }), arrayBuffer: async () => new TextEncoder().encode('{"ok":1}').buffer })
  const client = createHttpClient({ lookup: publicLookup, retryDelayMs: 1, fetchImpl: async (u) => {
    calls++
    if (calls === 1) return { status: 500, headers: new Headers(), arrayBuffer: async () => new ArrayBuffer(0) }
    return okRes()
  } })
  const r = await client.get('https://example.com/ok')
  assert.equal(r.json.ok, 1); assert.equal(calls, 2)

  // 首次 500 重试后返回合法 302：应继续跟随重定向，而不是抛回上一次 5xx。
  let redirectCalls = 0
  const c500Then302 = createHttpClient({ lookup: publicLookup, retryDelayMs: 1, fetchImpl: async () => {
    redirectCalls++
    if (redirectCalls === 1) return { status: 500, headers: new Headers(), arrayBuffer: async () => new ArrayBuffer(0) }
    if (redirectCalls === 2) return { status: 302, headers: new Headers({ location: '/ok' }), arrayBuffer: async () => new ArrayBuffer(0) }
    return okRes()
  } })
  const rRedirect = await c500Then302.get('https://example.com/start')
  assert.equal(rRedirect.json.ok, 1)
  assert.equal(redirectCalls, 3)

  const c429 = createHttpClient({ lookup: publicLookup, retryDelayMs: 1, fetchImpl: async () => ({ status: 429, headers: new Headers(), arrayBuffer: async () => new ArrayBuffer(0) }) })
  await assert.rejects(() => c429.get('https://example.com/x'), (e) => e.code === 'RATE_LIMITED')

  const cTimeout = createHttpClient({ lookup: publicLookup, timeoutMs: 1, retries: 0, fetchImpl: () => new Promise(() => {}) })
  await assert.rejects(() => cTimeout.get('https://example.com/x'), (e) => e.code === 'TIMEOUT')

  const cRedir = createHttpClient({ lookup: publicLookup, fetchImpl: async () => ({ status: 302, headers: new Headers({ location: 'http://127.0.0.1/admin' }), arrayBuffer: async () => new ArrayBuffer(0) }) })
  await assert.rejects(() => cRedir.get('https://example.com/x'), /SSRF blocked/)
})

test('HTTP client: 经代理 CONNECT 时仍固定已审核 IP，并完成请求', async () => {
  const seen = []
  const proxy = http.createServer()
  proxy.on('connect', (req, socket) => {
    seen.push(req.url)
    socket.on('error', () => {})
    socket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
    socket.once('data', () => {
      socket.end('HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok')
    })
  })
  await new Promise((resolve) => proxy.listen(0, '127.0.0.1', resolve))
  try {
    const { port } = proxy.address()
    const client = createHttpClient({
      lookup: publicLookup, retries: 0, timeoutMs: 3000,
      proxy: `http://127.0.0.1:${port}`,
    })
    const res = await client.get('http://example.com/proxy-test')
    assert.equal(res.status, 200)
    assert.equal(res.text, 'ok')
    assert.deepEqual(seen, ['93.184.216.34:80'])
  } finally {
    await new Promise((resolve) => proxy.close(resolve))
  }
})

test('HTTP client: 显式 proxyHostname 时 CONNECT 使用主机名', async () => {
  const seen = []
  const proxy = http.createServer()
  proxy.on('connect', (req, socket) => {
    seen.push(req.url)
    socket.on('error', () => {})
    socket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
    socket.once('data', () => {
      socket.end('HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok')
    })
  })
  await new Promise((resolve) => proxy.listen(0, '127.0.0.1', resolve))
  try {
    const { port } = proxy.address()
    const client = createHttpClient({
      lookup: publicLookup, retries: 0, timeoutMs: 3000,
      proxy: `http://127.0.0.1:${port}`,
    })
    const res = await client.get('http://example.com/proxy-host-test', { proxyHostname: true })
    assert.equal(res.status, 200)
    assert.equal(res.text, 'ok')
    assert.deepEqual(seen, ['example.com:80'])
  } finally {
    await new Promise((resolve) => proxy.close(resolve))
  }
})

test('HTTP client: 脱敏不输出敏感 query 值', () => {
  assert.match(sanitizeUrl('https://a.com/x?token=abc&x=1'), /token=%5Bredacted%5D/)
  assert.doesNotMatch(sanitizeUrl('https://a.com/x?token=abc'), /abc/)
})

test('HTTP client: 超时与网络异常按 retries 重试', async () => {
  const okRes = () => ({ status: 200, headers: new Headers({ 'content-type': 'application/json' }), arrayBuffer: async () => new TextEncoder().encode('{"ok":1}').buffer })
  let calls = 0
  const c = createHttpClient({ lookup: publicLookup, timeoutMs: 2, retries: 1, retryDelayMs: 1, fetchImpl: async () => {
    calls++
    if (calls === 1) return new Promise(() => {})
    return okRes()
  } })
  const r = await c.get('https://example.com/timeout-retry')
  assert.equal(r.json.ok, 1); assert.equal(calls, 2)

  let calls2 = 0
  const c2 = createHttpClient({ lookup: publicLookup, retries: 1, retryDelayMs: 1, fetchImpl: async () => {
    calls2++
    if (calls2 === 1) throw new Error('network down')
    return okRes()
  } })
  await c2.get('https://example.com/net-retry')
  assert.equal(calls2, 2)
})

test('HTTP client: 代理 CONNECT 超时保留 TIMEOUT 语义并按 retries 重试', async () => {
  let connects = 0
  const sockets = new Set()
  const proxy = http.createServer()
  proxy.on('connect', (req, socket) => {
    connects += 1
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
    socket.on('error', () => {})
    if (connects === 1) return // 首次 CONNECT 悬挂，触发客户端内部超时
    socket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
    socket.once('data', () => {
      socket.end('HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok')
    })
  })
  await new Promise((resolve) => proxy.listen(0, '127.0.0.1', resolve))
  try {
    const client = createHttpClient({
      lookup: publicLookup, timeoutMs: 50, retries: 1, retryDelayMs: 1,
      proxy: `http://127.0.0.1:${proxy.address().port}`,
    })
    const res = await client.get('http://example.com/connect-timeout-retry')
    assert.equal(res.text, 'ok')
    assert.equal(connects, 2)
  } finally {
    for (const s of sockets) s.destroy()
    await new Promise((resolve) => proxy.close(resolve))
  }
})

test('HTTP client: 超时后底层请求的迟到拒绝不会成为未处理拒绝', async () => {
  let aborted = false
  const c = createHttpClient({
    lookup: publicLookup, timeoutMs: 5, retries: 0,
    requestImpl: ({ signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => {
        aborted = true
        setTimeout(() => reject(new Error('late abort')), 10)
      }, { once: true })
    }),
  })
  await assert.rejects(c.get('https://example.com/late-abort'), (err) => err.code === 'TIMEOUT')
  await new Promise((resolve) => setTimeout(resolve, 40))
  assert.equal(aborted, true)
})

test('rate limiter: capacity=1 时第二次等待一个 interval', async () => {
  let t = 0
  const waits = []
  const rl = createRateLimiter({ now: () => t, sleep: async (ms) => { waits.push(ms); t += ms }, profiles: { hot: { intervalMs: 1000 } } })
  await rl.acquire('bilibili', 'hot')
  const r = await rl.acquire('bilibili', 'hot')
  assert.equal(r.waitedMs, 1000); assert.deepEqual(waits, [1000])
})

test('rate limiter: 同平台并发 acquire 串行，不共享 lastAt 读数', async () => {
  let t = 0
  const waits = []
  const rl = createRateLimiter({ now: () => t, sleep: async (ms) => { waits.push(ms); t += ms }, profiles: { hot: { intervalMs: 1000 } } })
  const [a, b] = await Promise.all([rl.acquire('bilibili', 'hot'), rl.acquire('bilibili', 'hot')])
  assert.equal(a.waitedMs, 0); assert.equal(b.waitedMs, 1000); assert.deepEqual(waits, [1000])
})

test('cooldown: 连续 RATE_LIMITED 30→60→120→240→360 分钟封顶', () => {
  const map = new Map(); const repo = { get: (k) => map.get(k), set: (k, v) => map.set(k, v), delete: (k) => map.delete(k) }
  let t = Date.parse('2026-01-01T00:00:00Z'); const c = createCooldownStore({ repo, now: () => t })
  assert.equal(cooldownMinutes(1), 30); assert.equal(cooldownMinutes(5), 360); assert.equal(cooldownMinutes(9), 360)
  const a = c.recordRateLimited('weibo'); assert.equal(a.level, 1); assert.equal(c.isCooling('weibo'), true)
  const b = c.recordRateLimited('weibo'); assert.equal(b.level, 2)
  c.clear('weibo'); assert.equal(c.isCooling('weibo'), false)
})
