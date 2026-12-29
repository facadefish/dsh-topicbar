import { assertOk, num, toIso } from '../common.js'

export const meta = {
  id: 'v2ex.hot', platform: 'v2ex', kind: 'hot', name: 'V2EX 热门', category: '技术',
  auth: 'none', rateProfile: 'hot', capabilities: ['hot'],
}

export async function hot(ctx) {
  const res = await ctx.http.get('https://www.v2ex.com/api/topics/hot.json', { signal: ctx.signal })
  const data = res.json
  assertOk(Array.isArray(data), 'v2ex hot shape')
  return data.map((v) => ({
    nativeId: String(v.id), url: v.url ?? `https://www.v2ex.com/t/${v.id}`,
    kind: 'topic', title: v.title, summary: v.content ?? '',
    authorName: v.member?.username ?? '', publishedAt: toIso(v.created),
    stats: { comments: num(v.replies) }, raw: v,
  }))
}

export default { meta, hot }
