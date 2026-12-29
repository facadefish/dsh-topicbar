import test from 'node:test'
import assert from 'node:assert/strict'
import { isValidAccountAdapter } from '../lib/ports/account-port.js'
import { accountAdapters, accountPlatforms, benchmarkPlatforms, getAccountAdapter, parsePublicTarget, PUBLIC_BENCHMARK_META, publicBenchmarkPlatforms, fetchPublicBenchmark } from '../lib/accounts/index.js'
import { normalizeWorkList } from '../lib/accounts/common.js'

test('M5.2 account adapter inventory: 8 platforms, 7 benchmark + kuaishou login-only', () => {
  assert.deepEqual(new Set(accountPlatforms), new Set(['bilibili', 'zhihu', 'weibo', 'xiaohongshu', 'douyin', 'wechat', 'x', 'kuaishou']))
  assert.equal(accountPlatforms.length, 8)
  assert.equal(benchmarkPlatforms.length, 7)
  assert.equal(accountAdapters.length, 8)
  assert.equal(getAccountAdapter('kuaishou').meta.loginOnly, true)
  for (const a of accountAdapters) {
    assert.ok(isValidAccountAdapter(a), `${a.meta.id} 不满足 AccountPort 契约`)
    assert.ok(a.meta.name)
  }
})

test('M5.2 kuaishou is login-only and does not expose profile/works capability', () => {
  const a = getAccountAdapter('kuaishou')
  assert.equal(a.meta.capabilities.profile, false)
  assert.equal(a.meta.capabilities.works, false)
})

test('M5.2 generic account adapter degrades unknown login state honestly', async () => {
  const a = getAccountAdapter('weibo')
  const ctx = {
    page: {
      async goto() {},
      async evaluate() { return { url: 'https://weibo.com/', loginUrl: false, loginWord: false, avatar: false } },
    },
  }
  const s = await a.status(ctx)
  assert.equal(s.state, 'unknown')
  assert.equal(s.confidence, 'low')
})

function sequencePage(responses, { currentUrl = '' } = {}) {
  let i = 0
  return {
    async goto(url) { return { url } },
    async currentUrl() { return currentUrl },
    async evaluate() { return responses[i++] },
  }
}

const WEIBO_LOGGED_IN = {
  url: 'https://weibo.com/', uid: '123', loginUrl: false, loginWord: false, avatar: true,
  api: { ok: true, httpStatus: 200, uid: '123', screenName: '测试号', avatar: 'https://img/a.jpg', followers: 100, following: 20, posts: 5 },
}

test('M5.2 weibo profile/works return AccountProfile and RawItem[]', async () => {
  const a = getAccountAdapter('weibo')
  assert.equal(a.meta.auth, 'login')
  assert.equal(a.meta.rateProfile, 'account')
  const profile = await a.profile({
    page: sequencePage([
      WEIBO_LOGGED_IN,
      { api: { httpStatus: 200, id: '123', screenName: '测试号', description: '简介', followers: '1.2万', following: 20, posts: 30, verified: true, profileUrl: 'https://weibo.com/u/123' }, dom: {} },
    ]),
  })
  assert.equal(profile.nativeId, '123')
  assert.equal(profile.displayName, '测试号')
  assert.equal(profile.followers, 12000)
  assert.equal(profile.verified, true)

  const works = await a.works({
    page: sequencePage([
      WEIBO_LOGGED_IN,
      { ok: true, httpStatus: 200, items: [{ id: 'm1', text: '作品一', created_at: '2026-12-26T10:00:00.000Z', attitudes_count: 10, comments_count: 2, reposts_count: 3, authorName: '测试号' }] },
    ]),
  })
  assert.equal(works.length, 1)
  assert.equal(works[0].platform, 'weibo')
  assert.equal(works[0].nativeId, 'm1')
  assert.equal(works[0].kind, 'post')
  assert.equal(works[0].url, 'https://weibo.com/123/m1')
  assert.equal(works[0].stats.likes, 10)
  assert.equal(works[0].stats.comments, 2)
  assert.equal(works[0].stats.shares, 3)
})

