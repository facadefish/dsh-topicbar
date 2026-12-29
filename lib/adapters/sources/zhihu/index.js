import { assertOk, num } from '../common.js'

export const meta = {
  id: 'zhihu.hot', platform: 'zhihu', kind: 'hot', name: '知乎热榜', category: '问答',
  auth: 'none', rateProfile: 'hot', capabilities: ['hot'],
}

export async function hot(ctx) {
  const res = await ctx.http.get('https://api.zhihu.com/topstory/hot-list?limit=50', { signal: ctx.signal })
  const data = res.json
  assertOk(data && Array.isArray(data.data), 'zhihu hot list shape')
  return data.data.map((v) => ({
    nativeId: String(v.target?.id ?? v.id ?? ''), url: `https://www.zhihu.com/question/${v.target?.id}`,
    kind: 'question', title: v.target?.title ?? v.title,
    summary: v.target?.excerpt ?? v.target?.description ?? '',
    stats: { heat: v.detail_text ?? null, views: num(v.detail_text) },
    raw: v,
  }))
}

export default { meta, hot }
