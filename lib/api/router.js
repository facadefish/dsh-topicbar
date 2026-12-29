// HTTP 路由骨架：统一 /topicbar/api，owner 校验，envelope {ok,data,error}，静态路由优先。
import { statusForCode, toErrorEnvelope } from '../domain/errors.js'

function sendJson(res, status, body) {
  if (res && typeof res.writeHead === 'function') res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
  if (res && typeof res.end === 'function') res.end(JSON.stringify(body))
}

export function matchRoute(routes, method, pathname) {
  const path = pathname.replace(/\/+$/, '') || '/'
  const parts = path.split('/').filter(Boolean)
  let best = null
  let staticMatched = false
  for (const route of routes) {
    if (route.method !== method) continue
    const rp = route.pattern.split('/').filter(Boolean)
    if (rp.length !== parts.length) continue
    let ok = true
    let dynamic = false
    for (let i = 0; i < rp.length; i++) {
      if (rp[i].startsWith(':')) dynamic = true
      else if (rp[i] !== parts[i]) { ok = false; break }
    }
    if (!ok) continue
    if (!dynamic) { staticMatched = true; best = route; break }
    if (!best || staticMatched) best = route
  }
  return staticMatched || best ? best : null
}

export function createRouter() {
  const routes = []
  return {
    routes,
    add(method, pattern, handler) { routes.push({ method: method.toUpperCase(), pattern, handler }) },
    match(method, pathname) { return matchRoute(routes, method.toUpperCase(), pathname) },
    async handle(req, res, peer) { return handleWithRoutes(routes, req, res, peer) },
  }
}

const MAX_BODY_BYTES = 1024 * 1024
// 全量导入 zip 走原始字节流，不复用 1MB 的 JSON 限制（data-manager 内部仍校验 512MB）。
const MAX_IMPORT_BYTES = 512 * 1024 * 1024

function tooLarge() {
  const e = new Error('request body exceeds 1MB limit'); e.code = 'PAYLOAD_TOO_LARGE'; return e
}

function rawTooLarge() {
  const e = new Error(`request body exceeds ${MAX_IMPORT_BYTES} byte limit`); e.code = 'PAYLOAD_TOO_LARGE'; return e
}

function parseJsonText(text) {
  if (!text) return {}
  try { return JSON.parse(text) } catch { const e = new Error('invalid JSON body'); e.code = 'INVALID_INPUT'; throw e }
}

async function readJson(req) {
  if (req && req.body !== undefined) {
    if (typeof req.body === 'string') {
      if (Buffer.byteLength(req.body, 'utf8') > MAX_BODY_BYTES) throw tooLarge()
      return parseJsonText(req.body)
    }
    if (Buffer.byteLength(JSON.stringify(req.body), 'utf8') > MAX_BODY_BYTES) throw tooLarge()
    return req.body
  }
  const chunks = []
  let total = 0
  for await (const chunk of req) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk
    total += buf.length
    if (total > MAX_BODY_BYTES) throw tooLarge()
    chunks.push(buf)
  }
  const text = Buffer.concat(chunks).toString('utf8')
  return parseJsonText(text)
}

async function readRaw(req) {
  if (req && req.body !== undefined) {
    const body = req.body
    if (Buffer.isBuffer(body)) {
      if (body.length > MAX_IMPORT_BYTES) throw rawTooLarge()
      return body
    }
    if (body instanceof Uint8Array) {
      if (body.byteLength > MAX_IMPORT_BYTES) throw rawTooLarge()
      return Buffer.from(body)
    }
    if (typeof body === 'string') {
      if (Buffer.byteLength(body, 'utf8') > MAX_IMPORT_BYTES) throw rawTooLarge()
      return Buffer.from(body, 'utf8')
    }
    throw Object.assign(new Error('raw import body must be bytes'), { code: 'INVALID_INPUT' })
  }
  const chunks = []
  let total = 0
  for await (const chunk of req) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk
    total += buf.length
    if (total > MAX_IMPORT_BYTES) throw rawTooLarge()
    chunks.push(buf)
  }
  return Buffer.concat(chunks)
}

