import test from 'node:test'
import assert from 'node:assert/strict'
import { createRegistry } from '../lib/adapters/registry.js'
import { createSearchService } from '../lib/app/search-service.js'
import { createReadService } from '../lib/app/read-service.js'
import { loginSearchAdapters } from '../lib/adapters/sources/login/search.js'
import { loginReadAdapters } from '../lib/adapters/sources/login/read.js'
import { guardNavigationUrl, installRequestGuard, parseCount } from '../lib/adapters/sources/login/shared.js'
import { createPageSession } from '../lib/browser/page.js'

const LOGIN_PLATFORMS = ['zhihu', 'weibo', 'xiaohongshu', 'douyin', 'kuaishou', 'x']

// 测试页面提供显式 fake CDP；fail-closed 守卫要求真实会话具备 Fetch 能力。
function attachCdp(page, { failEnable = false } = {}) {
  if (page.browser?.connection) return page
  page.sessionId = 'test-session'
  page.browser = { connection: { on() { return () => {} } } }
  page.send = async (method) => {
    if (method === 'Fetch.enable' && failEnable) throw new Error('Fetch.enable failed')
    return {}
  }
  return page
}

function cdpBrowser(open) {
  return {
    async newSession(opts) {
      return attachCdp(await open(opts))
    },
  }
}

test('M5.3 登录态适配器清单：6 路搜索 + 9 路读取，全部 auth=login 且有 loginUrl', () => {
  assert.equal(loginSearchAdapters.length, 6)
  assert.equal(loginReadAdapters.length, 9)
  assert.deepEqual(new Set(loginSearchAdapters.map((a) => a.meta.platform)), new Set(LOGIN_PLATFORMS))
  for (const a of [...loginSearchAdapters, ...loginReadAdapters]) {
    assert.equal(a.meta.auth, 'login', `${a.meta.id} auth`)
    assert.ok(typeof a.meta.loginUrl === 'string' && a.meta.loginUrl.startsWith('https://'), `${a.meta.id} loginUrl`)
    assert.ok(a.meta.capabilities.includes(a.meta.kind), `${a.meta.id} capability`)
  }
  const readIds = loginReadAdapters.map((a) => a.meta.id)
  assert.deepEqual(new Set(readIds), new Set([
    'zhihu.answer', 'weibo.read', 'xiaohongshu.read', 'douyin.read', 'kuaishou.read', 'x.read',
    'wechat.history', 'bilibili.space', 'zhihu.profile',
  ]))
})

test('M5.3 登录态读取 canHandle 只认领对应 URL，不与公开阅读/兜底冲突', () => {
  const byId = Object.fromEntries(loginReadAdapters.map((a) => [a.meta.id, a]))
  assert.equal(byId['zhihu.answer'].canHandle('https://www.zhihu.com/question/1/answer/2'), true)
  assert.equal(byId['zhihu.answer'].canHandle('https://www.zhihu.com/people/someone'), false)
  assert.equal(byId['weibo.read'].canHandle('https://weibo.com/123/AbCdEf'), true)
  assert.equal(byId['weibo.read'].canHandle('https://weibo.com/u/123'), false)
  assert.equal(byId['xiaohongshu.read'].canHandle('https://www.xiaohongshu.com/explore/65abc'), true)
  assert.equal(byId['douyin.read'].canHandle('https://www.douyin.com/video/123'), true)
  assert.equal(byId['kuaishou.read'].canHandle('https://www.kuaishou.com/short-video/abc'), true)
  assert.equal(byId['x.read'].canHandle('https://x.com/openai/status/123'), true)
  assert.equal(byId['wechat.history'].canHandle('https://mp.weixin.qq.com/mp/profile_ext?action=home&__biz=abc'), true)
  assert.equal(byId['wechat.history'].canHandle('https://mp.weixin.qq.com/s/abcdef'), false)
  assert.equal(byId['bilibili.space'].canHandle('https://space.bilibili.com/123/favlist'), true)
  assert.equal(byId['zhihu.profile'].canHandle('https://www.zhihu.com/people/abc/collections'), true)
  // 只按 URL 的 hostname/path 认领，不能被 query 里的伪造 URL 或路径包含关系欺骗
  assert.equal(byId['zhihu.answer'].canHandle('https://evil.example/?u=https://www.zhihu.com/question/1/answer/2'), false)
  assert.equal(byId['zhihu.answer'].canHandle('https://www.zhihu.com/question/1/answer/2/extra'), false)
  assert.equal(byId['weibo.read'].canHandle('https://evil.example/weibo.com/123/AbCdEf'), false)
  assert.equal(byId['x.read'].canHandle('https://evil.example/x.com/a/status/1'), false)
  assert.equal(byId['zhihu.profile'].canHandle('https://evil.example/zhihu.com/people/abc'), false)
})

