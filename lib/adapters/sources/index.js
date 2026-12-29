// M2 十路公开热榜适配器清单（无网络副作用，仅在 runner 调用时抓取）。
import bilibili from './bilibili/index.js'
import zhihu from './zhihu/index.js'
import weibo from './weibo/index.js'
import douyin from './douyin/index.js'
import kuaishou from './kuaishou/index.js'
import tieba from './tieba/index.js'
import toutiao from './toutiao/index.js'
import juejin from './juejin/index.js'
import v2ex from './v2ex/index.js'
import hackernews from './hackernews/index.js'
import sspai from './sspai/index.js'
import github from './github/index.js'
import bluesky from './bluesky/index.js'
import mastodon from './mastodon/index.js'
import xueqiu from './xueqiu/index.js'
import rsshub from './rsshub/index.js'
import { newsnowAdapters } from './newsnow/index.js'

export const hotAdapters = [
  bilibili, zhihu, weibo, douyin, kuaishou,
  tieba, toutiao, juejin, v2ex, hackernews,
  sspai, github, bluesky, mastodon, xueqiu, rsshub,
  ...newsnowAdapters,
]

export default hotAdapters
