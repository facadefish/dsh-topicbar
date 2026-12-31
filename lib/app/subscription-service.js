// SubscriptionService（旧别名层）：保留旧导出与返回形状一版，内部完全委托 domain-service（domains/domain_items）。
// 旧表 keyword_subscriptions / subscription_hits 已冻结为只读，本文件不再读写它们。
import { TopicBarError, assertInput } from '../domain/errors.js'
import { parseSubscriptionRule } from '../domain/signals.js'
import { createDomainService } from './domain-service.js'

const HIT_STATES = new Set(['unread', 'read', 'saved', 'dismissed'])

function parseJsonArray(raw) {
  if (!raw) return []
  if (Array.isArray(raw)) return raw
  try {
    const v = JSON.parse(raw)
    return Array.isArray(v) ? v : []
  } catch { return [] }
}

// 领域行 → 旧订阅形状（只保留旧字段，避免旧调用方/旧测试看到额外字段）
function formatSub(domain) {
  return {
    id: domain.id,
    name: domain.name ?? null,
    rule: domain.rule,
    platforms: Array.isArray(domain.platforms) ? domain.platforms : [],
    enabled: Boolean(domain.enabled),
    maxHitsPerRun: domain.maxHitsPerRun ?? null,
    lastMatchedAt: domain.lastMatchedAt ?? null,
    unreadCount: domain.unreadCount ?? 0,
    totalHits: domain.totalHits ?? 0,
    createdAt: domain.createdAt,
    updatedAt: domain.updatedAt,
  }
}

function subscriptionNotFound(id) {
  return new TopicBarError('NOT_FOUND', 'subscription not found', { subscriptionId: id })
}