test('M5.2 weibo works paginates across pages to 20 unique items', async () => {
  const a = getAccountAdapter('weibo')
  const precomputedStatus = { state: 'logged_in', account: { uid: '123', screenName: '测试号', avatar: '' } }
  const make = (start, count) => Array.from({ length: count }, (_, i) => ({
    id: `w${start + i}`,
    text: `微博 ${start + i}`,
    created_at: '2026-12-26T10:00:00.000Z',
    attitudes_count: i,
  }))
  const page1 = make(1, 10)
  const page2 = [page1[0], ...make(11, 9)]
  const page3 = make(21, 1)
  const calls = []
  const page = {
    async evaluate(expr) {
      const match = /&page=(\d+)/.exec(expr)
      const pageNo = Number(match?.[1])
      calls.push(pageNo)
      return { ok: true, httpStatus: 200, items: pageNo === 1 ? page1 : pageNo === 2 ? page2 : page3 }
    },
  }
  const works = await a.works({ page }, { precomputedStatus, limit: 20 })
  assert.equal(works.length, 20)
  assert.deepEqual(calls, [1, 2, 3])
  assert.equal(new Set(works.map((w) => w.nativeId)).size, 20)
  assert.equal(works[19].nativeId, 'w21')
})

test('M5.2 weibo works stops when the next page adds no new ids', async () => {
  const a = getAccountAdapter('weibo')
  const precomputedStatus = { state: 'logged_in', account: { uid: '123', screenName: '测试号', avatar: '' } }
  const items = Array.from({ length: 10 }, (_, i) => ({
    id: `w${i + 1}`,
    text: `微博 ${i + 1}`,
    created_at: '2026-12-26T10:00:00.000Z',
  }))
  const calls = []
  const page = {
    async evaluate(expr) {
      const pageNo = Number(/&page=(\d+)/.exec(expr)?.[1])
      calls.push(pageNo)
      return { ok: true, httpStatus: 200, items }
    },
  }
  const works = await a.works({ page }, { precomputedStatus, limit: 20 })
  assert.equal(works.length, 10)
  assert.deepEqual(calls, [1, 2])
})

test('M5.2 xiaohongshu profile/works normalize note items and dedupe', async () => {
  const a = getAccountAdapter('xiaohongshu')
  const status = {
    url: 'https://www.xiaohongshu.com/explore', uid: 'u1', loggedIn: true, nickname: '小红',
    avatarUrl: 'https://img/xhs.jpg', redId: 'red1', desc: '简介', fans: '2.5万', follows: 12, notesCount: 8,
    loginUrl: false, loginWord: false, avatar: true,
  }
  const profile = await a.profile({ page: sequencePage([status, { uid: 'u1', nickname: '小红', redId: 'red1', desc: '简介', fans: '2.5万', follows: 12, notesCount: 8 }]) })
  assert.equal(profile.nativeId, 'u1')
  assert.equal(profile.handle, 'red1')
  assert.equal(profile.followers, 25000)

  const works = await a.works({
    page: sequencePage([status, {
      stateItems: [{ id: 'n1', title: '笔记一', desc: '正文', type: 'normal', url: 'https://www.xiaohongshu.com/explore/n1', likes: '1.1万', authorName: '小红' }],
      domItems: [{ id: 'n1', title: '重复', url: 'https://www.xiaohongshu.com/explore/n1' }, { id: 'n2', title: 'DOM 笔记', url: 'https://www.xiaohongshu.com/explore/n2', likes: '34' }],
    }]),
  })
  assert.equal(works.length, 2)
  assert.equal(works[0].nativeId, 'n1')
  assert.equal(works[0].kind, 'note')
  assert.equal(works[0].stats.likes, 11000)
  assert.equal(works[1].nativeId, 'n2')
  assert.equal(works[1].stats.likes, 34)
})

