import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeRawItems } from '../lib/adapters/normalizer.js'
import * as sspai from '../lib/adapters/sources/sspai/index.js'
import * as github from '../lib/adapters/sources/github/index.js'
import * as bluesky from '../lib/adapters/sources/bluesky/index.js'
import * as mastodon from '../lib/adapters/sources/mastodon/index.js'
import * as xueqiu from '../lib/adapters/sources/xueqiu/index.js'
import * as rsshub from '../lib/adapters/sources/rsshub/index.js'

const NOW = '2026-01-01T00:00:00.000Z'

test('原生热榜 sspai.hot：字段/统计/封面/归一化', async () => {
  let seenUrl = ''
  const raw = await sspai.hot({ http: { async get(url) {
    seenUrl = url
    return { json: { data: [{
      id: 42, title: '少数派文章', summary: '摘要', view_count: '1.2万', like_count: 7, comment_count: 2,
      released_time: 1700000000, author: { nickname: '作者' }, banner: 'banner.jpg',
    }] } }
  } } })
  assert.match(seenUrl, /sspai\.com\/api\/v1\/article\/tag\/page\/get\?limit=30&offset=0&tag=/)
  assert.equal(raw.length, 1)
  assert.deepEqual(raw[0].stats, { views: 12000, likes: 7, comments: 2 })
  assert.equal(raw[0].coverUrl, 'https://cdn.sspai.com/banner.jpg')
  assert.equal(raw[0].authorName, '作者')
  const rows = normalizeRawItems(raw, 'sspai', NOW)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].title, '少数派文章')
  assert.match(rows[0].stats_json, /"views":12000/)
})

test('原生热榜 github.trending：星标解析与空响应失败', async () => {
  const html = `<article class="Box-row">
    <h2><a href="/owner/repo"> owner / repo </a></h2>
    <p> A great repo </p>
    <a href="/owner/repo/stargazers"> 1,234 </a>
  </article>`
  const raw = await github.hot({ http: { async get() { return { text: html } } } })
  assert.equal(raw.length, 1)
  assert.equal(raw[0].nativeId, '/owner/repo')
  assert.equal(raw[0].url, 'https://github.com/owner/repo')
  assert.equal(raw[0].title, 'owner / repo')
  assert.equal(raw[0].stats.stars, 1234)
  await assert.rejects(
    () => github.hot({ http: { async get() { return { text: '<html></html>' } } } }),
    (e) => e.code === 'PARSE_ERROR',
  )
})

test('原生热榜 bluesky.hot / mastodon.hot：字段与统计', async () => {
  const bsky = await bluesky.hot({ http: { async get() { return { json: { topics: [{ topic: 'AI 工具', displayName: 'AI Tools', description: 'desc' }] } } } } })
  assert.equal(bsky.length, 1)
  assert.equal(bsky[0].nativeId, 'AI 工具')
  assert.equal(bsky[0].url, `https://bsky.app/search?q=${encodeURIComponent('AI 工具')}`)

  const masto = await mastodon.hot({ http: { async get() { return { json: [{
    id: 'm1', url: 'https://mastodon.social/@a/1', content: '<p>Hello <b>world</b></p>',
    account: { display_name: 'Alice', username: 'alice' }, created_at: '2026-01-01T00:00:00.000Z',
    favourites_count: 9, replies_count: 2, reblogs_count: 3,
  }, { id: 'm2' }] } } } })
  assert.equal(masto.length, 1)
  assert.equal(masto[0].title, 'Hello world')
  assert.equal(masto[0].kind, 'post')
  assert.deepEqual(masto[0].stats, { likes: 9, comments: 2, shares: 3 })
})

test('原生热榜 xueqiu.hot：首页 cookie + 热股接口契约', async () => {
  const calls = []
  const raw = await xueqiu.hot({ http: { async get(url, opts = {}) {
    calls.push([url, opts.headers])
    if (url.includes('xueqiu.com/hq')) return { headers: { 'set-cookie': ['xq_a_token=abc; Path=/', 'u=1; Path=/'] }, json: {} }
    return { json: { data: { items: [
      { code: 'SH600000', name: '浦发银行', percent: 1.5, ad: false },
      { code: 'SH600001', name: '广告', percent: 9.9, ad: true },
    ] } } }
  } } })
  assert.equal(calls.length, 2)
  assert.equal(calls[1][1].cookie, 'xq_a_token=abc; u=1')
  assert.equal(raw.length, 1)
  assert.equal(raw[0].nativeId, 'SH600000')
  assert.deepEqual(raw[0].stats, { percent: 1.5 })
  assert.equal(raw[0].url, 'https://xueqiu.com/s/SH600000')
})

test('原生热榜 rsshub.hot：未配置/非法 URL/空 feed/正常 feed 分支', async () => {
  await assert.rejects(() => rsshub.hot({ config: {}, http: {} }), (e) => e.code === 'INVALID_INPUT')
  await assert.rejects(() => rsshub.hot({ config: { rsshubUrl: 'not a url' }, http: {} }), (e) => e.code === 'INVALID_INPUT')
  await assert.rejects(() => rsshub.hot({ config: { rsshubUrl: 'file:///etc/passwd' }, http: {} }), (e) => e.code === 'INVALID_INPUT')
  assert.equal(rsshub.feedUrl({ rsshubUrl: 'https://rss.example.com/' }), 'https://rss.example.com/github/trending')
  assert.equal(rsshub.feedUrl({ rsshubUrl: 'https://rss.example.com/custom/feed' }), 'https://rss.example.com/custom/feed')

  const emptyXml = '<rss><channel></channel></rss>'
  await assert.rejects(
    () => rsshub.hot({ config: { rsshubUrl: 'https://rss.example.com/' }, http: { async get() { return { text: emptyXml } } } }),
    (e) => e.code === 'PARSE_ERROR',
  )
  const xml = `<rss><channel><item>
    <title>RSS Article</title><link>https://example.com/a</link><guid>abc</guid>
    <pubDate>Wed, 01 Jan 2026 00:00:00 GMT</pubDate><description>summary</description>
  </item></channel></rss>`
  const raw = await rsshub.hot({ config: { rsshubUrl: 'https://rss.example.com/' }, http: { async get() { return { text: xml } } } })
  assert.equal(raw.length, 1)
  assert.equal(raw[0].nativeId, 'abc')
  assert.equal(raw[0].title, 'RSS Article')
  assert.equal(raw[0].url, 'https://example.com/a')
  assert.equal(raw[0].summary, 'summary')
})
