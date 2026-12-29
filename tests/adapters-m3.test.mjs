import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { searchAdapters } from '../lib/adapters/sources/search/index.js'
import { readAdapters } from '../lib/adapters/sources/read/index.js'
import { normalizeRawItems } from '../lib/adapters/normalizer.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const NOW = '2026-01-01T00:00:00.000Z'
const fieldPick = (r) => ({
  id: r.id, platform: r.platform, native_id: r.native_id, kind: r.kind, url: r.url,
  canonical_url: r.canonical_url, title: r.title, summary: r.summary, author_name: r.author_name,
  stats_json: r.stats_json, published_at: r.published_at, fetched_at: r.fetched_at, content_hash: r.content_hash,
})
const readFieldPick = (r) => ({ ...fieldPick(r), cover_path: r.cover_path ?? null })

function fixture(id) {
  return JSON.parse(fs.readFileSync(path.join(root, 'fixtures', id, 'capture.json'), 'utf8'))
}
function makeHttp(id) {
  const calls = fixture(id).calls
  const find = (method, url) => {
    const c = calls.find((x) => x.method === method && x.url === url)
    if (!c) throw new Error(`missing fixture: ${method} ${url}`)
    let json = null
    try { json = JSON.parse(c.text) } catch { /* HTML */ }
    return { status: c.status, text: c.text, json }
  }
  return { get: async (url) => find('GET', url), postJson: async (url) => find('POST', url) }
}
const ctx = { signal: new AbortController().signal, config: {}, logger: null }

function attachCdp(page, { failEnable = false } = {}) {
  if (page.browser?.connection) return page
  const listeners = new Map()
  page.sessionId = 'test-session'
  page.browser = { connection: { on(method, handler) { listeners.set(method, handler); return () => listeners.delete(method) } } }
  page.send = async (method) => {
    if (method === 'Fetch.enable' && failEnable) throw new Error('Fetch.enable failed')
    return {}
  }
  return page
}

for (const ad of searchAdapters) {
  if (ad.meta.id === 'xueqiu.search' || ad.meta.id === 'wechat.search') continue
  test(`search fixture: ${ad.meta.id}`, async () => {
    assert.ok(fs.existsSync(path.join(root, 'fixtures', ad.meta.id, 'capture.json')))
    const raw = (await ad.search('AI', { limit: 3, signal: ctx.signal }, { http: makeHttp(ad.meta.id) })).slice(0, 2)
    assert.ok(raw.length >= 1, 'should produce at least one item')
    assert.deepEqual(normalizeRawItems(raw, ad.meta.platform, NOW).map(fieldPick), JSON.parse(fs.readFileSync(path.join(root, 'fixtures', ad.meta.id, 'expected.json'), 'utf8')))
  })
}

test('search fixture: xueqiu.search 登录墙错误码=NOT_LOGGED_IN', async () => {
  const ad = searchAdapters.find((a) => a.meta.id === 'xueqiu.search')
  await assert.rejects(() => ad.search('AI', {}, { http: { get: async () => ({ status: 200, text: '{}', json: { error_code: 400016, error_description: '遇到错误，请刷新页面或者重新登录帐号后再试' } }) } }), (e) => e.code === 'NOT_LOGGED_IN')
})

for (const ad of readAdapters) {
  test(`read fixture: ${ad.meta.id}`, async () => {
    const exp = JSON.parse(fs.readFileSync(path.join(root, 'fixtures', ad.meta.id, 'expected.json'), 'utf8'))
    const raw = await ad.read(exp[0].url, { http: makeHttp(ad.meta.id), signal: ctx.signal, config: {} })
    assert.deepEqual(normalizeRawItems([raw], ad.meta.platform, NOW).map(readFieldPick), exp)
  })
}

test('read fixture: youtube.read 有 captions（subtitleSource=youtube）', async () => {
  const exp = JSON.parse(fs.readFileSync(path.join(root, 'fixtures', 'youtube.read', 'expected.json'), 'utf8'))
  const raw = await readAdapters.find((a) => a.meta.id === 'youtube.read').read(exp[0].url, { http: makeHttp('youtube.read'), signal: ctx.signal, config: {} })
  assert.equal(raw.subtitleSource, 'youtube')
  assert.match(raw.bodyMd, /Hello YouTube captions/)
})

test('fixture 覆盖率：10 个 HTTP 搜索 + 12 阅读全部有独立 capture+expected；公众号搜索用浏览器单列', () => {
  assert.equal(searchAdapters.length, 11)
  assert.equal(readAdapters.length, 12)
  const dirs = fs.readdirSync(path.join(root, 'fixtures'))
  for (const ad of [...searchAdapters, ...readAdapters]) {
    if (ad.meta.id === 'wechat.search') continue
    assert.ok(dirs.includes(ad.meta.id), ad.meta.id)
    assert.ok(fs.existsSync(path.join(root, 'fixtures', ad.meta.id, 'expected.json')), ad.meta.id)
  }
})

