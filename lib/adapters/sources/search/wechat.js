// 公众号搜索：Google News RSS 是公开索引；再用登录态浏览器会话解析出真实 mp.weixin.qq.com 链接。
// 全程不读取 Cookie/Storage，不写入任何平台状态。
import { assertOk } from '../common.js'
import { TopicBarError } from '../../../domain/errors.js'
import { guardNavigationUrl, installRequestGuard, sleep } from '../../sources/login/shared.js'

function decodeXml(s) {
  return String(s ?? '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
}

function stripHtml(html) {
  return decodeXml(String(html ?? '')
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ').trim()
}

function rssTag(block, tag) {
  const m = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i').exec(block)
  return m ? decodeXml(m[1]).trim() : ''
}

function cleanTitle(title) {
  return decodeXml(title)
    .replace(/(?:\s+-\s+微信公众平台)+\s*$/i, '')
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .trim()
}

function toDateIso(value) {
  if (!value) return null
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

export function wechatNewsRssUrl(query) {
  const q = `site:mp.weixin.qq.com ${String(query ?? '').trim()}`
  return `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=zh-CN&gl=CN&ceid=CN%3Azh-Hans`
}

export function parseWechatNewsRss(xml, limit = 10) {
  const blocks = [...String(xml ?? '').matchAll(/<item>([\s\S]*?)<\/item>/gi)]
  const out = []
  const seen = new Set()
  for (const m of blocks) {
    if (out.length >= limit) break
    const block = m[1]
    const link = rssTag(block, 'link').replace(/\s+/g, '')
    if (!link || seen.has(link)) continue
    const title = cleanTitle(rssTag(block, 'title')) || '微信文章'
    const summary = stripHtml(rssTag(block, 'description')).slice(0, 300)
    seen.add(link)
    out.push({ link, title, summary, publishedAt: toDateIso(rssTag(block, 'pubDate')), source: rssTag(block, 'source') })
  }
  return out
}

async function resolveWechatLink(page, candidate, { lookup } = {}) {
  try {
    await guardNavigationUrl(candidate.link, { platform: 'wechat', allowedHosts: ['news.google.com'], lookup })
    await page.goto(candidate.link, { timeoutMs: 6000 })
  } catch {
    return null
  }
  let current = ''
  for (let i = 0; i < 8; i++) {
    current = await page.currentUrl().catch(() => '')
    if (current) {
      try {
        await guardNavigationUrl(current, { platform: 'wechat', allowedHosts: ['news.google.com'], lookup })
      } catch {
        return null
      }
    }
    if (/^https:\/\/mp\.weixin\.qq\.com\/s(?:\/|\?|$)/i.test(current)) break
    if (/mp\.weixin\.qq\.com\/mp\/.*captcha|wappoc_appmsgcaptcha/i.test(current)) return null
    await sleep(400)
  }
  if (!/^https:\/\/mp\.weixin\.qq\.com\/s(?:\/|\?|$)/i.test(current)) return null
  return current
}

export const wechatSearch = {
  meta: {
    id: 'wechat.search', platform: 'wechat', kind: 'search', name: '公众号搜索（公开索引）',
    category: '搜索', auth: 'none', rateProfile: 'search', capabilities: ['search'],
  },
  async search(query, opts = {}, ctx = {}) {
    const q = String(query ?? '').trim()
    const limit = Math.max(1, Math.min(50, Number(opts?.limit) || 10))
    assertOk(q.length > 0, '搜索词不能为空')
    assertOk(ctx?.http && typeof ctx.http.get === 'function', 'HTTP 客户端不可用，无法读取公众号公开索引')
    if (!ctx?.browser || typeof ctx.browser.newSession !== 'function') {
      throw new TopicBarError('BROWSER_UNAVAILABLE', '浏览器运行时不可用，无法解析公众号文章链接')
    }
    const rss = await ctx.http.get(wechatNewsRssUrl(q), { signal: opts.signal })
    const candidates = parseWechatNewsRss(rss?.text, 30)
    assertOk(candidates.length > 0, '公众号公开索引无结果')

    const page = await ctx.browser.newSession({ platform: 'wechat', headless: ctx.headless !== false, timeoutMs: 30_000 })
    let requestGuard = null
    const out = []
    const seenUrls = new Set()
    const deadline = Date.now() + 24_000
    try {
      requestGuard = await installRequestGuard(page, { platform: 'wechat', lookup: ctx.lookup })
      for (const candidate of candidates.slice(0, 20)) {
        if (out.length >= limit) break
        if (Date.now() > deadline) break
        const url = await resolveWechatLink(page, candidate, { lookup: ctx.lookup })
        const blocked = await requestGuard.takeBlocked()
        if (blocked) throw blocked
        if (!url || seenUrls.has(url)) continue
        seenUrls.add(url)
        out.push({
          nativeId: url,
          url,
          kind: 'article',
          title: candidate.title,
          summary: candidate.summary,
          authorName: '',
          publishedAt: candidate.publishedAt,
          raw: { index: 'google-news-rss', source: candidate.source || '微信公众平台' },
        })
      }
      const blocked = await requestGuard.takeBlocked()
      if (blocked) throw blocked
    } catch (error) {
      const blocked = await requestGuard?.takeBlocked?.()
      if (blocked) throw blocked
      throw error
    } finally {
      try { await requestGuard?.close?.() } catch { /* ignore */ }
      try { await page.close() } catch { /* ignore */ }
    }
    assertOk(out.length > 0, '公众号公开搜索未解析到可读的 mp.weixin.qq.com 文章')
    return out.slice(0, limit)
  },
}

export default wechatSearch
