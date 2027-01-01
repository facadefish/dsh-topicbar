// ProfileService：创作者画像、领域引导与领域模板（v7 单行 creator_profile + domains）。
import { assertInput } from '../domain/errors.js'
import {
  validateProfileInput,
  validateDomainInput,
  deriveDomainKeywords,
} from '../domain/profile.js'
import { DOMAIN_TEMPLATES } from '../domain/domain-templates.js'
import { formatDomainRow } from './domain-service.js'

function parsePlatforms(raw) {
  if (!raw) return []
  try {
    const v = JSON.parse(raw)
    return Array.isArray(v) ? v : []
  } catch { return [] }
}

function formatProfile(row) {
  const r = row ?? {}
  return {
    positioning: r.positioning ?? '',
    audience: r.audience ?? '',
    platforms: parsePlatforms(r.platforms_json),
    notes: r.notes ?? '',
    onboardingDone: Boolean(r.onboarding_done),
    createdAt: r.created_at ?? null,
    updatedAt: r.updated_at ?? null,
  }
}

export function createProfileService({ repos, clock = null, tx = null } = {}) {
  assertInput(repos?.profile, 'repos.profile is required')
  assertInput(repos?.domains, 'repos.domains is required')

  const nowIso = () => {
    if (typeof clock === 'function') {
      const v = clock()
      return v instanceof Date ? v.toISOString() : String(v)
    }
    if (clock && typeof clock.nowIso === 'function') return clock.nowIso()
    return new Date().toISOString()
  }
  const withTx = (fn) => {
    if (typeof tx === 'function') return tx(fn)
    if (typeof repos.transaction === 'function') return repos.transaction(fn)
    return fn()
  }
  const addEvent = (type, entityId, payload) => {
    if (typeof repos.events?.add !== 'function') return
    repos.events.add(type, 'profile', entityId ?? null, payload ?? null, nowIso())
  }

  function domainsWithCounts() {
    const rows = repos.domains.list()
    if (typeof repos.domains.countHitsByDomain === 'function') {
      const counts = repos.domains.countHitsByDomain()
      return rows.map((row) => {
        const c = counts[row.id] ?? { unreadCount: 0, totalHits: 0 }
        return formatDomainRow(row, { unreadCount: c.unreadCount, totalHits: c.totalHits })
      })
    }
    return rows.map((row) => formatDomainRow(row, {
      unreadCount: repos.domains.countUnread(row.id),
      totalHits: repos.domains.countItems(row.id),
    }))
  }

  function get() {
    const row = repos.profile.get()
    const profile = formatProfile(row)
    const domains = domainsWithCounts()
    return {
      profile,
      domains,
      unreadTotal: repos.domains.countUnread(),
      onboardingDone: Boolean(row?.onboarding_done),
    }
  }

  function update(fields = {}) {
    const v = validateProfileInput(fields ?? {})
    const patch = {}
    if (v.positioning !== undefined) patch.positioning = v.positioning
    if (v.audience !== undefined) patch.audience = v.audience
    if (v.notes !== undefined) patch.notes = v.notes
    if (v.platforms !== undefined) patch.platforms = v.platforms
    if (v.onboardingDone !== undefined) patch.onboarding_done = v.onboardingDone ? 1 : 0
    if (Object.keys(patch).length) {
      repos.profile.update(patch)
      addEvent('profile.update', 1, {
        fields: Object.keys(patch),
      })
    }
    return get()
  }

  function onboarding(input = {}) {
    const { domains = [], done, ...profileFields } = input ?? {}
    // 画像字段先整体校验（任何非法字段都在写库前拒绝，事务内不部分写入）
    const v = validateProfileInput({ ...profileFields, onboarding_done: done === undefined ? true : Boolean(done) })
    const domainSpecs = domains === null || domains === undefined ? [] : domains
    assertInput(Array.isArray(domainSpecs), 'domains must be an array')
    const validated = domainSpecs.map((d) => {
      const item = d && typeof d === 'object' ? d : {}
      if (typeof item.id === 'string' && item.id.trim() && !item.rule) {
        // 仅传既有领域 id：启用已有领域
        assertInput(repos.domains.getById(item.id), `domain not found: ${item.id}`)
        return { id: item.id }
      }
      const val = validateDomainInput(item)
      // keywords 缺省由规则派生（validateDomainInput 已处理，这里兜底）
      if (!Array.isArray(val.keywords) || !val.keywords.length) {
        val.keywords = deriveDomainKeywords(val.rule)
      }
      return { create: val }
    })
    withTx(() => {
      const patch = {}
      if (v.positioning !== undefined) patch.positioning = v.positioning
      if (v.audience !== undefined) patch.audience = v.audience
      if (v.notes !== undefined) patch.notes = v.notes
      if (v.platforms !== undefined) patch.platforms = v.platforms
      patch.onboarding_done = v.onboardingDone ? 1 : 0
      repos.profile.update(patch)
      const at = nowIso()
      for (const spec of validated) {
        if (spec.id) {
          repos.domains.update(spec.id, { enabled: 1, updated_at: at })
          continue
        }
        const d = spec.create
        repos.domains.create({
          name: d.name,
          rule: d.rule,
          keywords: d.keywords,
          platforms: d.platforms,
          enabled: d.enabled ?? true,
          autoSearch: d.autoSearch ?? false,
          maxHitsPerRun: d.maxHitsPerRun ?? null,
          createdAt: at,
          updatedAt: at,
        })
      }
      addEvent('profile.update', 1, { fields: Object.keys(patch), onboarding: true })
    })
    return get()
  }

  function templates() {
    return DOMAIN_TEMPLATES.map((t) => ({ ...t, platforms: [...(t.platforms ?? [])], keywords: [...(t.keywords ?? [])] }))
  }

  return { get, update, onboarding, templates }
}
