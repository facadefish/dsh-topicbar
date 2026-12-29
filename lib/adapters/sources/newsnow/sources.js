// 41 路 NewsNow 源描述表：上游 ID、source_id、平台、名称、分类与逐源解析器。
// 上游基线 commit 与 MIT 许可见同目录 UPSTREAM.md；解析逻辑为内置正则/JSON 重写。
import crypto from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { num, sourceError } from '../common.js'
import {
  chunks, clean, dateIso, ensureItems, fetchJson, fetchText, relativeDate,
  rssItems, toRaw,
} from './helpers.js'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
const H = { 'user-agent': UA }
const strip = (s) => clean(s)
const toItems = (list, map) => ensureItems(list.map(map).filter((x) => x && x.title && x.url), 'newsnow')

async function rss(ctx, url) {
  return rssItems((await fetchText(ctx, url, { headers: H })).text)
}

function responseText(res) {
  const encoding = String(res?.headers?.['content-encoding'] ?? '').toLowerCase()
  if (encoding === 'gzip' && res?.buffer) return gunzipSync(res.buffer).toString('utf8')
  return res?.text ?? ''
}

async function aihot(ctx) {
  const res = await fetchText(ctx, 'https://aihot.news/feed/all.xml?aihot_actor=8d0ffb92-7f76-45e4-9d1b-8341f0eabf6c', {
    headers: { ...H, 'accept-encoding': 'gzip' },
  })
  return rssItems(responseText(res))
}

function htmlAnchors(html, re, base, { idFrom = 'url' } = {}) {
  return chunks(html, re).map((m) => {
    const href = m[1] ?? ''
    const title = clean(m[2] ?? '')
    if (!href || !title) return null
    const url = href.startsWith('http') ? href : `${base}${href}`
    return { id: idFrom === 'url' ? href : (m[3] ?? href), title, url }
  }).filter(Boolean)
}

function baidu(ctx) {
  return fetchText(ctx, 'https://top.baidu.com/board?tab=realtime', { headers: H }).then((res) => {
    const m = /<!--s-data:(.*?)-->/s.exec(res.text)
    if (!m) throw sourceError('PARSE_ERROR', 'baidu board parse')
    const data = JSON.parse(m[1])
    return toItems(data.data.cards[0].content.filter((k) => !k.isTop), (k) => ({
      id: k.rawUrl, title: k.word, url: k.rawUrl, extra: { hover: k.desc ?? '' },
    }))
  })
}

async function kr36Quick(ctx) {
  const html = (await fetchText(ctx, 'https://www.36kr.com/newsflashes', { headers: H })).text
  const items = []
  const re = /<a\b[^>]*class="[^"]*item-title[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi
  let m
  while ((m = re.exec(html))) {
    const href = m[1]
    const title = strip(m[2])
    if (!href || !title) continue
    const after = html.slice(m.index, m.index + 1200)
    const t = /class="time"[^>]*>([\s\S]*?)</.exec(after)
    const url = href.startsWith('http') ? href : `https://www.36kr.com${href}`
    items.push({ id: url, title, url, pubDate: relativeDate(t?.[1]) })
  }
  return toItems(items, (x) => x)
}

function todayShanghai() {
  const d = new Date(Date.now() + 8 * 3600_000)
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
}

async function kr36Renqi(ctx) {
  const url = `https://36kr.com/hot-list/renqi/${todayShanghai()}/1`
  const html = (await fetchText(ctx, url, { headers: { ...H, referer: 'https://www.freebuf.com/' } })).text
  const items = []
  for (const m of chunks(html, /<div\b[^>]*class="[^"]*article-item-info[^"]*"[^>]*>([\s\S]*?)<\/div>/gi)) {
    const a = /<a\b[^>]*class="[^"]*article-item-title[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(m[0])
    if (!a) continue
    const title = strip(a[2])
    const href = a[1]
    const url2 = href.startsWith('http') ? href : `https://36kr.com${href}`
    items.push({ id: url2, title, url: url2 })
  }
  if (!items.length) return kr36Quick(ctx)
  return toItems(items, (x) => x)
}

