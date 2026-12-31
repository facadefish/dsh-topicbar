// 事实型理由与选题简报（确定性纯函数，无 I/O、无模型调用）。
// 理由只陈述可核验事实（命中/计数/时间/等级），不写预测或评价性结论。
// 9 种 type：domain | platform | resonance | heat | benchmark | baseline | material | freshness | viral
// （候选池另会把偏好评估的 type:'preference' 理由并入 reasons，见 candidates.js）。
import { TopicBarError } from './errors.js'
import { normalizePlatform, platformLabel } from './platform.js'
import { interactionsOf } from './scoring.js'

const VIDEO_PLATFORMS = new Set(['bilibili', 'douyin', 'kuaishou', 'xiaohongshu'])
const LONG_PLATFORMS = new Set(['wechat', 'zhihu', 'juejin', 'toutiao'])

export const BRIEF_FIELDS = Object.freeze(['format', 'length', 'nextStep', 'evidenceCount', 'platform'])
export const BRIEF_FORMATS = Object.freeze(['图文', '短视频', '长文', '清单', '对比', '问答'])
export const BRIEF_LENGTHS = Object.freeze(['短', '中', '长'])
export const BRIEF_NEXT_STEPS = Object.freeze(['补证据', '补对标拆解', '可进入大纲', '先查证'])

function round1(n) { return Math.round(n * 10) / 10 }

function asArray(value) {
  return Array.isArray(value) ? value : []
}

function toMs(value) {
  if (value instanceof Date) return value.getTime()
  if (typeof value === 'number' && Number.isFinite(value)) return value
  const parsed = Date.parse(value ?? '')
  return Number.isFinite(parsed) ? parsed : NaN
}

function formatCount(value) {
  const n = Number(value) || 0
  if (Math.abs(n) >= 10000) return `${round1(n / 10000)} 万`
  return String(Math.round(n * 10) / 10)
}

function formatMonthDay(value) {
  const ms = toMs(value)
  if (!Number.isFinite(ms)) return null
  return new Date(ms).toISOString().slice(5, 10)
}

function uniqueStrings(list) {
  const out = []
  const seen = new Set()
  for (const raw of asArray(list)) {
    const s = String(raw ?? '').trim()
    if (!s || seen.has(s)) continue
    seen.add(s)
    out.push(s)
  }
  return out
}

function uniquePlatforms(list) {
  const out = []
  const seen = new Set()
  for (const raw of asArray(list)) {
    const p = normalizePlatform(raw)
    if (!p || seen.has(p)) continue
    seen.add(p)
    out.push(p)
  }
  return out
}

/**
 * 构造事实型理由数组（固定顺序：domain → platform → resonance → heat → benchmark → baseline → material → freshness → viral）。
 * 入参：
 * {
 *   matchedDomains?: [{domainId, name, matchedTerms}],
 *   profilePlatforms?: string[],
 *   evidencePlatforms?: string[],
 *   clusters?: [{platforms, itemCount, clusterKey}],
 *   heat?: {bestRank?, stats?, platform?},
 *   benchmark?: [{accountName, term, sharedWords}],
 *   baseline?: {sharedWords?, recentCount?, lastWorkAt?},
 *   unusedMaterials?: number,
 *   firstSeenAt?: string|number,
 *   now?: number|string|Date,
 *   workViral?: {interactions, median, level},
 * }
 * 返回：[{type, text, refs}]，每条 refs 为可复核的结构化事实。
 */