test('M5.2 douyin profile/works normalize video works', async () => {
  const a = getAccountAdapter('douyin')
  const status = {
    url: 'https://www.douyin.com/', uid: 'd1', nickname: '抖音号', avatarUrl: 'https://img/dy.jpg',
    uniqueId: 'dy123', secUid: 'sec1', signature: '简介', followerCount: 5000, followingCount: 30, awemeCount: 12,
    loginUrl: false, loginWord: false, loginButton: false, avatar: true,
  }
  const profile = await a.profile({ page: sequencePage([status, { uid: 'd1', nickname: '抖音号', uniqueId: 'dy123', secUid: 'sec1', signature: '简介', followerCount: 5000, followingCount: 30, awemeCount: 12 }]) })
  assert.equal(profile.nativeId, 'd1')
  assert.equal(profile.handle, 'dy123')
  assert.equal(profile.profileUrl, 'https://www.douyin.com/user/sec1')

  const works = await a.works({
    page: sequencePage([status, {
      stateItems: [{ id: '7001', desc: '视频一', url: 'https://www.douyin.com/video/7001', likes: '1.2万', comments: 8, shares: 3, views: 99999, authorName: '抖音号' }],
      domItems: [],
    }], { currentUrl: 'https://www.douyin.com/user/sec1' }),
  })
  assert.equal(works.length, 1)
  assert.equal(works[0].kind, 'video')
  assert.equal(works[0].stats.likes, 12000)
  assert.equal(works[0].stats.views, 99999)
})

test('M5.2 x profile/works normalize tweets', async () => {
  const a = getAccountAdapter('x')
  const status = { url: 'https://x.com/home', loggedIn: true, handle: 'alice', profileHref: '/alice', loginUrl: false, loginWord: false, avatar: true, nickname: 'Alice' }
  const profile = await a.profile({ page: sequencePage([status, { handle: 'alice', displayName: 'Alice', bio: 'hello', avatarUrl: 'https://img/x.jpg', followers: '1.5K', following: '20', profileUrl: 'https://x.com/alice' }]) })
  assert.equal(profile.nativeId, 'alice')
  assert.equal(profile.displayName, 'Alice')
  assert.equal(profile.followers, 1500)
  assert.equal(profile.following, 20)

  const works = await a.works({
    page: sequencePage([status, [{ id: '9001', url: 'https://x.com/alice/status/9001', text: 'hello world', publishedAt: '2026-12-26T10:00:00.000Z', likes: '12', comments: '2', shares: '3', views: '1.2K' }]]),
  })
  assert.equal(works.length, 1)
  assert.equal(works[0].kind, 'post')
  assert.equal(works[0].stats.likes, 12)
  assert.equal(works[0].stats.views, 1200)
})

test('M5.2 bilibili wrapper returns RawItem[] from S3 works payload', async () => {
  const a = getAccountAdapter('bilibili')
  const page = {
    async currentUrl() { return 'https://www.bilibili.com/' },
    async goto() { return { url: 'https://www.bilibili.com/' } },
    async evaluate() {
      return {
        ok: true, httpStatus: 200, code: 0, total: 1, hasMore: false, offset: null,
        items: [{
          id_str: 'dyn1', type: 'DYNAMIC_TYPE_AV', author: { name: 'UP主', mid: '42', pub_ts: 1700000000 },
          descText: '动态正文', archive: { title: '视频标题', desc: '视频简介', jump_url: 'https://www.bilibili.com/video/BV1xx' },
          stat: { like: 5, comment: 2, forward: 1, coin: 0, favorite: 3 },
        }],
      }
    },
  }
  const works = await a.works({ page }, { limit: 5, precomputedStatus: { state: 'logged_in', account: { mid: '42' } } })
  assert.equal(Array.isArray(works), true)
  assert.equal(works.length, 1)
  assert.equal(works[0].platform, 'bilibili')
  assert.equal(works[0].kind, 'video')
  assert.equal(works[0].nativeId, 'dyn1')
  assert.equal(works[0].stats.likes, 5)
  assert.equal(works[0].stats.shares, 1)
  assert.equal(works[0].stats.favorites, 3)
})

test('M5.2 bilibili profile reads full public card/relation data', async () => {
  const a = getAccountAdapter('bilibili')
  const page = {
    async evaluate() {
      return {
        ok: true, httpStatus: 200, code: 0,
        card: { name: '测试UP', face: '//i0.hdslb.com/bfs/face/a.jpg', sign: '个人签名', fans: 1200, attention: 15, Official: { role: 1 } },
        relation: { follower: 1199, following: 16 },
        feedTotal: 25,
      }
    },
  }
  const profile = await a.profile({
    page,
    precomputedStatus: { state: 'logged_in', account: { mid: '42' } },
  })
  assert.equal(profile.platform, 'bilibili')
  assert.equal(profile.nativeId, '42')
  assert.equal(profile.displayName, '测试UP')
  assert.equal(profile.avatarUrl, 'https://i0.hdslb.com/bfs/face/a.jpg')
  assert.equal(profile.followers, 1200)
  assert.equal(profile.following, 15)
  assert.equal(profile.worksCount, 25)
  assert.equal(profile.verified, true)
})

