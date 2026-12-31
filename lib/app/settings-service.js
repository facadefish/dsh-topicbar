// SettingsService：运行期设置读写 + 健康诊断（UI 与 topicbar_settings 共用）。
// 白名单与字段校验统一走 lib/domain/settings.js（v7：domainSearch.dailyBudget 1–200；内部键不外露）。
import {
  SETTINGS_KEYS,
  INTERNAL_SETTING_KEYS,
  RUNTIME_SETTING_DEFAULTS,
  RATE_LIMIT_PROFILES as RATE_LIMIT_PROFILE_LIST,
  validateSettingsPatch,
  domainSearchBudgetOf,
} from '../domain/settings.js'
import { VERSION, PLUGIN_NAME } from '../version.js'

const RATE_LIMIT_PROFILES = new Set(RATE_LIMIT_PROFILE_LIST)

function invalid(message) {
  const e = new Error(message)
  e.code = 'INVALID_INPUT'
  throw e
}

export function createSettingsService({ config, repo, diagnostics, sourceIds = null, startedAt = Date.now() }) {
  function effective() {
    const stored = repo.getAll()
    const out = {}
    // config 中的内部键（如 domainSearchBudget）绝不进入对外设置视图
    for (const [k, v] of Object.entries(config ?? {})) {
      if (INTERNAL_SETTING_KEYS.includes(k)) continue
      out[k] = v
    }
    Object.assign(out, RUNTIME_SETTING_DEFAULTS)
    for (const key of SETTINGS_KEYS) {
      if (stored[key] !== undefined) out[key] = stored[key]
    }
    // 兼容旧数据/异常存储：保证运行期设置始终是合法形状。
    if (!RATE_LIMIT_PROFILES.has(out.rateLimitProfile)) out.rateLimitProfile = RUNTIME_SETTING_DEFAULTS.rateLimitProfile
    if (!Array.isArray(out.disabledSources)) out.disabledSources = []
    if (typeof out.autoSync !== 'boolean') out.autoSync = false
    if (out.uiPrefs === null || typeof out.uiPrefs !== 'object' || Array.isArray(out.uiPrefs)) out.uiPrefs = {}
    out.domainSearch = domainSearchBudgetOf(out)
    return out
  }

  function validatePatch(patch) {
    // 领域层统一校验：未知字段 / domainSearch 额外字段（如 budget）整包抛 INVALID_INPUT，不部分写入
    const normalized = validateSettingsPatch(patch)
    if (normalized.disabledSources !== undefined) {
      const known = sourceIds ? sourceIds() : null
      if (Array.isArray(known)) {
        const unknownSources = normalized.disabledSources.filter((id) => !known.includes(id))
        if (unknownSources.length) invalid(`unknown source: ${unknownSources.join(', ')}`)
      }
    }
    return normalized
  }

  const service = {
    get() { return effective() },
    set(patch = {}) {
      if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
        invalid('settings patch must be an object')
      }
      const normalized = validatePatch(patch)
      const stored = {}
      for (const k of SETTINGS_KEYS) if (normalized[k] !== undefined) stored[k] = normalized[k]
      repo.setMany(stored)
      return effective()
    },
    setSourceEnabled(id, enabled) {
      if (typeof id !== 'string' || !id.trim()) invalid('source id is required')
      if (typeof enabled !== 'boolean') invalid('enabled must be a boolean')
      const sourceId = id.trim()
      const known = sourceIds ? sourceIds() : null
      if (Array.isArray(known) && !known.includes(sourceId)) invalid(`unknown source: ${sourceId}`)
      const disabled = new Set(effective().disabledSources ?? [])
      if (enabled) disabled.delete(sourceId)
      else disabled.add(sourceId)
      return service.set({ disabledSources: [...disabled] })
    },
    hasSource(id) {
      if (typeof id !== 'string' || !id.trim()) return false
      const known = sourceIds ? sourceIds() : null
      return known === null ? true : known.includes(id.trim())
    },
    health() {
      const ms = diagnostics.migrationStatus()
      const dbOk = diagnostics.integrityOk()
      const fts = diagnostics.probeFts()
      return {
        ok: dbOk && fts.available && ms.version > 0,
        plugin: PLUGIN_NAME,
        version: VERSION,
        db: { ok: dbOk, path: diagnostics.dbPath, sizeBytes: diagnostics.databaseSizeBytes(), schemaVersion: ms.version, migrations: ms.count },
        fts,
        uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
        node: process.version,
        at: new Date().toISOString(),
      }
    },
    export() { return { settings: effective(), health: this.health() } },
  }
  return service
}