test('M5.3 登录态搜索未登录：SearchService 返回 NOT_LOGGED_IN 与 loginUrl，不泄露 Cookie', async () => {
  let closed = false
  const page = {
    async goto() {},
    async currentUrl() { return 'https://www.zhihu.com/search?type=content&q=AI' },
    async waitForFunction() {},
    async evaluate() { return [] },
    async close() { closed = true },
  }
  const browser = cdpBrowser((opts) => {
    assert.equal(opts.platform, 'zhihu')
    return page
  })
  const accountRegistry = {
    get(platform) {
      if (platform !== 'zhihu') return null
      return { meta: { id: 'zhihu', name: '知乎', loginUrl: 'https://www.zhihu.com/signin' }, status: async () => ({ state: 'logged_out' }) }
    },
  }
  const svc = createSearchService({ searchRegistry: createRegistry(loginSearchAdapters), browser, accountRegistry, timeoutMs: 5000 })
  const out = await svc.search({ query: 'AI', platforms: ['zhihu'], limit: 5 })
  assert.equal(out.statuses.length, 1)
  const st = out.statuses[0]
  assert.equal(st.ok, false)
  assert.equal(st.error.code, 'NOT_LOGGED_IN')
  assert.equal(st.error.loginUrl, 'https://www.zhihu.com/signin')
  assert.equal(st.loginRequired, true)
  assert.equal(st.loginUrl, 'https://www.zhihu.com/signin')
  assert.equal(out.total, 0)
  assert.equal(closed, true)
})

test('M5.3 登录态读取被重定向到登录页：抛 NOT_LOGGED_IN，关闭会话', async () => {
  let closed = false
  const page = {
    async goto() {},
    async currentUrl() { return 'https://passport.weibo.com/sso/signin?url=abc' },
    async evaluate() { return {} },
    async close() { closed = true },
  }
  const browser = cdpBrowser(() => page)
  const accountRegistry = {
    get: () => ({ meta: { id: 'weibo', name: '微博', loginUrl: 'https://passport.weibo.com/sso/signin' }, status: async () => ({ state: 'logged_in' }) }),
  }
  const svc = createReadService({ readRegistry: createRegistry(loginReadAdapters), browser, accountRegistry, timeoutMs: 5000 })
  await assert.rejects(
    () => svc.read({ url: 'https://weibo.com/123/AbCdEf' }),
    (e) => e.code === 'NOT_LOGGED_IN' && e.details?.loginUrl === 'https://passport.weibo.com/sso/signin',
  )
  assert.equal(closed, true)
})

test('M5.3 登录态读取成功：知乎回答 API 数据归一化并入库', async () => {
  const evalScripts = []
  const page = {
    async goto() {},
    async currentUrl() { return 'https://www.zhihu.com/question/123/answer/456' },
    async waitForFunction() {},
    async evaluate(script) {
      evalScripts.push(script)
      if (script.includes('const password')) return { wall: false, reason: null }
      return {
        source: 'api', id: '456', title: '知乎问题', authorName: '作者', authorId: 'u1',
        contentHtml: '<p>正文内容 M5.3</p>', publishedAt: 1700000000, stats: { likes: 10, comments: 2 },
      }
    },
    async close() {},
  }
  const browser = cdpBrowser(() => page)
  const accountRegistry = { get: () => ({ meta: { id: 'zhihu', name: '知乎', loginUrl: 'https://www.zhihu.com/signin' }, status: async () => ({ state: 'logged_in' }) }) }
  const svc = createReadService({ readRegistry: createRegistry(loginReadAdapters), browser, accountRegistry, timeoutMs: 5000 })
  const detail = await svc.read({ url: 'https://www.zhihu.com/question/123/answer/456' })
  assert.equal(detail.platform, 'zhihu')
  assert.equal(detail.title, '知乎问题')
  assert.equal(detail.author_name, '作者')
  assert.ok(detail.content.includes('正文内容 M5.3'))
  const evalScript = evalScripts.find((s) => s.includes('fetch(')) ?? ''
  assert.ok(evalScript.includes('"456"'), '提取函数应收到从 URL 解析出的 answer id')
  assert.ok(!evalScript.includes('https://www.zhihu.com/question'), '提取函数不应收到整段 URL')
})