test('M5.2 zhihu profile/works read member API fields', async () => {
  const a = getAccountAdapter('zhihu')
  const page = {
    async evaluate() {
      return {
        ok: true, httpStatus: 200,
        data: {
          id: 'u1', url_token: 'alice', name: '张三', avatar_url: 'https://img/z.jpg', headline: '知乎简介',
          follower_count: 88, following_count: 9, articles_count: 4, answer_count: 6, is_org: true,
        },
      }
    },
  }
  const status = { state: 'logged_in', account: { urlToken: 'alice', id: 'u1', name: '张三' } }
  const profile = await a.profile({ page, precomputedStatus: status })
  assert.equal(profile.platform, 'zhihu')
  assert.equal(profile.nativeId, 'u1')
  assert.equal(profile.handle, 'alice')
  assert.equal(profile.displayName, '张三')
  assert.equal(profile.followers, 88)
  assert.equal(profile.following, 9)
  assert.equal(profile.worksCount, 10)
  assert.equal(profile.verified, true)

  const works = await a.works({
    page: {
      async evaluate() {
        return {
          ok: true, httpStatus: 200, paging: { is_end: true },
          items: [{ id: 'a1', title: '文章一', excerpt: '摘要', created: 1700000000, voteup_count: 7, comment_count: 2, authorName: '张三', urlToken: 'alice' }],
        }
      },
    },
  }, { limit: 5, precomputedStatus: status })
  assert.equal(Array.isArray(works), true)
  assert.equal(works.length, 1)
  assert.equal(works[0].platform, 'zhihu')
  assert.equal(works[0].nativeId, 'a1')
  assert.equal(works[0].stats.likes, 7)
})

function pagedPage(responses, { currentUrl = '' } = {}) {
  let i = 0
  return {
    async goto(url) { return { url } },
    async currentUrl() { return currentUrl },
    async waitForFunction() { return true },
    async evaluate(expr) {
      if (typeof expr === 'string' && expr.includes('scrollTo')) return 0
      return responses[i++]
    },
  }
}

test('M5.2 xiaohongshu works paginates until limit or hasMore=false', async () => {
  const a = getAccountAdapter('xiaohongshu')
  const status = { state: 'logged_in', account: { uid: 'u1', nickname: '小红', avatarUrl: 'https://img/x.jpg' } }
  const page = pagedPage([
    { stateItems: [{ id: 'n1', title: '笔记一', url: 'https://www.xiaohongshu.com/explore/n1' }, { id: 'n2', title: '笔记二', url: 'https://www.xiaohongshu.com/explore/n2' }], domItems: [], hasMore: true },
    { stateItems: [{ id: 'n2', title: '重复', url: 'https://www.xiaohongshu.com/explore/n2' }, { id: 'n3', title: '笔记三', url: 'https://www.xiaohongshu.com/explore/n3' }], domItems: [], hasMore: false },
  ])
  const works = await a.works({ page }, { limit: 3, precomputedStatus: status })
  assert.deepEqual(works.map((w) => w.nativeId), ['n1', 'n2', 'n3'])
})

test('M5.2 douyin works paginates until limit or hasMore=false', async () => {
  const a = getAccountAdapter('douyin')
  const status = { state: 'logged_in', account: { uid: 'd1', nickname: '抖音号', avatarUrl: 'https://img/dy.jpg' } }
  const page = pagedPage([
    { stateItems: [{ id: '7001', desc: '视频一', url: 'https://www.douyin.com/video/7001' }, { id: '7002', desc: '视频二', url: 'https://www.douyin.com/video/7002' }], domItems: [], hasMore: true },
    { stateItems: [{ id: '7002', desc: '重复', url: 'https://www.douyin.com/video/7002' }, { id: '7003', desc: '视频三', url: 'https://www.douyin.com/video/7003' }], domItems: [], hasMore: false },
  ], { currentUrl: 'https://www.douyin.com/user/sec1' })
  const works = await a.works({ page }, { limit: 3, precomputedStatus: status })
  assert.deepEqual(works.map((w) => w.nativeId), ['7001', '7002', '7003'])
})