async function ithome(ctx) {
  const html = (await fetchText(ctx, 'https://www.ithome.com/list/', { headers: H })).text
  const items = []
  const re = /<a\b[^>]*class="[^"]*\bt\b[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi
  let m
  while ((m = re.exec(html))) {
    const url = m[1]
    const title = strip(m[2])
    if (!url || !title) continue
    if (url.includes('lapin') || /神券|优惠|补贴|京东/.test(title)) continue
    const near = html.slice(m.index, m.index + 1200)
    const d = /<i>([\s\S]*?)<\/i>/.exec(near)
    items.push({ id: url, title, url, pubDate: relativeDate(d?.[1]) })
  }
  return toItems(items.sort((a, b) => String(b.pubDate ?? '').localeCompare(String(a.pubDate ?? ''))), (x) => x)
}

async function thepaper(ctx) {
  const data = await fetchJson(ctx, 'https://cache.thepaper.cn/contentapi/wwwIndex/rightSidebar', { headers: H })
  return toItems(data.data.hotNews, (k) => ({
    id: k.contId, title: k.name, url: `https://www.thepaper.cn/newsDetail_forward_${k.contId}`,
    pubDate: dateIso(k.pubTimeLong),
  }))
}

async function zaobao(ctx) {
  const res = await fetchText(ctx, 'https://www.zaochenbao.com/realtime/', { headers: H })
  let html = res.text
  if (res.buffer) {
    try { html = new TextDecoder('gbk').decode(res.buffer) } catch { /* keep utf8 */ }
  }
  const items = []
  for (const m of chunks(html, /<a\b([^>]*\bclass="[^"]*item[^"]*"[^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = /href="([^"]+)"/.exec(m[1])?.[1]
    const body = m[2]
    if (!href) continue
    const title = strip(/class="[^"]*eps[^"]*"[^>]*>([\s\S]*?)</.exec(body)?.[1] ?? '')
    const d = /class="[^"]*pdt10[^"]*"[^>]*>([\s\S]*?)</.exec(body)?.[1]?.replace(/-\s/g, ' ')
    if (!title) continue
    items.push({
      id: href, title, url: href.startsWith('http') ? href : `https://www.zaochenbao.com${href}`,
      pubDate: relativeDate(d),
    })
  }
  return toItems(items.sort((a, b) => String(b.pubDate ?? '').localeCompare(String(a.pubDate ?? ''))), (x) => x)
}

async function cankaoxiaoxi(ctx) {
  const list = []
  for (const k of ['zhongguo', 'guandian', 'gj']) {
    const data = await fetchJson(ctx, `http://china.cankaoxiaoxi.com/json/channel/${k}/list.json`, { headers: H })
    for (const row of data.list ?? []) {
      const d = row.data
      if (!d) continue
      list.push({ id: d.id, title: d.title, url: d.url, pubDate: dateIso(d.publishTime) })
    }
  }
  const seen = new Set()
  const unique = list.filter((it) => {
    if (!it.id || seen.has(it.id)) return false
    seen.add(it.id)
    return true
  })
  return toItems(unique.sort((a, b) => String(b.pubDate ?? '').localeCompare(String(a.pubDate ?? ''))), (x) => x)
}

async function sputniknewscn(ctx) {
  const html = (await fetchText(ctx, 'https://sputniknews.cn/services/widget/lenta/', { headers: H })).text
  const items = []
  for (const m of chunks(html, /<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const text = m[2]
    const title = strip(/class="[^"]*lenta__item-text[^"]*"[^>]*>([\s\S]*?)</.exec(text)?.[1] ?? '')
    const unix = /class="[^"]*lenta__item-date[^"]*"[^>]*data-unixtime="([^"]+)"/.exec(text)?.[1]
    if (!title) continue
    const href = m[1]
    items.push({
      id: href, title, url: href.startsWith('http') ? href : `https://sputniknews.cn${href}`,
      pubDate: unix ? dateIso(unix) : null,
    })
  }
  return toItems(items, (x) => x)
}

async function ifeng(ctx) {
  const html = (await fetchText(ctx, 'https://www.ifeng.com/', { headers: H })).text
  const m = /var\s+allData\s*=\s*(\{[\s\S]*?\});/.exec(html)
  if (!m) throw sourceError('PARSE_ERROR', 'ifeng allData parse')
  const data = JSON.parse(m[1])
  return toItems(data.hotNews1 ?? [], (x) => ({
    id: x.url, title: x.title, url: x.url, pubDate: dateIso(x.newsTime),
  }))
}

async function tencent(ctx) {
  const data = await fetchJson(ctx, 'https://i.news.qq.com/web_backend/v2/getTagInfo?tagId=aEWqxLtdgmQ%3D', {
    headers: { ...H, referer: 'https://news.qq.com/' },
  })
  const list = data?.data?.tabs?.[0]?.articleList ?? []
  return toItems(list, (x) => ({
    id: x.id, title: x.title, url: x.link_info?.url, extra: { hover: x.desc ?? '' },
  }))
}

