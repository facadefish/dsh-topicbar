// ReadService：公开阅读统一入口（URL → adapter.read）、条目详情与「读后收藏」。
import { assertInput, TopicBarError } from '../domain/errors.js'
import { canonicalizeUrl } from '../domain/canonical-url.js'
import { normalizeRawItem } from '../adapters/normalizer.js'

function codeOf(e) { return typeof e?.code === 'string' ? e.code : 'SOURCE_DOWN' }
function messageOf(e) { return String(e?.message ?? e).slice(0, 300) }

function detailOf(repos, item) {
  const { raw_json: _raw, ...safe } = item
  const material = repos?.materials?.findByItemId?.(item.id) ?? null
  const group = repos?.items?.listDedupeGroup?.(item) ?? []
  const mergedItems = group
    .filter((x) => x.id !== item.id)
    .map((x) => ({
      id: x.id, platform: x.platform, title: x.title, url: x.url,
      canonical_url: x.canonical_url, author_name: x.author_name ?? null,
      published_at: x.published_at ?? null, fetched_at: x.fetched_at ?? null,
    }))
  const detail = {
    ...safe,
    content: item.body_md ?? '',
    sourceLinks: repos?.items?.listSourceLinks?.(item.id) ?? [],
    metrics: repos?.metrics?.listFor?.(item.id) ?? [],
    mergedItems,
    duplicateCount: mergedItems.length,
    ...(material ? { material: { id: material.id, note: material.note ?? '', tags: repos.materials.listTags?.(material.id).map((x) => x.name) ?? [] } } : {}),
  }
  return detail
}