test('M5.2 x works paginates until limit or hasMore=false', async () => {
  const a = getAccountAdapter('x')
  const status = { state: 'logged_in', account: { handle: 'alice', nickname: 'Alice' } }
  const page = pagedPage([
    { items: [{ id: '9001', url: 'https://x.com/alice/status/9001', text: 'one' }, { id: '9002', url: 'https://x.com/alice/status/9002', text: 'two' }], hasMore: true },
    { items: [{ id: '9002', url: 'https://x.com/alice/status/9002', text: 'dup' }, { id: '9003', url: 'https://x.com/alice/status/9003', text: 'three' }], hasMore: false },
  ], { currentUrl: 'https://x.com/alice' })
  const works = await a.works({ page }, { limit: 3, precomputedStatus: status })
  assert.deepEqual(works.map((w) => w.nativeId), ['9001', '9002', '9003'])
})

test('M5.2 bilibili works paginates across second page to 20 items', async () => {
  const a = getAccountAdapter('bilibili')
  const pageOf = (start) => Array.from({ length: 10 }, (_, i) => {
    const n = start + i
    return {
      id_str: `dyn${n}`, type: 'DYNAMIC_TYPE_AV', author: { name: 'UP主', mid: '42', pub_ts: 1700000000 + n },
      descText: `动态 ${n}`, archive: { title: `视频 ${n}`, desc: '简介', jump_url: `https://www.bilibili.com/video/BV${n}` },
      stat: { like: n * 10, comment: 2, forward: 1, coin: 0, favorite: 3 },
    }
  })
  let call = 0
  const page = {
    async currentUrl() { return 'https://www.bilibili.com/' },
    async evaluate() {
      call += 1
      return call === 1
        ? { ok: true, httpStatus: 200, code: 0, total: 25, hasMore: true, offset: 'page-2', items: pageOf(0) }
        : { ok: true, httpStatus: 200, code: 0, total: 25, hasMore: false, offset: null, items: pageOf(10) }
    },
  }
  const works = await a.works({ page }, { limit: 20, precomputedStatus: { state: 'logged_in', account: { mid: '42' } } })
  assert.equal(works.length, 20)
  assert.equal(works[0].nativeId, 'dyn0')
  assert.equal(works[19].nativeId, 'dyn19')
  assert.equal(call, 2)
  assert.equal(typeof works[19].viralLevel, 'string')
})

test('M5.2 zhihu works paginates across second page to 20 items', async () => {
  const a = getAccountAdapter('zhihu')
  const pageOf = (start) => Array.from({ length: 10 }, (_, i) => {
    const n = start + i
    return {
      id: `z${n}`, title: `文章 ${n}`, excerpt: '摘要', created: 1700000000 + n,
      voteup_count: n, comment_count: 1, authorName: '张三', urlToken: 'alice',
    }
  })
  let call = 0
  const page = {
    async evaluate() {
      call += 1
      return call === 1
        ? { ok: true, httpStatus: 200, paging: { is_end: false, totals: 25 }, items: pageOf(0) }
        : { ok: true, httpStatus: 200, paging: { is_end: true, totals: 25 }, items: pageOf(10) }
    },
  }
  const status = { state: 'logged_in', account: { urlToken: 'alice', id: 'u1', name: '张三' } }
  const works = await a.works({ page }, { limit: 20, precomputedStatus: status })
  assert.equal(works.length, 20)
  assert.equal(works[0].nativeId, 'z0')
  assert.equal(works[19].nativeId, 'z19')
  assert.equal(call, 2)
})

test('M5.2 viral levels follow sample/median thresholds', () => {
  const make = (n, likes) => ({ nativeId: `v${n}`, url: `https://example.test/${n}`, title: `w${n}`, stats: { likes } })
  const levels = normalizeWorkList('weibo', [10, 20, 40, 80, 160, 320].map((likes, i) => make(i, likes)), { limit: 20 })
  assert.deepEqual(levels.map((w) => w.viralLevel), ['数据偏低', '普通', '普通', '普通', '潜力', '爆款'])
  const insufficient = normalizeWorkList('weibo', [100, 200, 300, 400].map((likes, i) => make(i, likes)), { limit: 20 })
  assert.deepEqual(insufficient.map((w) => w.viralLevel), ['样本不足', '样本不足', '样本不足', '样本不足'])
})

