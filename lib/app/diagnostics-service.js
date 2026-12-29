// DiagnosticsService：聚合版本、数据库、文件数、源健康、最近抓取与脱敏日志，供诊断页/API 展示。
import { VERSION, PLUGIN_NAME } from '../version.js'
import { redactLogMeta, sanitizeLogText } from '../domain/redact.js'

function num(v) {
  return v === null || v === undefined ? null : Number(v)
}

function mapRun(r) {
  return {
    id: r.id,
    sourceId: r.source_id,
    status: r.status,
    itemsCount: num(r.items_count) ?? 0,
    durationMs: num(r.duration_ms),
    startedAt: r.started_at ?? null,
    finishedAt: r.finished_at ?? null,
    errorCode: r.error_code ?? null,
    errorMessage: r.error_message ? sanitizeLogText(r.error_message) : null,
  }
}

function parseJsonObject(text) {
  if (!text) return {}
  try {
    const value = JSON.parse(text)
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
  } catch { return {} }
}

function mapEvent(e) {
  let payload = null
  if (e.payload_json) {
    try { payload = redactLogMeta(JSON.parse(e.payload_json)) } catch { payload = null }
  }
  return {
    id: e.id,
    type: e.type,
    entityType: e.entity_type ?? null,
    entityId: e.entity_id ?? null,
    payload,
    createdAt: e.created_at ?? null,
  }
}

export function createDiagnosticsService({ settings, repos, paths, log = null, cooldown = null, fileCount = null } = {}) {
  function activeCooldowns() {
    const now = Date.now()
    const map = new Map()
    for (const c of cooldown?.list?.() ?? []) {
      if (!c || typeof c !== 'object' || !c.platform) continue
      map.set(c.platform, { platform: c.platform, level: c.level ?? 0, until: c.until ?? null, updatedAt: c.updatedAt ?? null })
    }
    // 账号同步冷却保存在 accounts.meta_json，需在诊断/解除冷却里与平台冷却互通展示。
    for (const row of repos?.accounts?.list?.() ?? []) {
      const meta = parseJsonObject(row.meta_json)
      const until = Date.parse(meta.cooldownUntil ?? '')
      if (!Number.isFinite(until) || until <= now) continue
      const existing = map.get(row.platform)
      if (!existing || !existing.until || Date.parse(existing.until) < until) {
        map.set(row.platform, {
          platform: row.platform,
          level: meta.cooldownLevel ?? 0,
          until: meta.cooldownUntil,
          updatedAt: meta.lastError?.at ?? null,
          accountId: row.id,
        })
      }
    }
    return [...map.values()]
  }

  return {
    cooldowns() { return activeCooldowns() },
    source(id) {
      if (!id) return null
      const runtime = settings.get()
      const s = repos.sources.getById(id)
      if (!s) return null
      const run = (repos.fetchRuns.listRecent(1, s.id) ?? [])[0] ?? null
      return {
        id: s.id,
        platform: s.platform,
        kind: s.kind,
        category: s.category ?? null,
        name: s.name,
        enabled: Boolean(s.enabled) && !(runtime.disabledSources ?? []).includes(s.id),
        lastSuccessAt: s.last_success_at ?? null,
        lastErrorAt: s.last_error_at ?? null,
        errorCount: s.error_count ?? 0,
        lastRun: run ? mapRun(run) : null,
        coolingUntil: cooldown?.get?.(s.platform)?.until ?? null,
      }
    },
    runs({ source = null, limit = 50 } = {}) {
      const n = Math.max(1, Math.min(200, Number(limit) || 50))
      const sourceId = source === null || source === undefined || source === '' ? null : String(source)
      const items = (repos.fetchRuns.listRecent(n, sourceId) ?? []).map(mapRun)
      return { items, total: items.length, source: sourceId, limit: n }
    },
    events({ limit = 50 } = {}) {
      const n = Math.max(1, Math.min(200, Number(limit) || 50))
      const items = (repos.events?.list?.({ limit: n }) ?? []).map(mapEvent)
      return { items, total: items.length, limit: n }
    },
    get() {
      const health = settings.health()
      const runtime = settings.get()
      const latest = new Map((repos.fetchRuns.latestBySource?.() ?? []).map((r) => [r.source_id, r]))
      const sources = repos.sources.listAll().map((s) => {
        const run = latest.get(s.id)
        return {
          id: s.id,
          platform: s.platform,
          kind: s.kind,
          category: s.category ?? null,
          name: s.name,
          enabled: Boolean(s.enabled) && !(runtime.disabledSources ?? []).includes(s.id),
          lastSuccessAt: s.last_success_at ?? null,
          lastErrorAt: s.last_error_at ?? null,
          errorCount: s.error_count ?? 0,
          lastRun: run ? mapRun(run) : null,
          coolingUntil: cooldown?.get?.(s.platform)?.until ?? null,
        }
      })
      const recentRuns = (repos.fetchRuns.listRecent(20) ?? []).map(mapRun)
      const recentErrors = (repos.fetchRuns.listRecent(100) ?? [])
        .filter((r) => r.error_code || r.status === 'error')
        .slice(0, 20)
        .map(mapRun)
      return {
        ok: health.ok,
        at: new Date().toISOString(),
        plugin: PLUGIN_NAME,
        version: VERSION,
        node: process.version,
        uptimeSec: health.uptimeSec,
        db: health.db,
        fts: health.fts,
        dataDir: paths?.dataDir ?? null,
        files: { count: typeof fileCount === 'function' ? fileCount() : null },
        logs: {
          files: log?.list?.() ?? [],
          recent: log?.recent?.(80) ?? '',
        },
        settings: {
          rateLimitProfile: runtime.rateLimitProfile,
          autoSync: runtime.autoSync,
          disabledSources: runtime.disabledSources ?? [],
        },
        cooldowns: activeCooldowns(),
        sources,
        sourceHealth: {
          total: sources.length,
          enabled: sources.filter((s) => s.enabled).length,
          failing: sources.filter((s) => s.errorCount > 0).length,
        },
        recentRuns,
        recentErrors,
      }
    },
  }
}