export function buildReasons({
  matchedDomains = [],
  profilePlatforms = [],
  evidencePlatforms = [],
  clusters = [],
  heat = null,
  benchmark = [],
  baseline = null,
  unusedMaterials = 0,
  firstSeenAt = null,
  now = Date.now(),
  workViral = null,
} = {}) {
  const reasons = []
  const nowMs = Number.isFinite(toMs(now)) ? toMs(now) : Date.now()

  // 1. domain：证据文本命中领域规则
  for (const domain of asArray(matchedDomains)) {
    if (!domain) continue
    const name = String(domain.name ?? domain.domainId ?? domain.id ?? '').trim()
    if (!name) continue
    const terms = uniqueStrings(domain.matchedTerms)
    const suffix = terms.length ? `（关键词：${terms.join('、')}）` : ''
    reasons.push({
      type: 'domain',
      text: `命中关注领域「${name}」${suffix}`,
      refs: {
        domainId: domain.domainId ?? domain.id ?? null,
        name: domain.name ?? null,
        matchedTerms: terms,
      },
    })
  }

  // 2. platform：证据平台 ∈ 画像主投平台
  const profileSet = new Set(uniquePlatforms(profilePlatforms))
  if (profileSet.size) {
    for (const platform of uniquePlatforms(evidencePlatforms)) {
      if (!profileSet.has(platform)) continue
      reasons.push({
        type: 'platform',
        text: `证据来自${platformLabel(platform)}，是你的主投平台`,
        refs: { platform },
      })
    }
  }

  // 3. resonance：跨平台共振簇（≥2 平台）
  for (const cluster of asArray(clusters)) {
    if (!cluster) continue
    const platforms = uniquePlatforms(cluster.platforms)
    if (platforms.length < 2) continue
    reasons.push({
      type: 'resonance',
      text: `同一事件出现在 ${platforms.length} 个平台（${platforms.map(platformLabel).join('/')}）`,
      refs: {
        clusterKey: cluster.clusterKey ?? null,
        platforms,
        itemCount: Number(cluster.itemCount) || 0,
      },
    })
  }

  // 4. heat：有排名/互动数据
  if (heat && typeof heat === 'object') {
    const bestRank = Number.isFinite(Number(heat.bestRank)) && Number(heat.bestRank) > 0 ? Number(heat.bestRank) : null
    const interactions = interactionsOf(heat.stats ?? {})
    if (bestRank !== null || interactions > 0) {
      const platform = normalizePlatform(heat.platform)
      const rankPart = bestRank !== null
        ? `${platform ? platformLabel(platform) : ''}热榜第 ${bestRank} 名`
        : ''
      const interactionPart = interactions > 0 ? `互动 ${formatCount(interactions)}` : ''
      const text = [rankPart, interactionPart].filter(Boolean).join('，')
      if (text) {
        reasons.push({
          type: 'heat',
          text,
          refs: {
            bestRank,
            interactions,
            stats: heat.stats ?? {},
            ...(platform ? { platform } : {}),
          },
        })
      }
    }
  }

  // 5. benchmark：命中对标账号爆款主题
  for (const hit of asArray(benchmark)) {
    if (!hit) continue
    const accountName = String(hit.accountName ?? '').trim()
    const term = String(hit.term ?? '').trim()
    const sharedWords = uniqueStrings(hit.sharedWords)
    const accountPart = accountName ? `对标 @${accountName} ` : '对标作品 '
    const termPart = term ? `近 30 天爆款主题「${term}」` : '近 30 天爆款作品'
    const sharedPart = sharedWords.length ? `与本题材共享词：${sharedWords.join('、')}` : ''
    reasons.push({
      type: 'benchmark',
      text: `${accountPart}${termPart}${sharedPart}`,
      refs: {
        accountName: accountName || null,
        term: term || null,
        sharedWords,
      },
    })
  }

  // 6. baseline：与我的账号作品比较
  if (baseline && typeof baseline === 'object') {
    const sharedWords = uniqueStrings(baseline.sharedWords)
    const recentCount = Math.max(0, Number(baseline.recentCount) || 0)
    const lastWorkAt = baseline.lastWorkAt ?? baseline.latestAt ?? null
    let text = ''
    if (sharedWords.length) {
      const md = formatMonthDay(lastWorkAt)
      text = md
        ? `与你 ${md} 的作品共享词：${sharedWords.join('、')}`
        : `与你的作品共享词：${sharedWords.join('、')}`
    } else if (recentCount > 0) {
      text = `你近 ${recentCount} 条作品未出现该主题`
    } else {
      text = '你的账号暂无近期作品可比对'
    }
    reasons.push({
      type: 'baseline',
      text,
      refs: { sharedWords, recentCount, lastWorkAt: lastWorkAt ?? null },
    })
  }

  // 7. material：素材库有未用相关素材
  const unused = Math.max(0, Number(unusedMaterials) || 0)
  if (unused > 0) {
    reasons.push({
      type: 'material',
      text: `素材库另有 ${unused} 条相关素材未用于其他选题`,
      refs: { unusedMaterials: unused },
    })
  }

  // 8. freshness：首见时间
  const firstMs = toMs(firstSeenAt)
  if (Number.isFinite(firstMs)) {
    const hours = Math.max(0, (nowMs - firstMs) / 3600000)
    let text
    if (hours < 1) text = '首见于不足 1 小时前'
    else if (hours < 48) text = `首见于 ${round1(hours)} 小时前`
    else text = `首见于 ${round1(hours / 24)} 天前`
    reasons.push({
      type: 'freshness',
      text,
      refs: { firstSeenAt: firstSeenAt ?? null, hoursAgo: round1(hours) },
    })
  }

  // 9. viral：对标作品爆款等级
  if (workViral && typeof workViral === 'object' && workViral.level) {
    const interactions = Number(workViral.interactions) || 0
    const median = Number(workViral.median) || 0
    const ratio = median > 0 ? round1(interactions / median) : null
    const ratioPart = ratio !== null ? `，为中位数 ${ratio} 倍` : ''
    reasons.push({
      type: 'viral',
      text: `对标作品互动 ${formatCount(interactions)}${ratioPart}（${workViral.level}）`,
      refs: {
        interactions,
        median,
        ratio,
        level: workViral.level,
      },
    })
  }

  return reasons
}