async function handleWithRoutes(routes, req, res, peer) {
  if (peer?.principal?.kind !== 'owner') {
    sendJson(res, 403, { ok: false, error: { code: 'FORBIDDEN', message: 'owner principal required' } })
    return
  }
  let url
  try { url = new URL(req?.url ?? '/', 'http://localhost') } catch { url = { pathname: '/' } }
  const method = String(req?.method ?? 'GET').toUpperCase()
  const route = matchRoute(routes, method, url.pathname)
  if (!route) {
    // path exists with another method → 405
    const any = matchRoute(routes, method === 'GET' ? 'PUT' : 'GET', url.pathname)
    if (any) { sendJson(res, 405, { ok: false, error: { code: 'METHOD_NOT_ALLOWED', message: `method ${method} not allowed` } }); return }
    sendJson(res, 404, { ok: false, error: { code: 'NOT_FOUND', message: `no route for ${method} ${url.pathname}` } })
    return
  }
  try {
    const result = await route.handler(req, url, peer)
    if (result && result.raw !== undefined) {
      if (res && typeof res.writeHead === 'function') res.writeHead(result.status ?? 200, { 'content-type': result.contentType ?? 'application/octet-stream', ...(result.headers ?? {}) })
      if (res && typeof res.end === 'function') res.end(result.raw)
      return
    }
    sendJson(res, result?.status ?? 200, result?.body ?? result)
  } catch (error) {
    const code = error?.code && typeof error.code === 'string' ? error.code : 'INTERNAL'
    sendJson(res, statusForCode(code), toErrorEnvelope(error))
  }
}