test('M5.3 状态未知且搜索返回空：按 NOT_LOGGED_IN 引导登录，不误报解析失败', async () => {
  let closed = false
  const page = {
    async goto() {},
    async currentUrl() { return 'https://www.kuaishou.com/search/video?searchKey=AI' },
    async waitForFunction() {},
    async evaluate() { return [] },
    async close() { closed = true },
  }
  const browser = cdpBrowser(() => page)
  const accountRegistry = {
    get: () => ({
      meta: { id: 'kuaishou', name: '快手', loginUrl: 'https://www.kuaishou.com/' },
      status: async () => ({ state: 'unknown', confidence: 'low' }),
    }),
  }
  const svc = createSearchService({ searchRegistry: createRegistry(loginSearchAdapters), browser, accountRegistry, timeoutMs: 5000 })
  const out = await svc.search({ query: 'AI', platforms: ['kuaishou'], limit: 3 })
  assert.equal(out.statuses[0].error.code, 'NOT_LOGGED_IN')
  assert.equal(out.statuses[0].error.loginUrl, 'https://www.kuaishou.com/')
  assert.equal(closed, true)
})

test('M5.3 状态未知且导航失败（如平台网络受限）：按 NOT_LOGGED_IN 引导登录', async () => {
  const page = {
    async goto() {
      throw Object.assign(new Error('navigation failed: net::ERR_HTTP_RESPONSE_CODE_FAILURE'), { code: 'NAVIGATION_FAILED' })
    },
    async currentUrl() { return 'https://x.com/search?q=AI' },
    async waitForFunction() {},
    async evaluate() { return [] },
    async close() {},
  }
  const browser = cdpBrowser(() => page)
  const accountRegistry = {
    get: () => ({
      meta: { id: 'x', name: 'X', loginUrl: 'https://x.com/i/flow/login' },
      status: async () => ({ state: 'unknown', confidence: 'low' }),
    }),
  }
  const svc = createSearchService({ searchRegistry: createRegistry(loginSearchAdapters), browser, accountRegistry, timeoutMs: 5000 })
  const out = await svc.search({ query: 'AI', platforms: ['x'], limit: 3 })
  assert.equal(out.statuses[0].error.code, 'NOT_LOGGED_IN')
  assert.equal(out.statuses[0].error.loginUrl, 'https://x.com/i/flow/login')
})

test('M5.3 各登录读取器把 URL 中解析出的 ID 传给页面提取函数', async () => {
  const byId = Object.fromEntries(loginReadAdapters.map((a) => [a.meta.id, a]))
  const cases = [
    ['zhihu.answer', 'https://www.zhihu.com/question/123/answer/456', '456', { title: 't', contentHtml: '<p>x</p>' }],
    ['weibo.read', 'https://weibo.com/123/AbCdEf', 'AbCdEf', { text: 'weibo body', title: 't' }],
    ['xiaohongshu.read', 'https://www.xiaohongshu.com/explore/65abc', '65abc', { title: 't', desc: 'note body' }],
    ['douyin.read', 'https://www.douyin.com/video/789', '789', { desc: 'video body' }],
    ['kuaishou.read', 'https://www.kuaishou.com/short-video/abc', 'abc', { caption: 'kuaishou body' }],
    ['x.read', 'https://x.com/openai/status/321', '321', { text: 'tweet body' }],
  ]
  for (const [adapterId, url, expected, payload] of cases) {
    const scripts = []
    const page = {
      async goto() {},
      async currentUrl() { return url },
      async waitForFunction() {},
      async evaluate(script) {
        scripts.push(script)
        if (script.includes('const password')) return { wall: false, reason: null }
        return payload
      },
      async close() {},
    }
    const browser = cdpBrowser(() => page)
    const platform = byId[adapterId].meta.platform
    const accountRegistry = {
      get: () => ({ meta: { id: platform, name: platform, loginUrl: 'https://example.test/login' }, status: async () => ({ state: 'logged_in' }) }),
    }
    const svc = createReadService({ readRegistry: createRegistry(loginReadAdapters), browser, accountRegistry, timeoutMs: 5000, lookup: async () => [{ address: '93.184.216.34' }] })
    await svc.read({ url })
    const seen = scripts.find((s) => !s.includes('const password')) ?? ''
    assert.ok(seen.includes(JSON.stringify(expected)), `${adapterId} 应把 ${expected} 传给提取函数`)
    assert.ok(!seen.includes(JSON.stringify(url)), `${adapterId} 不应把整段 URL 传给提取函数`)
  }
})