async function hupu(ctx) {
  const html = (await fetchText(ctx, 'https://bbs.hupu.com/topic-daily-hot', { headers: H })).text
  const items = []
  const re = /<li class="bbs-sl-web-post-body">[\s\S]*?<a href="(\/[^"]+?\.html)"[^>]*?class="p-title"[^>]*>([^<]+)<\/a>/g
  let m
  while ((m = re.exec(html))) items.push({ id: m[1], title: strip(m[2]), url: `https://bbs.hupu.com${m[1]}` })
  return toItems(items, (x) => x)
}

async function dongqiudi(ctx) {
  const data = await fetchJson(ctx, 'https://api.dongqiudi.com/app/tabs/web/1.json', { headers: H })
  return toItems(data.articles ?? [], (x) => ({
    id: String(x.id), title: x.title, url: x.share || x.url || `https://www.dongqiudi.com/article/${x.id}`,
    pubDate: dateIso(x.created_at),
  })).sort((a, b) => String(b.pubDate ?? '').localeCompare(String(a.pubDate ?? '')))
}

async function douban(ctx) {
  const data = await fetchJson(ctx, 'https://m.douban.com/rexxar/api/v2/subject/recent_hot/movie', {
    headers: { ...H, referer: 'https://movie.douban.com/', accept: 'application/json, text/plain, */*' },
  })
  return toItems(data.items ?? [], (x) => ({
    id: String(x.id), title: x.title, url: `https://movie.douban.com/subject/${x.id}`,
    extra: { info: String(x.card_subtitle ?? '').split(' / ').slice(0, 3).join(' / '), hover: x.card_subtitle ?? '' },
  }))
}

