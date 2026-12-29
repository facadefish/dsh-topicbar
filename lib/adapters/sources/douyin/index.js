import { assertOk, num } from '../common.js'

export const meta = {
  id: 'douyin.hot', platform: 'douyin', kind: 'hot', name: '抖音热搜', category: '短视频',
  auth: 'none', rateProfile: 'hot', capabilities: ['hot'],
}

const BROWSER_HEADERS = {
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  referer: 'https://www.douyin.com/',
  'accept-language': 'zh-CN,zh;q=0.9',
}

export async function hot(ctx) {
  let cookie = null
  try {
    const c = await ctx.http.get('https://www.douyin.com/passport/general/login_guiding_strategy/?aid=6383', { headers: BROWSER_HEADERS, signal: ctx.signal })
    const sc = String(c.headers?.['set-cookie'] ?? '')
    cookie = /passport_csrf_token=([^;]+)/.exec(sc)?.[1] ?? null
  } catch { /* 无 cookie 也尝试直连 */ }
  const res = await ctx.http.get('https://www.douyin.com/aweme/v1/web/hot/search/list/?device_platform=webapp&aid=6383&channel=channel_pc_web&detail_list=1', { headers: cookie ? { ...BROWSER_HEADERS, cookie: `passport_csrf_token=${cookie}` } : BROWSER_HEADERS, signal: ctx.signal })
  const data = res.json
  const list = data?.data?.word_list ?? data?.word_list
  assertOk(Array.isArray(list), 'douyin hot search shape')
  return list.map((v) => ({
    nativeId: String(v.sentence_id ?? v.word), url: `https://www.douyin.com/search/${encodeURIComponent(v.word ?? '')}`,
    kind: 'topic', title: v.word, summary: v.sentence ?? '',
    stats: { views: num(v.hot_value) }, raw: v,
  }))
}

export default { meta, hot }
