import { assertOk, num } from '../common.js'

export const meta = {
  id: 'xueqiu.hot', platform: 'xueqiu', kind: 'hot', name: '雪球热股',
  category: '财经', auth: 'none', rateProfile: 'hot', capabilities: ['hot'],
}

function cookieHeader(res) {
  const raw = res?.headers?.['set-cookie']
  const list = Array.isArray(raw) ? raw : (typeof raw === 'string' ? [raw] : [])
  return list.map((c) => String(c).split(';')[0]).filter(Boolean).join('; ')
}

export async function hot(ctx) {
  const home = await ctx.http.get('https://www.xueqiu.com/hq', { signal: ctx.signal })
  const cookie = cookieHeader(home)
  const headers = cookie ? { cookie } : {}
  const res = await ctx.http.get('https://stock.xueqiu.com/v5/stock/hot_stock/list.json?size=30&_type=10&type=10', { signal: ctx.signal, headers })
  const data = res.json
  assertOk(data && Array.isArray(data.data?.items), 'xueqiu hot stock shape')
  return data.data.items.filter((v) => !v.ad).map((v) => ({
    nativeId: String(v.code ?? ''), url: `https://xueqiu.com/s/${v.code}`,
    kind: 'page', title: v.name ?? '', summary: '',
    stats: { percent: num(v.percent) }, raw: v,
  }))
}

export default { meta, hot }