async function steam(ctx) {
  const html = (await fetchText(ctx, 'https://store.steampowered.com/stats/stats/', { headers: H })).text
  const items = []
  for (const m of chunks(html, /<tr\b[^>]*class="[^"]*player_count_row[^"]*"[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const row = m[1]
    const a = /<a\b[^>]*class="[^"]*gameLink[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(row)
    if (!a) continue
    const cur = /class="[^"]*currentServers[^"]*"[^>]*>([\s\S]*?)</.exec(row)?.[1]
    items.push({ id: a[1], title: strip(a[2]), url: a[1], extra: { info: strip(cur) } })
  }
  return toItems(items, (x) => x)
}

function md5(s) { return crypto.createHash('md5').update(s).digest('hex') }

async function coolapk(ctx) {
  const device = [10, 6, 6, 6, 14].map((n) => Math.random().toString(36).slice(2, 2 + n)).join('-')
  const now = Math.floor(Date.now() / 1000)
  const tokenInput = `token://com.coolapk.market/c67ef5943784d09750dcfbb31020f0ab?${md5(String(now))}$${device}&com.coolapk.market`
  const token = `${md5(Buffer.from(tokenInput).toString('base64'))}${device}0x${now.toString(16)}`
  const url = 'https://api.coolapk.com/v6/page/dataList?url=%2Ffeed%2FstatList%3FcacheExpires%3D300%26statType%3Dday%26sortField%3Ddetailnum%26title%3D%E4%BB%8A%E6%97%A5%E7%83%AD%E9%97%A8&title=%E4%BB%8A%E6%97%A5%E7%83%AD%E9%97%A8&subTitle=&page=1'
  const data = await fetchJson(ctx, url, {
    headers: {
      'X-Requested-With': 'XMLHttpRequest', 'X-App-Id': 'com.coolapk.market', 'X-App-Token': token,
      'X-Sdk-Int': '29', 'X-Sdk-Locale': 'zh-CN', 'X-App-Version': '11.0', 'X-Api-Version': '11', 'X-App-Code': '2101202',
      'user-agent': 'Dalvik/2.1.0 (Linux; U; Android 10; Redmi K30 5G MIUI/V12.0.3.0.QGICMXM) (#Build; Redmi; Redmi K30 5G; QKQ1.191222.002 test-keys; 10) +CoolMarket/11.0-2101202',
    },
  })
  return toItems(data.data ?? [], (i) => ({
    id: i.id, title: i.editor_title || strip(i.message).split('\n')[0], url: `https://www.coolapk.com${i.url}`,
    extra: { info: i.targetRow?.subTitle ?? '' },
  }))
}

async function nowcoder(ctx) {
  const data = await fetchJson(ctx, `https://gw-c.nowcoder.com/api/sparta/hot-search/top-hot-pc?size=20&_=${Date.now()}&t=`, { headers: H })
  return toItems(data.data.result ?? [], (k) => {
    if (k.type === 74) return { id: k.uuid, title: k.title, url: `https://www.nowcoder.com/feed/main/detail/${k.uuid}` }
    if (k.type === 0) return { id: k.id, title: k.title, url: `https://www.nowcoder.com/discuss/${k.id}` }
    return null
  })
}

async function freebuf(ctx) {
  return rssItems((await fetchText(ctx, 'https://www.freebuf.com/feed', { headers: H })).text)
}

async function chongbuluoHot(ctx) {
  const html = (await fetchText(ctx, 'https://www.chongbuluo.com/forum.php?mod=guide&view=hot', { headers: H })).text
  const items = []
  for (const m of chunks(html, /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const row = m[1]
    // 帖子链接在 class="xst" 的标题锚点上；不能取每行第一个 <a>（那是作者头像链接）。
    const xst = /<a\b([^>]*\bclass="[^"]*\bxst\b[^"]*"[^>]*)>([\s\S]*?)<\/a>/i.exec(row)
    if (!xst) continue
    const title = strip(xst[2])
    const href = clean(/href="([^"]+)"/i.exec(xst[1])?.[1] ?? '')
    if (!title || !href) continue
    items.push({ id: href, title, url: href.startsWith('http') ? href : `https://www.chongbuluo.com/${href.replace(/^\.?\//, '')}`, extra: { hover: title } })
  }
  return toItems(items, (x) => x)
}

async function qqvideo(ctx) {
  const body = {
    page_params: {
      rank_channel_id: '100113', rank_name: 'HotSearch', rank_page_size: '30',
      tab_mvl_sub_mod_id: '792ac_19e77Sub_1b2', tab_name: '热搜榜', tab_type: 'hot_rank',
      tab_vl_data_src: 'f5200deb4596bbf3', page_id: 'scms_shake', page_type: 'scms_shake',
      source_key: '', tag_id: '', tag_type: '', new_mark_label_enabled: '1',
    },
    page_context: { page_index: '1' },
    flip_info: {
      page_strategy_id: '', page_module_id: '792ac_19e77', module_strategy_id: {}, sub_module_id: '20251106065177',
      flip_params: {
        folding_screen_show_num: '', is_mvl: '1',
        mvl_strategy_info: '{"default_strategy_id":"06755800b45b49238582a6fa1ad0f5c5","default_version":"3836","hit_page_uuid":"b5080d97dc694a5fb50eb9e7c99326ac","hit_tab_info":null,"gray_status_info":null,"bypass_to_un_exp_id":""}',
        mvl_sub_mod_id: '20251106065177', pad_post_show_num: '', pad_pro_post_show_num: '', pad_pro_small_hor_pic_display_num: '',
        pad_small_hor_pic_display_num: '', page_id: 'scms_shake', page_num: '0', page_type: 'scms_shake', post_show_num: '',
        shake_size: '', small_hor_pic_display_num: '', source_key: '100113',
        un_policy_id: '06755800b45b49238582a6fa1ad0f5c5', un_strategy_id: '06755800b45b49238582a6fa1ad0f5c5',
      },
      relace_children_key: [],
    },
  }
  const res = await ctx.http.postJson('https://pbaccess.video.qq.com/trpc.vector_layout.page_view.PageService/getCard?video_appid=3000010&vversion_platform=2', body, {
    headers: { ...H, referer: 'https://v.qq.com/' }, signal: ctx.signal,
  })
  const data = res.json
  const cards = data?.data?.card?.children_list?.list?.cards ?? []
  return toItems(cards, (item) => ({
    id: String(item.id), title: item.params?.title,
    url: `https://v.qq.com/x/cover/${item.params?.cid ?? item.id}.html`,
    pubDate: item.params?.publish_date ?? null, extra: { hover: item.params?.sub_title ?? '' },
  }))
}

async function iqiyi(ctx) {
  const url = 'https://mesh.if.iqiyi.com/portal/lw/v7/channel/card/videoTab?channelName=recommend&data_source=v7_rec_sec_hot_rank_list&tempId=85&count=30&block_id=hot_ranklist&device=14a4b5ba98e790dce6dc07482447cf48&from=webapp'
  const resp = await fetchJson(ctx, url, { headers: { ...H, referer: 'https://www.iqiyi.com' } })
  const list = resp?.items?.[0]?.video?.[0]?.data ?? []
  return toItems(list, (item) => ({
    id: String(item.entity_id), title: item.title, url: item.page_url, pubDate: item.showDate ?? null,
    extra: { info: item.desc ?? '', hover: item.description ?? '' },
  }))
}

const wscnBase = 'https://api-one-wscn.awtmt.com/apiv1/content'
async function wallstreetcnLive(ctx) {
  const data = await fetchJson(ctx, `${wscnBase}/lives?channel=global-channel&limit=30`, { headers: H })
  return toItems(data.data.items ?? [], (k) => ({
    id: k.id, title: k.title || k.content_text, url: k.uri, extra: { date: dateIso(k.display_time) },
  }))
}
async function wallstreetcnNews(ctx) {
  const data = await fetchJson(ctx, `${wscnBase}/information-flow?channel=global-channel&accept=article&limit=30`, { headers: H })
  return toItems((data.data.items ?? []).filter((k) => k.resource_type !== 'theme' && k.resource_type !== 'ad' && k.resource?.type !== 'live' && k.resource?.uri).map((k) => k.resource), (h) => ({
    id: h.id, title: h.title || h.content_short, url: h.uri, extra: { date: dateIso(h.display_time) },
  }))
}
async function wallstreetcnHot(ctx) {
  const data = await fetchJson(ctx, `${wscnBase}/articles/hot?period=all`, { headers: H })
  return toItems(data.data.day_items ?? [], (h) => ({ id: h.id, title: h.title, url: h.uri }))
}

function clsUrl(apiUrl, more = {}) {
  const params = new URLSearchParams({ appName: 'CailianpressWeb', os: 'web', sv: '7.7.5', ...more })
  params.sort()
  const sign = md5(crypto.createHash('sha1').update(params.toString()).digest('hex'))
  params.append('sign', sign)
  return `${apiUrl}?${params.toString()}`
}
async function clsTelegraph(ctx) {
  const data = await fetchJson(ctx, clsUrl('https://www.cls.cn/v1/roll/get_roll_list', {
    last_time: Math.floor(Date.now() / 1000), refresh_type: 1, rn: 30,
  }), { headers: { ...H, referer: 'https://www.cls.cn/telegraph' } })
  return toItems((data.data.roll_data ?? []).filter((k) => !k.is_ad), (k) => ({
    id: k.id, title: k.title || k.brief, url: `https://www.cls.cn/detail/${k.id}`, pubDate: dateIso(k.ctime),
  }))
}
async function clsDepth(ctx) {
  const data = await fetchJson(ctx, clsUrl('https://www.cls.cn/v3/depth/home/assembled/1000'), { headers: H })
  return toItems((data.data.depth_list ?? []).sort((a, b) => b.ctime - a.ctime), (k) => ({
    id: k.id, title: k.title || k.brief, url: `https://www.cls.cn/detail/${k.id}`, pubDate: dateIso(k.ctime),
  }))
}
async function clsHot(ctx) {
  const data = await fetchJson(ctx, clsUrl('https://www.cls.cn/v2/article/hot/list'), { headers: H })
  return toItems(data.data ?? [], (k) => ({ id: k.id, title: k.title || k.brief, url: `https://www.cls.cn/detail/${k.id}` }))
}

function cookieHeader(res) {
  const raw = res?.headers?.['set-cookie']
  const list = Array.isArray(raw) ? raw : (typeof raw === 'string' ? [raw] : [])
  return list.map((c) => String(c).split(';')[0]).filter(Boolean).join('; ')
}
async function xueqiu(ctx) {
  const home = await fetchText(ctx, 'https://www.xueqiu.com/hq', { headers: H })
  const cookie = cookieHeader(home)
  const data = await fetchJson(ctx, 'https://stock.xueqiu.com/v5/stock/hot_stock/list.json?size=30&_type=10&type=10', {
    headers: { ...H, ...(cookie ? { cookie } : {}) },
  })
  return toItems((data.data.items ?? []).filter((k) => !k.ad), (k) => ({
    id: k.code, title: k.name, url: `https://xueqiu.com/s/${k.code}`, extra: { info: `${k.percent}% ${k.exchange}` },
    kind: 'page', stats: { percent: num(k.percent) },
  }))
}

async function gelonghui(ctx) {
  const html = (await fetchText(ctx, 'https://www.gelonghui.com/news/', { headers: H })).text
  const items = []
  for (const m of chunks(html, /<section\b[^>]*class="[^"]*article-content[^"]*"[^>]*>([\s\S]*?)<\/section>\s*<\/section>/gi)) {
    const block = m[0]
    const href = /<a\b[^>]*href="([^"]+)"[^>]*>/i.exec(block)?.[1]
    const title = strip(/<h2[^>]*>([\s\S]*?)<\/h2>/i.exec(block)?.[1] ?? '')
    if (!href || !title) continue
    const times = chunks(block, /<span[^>]*>([\s\S]*?)<\/span>/gi).map((x) => strip(x[1]))
    items.push({
      id: href, title, url: href.startsWith('http') ? href : `https://www.gelonghui.com${href}`,
      pubDate: relativeDate(times.find((t) => /前|昨天|今天|\d{2}:\d{2}/.test(t))),
      extra: { info: times.find((t) => /分钟|小时|天|周/.test(t)) ?? '' },
    })
  }
  return toItems(items, (x) => x)
}

