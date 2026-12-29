import { parseRss, stripTags } from '../html-utils.js'
import { assertOk } from '../common.js'

export const meta = {
  id: 'rsshub.hot', platform: 'rsshub', kind: 'hot', name: 'RSSHub',
  category: '综合', auth: 'none', rateProfile: 'hot', capabilities: ['hot'],
  requiresConfig: 'rsshubUrl',
}

export function feedUrl(config = {}) {
  const base = String(config.rsshubUrl ?? '').trim()
  if (!base) return ''
  let u
  try { u = new URL(base) } catch {
    throw Object.assign(new Error(`RSSHub 地址无效：${base.slice(0, 120)}`), { code: 'INVALID_INPUT' })
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw Object.assign(new Error(`RSSHub 地址必须是 http(s)：${base.slice(0, 120)}`), { code: 'INVALID_INPUT' })
  }
  if (u.pathname === '/' || u.pathname === '') return `${base.replace(/\/+$/, '')}/github/trending`
  return base
}

export async function hot(ctx) {
  const url = feedUrl(ctx.config)
  if (!url) throw Object.assign(new Error('RSSHub 地址未配置（config.rsshubUrl）'), { code: 'INVALID_INPUT' })
  const res = await ctx.http.get(url, { signal: ctx.signal })
  const items = parseRss(res.text)
  assertOk(items.length > 0, 'rsshub feed empty or unparsable')
  return items.map((it) => ({
    nativeId: it.id, url: it.url, kind: 'article', title: it.title,
    summary: stripTags(it.extra?.hover ?? ''), publishedAt: it.pubDate ?? null, raw: it,
  }))
}

export default { meta, hot }
