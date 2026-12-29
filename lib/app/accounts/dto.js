// 账号与对标 DTO、排序、分组/角色/误差格式化纯函数（无 I/O，使用注入 clock/nowIso）。
import { TopicBarError } from '../../domain/errors.js'

export const DEFAULT_SYNC_LIMIT = 20
export const MAX_BENCHMARK_LIMIT = 20
export const PUBLIC_PROFILE_SUFFIX = '__public'
export const WORK_SORTS = new Set(['latest', 'published', 'hot', 'interactions', 'viral', 'likes', 'comments', 'shares'])
export const SORT_ALIASES = Object.freeze({ recent: 'latest', likes: 'likes', comments: 'comments', shares: 'shares' })
export const VIRAL_RANK = Object.freeze({ 现象级: 5, 爆款: 4, 潜力: 3, 普通: 2, 数据偏低: 1, 样本不足: 0 })

export function parseMeta(raw) {
  if (!raw) return {}
  try {
    const v = JSON.parse(raw)
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {}
  } catch { return {} }
}

export function parseJsonObject(raw) {
  if (!raw) return {}
  try {
    const v = JSON.parse(raw)
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {}
  } catch { return {} }
}

export function clampInt(value, fallback, min, max) {
  if (value === null || value === undefined || value === '') return fallback
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, Math.floor(n)))
}

export function pick(...values) {
  for (const value of values) {
    if (value !== null && value !== undefined && value !== '') return value
  }
  return null
}

export function normalizeGroup(value) {
  if (value === null || value === undefined) return null
  const text = String(value).trim()
  if (!text || text === '未分组') return null
  return text.slice(0, 60)
}

export function stripShareTokens(value) {
  if (!value || typeof value !== 'string') return value
  const input = value.trim()
  const protocolRelative = input.startsWith('//')
  try {
    const url = new URL(protocolRelative ? `https:${input}` : input)
    url.searchParams.delete('xsec_token')
    url.searchParams.delete('xsec_source')
    if (protocolRelative) return `//${url.host}${url.pathname}${url.search}${url.hash}`
    return url.toString()
  } catch { return value }
}

export function publicTarget(target) {
  if (!target || typeof target !== 'object') return target ?? null
  const copy = { ...target }
  delete copy.token
  if (copy.url) copy.url = stripShareTokens(copy.url)
  return copy
}

export function normalizeRole(role) {
  if (role === null || role === undefined || role === '') return null
  const value = String(role)
  if (value === 'my' || value === 'self') return 'my'
  if (value === 'benchmark') return 'benchmark'
  throw new TopicBarError('INVALID_INPUT', `role 只能是 my 或 benchmark：${value}`)
}

export function errorInfo(error, at) {
  return {
    code: typeof error?.code === 'string' && error.code ? error.code : 'INTERNAL',
    message: String(error?.message ?? error).slice(0, 500),
    at,
  }
}

export function isRateLimited(error) {
  return error?.code === 'RATE_LIMITED'
}

export function interactionsOf(stats) {
  return ['likes', 'comments', 'shares', 'favorites']
    .reduce((sum, key) => sum + (Number(stats?.[key]) || 0), 0)
}

export function medianOf(values) {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

export function timeValue(value) {
  const t = Date.parse(value ?? '')
  return Number.isFinite(t) ? t : 0
}

export function createAccountDto(getAdapter) {
  return function accountDto(row) {
    if (!row) return null
    const meta = parseMeta(row.meta_json)
    const adapter = getAdapter(row.platform)
    const group = row.group_name ?? null
    return {
      id: row.id,
      platform: row.platform,
      platformName: adapter?.meta?.name ?? row.platform,
      nativeId: row.native_id,
      handle: row.handle ?? null,
      displayName: row.display_name ?? null,
      avatarPath: row.avatar_path ?? null,
      avatarUrl: meta.avatarUrl ?? null,
      isSelf: Boolean(row.is_self),
      role: row.is_self ? 'my' : 'benchmark',
      group,
      groupName: group,
      loginState: row.login_state,
      lastSyncAt: row.last_sync_at ?? null,
      loginUrl: row.is_self ? (meta.loginUrl ?? adapter?.meta?.loginUrl ?? null) : null,
      profile: {
        bio: meta.bio ?? null,
        profileUrl: stripShareTokens(meta.profileUrl ?? meta.target?.url ?? null),
        followers: meta.followers ?? null,
        following: meta.following ?? null,
        worksCount: meta.worksCount ?? null,
        verified: Boolean(meta.verified),
      },
      // 公开 DTO 不返回小红书分享令牌（xsec_token）及其携带 URL；刷新所需令牌只留在内部 meta。
      target: publicTarget(meta.target),
      note: meta.note ?? null,
      autoSync: meta.autoSync !== false,
      limitations: Array.isArray(meta.limitations) ? meta.limitations : [],
      worksStopReason: meta.worksStopReason ?? null,
      worksRequested: meta.worksRequested ?? null,
      worksSynced: meta.worksSynced ?? null,
      favoritesCount: meta.favoritesCount ?? null,
      favoritesSynced: meta.favoritesSynced ?? null,
      favoritesSupported: meta.favoritesSupported ?? Boolean(adapter?.meta?.capabilities?.favorites),
      capabilities: { ...(adapter?.meta?.capabilities ?? {}) },
      partialErrors: Array.isArray(meta.partialErrors) ? meta.partialErrors : [],
      lastError: meta.lastError ?? null,
      cooldownUntil: meta.cooldownUntil ?? null,
      cooldownLevel: meta.cooldownLevel ?? 0,
      loginAt: meta.loginAt ?? null,
      syncedAt: meta.syncedAt ?? null,
    }
  }
}

export function snapshotDto(row) {
  return {
    accountId: row.account_id,
    capturedAt: row.captured_at,
    followers: row.followers ?? null,
    following: row.following ?? null,
    posts: row.posts ?? null,
    likes: row.likes ?? null,
    extra: parseJsonObject(row.extra_json),
  }
}

export async function closeGuard(guard) {
  try { await guard?.close?.() } catch { /* ignore */ }
}

export async function closePage(page) {
  try { await page?.close?.() } catch { /* ignore */ }
}