test('M5.3 parseCount 支持 K/M/万/亿 与常见字符串', () => {
  assert.equal(parseCount('1.2万'), 12000)
  assert.equal(parseCount('3.4K'), 3400)
  assert.equal(parseCount('2.5M'), 2500000)
  assert.equal(parseCount('1.2亿'), 120000000)
  assert.equal(parseCount('1,234'), 1234)
  assert.equal(parseCount(null), null)
})

test('M5.3 登录态搜索退出后不走缓存：重新校验并返回 NOT_LOGGED_IN', async () => {
  let calls = 0
  let loggedIn = true
  const adapter = {
    meta: {
      id: 'zhihu.search', platform: 'zhihu', kind: 'search', name: '知乎', auth: 'login',
      loginUrl: 'https://www.zhihu.com/signin', capabilities: ['search'],
    },
    async search() {
      calls++
      if (!loggedIn) {
        throw Object.assign(new Error('需要登录'), { code: 'NOT_LOGGED_IN', details: { loginUrl: 'https://www.zhihu.com/signin' } })
      }
      return [{ nativeId: '1', url: 'https://www.zhihu.com/question/1', kind: 'question', title: 'AI', summary: 's', authorName: 'a', raw: {} }]
    },
  }
  const svc = createSearchService({ searchRegistry: createRegistry([adapter]), timeoutMs: 5000 })
  const first = await svc.search({ query: 'AI', platforms: ['zhihu'], limit: 5 })
  assert.equal(first.total, 1)
  assert.equal(calls, 1)
  loggedIn = false
  const second = await svc.search({ query: 'AI', platforms: ['zhihu'], limit: 5 })
  assert.equal(second.total, 0)
  assert.equal(second.statuses[0].error.code, 'NOT_LOGGED_IN')
  assert.equal(calls, 2)
})

test('M5.3 已登录但导航失败：按 NOT_LOGGED_IN 引导登录并关闭会话', async () => {
  let closed = false
  const page = {
    async goto() {
      throw Object.assign(new Error('navigation failed: net::ERR_CONNECTION_RESET'), { code: 'NAVIGATION_FAILED' })
    },
    async currentUrl() { return 'https://www.zhihu.com/search?type=content&q=AI' },
    async waitForFunction() {},
    async evaluate() { return [] },
    async close() { closed = true },
  }
  const browser = cdpBrowser(() => page)
  const accountRegistry = {
    get: () => ({
      meta: { id: 'zhihu', name: '知乎', loginUrl: 'https://www.zhihu.com/signin' },
      status: async () => ({ state: 'logged_in' }),
    }),
  }
  const svc = createSearchService({ searchRegistry: createRegistry(loginSearchAdapters), browser, accountRegistry, timeoutMs: 5000 })
  const out = await svc.search({ query: 'AI', platforms: ['zhihu'], limit: 3 })
  assert.equal(out.statuses[0].error.code, 'NOT_LOGGED_IN')
  assert.equal(out.statuses[0].error.loginUrl, 'https://www.zhihu.com/signin')
  assert.equal(closed, true)
})

test('M5.3 已登录但页面是登录墙：X 不把登录提示当内容', async () => {
  let closed = false
  const page = {
    async goto() {},
    async currentUrl() { return 'https://x.com/openai/status/1' },
    async waitForFunction() {},
    async evaluate(script) {
      if (script.includes('const password')) return { wall: true, reason: 'login prompt text' }
      return { source: 'dom', id: '1', text: 'Log in to X', title: 'X' }
    },
    async close() { closed = true },
  }
  const browser = cdpBrowser(() => page)
  const accountRegistry = {
    get: () => ({
      meta: { id: 'x', name: 'X', loginUrl: 'https://x.com/i/flow/login' },
      status: async () => ({ state: 'logged_in' }),
    }),
  }
  const svc = createReadService({ readRegistry: createRegistry(loginReadAdapters), browser, accountRegistry, timeoutMs: 5000, lookup: async () => [{ address: '93.184.216.34' }] })
  await assert.rejects(
    () => svc.read({ url: 'https://x.com/openai/status/1' }),
    (e) => e.code === 'NOT_LOGGED_IN' && e.details?.loginUrl === 'https://x.com/i/flow/login',
  )
  assert.equal(closed, true)
})

