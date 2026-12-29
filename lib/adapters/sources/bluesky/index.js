import { assertOk } from '../common.js'

export const meta = {
  id: 'bluesky.hot', platform: 'bluesky', kind: 'hot', name: 'Bluesky 趋势',
  category: '社区', auth: 'none', rateProfile: 'hot', capabilities: ['hot'],
}

export async function hot(ctx) {
  const res = await ctx.http.get('https://public.api.bsky.app/xrpc/app.bsky.unspecced.getTrendingTopics', { signal: ctx.signal })
  const data = res.json
  assertOk(data && Array.isArray(data.topics), 'bluesky trending shape')
  return data.topics.map((t) => ({
    nativeId: String(t.topic ?? ''), url: `https://bsky.app/search?q=${encodeURIComponent(t.topic ?? '')}`,
    kind: 'page', title: t.displayName || t.topic || '', summary: t.description ?? '', raw: t,
  }))
}

export default { meta, hot }
