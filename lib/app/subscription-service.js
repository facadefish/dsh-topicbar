// SubscriptionService：关键词订阅推送（本地应用内收件箱、历史回填、幂等命中、联动收藏与反馈）。
import { TopicBarError, assertInput } from '../domain/errors.js'
import { parseSubscriptionRule, matchSubscription } from '../domain/signals.js'
import { normalizePlatform } from '../domain/platform.js'

const HIT_STATES = new Set(['unread', 'read', 'saved', 'dismissed'])
const MAX_SIGNAL_TERM_LEN = 64
const MAX_SIGNAL_TERMS = 50

function parseJsonArray(raw) {
  if (!raw) return []
  if (Array.isArray(raw)) return raw
  try {
    const v = JSON.parse(raw)
    return Array.isArray(v) ? v : []
  } catch { return [] }
}

/**
 * 规整传入偏好信号账本的命中词（不修改 subscription_hits.matched_terms_json 原文）：
 * 仅保留符合反馈契约（1..64 字符、最多 50 项）的词；若全部过长则交由 recordSignal 从标题自动补全。
 */
function sanitizeSignalKeywords(terms) {
  const out = []
  for (const raw of terms ?? []) {
    if (typeof raw !== 'string') continue
    const s = raw.trim()
    if (s.length > 0 && s.length <= MAX_SIGNAL_TERM_LEN) out.push(s)
    if (out.length >= MAX_SIGNAL_TERMS) break
  }
  return [...new Set(out)]
}

function normalizePlatforms(raw) {
  if (raw === null || raw === undefined) return null
  assertInput(Array.isArray(raw), 'platforms must be an array')
  if (raw.length === 0) return null
  const cleaned = []
  for (const item of raw) {
    assertInput(typeof item === 'string' && item.trim().length > 0, 'platform entries must be non-empty strings')
    const trimmed = item.trim()
    const p = normalizePlatform(trimmed)
    assertInput(Boolean(p), `unknown platform: ${trimmed}`)
    cleaned.push(p)
  }
  return [...new Set(cleaned)]
}

function normalizeMaxHits(raw) {
  if (raw === null || raw === undefined || raw === '') return null
  const n = Number(raw)
  assertInput(Number.isInteger(n) && n > 0 && n <= 500, 'maxHitsPerRun must be an integer between 1 and 500')
  return n
}