async function jin10(ctx) {
  const text = (await fetchText(ctx, `https://www.jin10.com/flash_newest.js?t=${Date.now()}`, { headers: H })).text
  const json = text.replace(/^var\s+newest\s*=\s*/, '').replace(/;*\s*$/, '').trim()
  const data = JSON.parse(json)
  return toItems((data ?? []).filter((k) => (k.data?.title || k.data?.content) && !k.channel?.includes(5)), (k) => {
    const raw = String(k.data.title || k.data.content).replace(/<\/?b>/g, '')
    const m = /^【([^】]*)】(.*)$/.exec(raw)
    return {
      id: k.id, title: m?.[1] ?? raw, url: `https://flash.jin10.com/detail/${k.id}`,
      pubDate: dateIso(k.time), extra: { hover: m?.[2] ?? '', info: k.important ? '✰' : '' },
    }
  })
}

async function fastbullExpress(ctx) {
  // Fastbull 的 CDN 对 IP 形式的代理 CONNECT 返回 /accessDenied/，仅对此固定源使用主机名 CONNECT。
  const html = (await fetchText(ctx, 'https://www.fastbull.com/cn/express-news', { headers: H, proxyHostname: true })).text
  const items = []
  // 上游使用 .content-list.news-list：只取主新闻列，不能把侧栏
  // "news-list content-list-<id>"（前缀类名）也切进来，否则会重复解析。
  const starts = [...html.matchAll(/<div\b[^>]*class="([^"]*)"[^>]*>/gi)]
    .filter((m) => {
      const classes = m[1].split(/\s+/)
      return classes.includes('content-list') && classes.includes('news-list')
    })
  const seen = new Set()
  for (let i = 0; i < starts.length; i++) {
    const block = html.slice(starts[i].index, starts[i + 1]?.index ?? html.length)
    const root = starts[i][0]
    const titleRaw = strip(/class="[^"]*title_name[^"]*"[^>]*>([\s\S]*?)</.exec(block)?.[1] ?? '')
    const dataHref = /data-href="([^"]+)"/.exec(block)?.[1]
    const dataId = /data-id="([^"]+)"/.exec(root)?.[1]
    const date = /data-date="([^"]+)"/.exec(root)?.[1]
    if (!titleRaw || (!dataHref && !dataId)) continue
    const key = dataHref || dataId
    if (seen.has(key)) continue
    seen.add(key)
    const title = /【(.+)】/.exec(titleRaw)?.[1] ?? titleRaw
    const rawPath = dataHref || dataId
    const path = rawPath.startsWith('/') ? rawPath : `/cn/fastshort/${rawPath}`
    items.push({ id: rawPath, title: title.length < 4 ? titleRaw : title, url: `https://www.fastbull.com${path}`, pubDate: dateIso(date) })
  }
  return toItems(items.sort((a, b) => String(b.pubDate ?? '').localeCompare(String(a.pubDate ?? ''))), (x) => x)
}
async function fastbullNews(ctx) {
  const html = (await fetchText(ctx, 'https://www.fastbull.com/cn/news', { headers: H, proxyHostname: true })).text
  const items = []
  const seen = new Set()
  for (const m of chunks(html, /<a\b([^>]*class="[^"]*trending_type[^"]*"[^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = /href="([^"]+)"/.exec(m[1])?.[1]
    const title = strip(/class="[^"]*title[^"]*"[^>]*>([\s\S]*?)</.exec(m[2])?.[1] ?? '')
    const date = /data-date="([^"]+)"/.exec(m[2])?.[1]
    if (!href || !title || seen.has(href)) continue
    seen.add(href)
    items.push({ id: href, title, url: href.startsWith('http') ? href : `https://www.fastbull.com${href}`, pubDate: dateIso(date) })
  }
  return toItems(items, (x) => x)
}

