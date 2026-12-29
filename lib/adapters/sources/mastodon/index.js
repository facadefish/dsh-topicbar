import { assertOk, num } from '../common.js'
import { stripTags } from '../html-utils.js'

export const meta = {
  id: 'mastodon.hot', platform: 'mastodon', kind: 'hot', name: 'Mastodon 趋势',
  category: '社区', auth: 'none', rateProfile: 'hot', capabilities: ['hot'],
}

export async function hot(ctx) {
  const res = await ctx.http.get('https://mastodon.social/api/v1/trends/statuses?limit=20', { signal: ctx.signal })
  const data = res.json
  assertOk(Array.isArray(data), 'mastodon trending shape')
  return data.filter((s) => s && s.url).map((s) => {
    const text = stripTags(s.content)
    return {
      nativeId: String(s.id ?? ''), url: s.url, kind: 'post',
      title: text.slice(0, 80) || `Mastodon #${s.id}`,
      summary: text.slice(0, 300),
      authorName: s.account?.display_name || s.account?.username || '',
      publishedAt: s.created_at ?? null,
      stats: { likes: num(s.favourites_count), comments: num(s.replies_count), shares: num(s.reblogs_count) },
      raw: s,
    }
  })
}

export default { meta, hot }
