import { assertOk, num } from '../common.js'

export const meta = {
  id: 'juejin.hot', platform: 'juejin', kind: 'hot', name: '掘金热榜', category: '技术',
  auth: 'none', rateProfile: 'hot', capabilities: ['hot'],
}

export async function hot(ctx) {
  const res = await ctx.http.get('https://api.juejin.cn/content_api/v1/content/article_rank?category_id=1&type=hot&spider=0', { signal: ctx.signal })
  const data = res.json
  assertOk(data && Array.isArray(data.data), 'juejin hot rank shape')
  return data.data.map((v) => ({
    nativeId: String(v.content?.content_id ?? ''), url: `https://juejin.cn/post/${v.content?.content_id}`,
    kind: 'article', title: v.content?.title ?? '', summary: v.content?.brief ?? '',
    authorId: String(v.author?.user_id ?? ''), authorName: v.author?.name ?? '',
    stats: { views: num(v.content_counter?.view), likes: num(v.content_counter?.like), comments: num(v.content_counter?.comment_count), hot: num(v.content_counter?.hot_rank) }, raw: v,
  }))
}

export default { meta, hot }