test('M5.3 公众号历史页登录墙：ReadService 保留 loginUrl', async () => {
  let closed = false
  const page = {
    async goto() {},
    async currentUrl() { return 'https://mp.weixin.qq.com/mp/profile_ext?action=home&__biz=abc' },
    async waitForFunction() {},
    async evaluate(script) {
      if (script.includes('const password')) return { wall: false, reason: null }
      return { title: '公众号', items: [], loginWall: true }
    },
    async close() { closed = true },
  }
  const browser = cdpBrowser(() => page)
  const accountRegistry = {
    get: () => ({
      meta: { id: 'wechat', name: '公众号', loginUrl: 'https://mp.weixin.qq.com/' },
      status: async () => ({ state: 'logged_in' }),
    }),
  }
  const svc = createReadService({ readRegistry: createRegistry(loginReadAdapters), browser, accountRegistry, timeoutMs: 5000 })
  await assert.rejects(
    () => svc.read({ url: 'https://mp.weixin.qq.com/mp/profile_ext?action=home&__biz=abc' }),
    (e) => e.code === 'NOT_LOGGED_IN' && e.details?.loginUrl === 'https://mp.weixin.qq.com/',
  )
  assert.equal(closed, true)
})

test('M5.3 搜索翻页按 limit*page 扩大单源取数上限', async () => {
  let seenLimit = null
  const adapter = {
    meta: { id: 'zhihu.search', platform: 'zhihu', kind: 'search', name: '知乎', auth: 'none', capabilities: ['search'] },
    async search(_query, opts) {
      seenLimit = opts.limit
      return Array.from({ length: 6 }, (_, i) => ({
        nativeId: String(i + 1), url: `https://www.zhihu.com/question/${i + 1}`, kind: 'question',
        title: `AI ${i + 1}`, summary: 's', authorName: 'a', raw: {},
      }))
    },
  }
  const svc = createSearchService({ searchRegistry: createRegistry([adapter]), timeoutMs: 5000 })
  const out = await svc.search({ query: 'AI', platforms: ['zhihu'], limit: 3, page: 2 })
  assert.equal(seenLimit, 6)
  assert.equal(out.total, 6)
  assert.equal(out.items.length, 3)
})

test('M5.3 B站空间公开读取不依赖登录态，收藏仍要求登录', async () => {
  let closed = false
  const page = {
    async goto() {},
    async currentUrl() { return 'https://space.bilibili.com/123' },
    async waitForFunction() {},
    async evaluate(script) {
      if (script.includes('const password')) return { wall: false, reason: null }
      return {
        title: '测试UP主的个人空间',
        name: '测试UP主',
        bio: '签名',
        items: [{ url: 'https://www.bilibili.com/video/BV1xx411c7mD', title: '公开视频' }],
      }
    },
    async close() { closed = true },
  }
  const browser = cdpBrowser(() => page)
  const svc = createReadService({ readRegistry: createRegistry(loginReadAdapters), browser, timeoutMs: 5000 })
  const out = await svc.read({ url: 'https://space.bilibili.com/123' })
  assert.equal(out.title, '测试UP主 的B站空间')
  assert.match(out.content, /公开视频/)
  assert.equal(closed, true)

  await assert.rejects(
    () => svc.read({ url: 'https://space.bilibili.com/123/favlist' }),
    (e) => e.code === 'NOT_LOGGED_IN',
  )
})

test('M5.3 导航守卫拒绝私网、非白名单域名、可疑端口并放行平台子域名', async () => {
  const lookup = async () => [{ address: '93.184.216.34' }]
  await assert.rejects(() => guardNavigationUrl('http://127.0.0.1/private', { platform: 'zhihu', lookup }), (e) => e.code === 'INVALID_INPUT')
  await assert.rejects(() => guardNavigationUrl('https://zhihu.com.evil.example/question/1', { platform: 'zhihu', lookup }), (e) => e.code === 'INVALID_INPUT')
  await assert.rejects(() => guardNavigationUrl('https://www.zhihu.com:8443/question/1', { platform: 'zhihu', lookup }), (e) => e.code === 'INVALID_INPUT')
  await assert.rejects(() => guardNavigationUrl('javascript:alert(1)', { platform: 'zhihu', lookup }), (e) => e.code === 'INVALID_INPUT')
  const ok = await guardNavigationUrl('https://www.zhihu.com/question/1', { platform: 'zhihu', lookup })
  assert.equal(ok.hostname, 'www.zhihu.com')
})

