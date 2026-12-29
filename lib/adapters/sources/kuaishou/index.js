import { assertOk, num, sourceError } from '../common.js'

export const meta = {
  id: 'kuaishou.hot', platform: 'kuaishou', kind: 'hot', name: '快手热榜', category: '短视频',
  auth: 'none', rateProfile: 'hot', capabilities: ['hot'],
}

export async function hot(ctx) {
  const res = await ctx.http.get('https://www.kuaishou.com/?isHome=1', { signal: ctx.signal })
  const html = String(res.text ?? '')
  const prefix = 'window.__APOLLO_STATE__='
  const start = html.indexOf(prefix)
  assertOk(start !== -1, 'kuaishou APOLLO_STATE missing')
  const script = html.slice(start + prefix.length)
  let depth = 0; let inStr = false; let esc = false; let end = -1
  for (let i = 0; i < script.length; i++) {
    const ch = script[i]
    if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue }
    if (ch === '"') inStr = true
    else if (ch === '{') depth++
    else if (ch === '}' && --depth === 0) { end = i + 1; break }
  }
  const raw = script.slice(0, end)
  let state
  try { state = JSON.parse(raw).defaultClient }
  catch { throw sourceError('PARSE_ERROR', 'kuaishou APOLLO_STATE parse failed') }
  const allItems = state['$ROOT_QUERY.visionHotRank({"page":"home"})']?.items
    ?? state['$ROOT_QUERY.visionHotRank({"page":"home","platform":"web"})']?.items ?? []
  assertOk(Array.isArray(allItems), 'kuaishou visionHotRank shape')
  return allItems.map((it) => {
    const v = state[it.id] ?? {}
    const photoId = v.photoIds?.json?.[0] ?? ''
    return {
      nativeId: photoId || String(it.id ?? '').split(':').pop(), url: `https://www.kuaishou.com/short-video/${photoId}`,
      kind: 'video', title: v.name ?? '', summary: '',
      stats: { views: num(v.hotValue) }, raw: v,
    }
  })
}

export default { meta, hot }
