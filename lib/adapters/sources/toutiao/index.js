import { assertOk, num } from '../common.js'

export const meta = {
  id: 'toutiao.hot', platform: 'toutiao', kind: 'hot', name: '头条热榜', category: '资讯',
  auth: 'none', rateProfile: 'hot', capabilities: ['hot'],
}

export async function hot(ctx) {
  const res = await ctx.http.get('https://www.toutiao.com/hot-event/hot-board/?origin=toutiao_pc', { signal: ctx.signal })
  const data = res.json
  const list = data?.data
  assertOk(Array.isArray(list), 'toutiao hot board shape')
  return list.map((v) => ({
    nativeId: String(v.ClusterId ?? v.ClusterIdStr ?? v.Title), url: v.Url ?? '',
    kind: 'topic', title: v.Title, summary: v.QueryWord ?? '',
    stats: { views: num(v.HotValue) }, raw: v,
  }))
}

export default { meta, hot }