export function createSubscriptionService({
  repos,
  domainService = null,
  library = null,
  onCreatorSignal = null,
  clock = null,
  settings = null,
  tx = null,
} = {}) {
  const svc = domainService ?? createDomainService({ repos, clock, tx, settings, library, onCreatorSignal })
  if (!svc || typeof svc.createDomain !== 'function') {
    assertInput(false, 'domainService is required')
  }

  // 旧调用方不允许传 domainService 时也保持时钟一致
  const nowIso = () => (clock?.nowIso ? clock.nowIso() : new Date().toISOString())

  function mapDomain(fn) {
    try {
      return fn()
    } catch (e) {
      if (e && e.code === 'NOT_FOUND') throw subscriptionNotFound(e.details?.domainId ?? e.details?.domain_id ?? null)
      throw e
    }
  }

  function list({ enabledOnly = false } = {}) {
    const out = svc.listDomains(enabledOnly ? { enabled: true } : {})
    return {
      items: out.items.map(formatSub),
      total: out.total,
      unreadTotal: out.unreadTotal,
    }
  }

  function get(id) {
    assertInput(typeof id === 'string' && id.trim(), 'subscription id is required')
    const domain = mapDomain(() => svc.getDomain(id))
    return formatSub(domain)
  }

  function create(input = {}) {
    const rawRule = input.rule ?? input.keyword ?? ''
    parseSubscriptionRule(rawRule)
    const trimmedRule = String(rawRule).trim()
    // 领域名必填；旧订阅允许省略或 null，这里回退为规则文本（截断到领域上限 60）
    const rawName = input.name !== undefined && input.name !== null ? String(input.name).trim() : ''
    const name = (rawName || trimmedRule).slice(0, 60)
    const enabled = input.enabled === undefined ? true : Boolean(input.enabled)
    const maxHitsPerRun = input.maxHitsPerRun !== undefined ? input.maxHitsPerRun : input.max_hits_per_run
    const wantBackfill = input.backfill !== false && enabled
    const created = svc.createDomain({
      name,
      rule: trimmedRule,
      platforms: input.platforms,
      enabled,
      maxHitsPerRun,
      autoSearch: false,
      backfill: wantBackfill,
      backfillLimit: Number(input.backfillLimit) || 300,
    })
    const mapped = formatSub(created)
    if (wantBackfill) return { ...mapped, backfill: created.backfill ?? { scanned: 0, matched: 0, skipped: 0 } }
    return mapped
  }

  function update(id, patch = {}) {
    get(id)
    const next = {}
    if (patch.name !== undefined) {
      if (patch.name === null) {
        const cur = get(id)
        next.name = cur.rule.slice(0, 60)
      } else {
        next.name = String(patch.name).trim().slice(0, 60)
      }
    }
    if (patch.rule !== undefined || patch.keyword !== undefined) {
      next.rule = patch.rule !== undefined ? patch.rule : patch.keyword
    }
    if (patch.platforms !== undefined) next.platforms = patch.platforms
    if (patch.enabled !== undefined) next.enabled = Boolean(patch.enabled)
    if (patch.maxHitsPerRun !== undefined || patch.max_hits_per_run !== undefined) {
      next.maxHitsPerRun = patch.maxHitsPerRun !== undefined ? patch.maxHitsPerRun : patch.max_hits_per_run
    }
    if (Object.keys(next).length > 0) svc.updateDomain(id, next)
    return get(id)
  }

  function remove(id) {
    get(id)
    const res = svc.deleteDomain(id)
    return { id, deleted: Boolean(res?.deleted ?? res) }
  }

  function matchItems(items = [], { subscriptionId = null, at = nowIso() } = {}) {
    if (!Array.isArray(items) || !items.length) return { matched: 0, skipped: 0 }
    if (subscriptionId) {
      const exists = repos?.domains?.getById?.(subscriptionId)
      if (!exists || !exists.enabled) return { matched: 0, skipped: 0 }
    }
    const res = svc.matchItems(items, { origin: 'hot', subscriptionId })
    return { matched: res.matched ?? 0, skipped: res.skipped ?? 0 }
  }

  function backfill(subscriptionId, { limit = 500 } = {}) {
    get(subscriptionId)
    const max = Math.max(1, Math.min(2000, Number(limit) || 500))
    return svc.backfillDomain(subscriptionId, { limit: max })
  }

  function inbox({ subscriptionId = null, state = null, limit = 30, offset = 0 } = {}) {
    if (state !== null && state !== undefined && state !== '') {
      assertInput(HIT_STATES.has(state), `invalid hit state: ${state}`)
    }
    const n = Math.max(1, Math.min(100, Number(limit) || 30))
    const off = Math.max(0, Number(offset) || 0)
    const out = svc.listFeed({ domainId: subscriptionId || null, state: state || null, limit: n, offset: off })
    return {
      items: out.items.map((r) => ({
        subscriptionId: r.domainId,
        subscriptionName: r.domainName ?? null,
        subscriptionRule: r.domainRule,
        itemId: r.itemId,
        matchedAt: r.matchedAt,
        matchedTerms: parseJsonArray(r.matchedTerms ?? r.matched_terms_json),
        state: r.state,
        platform: r.platform,
        title: r.title,
        summary: r.summary ?? null,
        url: r.url,
        canonicalUrl: r.canonicalUrl ?? r.canonical_url,
        authorName: r.authorName ?? null,
        publishedAt: r.publishedAt ?? null,
        fetchedAt: r.fetchedAt,
        tags: Array.isArray(r.tags) ? r.tags : parseJsonArray(r.tags_json),
      })),
      total: out.total,
      unreadTotal: out.unreadTotal,
      limit: out.limit,
      offset: out.offset,
      hasMore: out.hasMore,
    }
  }

  function unreadCount({ subscriptionId = null } = {}) {
    return { unreadTotal: svc.unread(subscriptionId || null).unreadTotal }
  }

  function markHit({ subscriptionId, itemId, state, note = null } = {}) {
    assertInput(typeof subscriptionId === 'string' && subscriptionId.trim(), 'subscriptionId is required')
    assertInput(typeof itemId === 'string' && itemId.trim(), 'itemId is required')
    assertInput(HIT_STATES.has(state), `invalid hit state: ${state}`)
    const res = mapDomain(() => svc.markItem({ domainId: subscriptionId, itemId, state, note }))
    const out = {
      subscriptionId,
      itemId,
      state: res.state,
      ...(res.materialId ? { materialId: res.materialId } : {}),
      unreadTotal: res.unreadTotal,
    }
    if (res.unchanged) out.unchanged = true
    return out
  }

  return { list, get, create, update, remove, matchItems, backfill, inbox, unreadCount, markHit }
}