export function createReadService({
  readRegistry = null, repos = null, http = null, rateLimiter = null, cooldown = null,
  config = {}, clock = null, logger = null, browser = null, accountRegistry = null, lookup = null, timeoutMs = 45_000,
  settings = null,
} = {}) {
  const nowIso = () => (clock?.nowIso ? clock.nowIso() : new Date().toISOString())

  function listAdapters() {
    const disabled = new Set(settings?.get?.().disabledSources ?? [])
    return readRegistry ? readRegistry.list({ kind: 'read' }).filter((a) => !disabled.has(a.meta.id)) : []
  }

  function pickAdapter(url) {
    const list = listAdapters()
    for (const a of list) {
      try { if (typeof a.canHandle === 'function' && a.canHandle(url)) return a } catch { /* ignore */ }
    }
    return list.find((a) => a.meta.platform === 'web') ?? null
  }

  function getItem(itemId) {
    assertInput(typeof itemId === 'string' && itemId.trim(), 'itemId is required')
    const item = repos.items.getById(itemId)
    if (!item) throw new TopicBarError('NOT_FOUND', 'content item not found', { itemId })
    return detailOf(repos, item)
  }

  async function withTimeout(promise, ms, signal) {
    if (signal?.aborted) throw Object.assign(new Error('read aborted'), { code: 'ABORTED' })
    let timer; let onAbort
    const timeout = new Promise((_, rej) => {
      timer = setTimeout(() => rej(Object.assign(new Error('read timeout'), { code: 'TIMEOUT' })), ms)
      if (signal) { onAbort = () => rej(Object.assign(new Error('read aborted'), { code: 'ABORTED' })); signal.addEventListener('abort', onAbort, { once: true }) }
    })
    try { return await Promise.race([promise, timeout]) } finally { clearTimeout(timer); if (signal && onAbort) signal.removeEventListener('abort', onAbort) }
  }

  function saveMaterial(row) {
    const primary = repos.items.primaryFor?.(row) ?? row
    const group = repos.items.listDedupeGroup?.(row) ?? [row]
    const existing = repos.materials.findByItemId(primary.id)
      ?? repos.materials.findByItemIds?.(group.map((x) => x.id))?.[0]
    if (existing) {
      repos.materials.update(existing.id, { text_content: row.body_md ?? existing.text_content ?? null, source_url: row.canonical_url ?? row.url })
      return existing.id
    }
    return repos.materials.create({
      itemId: primary.id, type: 'link', title: primary.title, sourceUrl: primary.canonical_url ?? primary.url,
      textContent: row.body_md ?? null,
    })
  }

  async function readByUrl(url, { save = false, signal = undefined } = {}) {
    let cleanUrl
    try { cleanUrl = canonicalizeUrl(url) } catch (e) { throw new TopicBarError('INVALID_INPUT', e?.message ?? 'invalid url') }
    const adapter = pickAdapter(cleanUrl)
    if (!adapter) throw new TopicBarError('NOT_FOUND', 'no read adapter for this url')
    const meta = adapter.meta
    const started = Date.now()
    let runId = null
    try {
      if (rateLimiter) await rateLimiter.acquire(`read:${meta.platform}`, meta.rateProfile ?? 'read', { signal })
      if (repos) runId = repos.fetchRuns.start({ sourceId: meta.id, startedAt: nowIso() })
      const raw = await withTimeout(Promise.resolve().then(() => adapter.read(cleanUrl, { http, logger, clock, config, signal, browser, accountRegistry, lookup })), timeoutMs, signal)
      if (!raw) throw new TopicBarError('NOT_FOUND', 'content not found')
      const row = normalizeRawItem(raw, meta.platform, nowIso())
      if (repos) {
        repos.transaction(() => {
          repos.items.upsert(row)
          repos.items.linkSource({ itemId: row.id, sourceId: meta.id, fetchRunId: runId, now: nowIso() })
          if (row.stats_json) { try { repos.metrics.add(row.id, { capturedAt: nowIso(), ...JSON.parse(row.stats_json) }) } catch { /* ignore */ } }
        })
        repos.fetchRuns.finish(runId, { status: 'ok', itemsCount: 1, durationMs: Date.now() - started, finishedAt: nowIso() })
        repos.sources.markSuccess(meta.id, nowIso())
      }
      // 数据已经成功落库：冷却存储清理失败不得把成功结果改判为失败。
      try { if (cooldown?.clear) cooldown.clear(meta.platform) } catch { /* ignore */ }
      const detail = detailOf(repos, repos?.items?.getById?.(row.id) ?? row)
      if (save) {
        const materialId = saveMaterial(row)
        detail.materialId = materialId
        detail.saved = true
      }
      return detail
    } catch (e) {
      const code = codeOf(e)
      if (repos && runId !== null) {
        repos.fetchRuns.finish(runId, { status: 'error', itemsCount: 0, errorCode: code, errorMessage: messageOf(e), durationMs: Date.now() - started, finishedAt: nowIso() })
        if (code !== 'ABORTED') repos.sources.markFailure(meta.id, nowIso())
      }
      if (code === 'RATE_LIMITED' && cooldown?.recordRateLimited) cooldown.recordRateLimited(meta.platform)
      if (code === 'NOT_LOGGED_IN') {
        const details = { ...(e?.details && typeof e.details === 'object' ? e.details : {}) }
        if (!details.loginUrl && meta.loginUrl) details.loginUrl = meta.loginUrl
        throw new TopicBarError('NOT_LOGGED_IN', messageOf(e), details)
      }
      if (e instanceof TopicBarError) throw e
      const details = e?.details && typeof e.details === 'object' ? e.details : undefined
      throw new TopicBarError(code, messageOf(e), details)
    }
  }

  async function read(input = {}) {
    const hasUrl = typeof input.url === 'string' && input.url.trim().length > 0
    const hasItem = typeof input.itemId === 'string' && input.itemId.trim().length > 0
    assertInput(hasUrl !== hasItem, 'provide exactly one of url or itemId')
    if (hasItem) {
      const existing = getItem(input.itemId)
      if (existing.body_md) return { ...existing, fromCache: true }
      if (!existing.url) throw new TopicBarError('NOT_FOUND', 'item has no url to read')
      const got = await readByUrl(existing.url, { save: input.save === true, signal: input.signal })
      return { ...got, fromItemId: input.itemId }
    }
    return readByUrl(input.url, { save: input.save === true, signal: input.signal })
  }

  return { read, getItem }
}
