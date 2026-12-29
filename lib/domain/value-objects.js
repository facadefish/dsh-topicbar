// TopicBar Value Objects — 枚举与平台规范化。

export const PLATFORMS = Object.freeze([
  'xiaohongshu', 'wechat', 'douyin', 'bilibili', 'zhihu', 'x', 'weibo', 'web',
  'kuaishou', 'tieba', 'toutiao', 'juejin', 'v2ex', 'hackernews', 'sspai', 'github',
  'bluesky', 'mastodon', 'youtube', 'xueqiu', 'rsshub', 'telegram', 'baidu', '36kr',
  'ithome', 'thepaper', 'zaobao', 'cankaoxiaoxi', 'sputniknewscn', 'ifeng', 'tencent',
  'hupu', 'dongqiudi', 'douban', 'steam', 'coolapk', 'nowcoder', 'freebuf', 'solidot',
  'producthunt', 'aihot', 'chongbuluo', 'qqvideo', 'iqiyi', 'wallstreetcn', 'cls',
  'gelonghui', 'jin10', 'fastbull', 'mktnews', 'kaopu',
])

export const CONTENT_KINDS = Object.freeze(['article', 'video', 'note', 'post', 'answer', 'thread', 'page'])
export const SOURCE_KINDS = Object.freeze(['hot', 'search', 'read', 'account'])
export const AUTH_KINDS = Object.freeze(['none', 'cookie', 'login', 'api_key'])
export const TOPIC_STATUSES = Object.freeze(['idea', 'researching', 'ready', 'used', 'archived'])
export const MATERIAL_TYPES = Object.freeze(['link', 'text', 'image', 'file'])
export const ASSET_KINDS = Object.freeze(['cover', 'media', 'content', 'attachment'])
export const ERROR_CODES = Object.freeze([
  'NOT_LOGGED_IN', 'RATE_LIMITED', 'NOT_FOUND', 'TIMEOUT', 'PARSE_ERROR',
  'SOURCE_DOWN', 'PLATFORM_LIMITED', 'CAPTION_BLOCKED', 'INVALID_INPUT',
  'PAYLOAD_TOO_LARGE', 'CONFLICT', 'STORAGE_ERROR', 'FORBIDDEN',
  'METHOD_NOT_ALLOWED', 'BROWSER_UNAVAILABLE', 'BROWSER_PROFILE_IN_USE',
  'BROWSER_ELEMENT_NOT_FOUND', 'ABORTED', 'OFFLINE', 'PERMISSION', 'INTERNAL',
])

const ALIASES = Object.freeze({
  xhs: 'xiaohongshu', xiaohongshu: 'xiaohongshu', 小红书: 'xiaohongshu',
  weixin: 'wechat', gzh: 'wechat', 公众号: 'wechat', 微信公众号: 'wechat', wechat: 'wechat',
  b站: 'bilibili', bilibili: 'bilibili', 哔哩哔哩: 'bilibili',
  zhihu: 'zhihu', 知乎: 'zhihu', weibo: 'weibo', 微博: 'weibo', douyin: 'douyin', 抖音: 'douyin',
  twitter: 'x', x: 'x', hn: 'hackernews', 'hacker news': 'hackernews', hackernews: 'hackernews',
  少数派: 'sspai', 掘金: 'juejin', 贴吧: 'tieba', 头条: 'toutiao', 今日头条: 'toutiao',
})

/** 平台别名 -> 规范 Platform；未知返回 null（调用方可报 INVALID_INPUT）。 */
export function normalizePlatform(value) {
  if (typeof value !== 'string') return null
  const key = value.trim().toLowerCase()
  if (ALIASES[key]) return ALIASES[key]
  return PLATFORMS.includes(key) ? key : null
}

export function isPlatform(value) {
  return typeof value === 'string' && PLATFORMS.includes(value)
}

export function assertPlatform(value) {
  const p = normalizePlatform(value)
  if (!p) throw new TypeError(`unknown platform: ${value}`)
  return p
}

export function enumCheck(list, value) {
  return typeof value === 'string' && list.includes(value)
}