test('M5.3 浏览器请求前守卫：文档白名单外/私网请求在发出前被阻断', async () => {
  const sent = []
  let listener = null
  const connection = {
    on(method, handler) {
      assert.equal(method, 'Fetch.requestPaused')
      listener = handler
      return () => {}
    },
  }
  const rawPage = {
    sessionId: 'session-1',
    browser: { connection },
    async send(method, params) { sent.push([method, params]); return {} },
  }
  // 真实运行时 browser.newSession() 返回 createPageSession 门面；测试必须走同一层，
  // 否则会掩盖“门面缺少 browser/send 导致守卫静默降级”的假阳性。
  const page = createPageSession(rawPage, { platform: 'zhihu' })
  assert.equal(page.send, undefined)
  const lookup = async () => [{ address: '93.184.216.34', family: 4 }]
  const guard = await installRequestGuard(page, { platform: 'zhihu', lookup })
  assert.equal(sent[0][0], 'Fetch.enable')
  await listener({
    sessionId: 'session-1',
    params: { requestId: 'r1', resourceType: 'Document', request: { url: 'https://www.zhihu.com/question/1' } },
  })
  await guard.flush()
  assert.deepEqual(sent.at(-1), ['Fetch.continueRequest', { requestId: 'r1' }])
  await listener({
    sessionId: 'session-1',
    params: { requestId: 'r2', resourceType: 'Document', request: { url: 'http://127.0.0.1/admin' } },
  })
  await guard.flush()
  assert.equal(sent.at(-1)[0], 'Fetch.failRequest')
  assert.equal((await guard.takeBlocked()).code, 'INVALID_INPUT')
  await guard.close()
  assert.equal(sent.at(-1)[0], 'Fetch.disable')
})

test('M5.3 守卫延迟阻断：takeBlocked 等待在途请求完成后再返回阻断错误', async () => {
  const sent = []
  let listener = null
  const rawPage = {
    sessionId: 'session-delayed',
    browser: {
      connection: {
        on(method, handler) {
          assert.equal(method, 'Fetch.requestPaused')
          listener = handler
          return () => {}
        },
      },
    },
    async send(method, params) { sent.push([method, params]); return {} },
  }
  const page = createPageSession(rawPage, { platform: 'zhihu' })
  let resolveLookup = null
  const lookup = () => new Promise((resolve) => { resolveLookup = resolve })
  const guard = await installRequestGuard(page, { platform: 'zhihu', lookup })
  listener({
    sessionId: 'session-delayed',
    params: { requestId: 'r-delayed', resourceType: 'Image', request: { url: 'https://cdn.example/a.png' } },
  })
  const waiting = guard.takeBlocked()
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.equal(resolveLookup !== null, true, '守卫应已发起异步地址校验')
  resolveLookup([{ address: '127.0.0.1', family: 4 }])
  const blocked = await waiting
  assert.equal(blocked.code, 'INVALID_INPUT')
  assert.deepEqual(sent.at(-1), ['Fetch.failRequest', { requestId: 'r-delayed', errorReason: 'BlockedByClient' }])
  await guard.close()
})

test('M5.3 守卫 Fetch.disable 失败时向调用方显式报错', async () => {
  const sent = []
  const rawPage = {
    sessionId: 'session-disable',
    browser: { connection: { on() { return () => {} } } },
    async send(method, params) {
      sent.push([method, params])
      if (method === 'Fetch.disable') throw new Error('disable failed')
      return {}
    },
  }
  const page = createPageSession(rawPage, { platform: 'zhihu' })
  const guard = await installRequestGuard(page, { platform: 'zhihu', lookup: async () => [{ address: '93.184.216.34', family: 4 }] })
  await assert.rejects(() => guard.close(), (e) => e.code === 'BROWSER_UNAVAILABLE')
  assert.equal(sent.at(-1)[0], 'Fetch.disable')
  await guard.close()
})

