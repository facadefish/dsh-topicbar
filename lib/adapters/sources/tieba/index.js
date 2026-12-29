import { assertOk, num } from '../common.js'

export const meta = {
  id: 'tieba.hot', platform: 'tieba', kind: 'hot', name: '贴吧热议', category: '论坛',
  auth: 'none', rateProfile: 'hot', capabilities: ['hot'],
}

export async function hot(ctx) {
  const res = await ctx.http.get('https://tieba.baidu.com/hottopic/browse/topicList', { signal: ctx.signal })
  const data = res.json
  const list = data?.data?.bang_topic?.topic_list
  assertOk(Array.isArray(list), 'tieba hot topic shape')
  return list.map((v) => ({
    nativeId: String(v.topic_id), url: v.topic_url ?? `https://tieba.baidu.com/hottopic/browse/hottopic?topic_id=${v.topic_id}`,
    kind: 'topic', title: v.topic_name, summary: v.topic_desc ?? '',
    stats: { views: num(v.discuss_num) }, raw: v,
  }))
}

export default { meta, hot }
