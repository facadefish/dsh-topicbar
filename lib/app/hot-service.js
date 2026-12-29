// HotService：热榜缓存查询、手动刷新与来源状态（M2）。
function clampInt(value, fallback, min, max) {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, Math.floor(n)))
}

export function createHotService({ repos, runner = null, registry = null, scheduler = null, cooldown = null, settings = null } = {}) {
  const sorts = new Set(['rank', 'latest', 'heat'])
  function mapSource(s) {
    return {
      id: s.id, platform: s.platform, kind: s.kind, name: s.name, category: s.category ?? null,
      enabled: Boolean(s.enabled), lastSuccessAt: s.last_success_at ?? null,
      lastErrorAt: s.last_error_at ?? null, errorCount: s.error_count ?? 0,
    }
  }

  function listSources() {
    const states = new Map(repos.sources.listAll().map((s) => [s.id, s]))
    const latestRuns = new Map((repos.fetchRuns?.latestBySource?.() ?? []).map((r) => [r.source_id, r]))
    const adapters = registry ? registry.all() : []
    const disabled = new Set(settings?.get?.().disabledSources ?? [])
    return adapters.map((a) => {
      const s = states.get(a.meta.id)
      const run = latestRuns.get(a.meta.id)
      return {
        ...(s ? mapSource(s) : {
          id: a.meta.id, platform: a.meta.platform, kind: a.meta.kind, name: a.meta.name,
          category: a.meta.category ?? null, enabled: true, lastSuccessAt: null, lastErrorAt: null, errorCount: 0,
        }),
        enabled: s ? Boolean(s.enabled) && !disabled.has(a.meta.id) : !disabled.has(a.meta.id),
        lastRunStatus: run?.status ?? null,
        lastErrorCode: run?.error_code ?? null,
        lastErrorMessage: run?.error_message ?? null,
        coolingUntil: cooldown?.get?.(a.meta.platform)?.until ?? null,
      }
    })
  }

  return {
    list({ platform = null, source = null, category = null, keyword = null, sort = 'rank', page = 1, pageSize = null, limit = 20 } = {}) {
      if (!sorts.has(sort)) {
        const e = new Error(`invalid sort: ${sort}`); e.code = 'INVALID_INPUT'; throw e
      }
      const n = clampInt(pageSize ?? limit, 20, 1, 100)
      const p = clampInt(page, 1, 1, 100000)
      const offset = (p - 1) * n
      const filters = { platform, source, category, keyword: keyword ? String(keyword).slice(0, 80) : null }
      const items = repos.items.listHot({ ...filters, sort, limit: n, offset })
      const total = repos.items.countHot(filters)
      return {
        items, total, page: p, pageSize: n, hasMore: offset + items.length < total,
        sources: listSources(), at: new Date().toISOString(),
        scheduler: scheduler?.getStatus?.() ?? null,
      }
    },
    listSources,
    async refresh({ platform = null, source = null, force = true } = {}) {
      if (!runner) {
        const e = new Error('adapter runner is not available'); e.code = 'INVALID_INPUT'; throw e
      }
      const results = await runner.runAll({ platform, source, force })
      return { results, sources: listSources(), at: new Date().toISOString() }
    },
  }
}