export function createApiRouter({ services, version = '1.0.0' }) {
  const router = createRouter()
  router.add('GET', '/topicbar/api/health', () => ({ status: 200, body: { ok: true, data: services.settings.health() } }))
  router.add('GET', '/topicbar/api/settings', () => ({ status: 200, body: { ok: true, data: services.settings.get() } }))
  router.add('PUT', '/topicbar/api/settings', async (req) => {
    const patch = await readJson(req)
    return { status: 200, body: { ok: true, data: services.settings.set(patch) } }
  })
  router.add('POST', '/topicbar/api/settings/cleanup', async (req) => {
    const body = await readJson(req)
    const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    return { status: 200, body: { ok: true, data: services.data.cleanup(input) } }
  })
  router.add('GET', '/topicbar/api/diagnostics', () => ({ status: 200, body: { ok: true, data: services.diagnostics.get() } }))
  router.add('GET', '/topicbar/api/runs', (_req, url) => {
    const q = url.searchParams
    return { status: 200, body: { ok: true, data: services.diagnostics.runs({ source: q.get('source'), limit: q.get('limit') }) } }
  })
  router.add('GET', '/topicbar/api/events', (_req, url) => {
    const q = url.searchParams
    return { status: 200, body: { ok: true, data: services.diagnostics.events({ limit: q.get('limit') }) } }
  })
  router.add('GET', '/topicbar/api/cooldowns', () => ({
    status: 200,
    body: { ok: true, data: { items: services.diagnostics.cooldowns?.() ?? services.cooldown?.list?.() ?? [] } },
  }))
  router.add('POST', '/topicbar/api/cooldowns/:platform/clear', async (req, url) => {
    const platform = decodeURIComponent(url.pathname.split('/').filter(Boolean).at(-2) ?? '')
    const body = await readJson(req)
    const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    if (input.confirm !== true) {
      const e = new Error('cooldown clear requires confirm=true'); e.code = 'INVALID_INPUT'; throw e
    }
    if (!platform) { const e = new Error('platform is required'); e.code = 'INVALID_INPUT'; throw e }
    services.cooldown?.clear?.(platform)
    const accountResult = await services.accounts?.clearCooldown?.(platform)
    return { status: 200, body: { ok: true, data: { platform, cleared: true, accounts: accountResult?.cleared ?? 0 } } }
  })
  router.add('GET', '/topicbar/api/hot', (_req, url) => {
    const q = url.searchParams
    return {
      status: 200,
      body: {
        ok: true,
        data: services.hot.list({
          platform: q.get('platform'),
          source: q.get('source') ?? q.get('source_id'),
          category: q.get('category'),
          keyword: q.get('keyword') ?? q.get('q'),
          sort: q.get('sort') ?? 'rank',
          page: q.get('page') ?? 1,
          pageSize: q.get('pageSize') ?? q.get('page_size') ?? q.get('limit') ?? 20,
        }),
      },
    }
  })
  router.add('POST', '/topicbar/api/hot/refresh', async (req) => {
    const body = await readJson(req)
    const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    const data = await services.hot.refresh({
      platform: input.platform ?? null,
      source: input.source ?? input.source_id ?? null,
      force: input.force !== false,
    })
    return { status: 200, body: { ok: true, data } }
  })
  router.add('GET', '/topicbar/api/sources', () => ({
    status: 200,
    body: { ok: true, data: { sources: services.hot.listSources(), at: new Date().toISOString() } },
  }))
  router.add('PATCH', '/topicbar/api/sources/:id', async (req, url) => {
    const id = decodeURIComponent(url.pathname.split('/').filter(Boolean).at(-1) ?? '')
    const body = await readJson(req)
    const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    let enabled = input.enabled
    if (enabled === undefined && input.disabled !== undefined) enabled = !input.disabled
    if (typeof enabled !== 'boolean') {
      const e = new Error('enabled must be a boolean'); e.code = 'INVALID_INPUT'; throw e
    }
    // PATCH 必须覆盖热榜、搜索、读取三类 registry；不能用 hot.listSources() 做前置校验，
    // 否则搜索/读取源会被误判成 404。存在性校验与写入共用 SettingsService 的完整 sourceIds。
    if (!services.settings.hasSource(id)) { const e = new Error(`unknown source: ${id}`); e.code = 'NOT_FOUND'; throw e }
    const settings = services.settings.setSourceEnabled(id, enabled)
    const updated = services.hot.listSources().find((s) => s.id === id) ?? null
    return {
      status: 200,
      body: { ok: true, data: { id, enabled, source: updated, disabledSources: settings.disabledSources } },
    }
  })
  router.add('POST', '/topicbar/api/materials/favorite', async (req) => {
    const body = await readJson(req)
    const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    return {
      status: 200,
      body: {
        ok: true,
        data: services.library.favoriteItem({
          itemId: input.itemId ?? input.item_id,
          note: input.note ?? null,
          tags: input.tags ?? null,
        }),
      },
    }
  })
  router.add('GET', '/topicbar/api/search', async (_req, url) => {
    const q = url.searchParams
    const data = await services.search.search({
      query: q.get('query') ?? q.get('q') ?? '',
      platforms: q.get('platforms') ?? q.get('platform') ?? null,
      sort: q.get('sort') ?? 'relevance',
      limit: q.get('limit') ?? q.get('pageSize') ?? q.get('page_size'),
      page: q.get('page') ?? 1,
    })
    return { status: 200, body: { ok: true, data } }
  })
  router.add('POST', '/topicbar/api/items/read', async (req) => {
    const body = await readJson(req)
    const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    const data = await services.read.read({
      url: input.url,
      itemId: input.itemId ?? input.item_id,
      save: input.save === true,
    })
    return { status: 200, body: { ok: true, data } }
  })
  router.add('GET', '/topicbar/api/items/:id', (_req, url) => {
    const id = decodeURIComponent(url.pathname.split('/').pop() ?? '')
    return { status: 200, body: { ok: true, data: services.read.getItem(id) } }
  })
  // M4 素材库
  router.add('GET', '/topicbar/api/library', (_req, url) => {
    const q = url.searchParams
    return { status: 200, body: { ok: true, data: services.library.list({
      q: q.get('q') ?? q.get('query'), tag: q.get('tag'), type: q.get('type'),
      platform: q.get('platform'), from: q.get('from') ?? q.get('dateFrom'), to: q.get('to') ?? q.get('dateTo'),
      sort: q.get('sort'), limit: q.get('limit'), offset: q.get('offset'),
    }) } }
  })
  router.add('GET', '/topicbar/api/library/stats', () => ({ status: 200, body: { ok: true, data: { ...services.library.stats(), tags: services.library.listTags() } } }))
  router.add('GET', '/topicbar/api/library/export', (_req, url) => {
    const format = url.searchParams.get('format') ?? 'json'
    const ids = url.searchParams.get('ids') ? url.searchParams.get('ids').split(',').filter(Boolean) : undefined
    const out = services.export.exportMaterials({ format, ids })
    return { status: 200, raw: out.data, contentType: out.mime, headers: { 'content-disposition': `attachment; filename="${out.filename}"` } }
  })
  router.add('POST', '/topicbar/api/library', async (req) => {
    const body = await readJson(req); const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    if (input.url) return { status: 200, body: { ok: true, data: await services.read.read({ url: input.url, save: true }) } }
    if (input.type === 'text' || (input.text !== undefined || input.textContent !== undefined || input.content !== undefined) && input.data === undefined) {
      return { status: 200, body: { ok: true, data: services.library.createText(input) } }
    }
    if (input.data !== undefined || input.dataBase64 !== undefined || input.contentBase64 !== undefined) {
      let data = input.data ?? input.dataBase64 ?? input.contentBase64
      if (typeof data === 'string') data = Buffer.from(data.replace(/^data:[^;]+;base64,/, ''), 'base64')
      return { status: 200, body: { ok: true, data: services.library.uploadFile({ ...input, data }) } }
    }
    if (input.itemId ?? input.item_id) return { status: 200, body: { ok: true, data: services.library.favoriteItem({ itemId: input.itemId ?? input.item_id, note: input.note ?? null, tags: input.tags ?? null }) } }
    return { status: 400, body: { ok: false, error: { code: 'INVALID_INPUT', message: 'text or file data or itemId is required' } } }
  })
  router.add('POST', '/topicbar/api/library/bulk', async (req) => {
    const body = await readJson(req); const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    return { status: 200, body: { ok: true, data: services.library.bulk(input) } }
  })
  router.add('GET', '/topicbar/api/library/:id', (_req, url) => {
    const id = decodeURIComponent(url.pathname.split('/').pop() ?? '')
    return { status: 200, body: { ok: true, data: services.library.get(id) } }
  })
  router.add('PATCH', '/topicbar/api/library/:id', async (req, url) => {
    const id = decodeURIComponent(url.pathname.split('/').pop() ?? '')
    const body = await readJson(req); const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    return { status: 200, body: { ok: true, data: services.library.update(id, input) } }
  })
  router.add('DELETE', '/topicbar/api/library/:id', (_req, url) => {
    const id = decodeURIComponent(url.pathname.split('/').pop() ?? '')
    const cascade = url.searchParams.get('cascade') === 'true' || url.searchParams.get('cascade') === '1'
    return { status: 200, body: { ok: true, data: services.library.remove(id, { cascade }) } }
  })
  router.add('POST', '/topicbar/api/library/:id/asset', async (req, url) => {
    const id = decodeURIComponent(url.pathname.split('/').pop() ?? '')
    const body = await readJson(req); const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    let data = input.data ?? input.dataBase64
    if (typeof data === 'string') data = Buffer.from(data.replace(/^data:[^;]+;base64,/, ''), 'base64')
    return { status: 200, body: { ok: true, data: services.library.attachFile(id, { ...input, data }) } }
  })
  // M4 选题
  router.add('GET', '/topicbar/api/topics', (_req, url) => {
    const q = url.searchParams
    return { status: 200, body: { ok: true, data: services.topics.list({
      status: q.get('status'), platform: q.get('platform'), tag: q.get('tag'),
      from: q.get('from') ?? q.get('dateFrom'), to: q.get('to') ?? q.get('dateTo'),
      limit: q.get('limit'), offset: q.get('offset'),
    }) } }
  })
  router.add('GET', '/topicbar/api/topics/stats', (_req, url) => {
    const q = url.searchParams
    return { status: 200, body: { ok: true, data: services.topics.stats({ platform: q.get('platform'), tag: q.get('tag'), from: q.get('from') ?? q.get('dateFrom'), to: q.get('to') ?? q.get('dateTo') }) } }
  })
  router.add('GET', '/topicbar/api/topics/export', (_req, url) => {
    const format = url.searchParams.get('format') ?? 'json'
    const ids = url.searchParams.get('ids') ? url.searchParams.get('ids').split(',').filter(Boolean) : undefined
    const out = services.export.exportTopics({ format, ids })
    return { status: 200, raw: out.data, contentType: out.mime, headers: { 'content-disposition': `attachment; filename="${out.filename}"` } }
  })
  router.add('POST', '/topicbar/api/topics/generate', async (req) => {
    const body = await readJson(req); const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    return { status: 200, body: { ok: true, data: services.topics.generate(input) } }
  })
  router.add('POST', '/topicbar/api/topics', async (req) => {
    const body = await readJson(req); const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    return { status: 200, body: { ok: true, data: services.topics.create(input) } }
  })
  router.add('GET', '/topicbar/api/topics/:id', (_req, url) => {
    const id = decodeURIComponent(url.pathname.split('/').pop() ?? '')
    return { status: 200, body: { ok: true, data: services.topics.get(id) } }
  })
  router.add('PATCH', '/topicbar/api/topics/:id', async (req, url) => {
    const id = decodeURIComponent(url.pathname.split('/').pop() ?? '')
    const body = await readJson(req); const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    if (input.evidence) for (const ev of Array.isArray(input.evidence) ? input.evidence : [input.evidence]) services.topics.addEvidence(id, ev)
    return { status: 200, body: { ok: true, data: services.topics.update(id, input) } }
  })
  router.add('POST', '/topicbar/api/topics/:id/evidence', async (req, url) => {
    const id = decodeURIComponent(url.pathname.split('/').pop() ?? '')
    const body = await readJson(req); const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    return { status: 200, body: { ok: true, data: services.topics.addEvidence(id, input) } }
  })
  router.add('PATCH', '/topicbar/api/topics/:id/evidence/:evidenceId', async (req, url) => {
    const parts = url.pathname.split('/').filter(Boolean)
    const id = decodeURIComponent(parts.at(-3) ?? '')
    const evidenceId = decodeURIComponent(parts.at(-1) ?? '')
    const body = await readJson(req); const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    return { status: 200, body: { ok: true, data: services.topics.updateEvidence(id, evidenceId, input) } }
  })
  router.add('DELETE', '/topicbar/api/topics/:id/evidence/:evidenceId', (_req, url) => {
    const parts = url.pathname.split('/').filter(Boolean)
    const id = decodeURIComponent(parts.at(-3) ?? '')
    const evidenceId = decodeURIComponent(parts.at(-1) ?? '')
    return { status: 200, body: { ok: true, data: services.topics.removeEvidence(id, evidenceId) } }
  })
  // M5.4 账号与登录会话
  router.add('GET', '/topicbar/api/accounts', async (_req, url) => {
    const q = url.searchParams
    return { status: 200, body: { ok: true, data: await services.accounts.list({ role: q.get('role'), platform: q.get('platform'), group: q.get('group') }) } }
  })
  router.add('POST', '/topicbar/api/accounts', async (req) => {
    const body = await readJson(req); const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    return { status: 200, body: { ok: true, data: await services.accounts.add(input) } }
  })
  router.add('GET', '/topicbar/api/accounts/:id', (_req, url) => {
    const id = decodeURIComponent(url.pathname.split('/').filter(Boolean).pop() ?? '')
    return { status: 200, body: { ok: true, data: services.accounts.get(id) } }
  })
  router.add('PATCH', '/topicbar/api/accounts/:id', async (req, url) => {
    const id = decodeURIComponent(url.pathname.split('/').filter(Boolean).pop() ?? '')
    const body = await readJson(req); const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    return { status: 200, body: { ok: true, data: await services.accounts.update(id, input) } }
  })
  router.add('DELETE', '/topicbar/api/accounts/:id', async (_req, url) => {
    const id = decodeURIComponent(url.pathname.split('/').filter(Boolean).pop() ?? '')
    return { status: 200, body: { ok: true, data: await services.accounts.remove(id) } }
  })
  router.add('POST', '/topicbar/api/accounts/:id/sync', async (req, url) => {
    const id = decodeURIComponent(url.pathname.split('/').filter(Boolean).at(-2) ?? '')
    const body = await readJson(req); const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    return { status: 200, body: { ok: true, data: await services.accounts.sync({ id, accountId: input.accountId, limit: input.limit }) } }
  })
  router.add('GET', '/topicbar/api/accounts/:id/works', (_req, url) => {
    const id = decodeURIComponent(url.pathname.split('/').filter(Boolean).at(-2) ?? '')
    const q = url.searchParams
    return { status: 200, body: { ok: true, data: services.accounts.works(id, { sort: q.get('sort') ?? q.get('sortBy') ?? 'latest', limit: q.get('limit'), offset: q.get('offset') }) } }
  })
  router.add('GET', '/topicbar/api/accounts/:id/snapshots', (_req, url) => {
    const id = decodeURIComponent(url.pathname.split('/').filter(Boolean).at(-2) ?? '')
    return { status: 200, body: { ok: true, data: services.accounts.snapshots(id, { limit: url.searchParams.get('limit') }) } }
  })
  router.add('POST', '/topicbar/api/account-sessions/:platform/login', async (_req, url) => {
    const platform = decodeURIComponent(url.pathname.split('/').filter(Boolean).at(-2) ?? '')
    return { status: 200, body: { ok: true, data: await services.accounts.login(platform) } }
  })
  router.add('GET', '/topicbar/api/account-sessions/:platform/status', async (_req, url) => {
    const platform = decodeURIComponent(url.pathname.split('/').filter(Boolean).at(-2) ?? '')
    return { status: 200, body: { ok: true, data: await services.accounts.status(platform) } }
  })
  router.add('POST', '/topicbar/api/account-sessions/:platform/logout', async (_req, url) => {
    const platform = decodeURIComponent(url.pathname.split('/').filter(Boolean).at(-2) ?? '')
    return { status: 200, body: { ok: true, data: await services.accounts.logout(platform) } }
  })
  // M5.4 对标总览
  router.add('GET', '/topicbar/api/benchmark', async (_req, url) => {
    const q = url.searchParams
    const refresh = q.get('refresh') === '1' || q.get('refresh') === 'true'
    return { status: 200, body: { ok: true, data: await services.accounts.benchmark({ group: q.get('group'), refresh }) } }
  })
  router.add('POST', '/topicbar/api/benchmark/:id/refresh', async (req, url) => {
    const id = decodeURIComponent(url.pathname.split('/').filter(Boolean).at(-2) ?? '')
    const body = await readJson(req); const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    return { status: 200, body: { ok: true, data: await services.accounts.refreshBenchmark(id, { limit: input.limit }) } }
  })
  // M6.2 数据备份/全量导出/导入
  router.add('GET', '/topicbar/api/backups', () => ({ status: 200, body: { ok: true, data: services.data.listBackups() } }))
  router.add('POST', '/topicbar/api/backups', () => ({ status: 200, body: { ok: true, data: services.data.createBackup() } }))
  router.add('POST', '/topicbar/api/backups/:name/restore', async (req, url) => {
    const name = decodeURIComponent(url.pathname.split('/').filter(Boolean).at(-2) ?? '')
    const body = await readJson(req); const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    return { status: 200, body: { ok: true, data: services.data.restoreBackup(name, input) } }
  })
  router.add('POST', '/topicbar/api/export', async (req) => {
    const body = await readJson(req); const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    const out = services.data.exportScope(input)
    return { status: 200, raw: out.data, contentType: out.mime, headers: { 'content-disposition': `attachment; filename="${out.filename}"` } }
  })
  router.add('POST', '/topicbar/api/import', async (req) => {
    const buf = await readRaw(req)
    return { status: 200, body: { ok: true, data: services.data.importArchive(buf) } }
  })
  return router
}
