// 账号发现（v7 5.5）：按领域规则/关键词在公开搜索里找候选作者，聚合成「可添加的对标账号」候选。
// 只负责发现与可选添加，不做登录、不读 Cookie；每个平台/账号支持度由公开抓取能力决定。
// 查询计划（方案 §5.5）：每平台每次调用只发 1 条查询（预算 = 平台数 × 1），结果取适配器上限 50 条；
// 时间窗按 publishedAt（缺失回退 fetchedAt）过滤，排除词本地剔除；作者在同平台内按 authorId
// （缺失按归一化昵称）聚合；addable 的唯一判据是 parsePublicTarget(platform, authorId) 能否解析。
import { assertInput } from '../../domain/errors.js'
import { parseSubscriptionRule } from '../../domain/signals.js'
import { interactionsOf } from '../../domain/scoring.js'

const DEFAULT_LIMIT = 10
const MAX_LIMIT = 100
const DEFAULT_WINDOW_HOURS = 168
const MAX_WINDOW_HOURS = 24 * 30
const DEFAULT_MIN_WORKS = 2
const MAX_MIN_WORKS = 50
const PER_PLATFORM_LIMIT = 50
const TOP_WORKS_LIMIT = 3
const FALLBACK_QUERY = '热门'
const DEFAULT_PLATFORMS = Object.freeze(['bilibili', 'zhihu', 'weibo', 'xiaohongshu', 'douyin', 'kuaishou', 'x', 'wechat'])
// 仅支持粘贴主页链接的平台：搜索结果里只有作者昵称/ID，不能自动拼出可用主页。
const MANUAL_PROFILE_PLATFORMS = new Set(['xiaohongshu', 'zhihu'])
const MANUAL_HINT = '复制该账号主页链接后用 accounts.add 添加'

function splitList(value) {
  if (value === null || value === undefined || value === '') return null
  const raw = Array.isArray(value) ? value : String(value).split(',')
  const out = []
  for (const v of raw) {
    const s = String(v ?? '').trim()
    if (s && !out.includes(s)) out.push(s)
  }
  return out.length ? out : null
}

function clampInt(value, fallback, min, max) {
  if (value === null || value === undefined || value === '') return fallback
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, Math.floor(n)))
}

function boolOf(value) {
  if (value === true || value === 1) return true
  if (typeof value === 'string') return value === '1' || value === 'true'
  return false
}

function parseStats(raw) {
  if (!raw) return {}
  if (typeof raw === 'object') return raw
  try {
    const obj = JSON.parse(raw)
    return obj && typeof obj === 'object' ? obj : {}
  } catch { return {} }
}

function parseJsonArray(raw) {
  if (Array.isArray(raw)) return raw.map((x) => String(x ?? '').trim()).filter(Boolean)
  if (typeof raw !== 'string' || !raw.trim()) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.map((x) => String(x ?? '').trim()).filter(Boolean) : []
  } catch { return [] }
}

function toMs(value) {
  if (value === null || value === undefined || value === '') return NaN
  const ms = Date.parse(value)
  return Number.isFinite(ms) ? ms : NaN
}

function round1(n) {
  return Math.round(Number(n) * 10) / 10
}

function medianOf(values) {
  const list = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b)
  if (!list.length) return 0
  const mid = Math.floor(list.length / 2)
  return list.length % 2 === 1 ? list[mid] : (list[mid - 1] + list[mid]) / 2
}

// 词匹配口径与 lib/domain/signals.js 的 containsTerm 一致：ASCII 词做词边界扫描，避免 "ai" 误命中 "paid"。
function textHasTerm(haystack, term) {
  if (!term) return false
  if (!/^[a-z0-9]+$/.test(term)) return haystack.includes(term)
  let idx = 0
  while ((idx = haystack.indexOf(term, idx)) !== -1) {
    const before = idx === 0 ? ' ' : haystack[idx - 1]
    const after = idx + term.length >= haystack.length ? ' ' : haystack[idx + term.length]
    const isWordChar = (ch) => /[a-z0-9]/.test(ch)
    if (!isWordChar(before) && !isWordChar(after)) return true
    idx += 1
  }
  return false
}