async function mktnews(ctx) {
  const data = await fetchJson(ctx, 'https://api.mktnews.net/api/flash?type=0&limit=50', {
    headers: { ...H, origin: 'https://mktnews.net', referer: 'https://mktnews.net/' },
  })
  return toItems((data.data ?? []).sort((a, b) => new Date(b.time) - new Date(a.time)), (item) => ({
    id: item.id,
    title: item.data.title || /^【([^】]*)】(.*)$/.exec(item.data.content ?? '')?.[1] || item.data.content,
    url: `https://mktnews.net/flashDetail.html?id=${item.id}`,
    pubDate: dateIso(item.time),
    extra: { info: item.important === 1 ? 'Important' : '', hover: item.data.content ?? '' },
  }))
}

async function v2exShare(ctx) {
  const list = []
  for (const k of ['create', 'ideas', 'programmer', 'share']) {
    const data = await fetchJson(ctx, `https://www.v2ex.com/feed/${k}.json`, { headers: H })
    for (const it of data.items ?? []) {
      list.push({ id: it.id, title: it.title, url: it.url, pubDate: dateIso(it.date_modified ?? it.date_published) })
    }
  }
  return toItems(list.sort((a, b) => String(b.pubDate ?? '').localeCompare(String(a.pubDate ?? ''))), (x) => x)
}