test('search adapter: wechat.search 为公开源（不要求登录），缺浏览器报 BROWSER_UNAVAILABLE', async () => {
  const ad = searchAdapters.find((a) => a.meta.id === 'wechat.search')
  assert.equal(ad.meta.auth, 'none')
  assert.equal(ad.meta.platform, 'wechat')
  const rss = '<rss><channel><item><title>Ignore Me</title><link>https://news.google.com/rss/articles/abc</link></item></channel></rss>'
  await assert.rejects(
    () => ad.search('AI', { limit: 3 }, { http: { get: async () => ({ status: 200, text: rss }) } }),
    (e) => e.code === 'BROWSER_UNAVAILABLE',
  )
})

test('search adapter: wechat.search 从 Google News RSS 解析真实 mp.weixin 链接并跳过 captcha', async () => {
  const ad = searchAdapters.find((a) => a.meta.id === 'wechat.search')
  const rss = `<?xml version="1.0"?><rss><channel>
    <item><title>后AI 时代最重要的问题 - 微信公众平台 - 微信公众平台</title><link>https://news.google.com/rss/articles/one</link><description>&lt;a&gt;AI 后时代&lt;/a&gt;</description><pubDate>Tue, 23 Dec 2025 10:00:00 GMT</pubDate></item>
    <item><title>Captcha 文章 - 微信公众平台</title><link>https://news.google.com/rss/articles/two</link></item>
    <item><title>第二篇 AI 文章 - 微信公众平台</title><link>https://news.google.com/rss/articles/three</link></item>
  </channel></rss>`
  const finals = [
    'https://mp.weixin.qq.com/s?__biz=MzA1&mid=100&idx=1&sn=aaa',
    'https://mp.weixin.qq.com/mp/wappoc_appmsgcaptcha?poc_token=xyz',
    'https://mp.weixin.qq.com/s/bbb',
  ]
  let visit = 0
  let current = ''
  const page = attachCdp({
    async goto() { current = finals[visit++] ?? 'https://news.google.com/' },
    async currentUrl() { return current },
    async close() {},
  })
  const rows = await ad.search('AI', { limit: 5 }, {
    http: { get: async () => ({ status: 200, text: rss }) },
    browser: { newSession: async () => page },
    lookup: async () => [{ address: '93.184.216.34', family: 4 }],
  })
  assert.equal(rows.length, 2)
  assert.equal(rows[0].url, finals[0])
  assert.equal(rows[0].title, '后AI 时代最重要的问题')
  assert.equal(rows[1].url, finals[2])
  assert.equal(rows[1].title, '第二篇 AI 文章')
})

test('search adapter: wechat.search 缺少 CDP 守卫能力时失败关闭，不导航且关闭会话', async () => {
  const ad = searchAdapters.find((a) => a.meta.id === 'wechat.search')
  const rss = '<rss><channel><item><title>AI</title><link>https://news.google.com/rss/articles/abc</link></item></channel></rss>'
  let navigated = false
  let closed = false
  const page = {
    async goto() { navigated = true },
    async currentUrl() { return 'https://news.google.com/' },
    async close() { closed = true },
  }
  await assert.rejects(
    () => ad.search('AI', { limit: 1 }, {
      http: { get: async () => ({ status: 200, text: rss }) },
      browser: { newSession: async () => page },
      lookup: async () => [{ address: '93.184.216.34', family: 4 }],
    }),
    (e) => e.code === 'BROWSER_UNAVAILABLE',
  )
  assert.equal(navigated, false)
  assert.equal(closed, true)
})

test('search adapter: wechat.search Fetch.enable 失败时失败关闭，不导航且关闭会话', async () => {
  const ad = searchAdapters.find((a) => a.meta.id === 'wechat.search')
  const rss = '<rss><channel><item><title>AI</title><link>https://news.google.com/rss/articles/abc</link></item></channel></rss>'
  let navigated = false
  let closed = false
  const page = attachCdp({
    async goto() { navigated = true },
    async currentUrl() { return 'https://news.google.com/' },
    async close() { closed = true },
  }, { failEnable: true })
  await assert.rejects(
    () => ad.search('AI', { limit: 1 }, {
      http: { get: async () => ({ status: 200, text: rss }) },
      browser: { newSession: async () => page },
      lookup: async () => [{ address: '93.184.216.34', family: 4 }],
    }),
    (e) => e.code === 'BROWSER_UNAVAILABLE',
  )
  assert.equal(navigated, false)
  assert.equal(closed, true)
})
