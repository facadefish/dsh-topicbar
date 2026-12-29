import { assertOk, num, toIso } from '../common.js'

export const meta = {
  id: 'hackernews.hot', platform: 'hackernews', kind: 'hot', name: 'Hacker News',
  category: '技术', auth: 'none', rateProfile: 'hot', capabilities: ['hot'],
}

export async function hot(ctx) {
  const res = await ctx.http.get('https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=30', { signal: ctx.signal })
  const data = res.json
  assertOk(data && Array.isArray(data.hits), 'hackernews algolia shape')
  return data.hits.map((v) => ({
    nativeId: String(v.objectID), url: v.url || `https://news.ycombinator.com/item?id=${v.objectID}`,
    kind: 'link', title: v.title ?? '', summary: '',
    authorName: v.author ?? '', publishedAt: toIso(v.created_at_i),
    stats: { views: num(v.points), comments: num(v.num_comments) }, raw: v,
  }))
}

export default { meta, hot }
