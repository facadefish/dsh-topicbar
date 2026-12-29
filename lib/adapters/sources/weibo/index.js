import { assertOk, num } from '../common.js'

export const meta = {
  id: 'weibo.hot', platform: 'weibo', kind: 'hot', name: '微博热搜', category: '热搜',
  auth: 'none', rateProfile: 'hot', capabilities: ['hot'],
}

export async function hot(ctx) {
  const res = await ctx.http.get('https://weibo.com/ajax/side/hotSearch', {
    headers: { referer: 'https://weibo.com/', 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36' },
    signal: ctx.signal,
  })
  const data = res.json
  assertOk(data && Array.isArray(data.data?.realtime), 'weibo hot search shape')
  return data.data.realtime.filter((v) => v.word).map((v) => ({
    nativeId: String(v.word), url: `https://s.weibo.com/weibo?q=${encodeURIComponent('#' + v.word + '#')}`,
    kind: 'topic', title: v.word, summary: v.note ?? '',
    stats: { views: num(v.num), hot: num(v.raw_hot) }, raw: v,
  }))
}

export default { meta, hot }