test('M5.2 public benchmark parser accepts profile URLs and handles without login', () => {
  assert.deepEqual(parsePublicTarget('bilibili', 'https://space.bilibili.com/946974?spm=1'), { platform: 'bilibili', id: '946974', url: 'https://space.bilibili.com/946974' })
  assert.deepEqual(parsePublicTarget('bilibili', '946974'), { platform: 'bilibili', id: '946974', url: 'https://space.bilibili.com/946974' })
  assert.deepEqual(parsePublicTarget('weibo', 'https://m.weibo.cn/u/2803301701'), { platform: 'weibo', id: '2803301701', url: 'https://m.weibo.cn/u/2803301701' })
  assert.deepEqual(parsePublicTarget('douyin', 'https://www.douyin.com/user/abc'), { platform: 'douyin', id: 'abc', url: 'https://www.douyin.com/user/abc' })
  assert.deepEqual(parsePublicTarget('x', '@OpenAI'), { platform: 'x', id: 'OpenAI', url: 'https://x.com/OpenAI' })
  assert.deepEqual(parsePublicTarget('xiaohongshu', 'https://www.xiaohongshu.com/user/profile/abc?xsec_token=xyz'), { platform: 'xiaohongshu', id: 'abc', token: 'xyz', url: 'https://www.xiaohongshu.com/user/profile/abc?xsec_token=xyz&xsec_source=pc_search' })
  assert.equal(PUBLIC_BENCHMARK_META.zhihu.profile, false)
  assert.equal(getAccountAdapter('kuaishou').meta.capabilities.profile, false)
  assert.ok(publicBenchmarkPlatforms.includes('bilibili'))
  assert.equal(publicBenchmarkPlatforms.includes('kuaishou'), true)
  assert.throws(() => parsePublicTarget('bilibili', 'not-a-mid'), /mid/)
  assert.throws(() => parsePublicTarget('bilibili', 'https://www.bilibili.com/video/BV1xx411c7mD'), /space\.bilibili\.com/)
  assert.throws(() => parsePublicTarget('bilibili', 'https://evil.example/space.bilibili.com/123'), /space\.bilibili\.com/)
  assert.throws(() => parsePublicTarget('bilibili', 'https://space.bilibili.com/123abc'), /mid/)
  return assert.rejects(
    () => fetchPublicBenchmark({ platform: 'weibo', target: { id: '123456', url: 'http://127.0.0.1:9/' }, http: {}, page: {} }),
    (e) => e.code === 'INVALID_INPUT' && e.message.includes('微博目标'),
  )
})

test('M5.2 kuaishou public benchmark returns PLATFORM_LIMITED without network', async () => {
  await assert.rejects(
    () => fetchPublicBenchmark({ platform: 'kuaishou', target: 'whatever', http: {}, page: {} }),
    (e) => e.code === 'PLATFORM_LIMITED' && e.message.includes('快手'),
  )
})

test('M5.2 public benchmark parser rejects lookalike hosts', () => {
  assert.throws(() => parsePublicTarget('weibo', 'https://weibo.com.evil.example/u/123'), /weibo/)
  assert.throws(() => parsePublicTarget('douyin', 'https://evil.example/user/abc'), /douyin/)
  assert.throws(() => parsePublicTarget('x', 'https://x.com.evil.example/OpenAI'), /X/)
  assert.throws(() => parsePublicTarget('xiaohongshu', 'https://www.xiaohongshu.com.evil.example/user/profile/abc'), /小红书/)
})

test('M5.2 public benchmark no-login output carries limitations instead of lying', async () => {
  const page = {
    async goto() {},
    async waitForFunction() {},
    async evaluate() { return { url: 'https://www.xiaohongshu.com/user/profile/abc', u: { userId: 'abc', nickname: '张三' }, keys: [] } },
    async fetch() { return { status: 200, json: async () => ({ ok: true }) } },
  }
  const r = await fetchPublicBenchmark({ platform: 'xiaohongshu', target: 'https://www.xiaohongshu.com/user/profile/abc?xsec_token=xyz', page, limit: 20 })
  assert.ok(r.limitations.some((x) => x.includes('小红书')))
})

