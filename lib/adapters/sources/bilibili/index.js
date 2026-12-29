import { assertOk, num, toIso } from '../common.js'

export const meta = {
  id: 'bilibili.hot', platform: 'bilibili', kind: 'hot', name: 'B站热门', category: '视频',
  auth: 'none', rateProfile: 'hot', capabilities: ['hot'],
}

export async function hot(ctx) {
  const res = await ctx.http.get('https://api.bilibili.com/x/web-interface/popular?ps=30&pn=1', { signal: ctx.signal })
  const data = res.json
  assertOk(data && data.code === 0 && Array.isArray(data.data?.list), 'bilibili popular shape')
  return data.data.list.map((v) => ({
    nativeId: v.bvid, url: `https://www.bilibili.com/video/${v.bvid}`, kind: 'video',
    title: v.title, summary: v.desc || '', authorId: String(v.owner?.mid ?? ''), authorName: v.owner?.name ?? '',
    publishedAt: toIso(v.pubdate), coverUrl: v.pic,
    stats: { views: num(v.stat?.view), likes: num(v.stat?.like), comments: num(v.stat?.reply), shares: num(v.stat?.share), favorites: num(v.stat?.favorite), danmaku: num(v.stat?.danmaku) },
    raw: v,
  }))
}

export default { meta, hot }