test('M5.3 浏览器守卫缺少 CDP 能力时失败关闭：不导航、关闭会话并返回 BROWSER_UNAVAILABLE', async () => {
  let navigated = false
  let closed = false
  const page = {
    async goto() { navigated = true },
    async currentUrl() { return 'https://www.zhihu.com/question/1/answer/2' },
    async waitForFunction() {},
    async evaluate() { return {} },
    async close() { closed = true },
  }
  const browser = { async newSession() { return page } }
  const accountRegistry = {
    get: () => ({
      meta: { id: 'zhihu', name: '知乎', loginUrl: 'https://www.zhihu.com/signin' },
      status: async () => ({ state: 'logged_in' }),
    }),
  }
  const svc = createReadService({ readRegistry: createRegistry(loginReadAdapters), browser, accountRegistry, timeoutMs: 5000, lookup: async () => [{ address: '93.184.216.34' }] })
  await assert.rejects(
    () => svc.read({ url: 'https://www.zhihu.com/question/1/answer/2' }),
    (e) => e.code === 'BROWSER_UNAVAILABLE',
  )
  assert.equal(navigated, false)
  assert.equal(closed, true)
})

test('M5.3 浏览器 Fetch.enable 失败时失败关闭：不导航、关闭会话并返回 BROWSER_UNAVAILABLE', async () => {
  let navigated = false
  let closed = false
  const page = attachCdp({
    async goto() { navigated = true },
    async currentUrl() { return 'https://www.zhihu.com/question/1/answer/2' },
    async waitForFunction() {},
    async evaluate() { return {} },
    async close() { closed = true },
  }, { failEnable: true })
  const browser = { async newSession() { return page } }
  const accountRegistry = {
    get: () => ({
      meta: { id: 'zhihu', name: '知乎', loginUrl: 'https://www.zhihu.com/signin' },
      status: async () => ({ state: 'logged_in' }),
    }),
  }
  const svc = createReadService({ readRegistry: createRegistry(loginReadAdapters), browser, accountRegistry, timeoutMs: 5000, lookup: async () => [{ address: '93.184.216.34' }] })
  await assert.rejects(
    () => svc.read({ url: 'https://www.zhihu.com/question/1/answer/2' }),
    (e) => e.code === 'BROWSER_UNAVAILABLE',
  )
  assert.equal(navigated, false)
  assert.equal(closed, true)
})

test('M5.3 搜索落地 URL 非平台白名单：返回 INVALID_INPUT 且关闭会话', async () => {
  let closed = false
  const page = {
    async goto() {},
    async currentUrl() { return 'https://evil.example/search?q=AI' },
    async waitForFunction() {},
    async evaluate() { return [] },
    async close() { closed = true },
  }
  const browser = cdpBrowser(() => page)
  const accountRegistry = {
    get: () => ({
      meta: { id: 'zhihu', name: '知乎', loginUrl: 'https://www.zhihu.com/signin' },
      status: async () => ({ state: 'logged_in' }),
    }),
  }
  const svc = createSearchService({ searchRegistry: createRegistry(loginSearchAdapters), browser, accountRegistry, timeoutMs: 5000, lookup: async () => [{ address: '93.184.216.34' }] })
  const out = await svc.search({ query: 'AI', platforms: ['zhihu'], limit: 3 })
  assert.equal(out.statuses[0].error.code, 'INVALID_INPUT')
  assert.equal(closed, true)
})

test('M5.3 搜索页即使登录状态显示 logged_in，出现登录墙也按 NOT_LOGGED_IN 处理', async () => {
  let closed = false
  const page = {
    async goto() {},
    async currentUrl() { return 'https://www.zhihu.com/search?type=content&q=AI' },
    async waitForFunction() {},
    async evaluate(script) {
      if (script.includes('const password')) return { wall: true, reason: 'login prompt text' }
      return []
    },
    async close() { closed = true },
  }
  const browser = cdpBrowser(() => page)
  const accountRegistry = {
    get: () => ({
      meta: { id: 'zhihu', name: '知乎', loginUrl: 'https://www.zhihu.com/signin' },
      status: async () => ({ state: 'logged_in' }),
    }),
  }
  const svc = createSearchService({ searchRegistry: createRegistry(loginSearchAdapters), browser, accountRegistry, timeoutMs: 5000, lookup: async () => [{ address: '93.184.216.34' }] })
  const out = await svc.search({ query: 'AI', platforms: ['zhihu'], limit: 3 })
  assert.equal(out.statuses[0].error.code, 'NOT_LOGGED_IN')
  assert.equal(out.statuses[0].error.loginUrl, 'https://www.zhihu.com/signin')
  assert.equal(closed, true)
})