test('M5.2 bilibili public benchmark retries the anonymous feed to 20 items', async () => {
  const makeRaw = (start, count) => Array.from({ length: count }, (_, i) => {
    const n = start + i
    return {
      id_str: `dyn${n}`, type: 'DYNAMIC_TYPE_AV',
      author: { name: 'UP主', mid: '42', pub_ts: 1700000000 + n },
      archive: { title: `视频${n}`, desc: '简介', jump_url: `https://www.bilibili.com/video/BV${n}` },
      stat: { like: n, comment: 1, forward: 1, coin: 0, favorite: 1 },
    }
  })
  let feedCalls = 0
  const page = {
    async goto() {},
    async waitForFunction() {},
    async currentUrl() { return 'https://www.bilibili.com/' },
    async evaluate(expr) {
      if (expr.includes('x/web-interface/card')) {
        return { ok: true, httpStatus: 200, code: 0, card: { name: 'UP主', face: '//i0.hdslb.com/a.jpg', fans: 1234, attention: 9, sign: '公开简介' }, relation: { follower: 1234, following: 9 }, feedTotal: 20 }
      }
      if (expr.includes('feed/space')) {
        feedCalls += 1
        return { ok: true, httpStatus: 200, code: 0, total: 20, hasMore: false, offset: null, items: feedCalls === 1 ? makeRaw(0, 5) : makeRaw(0, 20) }
      }
      throw new Error('unexpected evaluate')
    },
  }
  const r = await fetchPublicBenchmark({ platform: 'bilibili', target: '42', page, http: {}, limit: 20 })
  assert.equal(r.worksCount, 20)
  assert.equal(r.enoughWorks, true)
  assert.deepEqual(r.limitations, [])
  assert.equal(feedCalls, 2)
  assert.equal(r.works[0].kind, 'video')
  assert.equal(r.works[0].authorId, '42')
  assert.equal(r.works[0].stats.likes, 0)
  assert.equal(typeof r.works[0].viralLevel, 'string')
})

test('M5.2 weibo public benchmark reports actual partial count instead of fabricating 20', async () => {
  const page = {
    async goto() {},
    async waitForFunction() {},
    async evaluate(expr) {
      if (expr.includes('userInfo')) {
        return { ok: true, httpStatus: 200, user: { id: '12345', screenName: '张三', avatar: null, description: '简介', followers: 10, friends: 2, statuses: 100, verified: false } }
      }
      if (expr.includes('containerid=107603')) {
        return { ok: true, httpStatus: 200, sinceId: null, items: Array.from({ length: 5 }, (_, i) => ({ id: `w${i}`, text: `微博${i}`, createdAt: '2026-01-01', likes: i })) }
      }
      throw new Error('unexpected evaluate')
    },
  }
  const r = await fetchPublicBenchmark({ platform: 'weibo', target: 'https://m.weibo.cn/u/12345', page, http: {}, limit: 20 })
  assert.equal(r.worksCount, 5)
  assert.equal(r.enoughWorks, false)
  assert.equal(r.worksStopReason, 'no_since_id')
  assert.ok(r.limitations.some((x) => x.includes('微博')))
})

test('M5.5 bilibili public benchmark without a browser keeps HTTP profile and degrades works', async () => {
  const http = {
    async get(url) {
      if (url.includes('/x/web-interface/card')) {
        return {
          status: 200,
          json: {
            code: 0,
            data: { card: { mid: '42', name: 'UP主', face: '//i0.hdslb.com/a.jpg', fans: 1234, attention: 9, sign: '公开简介', archive_count: 20, Official: { role: 1 } } },
          },
        }
      }
      if (url.includes('/x/relation/stat')) return { status: 200, json: { code: 0, data: { follower: 1234, following: 9 } } }
      throw new Error('unexpected http get: ' + url)
    },
  }
  const r = await fetchPublicBenchmark({ platform: 'bilibili', target: '42', http, limit: 20 })
  assert.equal(r.profile.displayName, 'UP主')
  assert.equal(r.profile.followers, 1234)
  assert.equal(r.profile.verified, true)
  assert.equal(r.worksCount, 0)
  assert.equal(r.worksStopReason, 'error')
  assert.equal(r.worksError.code, 'BROWSER_UNAVAILABLE')
  assert.ok(r.limitations.some((line) => /Chrome|浏览器/.test(line)))
})

