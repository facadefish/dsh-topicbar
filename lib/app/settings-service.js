// SettingsService：运行期设置读写 + 健康诊断（UI 与 topicbar_settings 共用）。
import { SETTINGS_KEYS, RUNTIME_SETTING_DEFAULTS } from '../domain/settings.js'
import { VERSION, PLUGIN_NAME } from '../version.js'

const RATE_LIMIT_PROFILES = new Set(['conservative', 'standard', 'loose'])

function invalid(message) {
  const e = new Error(message)
  e.code = 'INVALID_INPUT'
  throw e
}

export function createSettingsService({ config, repo, diagnostics, sourceIds = null, startedAt = Date.now() }) {
  function effective() {
    const stored = repo.getAll()
    const out = { ...config, ...RUNTIME_SETTING_DEFAULTS }
    for (const key of SETTINGS_KEYS) {
      if (stored[key] !== undefined) out[key] = stored[key]
    }
    // 兼容旧数据/异常存储：保证运行期设置始终是合法形状。
    if (!RATE_LIMIT_PROFILES.has(out.rateLimitProfile)) out.rateLimitProfile = RUNTIME_SETTING_DEFAULTS.rateLimitProfile
    if (!Array.isArray(out.disabledSources)) out.disabledSources = []
    if (typeof out.autoSync !== 'boolean') out.autoSync = false
    return out
  }

  function validatePatch(patch) {
    const keys = Object.keys(patch)
    const unknown = keys.filter((k) => !SETTINGS_KEYS.includes(k))
    if (unknown.length) invalid(`unknown setting: ${unknown.join(', ')}`)
    const normalized = { ...patch }
    if (patch.uiPrefs !== undefined && (patch.uiPrefs === null || typeof patch.uiPrefs !== 'object' || Array.isArray(patch.uiPrefs))) {
      invalid('uiPrefs must be an object')
    }
    if (patch.rateLimitProfile !== undefined && !RATE_LIMIT_PROFILES.has(patch.rateLimitProfile)) {
      invalid('rateLimitProfile must be conservative, standard or loose')
    }
    if (patch.autoSync !== undefined && typeof patch.autoSync !== 'boolean') {
      invalid('autoSync must be a boolean')
    }
    if (patch.disabledSources !== undefined) {
      if (!Array.isArray(patch.disabledSources) || patch.disabledSources.some((v) => typeof v !== 'string' || !v.trim())) {
        invalid('disabledSources must be an array of source ids')
      }
      const unique = [...new Set(patch.disabledSources.map((v) => v.trim()))]
      if (unique.length > 200) invalid('disabledSources has too many entries')
      if (patch.disabledSources.length !== unique.length) invalid('disabledSources contains duplicates')
      const known = sourceIds ? sourceIds() : null
      if (Array.isArray(known)) {
        const unknownSources = unique.filter((id) => !known.includes(id))
        if (unknownSources.length) invalid(`unknown source: ${unknownSources.join(', ')}`)
      }
      // 校验与持久化必须使用同一个 trim 后的值，否则 " source.id " 会通过校验却无法停用源。
      normalized.disabledSources = unique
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
