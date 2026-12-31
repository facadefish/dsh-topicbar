// CapabilityService：来源与能力视图（设计 5.8），以来源为行、平台为分组。
// 合并热榜 / 搜索 / 阅读 / 账号 / 对标注册表 + sources 健康 + cooldown + settings.disabledSources。
// 分层约束：Application 不得直接 import 适配器/账号实现；所有注册表与平台清单由组合根注入。
import { platformLabel } from '../domain/platform.js'

const KIND_ORDER = ['hot', 'search', 'read']

function adapterList(reg) {
  if (!reg) return null
  if (Array.isArray(reg)) return reg
  if (typeof reg.all === 'function') return reg.all()
  if (typeof reg.list === 'function') {
    try { return reg.list({}) } catch { return [] }
  }
  return null
}

function currentSettings(settings) {
  if (typeof settings === 'function') return settings() ?? {}
  if (settings && typeof settings.get === 'function') return settings.get() ?? {}
  if (settings && typeof settings === 'object') return settings
  return {}
}

function normalizeDisabled(raw) {
  return new Set(Array.isArray(raw) ? raw.filter((x) => typeof x === 'string') : [])
}

function sourceMeta(adapter, fallbackKind) {
  const m = adapter?.meta ?? adapter ?? {}
  return {
    id: m.id,
    platform: m.platform ?? (typeof m.id === 'string' ? m.id.split('.')[0] : null),
    kind: m.kind ?? fallbackKind,
    name: m.name ?? m.id,
    auth: m.auth ?? 'none',
    rateProfile: m.rateProfile ?? m.rate_profile ?? m.id,
    capabilities: m.capabilities,
  }
}

function coolingUntilOf(cooldown, platform, nowMs) {
  if (!cooldown || !platform) return null
  try {
    if (typeof cooldown.get === 'function') {
      const c = cooldown.get(platform)
      if (c && c.until && Date.parse(c.until) > nowMs) return c.until
    }
    if (typeof cooldown.list === 'function') {
      const hit = (cooldown.list() ?? []).find((c) => c && c.platform === platform && Date.parse(c.until) > nowMs)
      if (hit) return hit.until
    }
  } catch { /* ignore */ }
  return null
}