test('M5.5 weibo/xiaohongshu public benchmark without a browser is BROWSER_UNAVAILABLE before fetching', async () => {
  await assert.rejects(
    () => fetchPublicBenchmark({ platform: 'weibo', target: 'https://m.weibo.cn/u/12345', http: {}, limit: 20 }),
    (e) => e.code === 'BROWSER_UNAVAILABLE',
  )
  await assert.rejects(
    () => fetchPublicBenchmark({ platform: 'xiaohongshu', target: 'https://www.xiaohongshu.com/user/profile/abc?xsec_token=xyz', http: {}, limit: 20 }),
    (e) => e.code === 'BROWSER_UNAVAILABLE',
  )
})

test('M5.2 zhihu public benchmark is rejected with PLATFORM_LIMITED', async () => {
  await assert.rejects(
    () => fetchPublicBenchmark({ platform: 'zhihu', target: 'https://www.zhihu.com/people/foo', page: {}, http: {} }),
    (e) => e.code === 'PLATFORM_LIMITED' && e.message.includes('知乎'),
  )
})

test('M5.2 weibo public fetch network failure is NETWORK_ERROR, not PARSE_ERROR', async () => {
  const page = {
    async goto() {},
    async waitForFunction() {},
    async evaluate() { return { ok: false, error: 'Failed to fetch' } },
  }
  await assert.rejects(
    () => fetchPublicBenchmark({ platform: 'weibo', target: 'https://m.weibo.cn/u/12345', page, http: {}, limit: 20 }),
    (e) => e.code === 'NETWORK_ERROR' && e.message.includes('请求失败'),
  )
})

test('M5.2 xiaohongshu public benchmark without xsec_token is PLATFORM_LIMITED', async () => {
  await assert.rejects(
    () => fetchPublicBenchmark({ platform: 'xiaohongshu', target: 'https://www.xiaohongshu.com/user/profile/abc', page: {}, http: {} }),
    (e) => e.code === 'PLATFORM_LIMITED' && e.message.includes('xsec_token'),
  )
})

test('M5.2 xiaohongshu object target with token rebuilds the navigation URL', async () => {
  let gotoUrl = null
  const page = {
    async goto(url) { gotoUrl = url },
    async waitForFunction() {},
    async evaluate() { return { url: gotoUrl, u: { userId: 'abc', nickname: '张三' }, keys: [] } },
  }
  const r = await fetchPublicBenchmark({
    platform: 'xiaohongshu',
    target: { url: 'https://www.xiaohongshu.com/user/profile/abc', token: 'tok123' },
    page,
  })
  assert.equal(gotoUrl, 'https://www.xiaohongshu.com/user/profile/abc?xsec_token=tok123&xsec_source=pc_search')
  assert.equal(r.target.token, 'tok123')
  assert.equal(r.worksStopReason, 'token_partial')
})

test('M5.2 wrong xiaohongshu object token is not injected into a foreign URL', async () => {
  await assert.rejects(
    () => fetchPublicBenchmark({
      platform: 'xiaohongshu',
      target: { url: 'https://evil.example/user/profile/abc', token: 'tok123' },
      page: {},
    }),
    (e) => e.code === 'INVALID_INPUT' && e.message.includes('小红书'),
  )
})

test('M5.2 x profile 404 is SOURCE_DOWN and x works failure sets stopReason error', async () => {
  const { TopicBarError } = await import('../lib/domain/errors.js')
  const http404 = { async get() { throw new TopicBarError('NOT_FOUND', 'not found', { status: 404 }) } }
  await assert.rejects(
    () => fetchPublicBenchmark({ platform: 'x', target: 'OpenAI', http: http404, page: {} }),
    (e) => e.code === 'SOURCE_DOWN' && e.message.includes('不代表 X 账号不存在'),
  )
  const httpOk = { async get() { return { status: 200, json: { user: { id: '12', screen_name: 'OpenAI', name: 'OpenAI', description: 'd', followers: 1, following: 1, statuses: 10 } } } } }
  const page = {
    async goto() {},
    async evaluate() { return { status: 404, text: 'not found' } },
  }
  const r = await fetchPublicBenchmark({ platform: 'x', target: 'OpenAI', http: httpOk, page, limit: 20 })
  assert.equal(r.worksStopReason, 'error')
  assert.equal(r.worksError.code, 'SOURCE_DOWN')
  assert.ok(r.limitations[0].includes('X 公开作品接口'))
})