function normAuthorName(name) {
  return String(name ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim()
}

export function createDiscover({
  repos, clock = null,
  searchService = null, searchPlatforms = null, settings = null, domainService = null,
  accountsService = null,
  // 平台主页解析由组合根注入（lib/index.js 的 parsePublicTarget），避免应用层依赖具体实现。
  parseTarget = null,
} = {}) {
  assertInput(repos?.accounts, 'Discover 需要 repos')
  const nowIso = () => (clock?.nowIso ? clock.nowIso() : new Date().toISOString())
  const referenceMs = () => {
    const ms = Date.parse(nowIso())
    return Number.isFinite(ms) ? ms : Date.now()
  }

  // 可搜平台集合：searchPlatforms 可以是平台名数组、{platform, sourceId} 数组，或返回它们的函数；
  // 未注入时为 null（未知），此时不预判 unsupported，交由搜索结果决定。
  function searchEntries() {
    let raw = searchPlatforms
    if (typeof raw === 'function') {
      try { raw = raw() } catch { raw = null }
    }
    if (!Array.isArray(raw)) return null
    const out = []
    for (const x of raw) {
      if (typeof x === 'string') {
        const p = x.trim()
        if (p) out.push({ platform: p, sourceId: null })
        continue
      }
      if (x && typeof x === 'object') {
        const p = String(x.platform ?? x.meta?.platform ?? '').trim()
        if (p) out.push({ platform: p, sourceId: x.sourceId ?? x.source_id ?? x.id ?? null })
      }
    }
    return out
  }

  const entries = searchEntries()
  const availablePlatforms = entries ? [...new Set(entries.map((e) => e.platform))] : null

  function disabledSourceIds() {
    try {
      const value = settings?.get?.()?.disabledSources
      return new Set(Array.isArray(value) ? value : [])
    } catch { return new Set() }
  }

  // 平台下的搜索源全部被停用 → 不发起请求，只计入外层 skipped。
  function platformDisabled(platform) {
    if (!entries || typeof settings?.get !== 'function') return false
    const disabled = disabledSourceIds()
    if (!disabled.size) return false
    const list = entries.filter((e) => e.platform === platform && e.sourceId)
    if (!list.length) return false
    return list.every((e) => disabled.has(e.sourceId))
  }

  function domainTerms(row) {
    const empty = { required: [], optional: [], exclude: [] }
    if (!row) return empty
    try {
      const parsed = parseSubscriptionRule(row.rule ?? '')
      return {
        required: [...(parsed.must ?? [])],
        optional: [...(parsed.any ?? [])],
        exclude: [...(parsed.exclude ?? [])],
      }
    } catch { return empty }
  }

  function profilePlatforms() {
    try {
      const row = repos.profile?.get?.() ?? null
      return parseJsonArray(row?.platforms_json ?? row?.platforms ?? null)
    } catch { return [] }
  }

  // SearchService 的 status ∈ ok|cached|skipped|error → discover 的映射状态（方案 §5.5 状态表）。
  function mapSearchStatus(raw) {
    const code = raw?.error?.code ?? raw?.errorCode ?? null
    const message = raw?.error?.message
      ?? (typeof raw?.error === 'string' ? raw.error : null)
      ?? raw?.message ?? null
    const count = Number(raw?.count ?? 0)
    if (raw?.status === 'ok') return { status: count > 0 ? 'ok' : 'empty', cached: false, count }
    if (raw?.status === 'cached') return { status: count > 0 ? 'ok' : 'empty', cached: true, count }
    if (raw?.status === 'skipped') {
      if (code === 'RATE_LIMITED') return { status: 'cooling', cached: false, count: 0, errorCode: code, message }
      return { status: 'failed', cached: false, count: 0, errorCode: code ?? 'FAILED', message }
    }
    if (code === 'NOT_LOGGED_IN') {
      return {
        status: 'not_logged_in',
        cached: false,
        count: 0,
        errorCode: code,
        message,
        loginUrl: raw?.loginUrl ?? raw?.error?.loginUrl ?? null,
      }
    }
    return { status: 'failed', cached: false, count: 0, errorCode: code ?? 'FAILED', message }
  }

  // addable 的唯一判据：parsePublicTarget(platform, authorId) 能否解析出可交给 accounts.add 的目标。
  function evaluateAddable(platform, authorId) {
    if (MANUAL_PROFILE_PLATFORMS.has(platform)) {
      // 小红书/知乎只接受主页 URL，搜索归一化结果里没有主页 → 不能自动添加，也不编造 URL。
      return { addable: false, addReason: 'needs_profile_url', manualHint: MANUAL_HINT, target: null }
    }
    const raw = authorId === null || authorId === undefined ? '' : String(authorId).trim()
    if (!raw) {
      return { addable: false, addReason: 'unresolved_author', manualHint: MANUAL_HINT, target: null, missingAuthor: true }
    }
    let parsed = null
    if (typeof parseTarget === 'function') {
      try { parsed = parseTarget(platform, raw) ?? null } catch { parsed = null }
    }
    if (!parsed) {
      return { addable: false, addReason: 'unresolved_author', manualHint: MANUAL_HINT, target: null }
    }
    return { addable: true, addInput: raw, addReason: 'ok', target: parsed.url ?? null }
  }

  async function discover(params = {}) {
    const {
      domainId = null, keyword = null, platforms = null, keywords = null,
      windowHours = DEFAULT_WINDOW_HOURS, minWorks = DEFAULT_MIN_WORKS,
      limit = null, includeUndated = false, add = false,
    } = params ?? {}
    assertInput(searchService && typeof searchService.search === 'function', 'Discover 需要 searchService')

    const reference = referenceMs()
    const safeWindow = clampInt(windowHours, DEFAULT_WINDOW_HOURS, 1, MAX_WINDOW_HOURS)
    const safeMinWorks = clampInt(minWorks, DEFAULT_MIN_WORKS, 0, MAX_MIN_WORKS)
    const safeLimit = clampInt(limit, DEFAULT_LIMIT, 1, MAX_LIMIT)
    const undatedAllowed = boolOf(includeUndated)
    const threshold = reference - safeWindow * 3600e3

    let domainRow = null
    if (domainId !== null && domainId !== undefined && domainId !== '') {
      domainRow = repos.domains?.getById?.(String(domainId)) ?? null
      assertInput(domainRow, `领域不存在：${domainId}`)
    }
    const enabledDomains = repos.domains?.list?.({ enabled: true }) ?? []

    // 取词：领域规则解析出的必选词（+词）与可选词（普通词）；排除词用于本地过滤。
    const termSource = domainRow ?? enabledDomains[0] ?? null
    const terms = domainTerms(termSource)
    const positiveTerms = [...terms.required, ...terms.optional]

    // 查询计划：显式 keyword 优先；否则领域词；每平台每次调用只发 1 条查询。
    const explicitKeyword = String(keyword ?? '').trim()
    const legacyKeywords = splitList(keywords)
    let queries = []
    if (explicitKeyword) {
      queries = [explicitKeyword]
    } else if (legacyKeywords && legacyKeywords.length) {
      queries = [legacyKeywords.join(' ')]
    } else {
      const planned = terms.required.length
        ? terms.required.join(' ')
        : terms.optional.slice(0, 3).join(' ')
      if (planned) queries = [planned]
    }
    if (!queries.length) {
      const legacyTerms = enabledDomains.flatMap((d) => parseJsonArray(d.keywords_json)).slice(0, 3)
      queries = [legacyTerms.length ? legacyTerms.join(' ') : FALLBACK_QUERY]
    }
    const query = queries[0]

    // 平台解析：显式指定 > 领域平台 ∩ 可搜平台 > 画像主投平台 > 默认列表 ∩ 可搜平台。
    const requested = splitList(platforms)
    let targetPlatforms = []
    if (requested) {
      targetPlatforms = requested
    } else {
      const domainPlatforms = parseJsonArray(domainRow?.platforms_json ?? null)
      if (domainPlatforms.length && availablePlatforms) {
        const inter = domainPlatforms.filter((p) => availablePlatforms.includes(p))
        if (inter.length) targetPlatforms = inter
      }
      if (!targetPlatforms.length) {
        const profile = profilePlatforms()
        if (profile.length) targetPlatforms = profile
      }
      if (!targetPlatforms.length) {
        const fallback = availablePlatforms
          ? DEFAULT_PLATFORMS.filter((p) => availablePlatforms.includes(p))
          : [...DEFAULT_PLATFORMS]
        targetPlatforms = fallback.length ? fallback : [...DEFAULT_PLATFORMS]
      }
    }

    const statuses = []
    const failures = []
    const skipped = []
    const authors = new Map()
    let undatedSkipped = 0

    function pushStatus(platform, mapped, itemsCount) {
      const entry = { platform, status: mapped.status, itemsCount, candidatesCount: 0 }
      if (mapped.errorCode) entry.errorCode = mapped.errorCode
      if (mapped.cached) entry.cached = true
      if (mapped.loginUrl) entry.loginUrl = mapped.loginUrl
      if (mapped.message) entry.message = mapped.message
      statuses.push(entry)
      if (mapped.status === 'failed') {
        failures.push({ platform, code: mapped.errorCode ?? 'FAILED', message: mapped.message ?? '搜索失败' })
      }
    }

    for (const platform of targetPlatforms) {
      // 无搜索适配器 → unsupported，不调用搜索。
      if (availablePlatforms && !availablePlatforms.includes(platform)) {
        pushStatus(platform, { status: 'unsupported', message: '没有可用的搜索适配器' }, 0)
        continue
      }
      // 停用/预算等未发起请求 → 不进 platformStatuses，只计入外层 skipped。
      if (platformDisabled(platform)) {
        skipped.push({ platform, reason: 'disabled' })
        continue
      }

      let result = null
      try {
        result = await searchService.search({ query, platforms: [platform], limit: PER_PLATFORM_LIMIT })
      } catch (error) {
        const code = error?.code ?? null
        const message = String(error?.message ?? error).slice(0, 300)
        if (code === 'INVALID_INPUT' && /no search adapter/i.test(message)) {
          if (availablePlatforms && !availablePlatforms.includes(platform)) {
            pushStatus(platform, { status: 'unsupported', errorCode: code, message }, 0)
          } else {
            skipped.push({ platform, reason: 'disabled' })
          }
          continue
        }
        pushStatus(platform, mapSearchStatus({ status: 'error', error: { code: code ?? 'FAILED', message } }), 0)
        continue
      }

      const rawStatuses = Array.isArray(result?.statuses) ? result.statuses : []
      const items = Array.isArray(result?.items) ? result.items : []
      const own = rawStatuses.find((s) => s.platform === platform) ?? null
      if (!own && !items.length) {
        // 未发起请求（被跳过）→ 只计入外层 skipped。
        skipped.push({ platform, reason: 'not_requested' })
        continue
      }
      const mapped = own
        ? mapSearchStatus(own)
        : { status: items.length ? 'ok' : 'empty', cached: false, count: items.length }
      pushStatus(platform, mapped, items.length)

      for (const item of items) {
        const itemPlatform = item.platform ?? platform
        const title = String(item.title ?? '')
        const summary = String(item.summary ?? '')
        const publishedAt = item.published_at ?? item.publishedAt ?? null
        const fetchedAt = item.fetched_at ?? item.fetchedAt ?? null
        const publishedMs = toMs(publishedAt)
        const fetchedMs = toMs(fetchedAt)
        let tsMs = publishedMs
        if (!Number.isFinite(tsMs)) tsMs = fetchedMs
        let dateUnknown = false
        if (!Number.isFinite(tsMs)) {
          // 发布时间与抓取时间都缺失：默认不纳入并计数，includeUndated=true 时纳入并标注。
          if (!undatedAllowed) { undatedSkipped += 1; continue }
          dateUnknown = true
        } else if (tsMs < threshold) {
          continue
        }
        // 排除词命中的标题/摘要本地剔除。
        const hay = `${title} ${summary}`.normalize('NFKC').toLowerCase()
        if (terms.exclude.some((term) => textHasTerm(hay, term))) continue

        const authorId = item.author_id ?? item.authorId ?? null
        const authorName = item.author_name ?? item.authorName ?? null
        if (!authorId && !authorName) continue
        const key = `${itemPlatform}:${authorId ? `id:${authorId}` : `name:${normAuthorName(authorName)}`}`

        let entry = authors.get(key)
        if (!entry) {
          entry = {
            platform: itemPlatform,
            authorId: authorId ? String(authorId) : null,
            authorName: authorName ? String(authorName) : null,
            avatarUrl: item.author_avatar ?? item.authorAvatar ?? null,
            works: [],
            seen: new Set(),
            matched: new Set(),
            latestMs: NaN,
            hasUndated: false,
          }
          authors.set(key, entry)
        }
        const workUrl = item.url ?? item.canonical_url ?? null
        const workKey = workUrl ?? item.id ?? `${title}:${itemPlatform}`
        if (entry.seen.has(workKey)) continue
        entry.seen.add(workKey)
        const interactions = interactionsOf(parseStats(item.stats ?? item.stats_json))
        const workTime = Number.isFinite(publishedMs) ? publishedAt : (Number.isFinite(fetchedMs) ? fetchedAt : null)
        entry.works.push({ title, url: workUrl, publishedAt: workTime, interactions, dateUnknown })
        if (dateUnknown) entry.hasUndated = true
        if (Number.isFinite(tsMs) && tsMs > entry.latestMs) entry.latestMs = tsMs
        for (const term of positiveTerms) {
          if (textHasTerm(hay, term)) entry.matched.add(term)
        }
      }
    }

    // 作者聚合 → 候选。
    const prepared = []
    for (const entry of authors.values()) {
      const postCount = entry.works.length
      if (postCount < safeMinWorks) continue
      const values = entry.works.map((w) => w.interactions)
      const total = values.reduce((s, v) => s + v, 0)
      const avg = round1(total / postCount)
      const median = round1(medianOf(values))
      const max = round1(Math.max(...values))
      const topWorks = [...entry.works]
        .sort((a, b) => (b.interactions - a.interactions) || String(b.publishedAt ?? '').localeCompare(String(a.publishedAt ?? '')))
        .slice(0, TOP_WORKS_LIMIT)
        .map((w) => ({ title: w.title, url: w.url, publishedAt: w.publishedAt, interactions: w.interactions, ...(w.dateUnknown ? { dateUnknown: true } : {}) }))
      const decision = evaluateAddable(entry.platform, entry.authorId)
      const confidence = entry.authorId ? 'high' : 'low'
      const reasons = []
      if (entry.matched.size) reasons.push(`命中词：${[...entry.matched].join('、')}`)
      reasons.push(`近 ${safeWindow} 小时 ${postCount} 条作品`)
      reasons.push(`平均互动 ${avg}，中位 ${median}`)
      if (!entry.authorId) reasons.push('作者标识缺失，按昵称聚合')
      if (entry.hasUndated) reasons.push('部分作品缺少发布时间')
      prepared.push({
        platform: entry.platform,
        authorId: entry.authorId,
        authorName: entry.authorName,
        avatarUrl: entry.avatarUrl ?? null,
        addable: decision.addable,
        addInput: decision.addInput ?? null,
        addReason: decision.addReason,
        manualHint: decision.manualHint ?? null,
        postCount,
        avgInteractions: avg,
        medianInteractions: median,
        maxInteractions: max,
        topWorks,
        reasons,
        confidence,
        dateUnknown: entry.hasUndated ? true : null,
        score: avg * Math.log1p(postCount),
        target: decision.target ?? null,
      })
    }

    // 过滤 postCount ≥ minWorks 已在上方完成；排序按 avg × log1p(postCount)，再按 limit 截取。
    prepared.sort((a, b) => (b.score - a.score)
      || String(a.platform).localeCompare(String(b.platform))
      || String(a.authorName ?? '').localeCompare(String(b.authorName ?? ''), 'zh-CN'))
    const totalCandidates = prepared.length
    const candidates = prepared.slice(0, safeLimit).map((c) => {
      const out = {
        platform: c.platform,
        authorId: c.authorId ?? undefined,
        authorName: c.authorName ?? '',
        avatarUrl: c.avatarUrl ?? undefined,
        addable: c.addable,
        addInput: c.addInput ?? undefined,
        addReason: c.addReason,
        manualHint: c.manualHint ?? undefined,
        postCount: c.postCount,
        avgInteractions: c.avgInteractions,
        medianInteractions: c.medianInteractions,
        topWorks: c.topWorks,
        reasons: c.reasons,
        confidence: c.confidence,
      }
      if (c.dateUnknown) out.dateUnknown = true
      if (out.authorId === undefined) delete out.authorId
      if (out.avatarUrl === undefined) delete out.avatarUrl
      if (out.addInput === undefined) delete out.addInput
      if (out.manualHint === undefined) delete out.manualHint
      return out
    })

    const lowConfidenceCandidates = candidates.filter((c) => c.confidence === 'low')
    const lowConfidence = lowConfidenceCandidates.length
    const candidatesByPlatform = new Map()
    for (const c of candidates) candidatesByPlatform.set(c.platform, (candidatesByPlatform.get(c.platform) ?? 0) + 1)
    for (const s of statuses) s.candidatesCount = candidatesByPlatform.get(s.platform) ?? 0

    // add 为增量开关：可添加的候选按 accounts.add({platform, url|handle}) 落库。
    const added = []
    if (add) {
      assertInput(accountsService && typeof accountsService.add === 'function', '添加账号需要 accountsService')
      for (const c of prepared.slice(0, safeLimit)) {
        if (!c.addable || !c.addInput) continue
        try {
          const payload = c.target
            ? { platform: c.platform, url: c.target, role: 'benchmark' }
            : { platform: c.platform, handle: c.addInput, role: 'benchmark' }
          const account = await accountsService.add(payload)
          added.push({ platform: c.platform, authorId: c.authorId, authorName: c.authorName, accountId: account?.id ?? null, account })
          const target = candidates.find((x) => x.platform === c.platform && x.authorId === c.authorId)
          if (target) target.added = true
        } catch (error) {
          const target = candidates.find((x) => x.platform === c.platform && x.authorId === c.authorId)
          if (target) {
            target.added = false
            target.addError = { code: error?.code ?? 'FAILED', message: String(error?.message ?? error).slice(0, 300) }
          }
        }
      }
    }

    const out = {
      candidates,
      lowConfidence,
      lowConfidenceCandidates,
      undatedSkipped,
      platformStatuses: statuses,
      failures,
      skipped,
      // 兼容字段（旧 DTO 保留，v7 内不破坏旧调用）。
      total: totalCandidates,
      added,
      keywords: queries,
    }
    if (repos.events?.add) {
      try {
        repos.events.add('account.discover', 'account', null, {
          platforms: targetPlatforms,
          keywords: queries,
          candidates: totalCandidates,
          added: added.length,
          undatedSkipped,
        }, nowIso())
      } catch { /* 事件写入失败不影响发现结果 */ }
    }
    return out
  }

  return { discover }
}

export default { createDiscover }