export const NEWS_SOURCES = [
  { upstream: 'baidu', id: 'baidu.hot', platform: 'baidu', name: '百度热搜', category: '综合', fetch: baidu },
  { upstream: '36kr', id: '36kr.hot', platform: '36kr', name: '36氪', category: '科技', fetch: kr36Quick },
  { upstream: '36kr-quick', id: '36kr.hot.quick', platform: '36kr', name: '36氪·快讯', category: '科技', fetch: kr36Quick },
  { upstream: '36kr-renqi', id: '36kr.hot.renqi', platform: '36kr', name: '36氪·人气', category: '科技', fetch: kr36Renqi },
  { upstream: 'ithome', id: 'ithome.hot', platform: 'ithome', name: 'IT之家', category: '科技', fetch: ithome },
  { upstream: 'thepaper', id: 'thepaper.hot', platform: 'thepaper', name: '澎湃新闻', category: '综合', fetch: thepaper },
  { upstream: 'zaobao', id: 'zaobao.hot', platform: 'zaobao', name: '联合早报', category: '综合', fetch: zaobao },
  { upstream: 'cankaoxiaoxi', id: 'cankaoxiaoxi.hot', platform: 'cankaoxiaoxi', name: '参考消息', category: '综合', fetch: cankaoxiaoxi },
  { upstream: 'sputniknewscn', id: 'sputniknewscn.hot', platform: 'sputniknewscn', name: '卫星通讯社', category: '综合', fetch: sputniknewscn },
  { upstream: 'ifeng', id: 'ifeng.hot', platform: 'ifeng', name: '凤凰网', category: '综合', fetch: ifeng },
  { upstream: 'tencent-hot', id: 'tencent.hot', platform: 'tencent', name: '腾讯新闻·热榜', category: '综合', fetch: tencent },
  { upstream: 'hupu', id: 'hupu.hot', platform: 'hupu', name: '虎扑', category: '社区', fetch: hupu },
  { upstream: 'dongqiudi', id: 'dongqiudi.hot', platform: 'dongqiudi', name: '懂球帝', category: '体育', fetch: dongqiudi },
  { upstream: 'douban', id: 'douban.hot', platform: 'douban', name: '豆瓣', category: '社区', fetch: douban },
  { upstream: 'steam', id: 'steam.hot', platform: 'steam', name: 'Steam', category: '游戏', fetch: steam },
  { upstream: 'coolapk', id: 'coolapk.hot', platform: 'coolapk', name: '酷安', category: '社区', fetch: coolapk },
  { upstream: 'nowcoder', id: 'nowcoder.hot', platform: 'nowcoder', name: '牛客', category: '社区', fetch: nowcoder },
  { upstream: 'freebuf', id: 'freebuf.hot', platform: 'freebuf', name: 'FreeBuf', category: '科技', fetch: freebuf },
  { upstream: 'solidot', id: 'solidot.hot', platform: 'solidot', name: 'Solidot', category: '科技', fetch: (ctx) => rss(ctx, 'https://www.solidot.org/index.rss') },
  { upstream: 'producthunt', id: 'producthunt.hot', platform: 'producthunt', name: 'Product Hunt', category: '科技', fetch: (ctx) => rss(ctx, 'https://www.producthunt.com/feed') },
  { upstream: 'aihot', id: 'aihot.hot', platform: 'aihot', name: 'AI 热榜', category: '科技', fetch: aihot },
  { upstream: 'chongbuluo-latest', id: 'chongbuluo.hot.latest', platform: 'chongbuluo', name: '虫部落·最新', category: '社区', fetch: (ctx) => rss(ctx, 'https://www.chongbuluo.com/forum.php?mod=rss&view=newthread') },
  { upstream: 'chongbuluo-hot', id: 'chongbuluo.hot.hot', platform: 'chongbuluo', name: '虫部落·热门', category: '社区', fetch: chongbuluoHot },
  { upstream: 'qqvideo-tv-hotsearch', id: 'qqvideo.hot.search', platform: 'qqvideo', name: '腾讯视频·热搜', category: '视频', fetch: qqvideo },
  { upstream: 'iqiyi-hot-ranklist', id: 'iqiyi.hot.rank', platform: 'iqiyi', name: '爱奇艺·热榜', category: '视频', fetch: iqiyi },
  { upstream: 'wallstreetcn', id: 'wallstreetcn.hot', platform: 'wallstreetcn', name: '华尔街见闻', category: '财经', fetch: wallstreetcnLive },
  { upstream: 'wallstreetcn-quick', id: 'wallstreetcn.hot.quick', platform: 'wallstreetcn', name: '华尔街见闻·快讯', category: '财经', fetch: wallstreetcnLive },
  { upstream: 'wallstreetcn-news', id: 'wallstreetcn.hot.news', platform: 'wallstreetcn', name: '华尔街见闻·资讯', category: '财经', fetch: wallstreetcnNews },
  { upstream: 'wallstreetcn-hot', id: 'wallstreetcn.hot.rank', platform: 'wallstreetcn', name: '华尔街见闻·热榜', category: '财经', fetch: wallstreetcnHot },
  { upstream: 'cls-telegraph', id: 'cls.hot.telegraph', platform: 'cls', name: '财联社·电报', category: '财经', fetch: clsTelegraph },
  { upstream: 'cls-depth', id: 'cls.hot.depth', platform: 'cls', name: '财联社·深度', category: '财经', fetch: clsDepth },
  { upstream: 'cls-hot', id: 'cls.hot.rank', platform: 'cls', name: '财联社·热门', category: '财经', fetch: clsHot },
  { upstream: 'xueqiu-hotstock', id: 'xueqiu.hot.stock', platform: 'xueqiu', name: '雪球·热股', category: '财经', fetch: xueqiu },
  { upstream: 'gelonghui', id: 'gelonghui.hot', platform: 'gelonghui', name: '格隆汇', category: '财经', fetch: gelonghui },
  { upstream: 'jin10', id: 'jin10.hot', platform: 'jin10', name: '金十数据', category: '财经', fetch: jin10 },
  { upstream: 'fastbull-express', id: 'fastbull.hot.express', platform: 'fastbull', name: '法布财经·快讯', category: '财经', fetch: fastbullExpress },
  { upstream: 'fastbull-news', id: 'fastbull.hot.news', platform: 'fastbull', name: '法布财经·资讯', category: '财经', fetch: fastbullNews },
  { upstream: 'mktnews', id: 'mktnews.hot', platform: 'mktnews', name: '市场快讯', category: '财经', fetch: mktnews },
  { upstream: 'mktnews-flash', id: 'mktnews.hot.flash', platform: 'mktnews', name: '市场快讯·快讯', category: '财经', fetch: mktnews },
  { upstream: 'kaopu', id: 'kaopu.hot', platform: 'kaopu', name: '靠谱', category: '财经', fetch: (ctx) => rss(ctx, 'https://kaopunews.com/feed.xml') },
  { upstream: 'v2ex-share', id: 'v2ex.hot.share', platform: 'v2ex', name: 'V2EX 分享', category: '社区', fetch: v2exShare },
]

export default NEWS_SOURCES
