import { assertOk, num, toIso } from '../common.js'

export const meta = {
  id: 'sspai.hot', platform: 'sspai', kind: 'hot', name: '少数派热榜',
  category: '科技', auth: 'none', rateProfile: 'hot', capabilities: ['hot'],
}

export async function hot(ctx) {
  const limit = 30
  const url = `https://sspai.com/api/v1/article/tag/page/get?limit=${limit}&offset=0&tag=${encodeURIComponent('热门文章')}&released=false`
  const res = await ctx.http.get(url, { signal: ctx.signal })
  const data = res.json
  assertOk(data && Array.isArray(data.data), 'sspai hot shape')
  return data.data.map((v) => ({
    nativeId: String(v.id ?? ''), url: `https://sspai.com/post/${v.id}`,
    kind: 'article', title: v.title ?? '', summary: v.summary ?? '',
    authorName: v.author?.nickname ?? v.author?.name ?? '', publishedAt: toIso(v.released_time),
    coverUrl: v.banner ? `https://cdn.sspai.com/${v.banner}` : undefined,
    stats: { views: num(v.view_count), likes: num(v.like_count), comments: num(v.comment_count) }, raw: v,
  }))
}

export default { meta, hot }