/**
 * 确定性选题简报：只含固定枚举与事实计数，无自由文本。
 * - format/length：按首证据平台映射（视频平台→短视频/短；长文平台→长文/长；其余→图文/中）
 * - nextStep：duplicate→先查证；evidenceCount<2→补证据；无对标证据→补对标拆解；否则 可进入大纲
 * - platform：首证据平台（规范化）或 null
 * 返回 {format, length, nextStep, evidenceCount, platform}（键顺序同 BRIEF_FIELDS）。
 */
export function buildBrief({ evidenceCount = 0, platforms = [], hasBenchmarkEvidence = false, duplicate = false } = {}) {
  const list = asArray(platforms)
  const firstRaw = list.length ? String(list[0] ?? '').trim() : ''
  const platform = firstRaw ? (normalizePlatform(firstRaw) || firstRaw) : null
  const count = Math.max(0, Math.trunc(Number(evidenceCount) || 0))

  let format = '图文'
  let length = '中'
  if (platform && VIDEO_PLATFORMS.has(platform)) { format = '短视频'; length = '短' }
  else if (platform && LONG_PLATFORMS.has(platform)) { format = '长文'; length = '长' }

  let nextStep = '可进入大纲'
  if (duplicate) nextStep = '先查证'
  else if (count < 2) nextStep = '补证据'
  else if (!hasBenchmarkEvidence) nextStep = '补对标拆解'

  return { format, length, nextStep, evidenceCount: count, platform }
}

/**
 * 校验 brief 对象只含 BRIEF_FIELDS 且取值合法；未知字段或非法值抛 INVALID_INPUT。
 * 返回原对象（便于链式使用）。
 */
export function assertBriefKeys(obj) {
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
    throw new TopicBarError('INVALID_INPUT', 'brief must be an object')
  }
  const keys = Object.keys(obj)
  const unknown = keys.filter((k) => !BRIEF_FIELDS.includes(k))
  if (unknown.length) {
    throw new TopicBarError('INVALID_INPUT', `unknown brief field: ${unknown.join(', ')}`, { unknown })
  }
  if (obj.format !== undefined && !BRIEF_FORMATS.includes(obj.format)) {
    throw new TopicBarError('INVALID_INPUT', `invalid brief.format: ${String(obj.format)}`)
  }
  if (obj.length !== undefined && !BRIEF_LENGTHS.includes(obj.length)) {
    throw new TopicBarError('INVALID_INPUT', `invalid brief.length: ${String(obj.length)}`)
  }
  if (obj.nextStep !== undefined && !BRIEF_NEXT_STEPS.includes(obj.nextStep)) {
    throw new TopicBarError('INVALID_INPUT', `invalid brief.nextStep: ${String(obj.nextStep)}`)
  }
  if (obj.evidenceCount !== undefined && (!Number.isInteger(obj.evidenceCount) || obj.evidenceCount < 0)) {
    throw new TopicBarError('INVALID_INPUT', 'brief.evidenceCount must be a non-negative integer')
  }
  if (obj.platform !== undefined && obj.platform !== null && typeof obj.platform !== 'string') {
    throw new TopicBarError('INVALID_INPUT', 'brief.platform must be a string or null')
  }
  return obj
}