function formatSub(row, countsMap = null) {
  const counts = countsMap?.get(row.id) ?? { unread: 0, total: 0 }
  return {
    id: row.id,
    name: row.name ?? null,
    rule: row.rule,
    platforms: parseJsonArray(row.platforms_json),
    enabled: Boolean(row.enabled),
    maxHitsPerRun: row.max_hits_per_run ?? null,
    lastMatchedAt: row.last_matched_at ?? null,
    unreadCount: counts.unread,
    totalHits: counts.total,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function createSubscriptionService({ repos, library = null, onCreatorSignal = null, clock = null } = {}) {
  assertInput(repos?.subscriptions, 'repos.subscriptions is required')
  const nowIso = () => (clock?.nowIso ? clock.nowIso() : new Date().toISOString())

  function list({ enabledOnly = false } = {}) {
    const rows = repos.subscriptions.list({ enabledOnly })
    const counts = repos.subscriptions.countHitsBySubscription?.() ?? new Map()
    return {
      items: rows.map((r) => formatSub(r, counts)),
      total: rows.length,
      unreadTotal: repos.subscriptions.unreadCount(),
    }
  }

  function get(id) {
    assertInput(typeof id === 'string' && id.trim(), 'subscription id is required')
    const row = repos.subscriptions.getById(id)
    if (!row) throw new TopicBarError('NOT_FOUND', 'subscription not found', { subscriptionId: id })
    const counts = repos.subscriptions.countHitsBySubscription?.() ?? new Map()
    return formatSub(row, counts)
  }

  function create(input = {}) {
    const rawRule = input.rule ?? input.keyword ?? ''
    parseSubscriptionRule(rawRule)
    const platforms = normalizePlatforms(input.platforms)
    const maxHitsPerRun = normalizeMaxHits(input.maxHitsPerRun ?? input.max_hits_per_run)
    const name = input.name !== undefined && input.name !== null ? String(input.name).trim().slice(0, 80) : null
    const enabled = input.enabled === undefined ? true : Boolean(input.enabled)
    const ts = nowIso()
    const id = repos.subscriptions.create({ name, rule: String(rawRule).trim(), platforms, enabled, maxHitsPerRun, now: ts })
    const result = get(id)
    if (input.backfill !== false && enabled && repos.items?.list) {
      const bf = backfill(id, { limit: Number(input.backfillLimit) || 300 })
      return { ...get(id), backfill: bf }
    }
    return result
  }

  function update(id, patch = {}) {
    get(id)
    const next = {}
    if (patch.name !== undefined) next.name = patch.name === null ? null : String(patch.name).trim().slice(0, 80)
    if (patch.rule !== undefined || patch.keyword !== undefined) {
      const rawRule = patch.rule !== undefined ? patch.rule : patch.keyword
      parseSubscriptionRule(rawRule)
      next.rule = String(rawRule).trim()
    }
    if (patch.platforms !== undefined) next.platforms = normalizePlatforms(patch.platforms)
    if (patch.enabled !== undefined) next.enabled = Boolean(patch.enabled)
    if (patch.maxHitsPerRun !== undefined || patch.max_hits_per_run !== undefined) {
      next.maxHitsPerRun = normalizeMaxHits(patch.maxHitsPerRun !== undefined ? patch.maxHitsPerRun : patch.max_hits_per_run)
    }
    repos.subscriptions.update(id, next, nowIso())
    return get(id)
  }

  function remove(id) {
    get(id)
    const changes = repos.subscriptions.remove(id)
    return { id, deleted: changes > 0 }
  }

  /**
   * 对已落库的 content_items 执行幂等匹配（无启用订阅时零扫描直接返回）。
   * maxHitsPerRun 限制单次调用对该订阅最多新增的命中数；仅在实际新增命中时更新 last_matched_at。
   */
  function matchItems(items = [], { subscriptionId = null, at = nowIso() } = {}) {
    if (!Array.isArray(items) || !items.length) return { matched: 0, skipped: 0 }
    const subs = subscriptionId
      ? [repos.subscriptions.getById(subscriptionId)].filter((s) => s && s.enabled)
      : repos.subscriptions.list({ enabledOnly: true })
    if (!subs.length) return { matched: 0, skipped: 0 }

    // 固定按 ID 排序，保证限额截断结果可复现
    const sorted = [...items].filter((it) => it && it.id && !it.deleted_at)
      .sort((a, b) => String(b.published_at ?? b.fetched_at ?? '').localeCompare(String(a.published_at ?? a.fetched_at ?? '')) || String(a.id).localeCompare(String(b.id)))

    let totalMatched = 0
    let totalSkipped = 0
    const run = () => {
      for (const sub of subs) {
        let parsed
        try { parsed = parseSubscriptionRule(sub.rule) } catch { continue }
        const cap = sub.max_hits_per_run ? Number(sub.max_hits_per_run) : Infinity
        let addedForSub = 0
        for (const item of sorted) {
          if (addedForSub >= cap) break
          const hit = matchSubscription(item, { ...sub, rule: parsed })
          if (!hit) continue
          const inserted = repos.subscriptions.insertHit({
            subscriptionId: sub.id,
            itemId: item.id,
            matchedTerms: hit.matchedTerms,
            matchedAt: at,
          })
          if (inserted > 0) {
            addedForSub++
            totalMatched++
          } else {
            totalSkipped++
          }
        }
        if (addedForSub > 0) repos.subscriptions.touchMatched(sub.id, at)
      }
    }
    if (typeof repos.transaction === 'function') repos.transaction(run)
    else run()
    return { matched: totalMatched, skipped: totalSkipped }
  }

  function backfill(subscriptionId, { limit = 500 } = {}) {
    get(subscriptionId)
    const max = Math.max(1, Math.min(2000, Number(limit) || 500))
    const rows = repos.items?.list ? repos.items.list({ limit: max, offset: 0 }) : []
    const res = matchItems(rows, { subscriptionId, at: nowIso() })
    return { scanned: rows.length, ...res }
  }

  function inbox({ subscriptionId = null, state = null, limit = 30, offset = 0 } = {}) {
    if (state !== null && state !== undefined && state !== '') {
      assertInput(HIT_STATES.has(state), `invalid hit state: ${state}`)
    }
    const n = Math.max(1, Math.min(100, Number(limit) || 30))
    const off = Math.max(0, Number(offset) || 0)
    const out = repos.subscriptions.listHits({ subscriptionId: subscriptionId || null, state: state || null, limit: n, offset: off })
    return {
      items: out.items.map((r) => ({
        subscriptionId: r.subscription_id,
        subscriptionName: r.subscription_name ?? null,
        subscriptionRule: r.subscription_rule,
        itemId: r.item_id,
        matchedAt: r.matched_at,
        matchedTerms: parseJsonArray(r.matched_terms_json),
        state: r.state,
        platform: r.platform,
        title: r.title,
        summary: r.summary ?? null,
        url: r.url,
        canonicalUrl: r.canonical_url,
        authorName: r.author_name ?? null,
        publishedAt: r.published_at ?? null,
        fetchedAt: r.fetched_at,
        tags: parseJsonArray(r.tags_json),
      })),
      total: out.total,
      unreadTotal: repos.subscriptions.unreadCount(),
      limit: n,
      offset: off,
      hasMore: off + out.items.length < out.total,
    }
  }

  function unreadCount({ subscriptionId = null } = {}) {
    return { unreadTotal: repos.subscriptions.unreadCount({ subscriptionId: subscriptionId || null }) }
  }

  function markHit({ subscriptionId, itemId, state, note = null } = {}) {
    assertInput(typeof subscriptionId === 'string' && subscriptionId.trim(), 'subscriptionId is required')
    assertInput(typeof itemId === 'string' && itemId.trim(), 'itemId is required')
    assertInput(HIT_STATES.has(state), `invalid hit state: ${state}`)
    const existing = repos.subscriptions.getHit(subscriptionId, itemId)
    if (!existing) throw new TopicBarError('NOT_FOUND', 'subscription hit not found', { subscriptionId, itemId })
    // 同状态重放直接返回：防止重试 saved/dismissed 复活已被用户清空的偏好信号。
    if (existing.state === state) {
      return { subscriptionId, itemId, state, unchanged: true, unreadTotal: repos.subscriptions.unreadCount() }
    }
    // read 不覆盖已收藏/已忽略状态（防止自动标已读冲掉用户的明确决定）
    if (state === 'read' && (existing.state === 'saved' || existing.state === 'dismissed')) {
      return { subscriptionId, itemId, state: existing.state, unchanged: true, unreadTotal: repos.subscriptions.unreadCount() }
    }
    const item = repos.items?.getById?.(itemId) ?? null
    const primary = item && repos.items?.primaryFor ? (repos.items.primaryFor(item) ?? item) : item
    const primaryId = primary?.id ?? itemId
    const matchedTerms = parseJsonArray(existing.matched_terms_json)
    const signalKeywords = sanitizeSignalKeywords(matchedTerms)
    let materialId = null
    const run = () => {
      const hasLibraryFav = state === 'saved' && typeof library?.favoriteItem === 'function'
      if (hasLibraryFav) {
        // 收藏信号由 library.favoriteItem 作为单一发射点（统一归到主条目 ID）；传入 throwOnSignalError 让信号/审计失败回滚整次操作。
        const fav = library.favoriteItem({
          itemId,
          note: note ?? null,
          signalTerms: signalKeywords.length ? { keywords: signalKeywords } : null,
          throwOnSignalError: true,
        })
        materialId = fav?.materialId ?? fav?.id ?? null
      }
      repos.subscriptions.markHit(subscriptionId, itemId, state)
      if ((state === 'dismissed' || (state === 'saved' && !hasLibraryFav)) && typeof onCreatorSignal === 'function' && item) {
        const action = state === 'saved' ? 'save' : 'dismiss'
        // 只传主 itemId 与符合契约的关键词；平台/作者/标签/兜底词统一交由 recordSignal 从持久化条目补全并限长。
        onCreatorSignal({
          dedupeKey: `${action}:${primaryId}`,
          itemId: primaryId,
          materialId,
          action,
          terms: signalKeywords.length ? { keywords: signalKeywords } : null,
          note: note ?? null,
        })
      }
    }
    if (typeof repos.transaction === 'function') repos.transaction(run)
    else run()
    return {
      subscriptionId,
      itemId,
      state,
      ...(materialId ? { materialId } : {}),
      unreadTotal: repos.subscriptions.unreadCount(),
    }
  }

  return { list, get, create, update, remove, matchItems, backfill, inbox, unreadCount, markHit }
}
