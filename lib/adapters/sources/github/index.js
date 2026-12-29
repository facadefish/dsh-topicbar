import { assertOk } from '../common.js'
import { stripTags } from '../html-utils.js'

export const meta = {
  id: 'github.trending', platform: 'github', kind: 'hot', name: 'GitHub Trending',
  category: '科技', auth: 'none', rateProfile: 'hot', capabilities: ['hot'],
}

function parseStars(block) {
  const m = /<a\b[^>]*href="[^"]*\/stargazers"[^>]*>([\s\S]*?)<\/a>/i.exec(block)
  const text = stripTags(m?.[1] ?? '')
  const n = text.replace(/[, ]/g, '')
  return /^\d+$/.test(n) ? Number(n) : null
}

export async function hot(ctx) {
  const res = await ctx.http.get('https://github.com/trending?spoken_language_code=', { signal: ctx.signal })
  const html = String(res.text ?? '')
  assertOk(html.length > 0, 'github trending empty response')
  const out = []
  const re = /<article\b[^>]*class="[^"]*Box-row[^"]*"[^>]*>([\s\S]*?)<\/article>/gi
  let m
  while ((m = re.exec(html))) {
    const block = m[1]
    const h2 = /<h2\b[^>]*>([\s\S]*?)<\/h2>/i.exec(block)?.[1] ?? ''
    const a = /<a\b[^>]*href="(\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(h2)
    if (!a) continue
    const path = a[1]
    const title = stripTags(a[2]).replace(/\s+/g, ' ').trim()
    const descM = /<p\b[^>]*>([\s\S]*?)<\/p>/i.exec(block)
    const stars = parseStars(block)
    out.push({
      nativeId: path, url: `https://github.com${path}`, kind: 'page', title,
      summary: descM ? stripTags(descM[1]) : '',
      stats: stars === null ? undefined : { stars }, raw: { path },
    })
  }
  assertOk(out.length > 0, 'github trending parse empty')
  return out
}

export default { meta, hot }
