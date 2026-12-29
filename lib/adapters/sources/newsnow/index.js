// NewsNow 协议兼容：逐源重写请求与解析，输出统一形状；可选 newsnowUrl 作为故障兜底。
import { sourceError } from '../common.js'
import { dateIso, ensureItems, toRaw } from './helpers.js'
import { NEWS_SOURCES } from './sources.js'

async function compatFetch(ctx, upstream) {
  const base = String(ctx.config?.newsnowUrl ?? '').trim().replace(/\/+$/, '')
  if (!base) return null
  const url = `${base}/api/s?id=${encodeURIComponent(upstream)}`
  const res = await ctx.http.get(url, { signal: ctx.signal })
  const data = res.json
  if (!data || !Array.isArray(data.items)) throw sourceError('PARSE_ERROR', `NewsNow 兼容源返回异常：${url}`)
  if (data.status === 'cache' && data.items.length === 0) throw sourceError('SOURCE_DOWN', `NewsNow 兼容源暂无缓存：${upstream}`)
  return data.items
}

export const newsnowAdapters = NEWS_SOURCES.map((def) => ({
  meta: {
    id: def.id, platform: def.platform, kind: 'hot', name: def.name, category: def.category,
    auth: 'none', rateProfile: 'hot', capabilities: ['hot'],
  },
  async hot(ctx) {
    let items
    try {
      items = await def.fetch(ctx)
    } catch (err) {
      if (!ctx.config?.newsnowUrl) throw err
      items = await compatFetch(ctx, def.upstream)
    }
    if (!Array.isArray(items) || items.length === 0) {
      if (ctx.config?.newsnowUrl) {
        const fallback = await compatFetch(ctx, def.upstream)
        if (fallback?.length) items = fallback
      }
    }
    if (!Array.isArray(items) || items.length === 0) throw sourceError('PARSE_ERROR', `${def.id} 无条目`)
    return toRaw(items, def.platform)
  },
}))

export default newsnowAdapters