export function createCapabilityService({
  settings = null,
  platforms = null,
  repos = null,
  cooldown = null,
  registries = null,
  hotRegistry = null,
  searchRegistry = null,
  readRegistry = null,
  accountRegistry = null,
  hotAdapters: injectedHotAdapters = null,
  searchAdapters: injectedSearchAdapters = null,
  readAdapters: injectedReadAdapters = null,
  accountAdapters: injectedAccountAdapters = null,
  accountPlatforms: injectedAccountPlatforms = null,
  benchmarkPlatforms: injectedBenchmarkPlatforms = null,
  benchmarkMeta: injectedBenchmarkMeta = null,
  now = null,
} = {}) {
  const nowMs = () => {
    if (typeof now === 'function') {
      const v = now()
      return v instanceof Date ? v.getTime() : Number(v)
    }
    if (now instanceof Date) return now.getTime()
    return Date.now()
  }

  // platforms 兼容两种形态：
  // 1) 描述/平台数组（[{id,platform,name,search,read,account,hot,benchmark}] 或字符串）
  // 2) 组合根传入的对象包裹：{hot, search, read, account, benchmark, accountPlatforms, benchmarkPlatforms, benchmarkMeta}
  const bundle = platforms && typeof platforms === 'object' && !Array.isArray(platforms) ? platforms : {}
  // 解析注入的注册表（数组或 createRegistry 对象）；未注入时为空清单（不依赖具体实现）
  const regs = registries && typeof registries === 'object' ? registries : {}
  const hotList = adapterList(hotRegistry ?? regs.hot ?? regs.registry ?? bundle.hot ?? bundle.registry ?? injectedHotAdapters) ?? []
  const searchList = adapterList(searchRegistry ?? regs.search ?? bundle.search ?? injectedSearchAdapters) ?? []
  const readList = adapterList(readRegistry ?? regs.read ?? bundle.read ?? injectedReadAdapters) ?? []

  // 账号 / 对标清单
  const acctRegistry = accountRegistry && typeof accountRegistry === 'object' ? accountRegistry : null
  const acctAdapters = injectedAccountAdapters
    ?? adapterList(acctRegistry ?? bundle.account)
    ?? []
  let acctPlatforms = injectedAccountPlatforms ?? bundle.accountPlatforms ?? acctRegistry?.platforms
  if (acctPlatforms === undefined) acctPlatforms = adapterList(bundle.accountPlatforms) ?? null
  if (typeof acctPlatforms === 'function') acctPlatforms = acctPlatforms()
  if (!Array.isArray(acctPlatforms)) {
    acctPlatforms = [...new Set((acctAdapters ?? []).map((a) => a?.meta?.platform).filter(Boolean))]
  }
  let bmPlatforms = injectedBenchmarkPlatforms ?? bundle.benchmarkPlatforms ?? acctRegistry?.benchmarkPlatforms ?? bundle.benchmark
  if (typeof bmPlatforms === 'function') bmPlatforms = bmPlatforms()
  if (!Array.isArray(bmPlatforms)) bmPlatforms = []
  const bmMeta = injectedBenchmarkMeta ?? bundle.benchmarkMeta ?? {}

  // 可选显式平台清单（字符串或描述对象），用于名称覆盖 / 额外平台
  let extraPlatforms = []
  if (Array.isArray(platforms)) extraPlatforms = platforms
  else if (platforms && typeof platforms === 'object') {
    if (Array.isArray(platforms.items)) extraPlatforms = platforms.items
    else if (Array.isArray(platforms.platforms)) extraPlatforms = platforms.platforms
  } else if (typeof platforms === 'function') {
    const v = platforms()
    if (Array.isArray(v)) extraPlatforms = v
  }

  function list() {
    const cfg = currentSettings(settings)
    const disabled = normalizeDisabled(cfg.disabledSources)
    // 健康信息来自 sources 表
    let healthRows = []
    try { healthRows = repos?.sources?.listAll?.() ?? [] } catch { healthRows = [] }
    const healthById = new Map((healthRows ?? []).map((r) => [r.id, r]))
    const t = nowMs()
    const healthOf = (sourceId, platform) => {
      const row = healthById.get(sourceId)
      return {
        lastSuccessAt: row?.last_success_at ?? null,
        lastErrorAt: row?.last_error_at ?? null,
        errorCode: row?.error_code ?? null,
        errorCount: Number(row?.error_count ?? 0),
        coolingUntil: coolingUntilOf(cooldown, platform, t),
      }
    }
    const statusOf = (enabled, health) => {
      if (health.coolingUntil) return 'cooling'
      if (enabled === false) return 'disabled'
      if (health.errorCount > 0) return 'degraded'
      return 'ok'
    }

    const sources = []
    const pushSource = (row) => {
      sources.push({
        sourceId: row.sourceId,
        ...(row.id !== undefined ? { id: row.id } : {}),
        kind: row.kind,
        platform: row.platform,
        name: row.name,
        auth: row.auth,
        enabled: row.enabled,
        ...(row.rateProfile !== undefined ? { rateProfile: row.rateProfile } : {}),
        ...(row.capabilities !== undefined ? { capabilities: row.capabilities } : {}),
        health: row.health,
        status: row.status,
      })
    }
    const addAdapterSources = (list, kind) => {
      for (const adapter of list ?? []) {
        const meta = sourceMeta(adapter, kind)
        if (!meta.id) continue
        const health = healthOf(meta.id, meta.platform)
        const enabled = !disabled.has(meta.id)
        pushSource({
          sourceId: meta.id,
          id: meta.id,
          kind: meta.kind ?? kind,
          platform: meta.platform,
          name: meta.name,
          auth: meta.auth,
          enabled,
          rateProfile: meta.rateProfile,
          health,
          status: statusOf(enabled, health),
        })
      }
    }
    addAdapterSources(hotList, 'hot')
    addAdapterSources(searchList, 'search')
    addAdapterSources(readList, 'read')

    // 账号行：enabled:null 不可全局关闭，capabilities 来自适配器真实 meta
    const acctSeen = new Set()
    for (const adapter of acctAdapters ?? []) {
      const meta = sourceMeta(adapter, 'account')
      const platform = meta.platform
      if (!platform || acctSeen.has(platform)) continue
      if (!acctPlatforms.includes(platform)) continue
      acctSeen.add(platform)
      const sourceId = `account:${platform}`
      const health = healthOf(sourceId, platform)
      pushSource({
        sourceId,
        id: sourceId,
        kind: 'account',
        platform,
        name: meta.name && meta.name !== platform ? meta.name : `${platformLabel(platform)}账号`,
        auth: meta.auth ?? 'login',
        enabled: null,
        rateProfile: meta.rateProfile ?? 'account',
        capabilities: {
          login: Boolean(meta.capabilities?.login ?? true),
          status: Boolean(meta.capabilities?.status ?? true),
          profile: Boolean(meta.capabilities?.profile ?? true),
          works: Boolean(meta.capabilities?.works ?? true),
          favorites: Boolean(meta.capabilities?.favorites ?? false),
        },
        health,
        status: health.coolingUntil ? 'cooling' : 'ok',
      })
    }
    // 对标行：enabled:null，capabilities 表达 profile/works 支持级别
    const bmSeen = new Set()
    for (const platform of bmPlatforms ?? []) {
      if (!platform || bmSeen.has(platform)) continue
      bmSeen.add(platform)
      const meta = bmMeta?.[platform] ?? {}
      const sourceId = `benchmark:${platform}`
      const health = healthOf(sourceId, platform)
      pushSource({
        sourceId,
        id: sourceId,
        kind: 'benchmark',
        platform,
        name: `${platformLabel(platform)}对标`,
        auth: 'public',
        enabled: null,
        rateProfile: 'benchmark',
        capabilities: {
          profile: meta.profile ?? false,
          works: meta.works ?? false,
        },
        health,
        status: health.coolingUntil ? 'cooling' : 'ok',
      })
    }

    // 平台分组：平台 → kinds（hot/search/read/benchmark）+ 能力布尔
    const names = new Map()
    const cap = new Map()
    const ensure = (platform, name) => {
      if (!platform) return null
      if (!cap.has(platform)) {
        cap.set(platform, { hot: false, search: false, read: false, account: false, benchmark: false })
        names.set(platform, name ?? platformLabel(platform))
      } else if (name && (!names.get(platform) || names.get(platform) === platformLabel(platform))) {
        names.set(platform, name)
      }
      return cap.get(platform)
    }
    for (const adapter of hotList ?? []) {
      const m = sourceMeta(adapter, 'hot'); const c = ensure(m.platform, m.name); if (c) c.hot = true
    }
    for (const adapter of searchList ?? []) {
      const m = sourceMeta(adapter, 'search'); const c = ensure(m.platform, m.name); if (c) c.search = true
    }
    for (const adapter of readList ?? []) {
      const m = sourceMeta(adapter, 'read'); const c = ensure(m.platform, m.name); if (c) c.read = true
    }
    for (const p of acctPlatforms) { const c = ensure(p, null); if (c) c.account = true }
    for (const p of bmPlatforms) { const c = ensure(p, null); if (c) c.benchmark = true }
    for (const item of extraPlatforms) {
      if (typeof item === 'string') { ensure(item, null); continue }
      if (!item || typeof item !== 'object') continue
      const p = item.id ?? item.platform
      const c = ensure(p, item.name ?? null)
      if (!c) continue
      if (item.search !== undefined) c.search = Boolean(item.search)
      if (item.read !== undefined) c.read = Boolean(item.read)
      if (item.account !== undefined) c.account = Boolean(item.account)
      if (item.hot !== undefined) c.hot = Boolean(item.hot)
      if (item.benchmark !== undefined) c.benchmark = Boolean(item.benchmark)
      if (Array.isArray(item.kinds)) {
        for (const k of item.kinds) if (k in c) c[k] = true
      }
    }
    const platformRows = [...cap.entries()].map(([platform, c]) => ({
      id: platform,
      platform,
      name: names.get(platform) ?? platformLabel(platform),
      kinds: KIND_ORDER.filter((k) => c[k]).concat(c.benchmark ? ['benchmark'] : []),
      search: c.search,
      read: c.read,
      account: c.account,
    }))

    return { sources, platforms: platformRows }
  }

  return { list }
}

export default createCapabilityService
