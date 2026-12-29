// 平台规范化模块（从 value-objects 拆出，供领域/适配器共用）。
export { PLATFORMS, normalizePlatform, isPlatform, assertPlatform } from './value-objects.js'

export const CORE_PLATFORMS = Object.freeze([
  'xiaohongshu', 'wechat', 'douyin', 'bilibili', 'zhihu', 'x', 'weibo', 'web',
])

export function platformLabel(platform) {
  const labels = {
    xiaohongshu: '小红书', wechat: '公众号', douyin: '抖音', bilibili: 'B站', zhihu: '知乎',
    x: 'X', weibo: '微博', web: '网页', kuaishou: '快手', tieba: '贴吧', toutiao: '今日头条',
    juejin: '掘金', v2ex: 'V2EX', hackernews: 'Hacker News', sspai: '少数派', github: 'GitHub',
    bluesky: 'Bluesky', mastodon: 'Mastodon', youtube: 'YouTube', xueqiu: '雪球', rsshub: 'RSSHub',
    telegram: 'Telegram',
  }
  return labels[platform] ?? platform
}
