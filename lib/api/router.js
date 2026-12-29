// HTTP 路由骨架：统一 /topicbar/api，owner 校验，envelope {ok,data,error}，静态路由优先，统一 :param 提取。
import { statusForCode, toErrorEnvelope } from '../domain/errors.js'

function sendJson(res, status, body, extraHeaders = null) {
  if (res && typeof res.writeHead === 'function') {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...(extraHeaders || {}) })
  }
  if (res && typeof res.end === 'function') res.end(JSON.stringify(body))
}

function matchPathSegments(pattern, parts) {
  const rp = pattern.split('/').filter(Boolean)
  if (rp.length !== parts.length) return null
  const params = {}
  let dynamic = false
  for (let i = 0; i < rp.length; i++) {
    if (rp[i].startsWith(':')) {
      dynamic = true
      params[rp[i].slice(1)] = parts[i]
    } else if (rp[i] !== parts[i]) {
      return null
    }
  }
  return { dynamic, params }
}

function decodeParams(rawParams) {
  const params = {}
  for (const [k, v] of Object.entries(rawParams)) {
    try {
      params[k] = decodeURIComponent(v)
    } catch {
      const e = new Error(`invalid URL encoding for param ${k}`)
      e.code = 'INVALID_INPUT'
      throw e
    }
  }
  return params
}

export function matchRouteWithParams(routes, method, pathname) {
  const path = pathname.replace(/\/+$/, '') || '/'
  const parts = path.split('/').filter(Boolean)
  // 若存在同路径静态路由（任意方法），不得退回到动态 :id 路由；未匹配方法交由 405 + Allow 处理。
  const hasStaticOtherMethod = routes.some((r) => {
    const m = matchPathSegments(r.pattern, parts)
    return m && !m.dynamic && r.method !== method
  })
  let best = null
  let bestParams = null
  for (const route of routes) {
    if (route.method !== method) continue
    const m = matchPathSegments(route.pattern, parts)
    if (!m) continue
    if (!m.dynamic) { best = route; bestParams = m.params; break }
    if (!best && !hasStaticOtherMethod) { best = route; bestParams = m.params }
  }
  if (!best) return null
  return { route: best, params: decodeParams(bestParams) }
}

export function matchRoute(routes, method, pathname) {
  const hit = matchRouteWithParams(routes, method, pathname)
  return hit ? hit.route : null
}

function allowedMethodsFor(routes, pathname) {
  const path = pathname.replace(/\/+$/, '') || '/'
  const parts = path.split('/').filter(Boolean)
  const staticMethods = new Set()
  const dynamicMethods = new Set()
  for (const route of routes) {
    const m = matchPathSegments(route.pattern, parts)
    if (!m) continue
    if (!m.dynamic) staticMethods.add(route.method)
    else dynamicMethods.add(route.method)
  }
  return [...(staticMethods.size ? staticMethods : dynamicMethods)]
}

export function createRouter() {
  const routes = []
  return {
    routes,
    add(method, pattern, handler) { routes.push({ method: method.toUpperCase(), pattern, handler }) },
    match(method, pathname) { return matchRoute(routes, method.toUpperCase(), pathname) },
    matchWithParams(method, pathname) { return matchRouteWithParams(routes, method.toUpperCase(), pathname) },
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
  try { url = new URL(req?.url ?? '/', 'http://localhost') } catch { url = new URL('/', 'http://localhost') }
  const method = String(req?.method ?? 'GET').toUpperCase()
  let hit
  try {
    hit = matchRouteWithParams(routes, method, url.pathname)
  } catch (error) {
    const env = toErrorEnvelope(error)
    sendJson(res, statusForCode(env.error.code), env)
    return
  }
  if (!hit) {
    const allowed = allowedMethodsFor(routes, url.pathname)
    if (allowed.length) {
      sendJson(res, 405, { ok: false, error: { code: 'METHOD_NOT_ALLOWED', message: `method ${method} not allowed` } }, { allow: allowed.join(', ') })
      return
    }
    sendJson(res, 404, { ok: false, error: { code: 'NOT_FOUND', message: `route not found: ${url.pathname}` } })
    return
  }
  try {
    const out = await hit.route.handler(req, url, peer, hit.params)
    if (out && out.raw !== undefined) {
      if (res && typeof res.writeHead === 'function') res.writeHead(out.status ?? 200, { 'content-type': out.contentType ?? 'application/octet-stream', ...(out.headers ?? {}) })
      if (res && typeof res.end === 'function') res.end(out.raw)
      return
    }
    if (out && typeof out.status === 'number') sendJson(res, out.status, out.body)
  } catch (error) {
    const env = toErrorEnvelope(error)
    sendJson(res, statusForCode(env.error.code), env)
  }
}

export function createApiRouter({ services }) {
  const router = createRouter()
  router.add('GET', '/topicbar/api/health', () => ({ status: 200, body: { ok: true, data: services.settings.health() } }))
  router.add('GET', '/topicbar/api/settings', () => ({ status: 200, body: { ok: true, data: services.settings.get() } }))
  router.add('PUT', '/topicbar/api/settings', async (req) => {
    const body = await readJson(req)
    return { status: 200, body: { ok: true, data: services.settings.set(body) } }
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
  router.add('POST', '/topicbar/api/cooldowns/:platform/clear', async (req, _url, _peer, params) => {
    const platform = params.platform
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
  router.add('PATCH', '/topicbar/api/sources/:id', async (req, _url, _peer, params) => {
    const id = params.id
    const body = await readJson(req)
    const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    let enabled = input.enabled
    if (enabled === undefined && input.disabled !== undefined) enabled = !input.disabled
    if (typeof enabled !== 'boolean') {
      const e = new Error('enabled must be a boolean'); e.code = 'INVALID_INPUT'; throw e
    }
    if (!services.settings.hasSource(id)) { const e = new Error(`unknown source: ${id}`); e.code = 'NOT_FOUND'; throw e }
    const settings = services.settings.setSourceEnabled(id, enabled)
    const updated = services.diagnostics?.source?.(id)
      ?? services.hot.listSources().find((s) => s.id === id)
      ?? null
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
  router.add('GET', '/topicbar/api/items/:id', (_req, _url, _peer, params) => ({
    status: 200,
    body: { ok: true, data: services.read.getItem(params.id) },
  }))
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
    if (input.url) {
      const readData = await services.read.read({
        url: input.url,
        save: true,
        ...(input.note !== undefined ? { note: input.note } : {}),
        ...(input.tags !== undefined ? { tags: input.tags } : {}),
      })
      return { status: 200, body: { ok: true, data: readData } }
    }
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
  router.add('GET', '/topicbar/api/library/:id', (_req, _url, _peer, params) => ({
    status: 200, body: { ok: true, data: services.library.get(params.id) },
  }))
  router.add('PATCH', '/topicbar/api/library/:id', async (req, _url, _peer, params) => {
    const body = await readJson(req); const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    return { status: 200, body: { ok: true, data: services.library.update(params.id, input) } }
  })
  router.add('DELETE', '/topicbar/api/library/:id', (_req, url, _peer, params) => {
    const cascade = url.searchParams.get('cascade') === 'true' || url.searchParams.get('cascade') === '1'
    return { status: 200, body: { ok: true, data: services.library.remove(params.id, { cascade }) } }
  })
  router.add('POST', '/topicbar/api/library/:id/asset', async (req, _url, _peer, params) => {
    const body = await readJson(req); const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    let data = input.data ?? input.dataBase64
    if (typeof data === 'string') data = Buffer.from(data.replace(/^data:[^;]+;base64,/, ''), 'base64')
    return { status: 200, body: { ok: true, data: services.library.attachFile(params.id, { ...input, data }) } }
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
  router.add('GET', '/topicbar/api/topics/:id', (_req, _url, _peer, params) => ({
    status: 200, body: { ok: true, data: services.topics.get(params.id) },
  }))
  router.add('PATCH', '/topicbar/api/topics/:id', async (req, _url, _peer, params) => {
    const body = await readJson(req); const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    return { status: 200, body: { ok: true, data: services.topics.update(params.id, input) } }
  })
  router.add('POST', '/topicbar/api/topics/:id/evidence', async (req, _url, _peer, params) => {
    const body = await readJson(req); const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    return { status: 200, body: { ok: true, data: services.topics.addEvidence(params.id, input) } }
  })
  router.add('PATCH', '/topicbar/api/topics/:id/evidence/:evidenceId', async (req, _url, _peer, params) => {
    const body = await readJson(req); const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    return { status: 200, body: { ok: true, data: services.topics.updateEvidence(params.id, params.evidenceId, input) } }
  })
  router.add('DELETE', '/topicbar/api/topics/:id/evidence/:evidenceId', (_req, _url, _peer, params) => ({
    status: 200, body: { ok: true, data: services.topics.removeEvidence(params.id, params.evidenceId) },
  }))
  // M5.4 账号与登录会话
  router.add('GET', '/topicbar/api/accounts', async (_req, url) => {
    const q = url.searchParams
    return { status: 200, body: { ok: true, data: await services.accounts.list({ role: q.get('role'), platform: q.get('platform'), group: q.get('group') }) } }
  })
  router.add('POST', '/topicbar/api/accounts', async (req) => {
    const body = await readJson(req); const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    return { status: 200, body: { ok: true, data: await services.accounts.add(input) } }
  })
  router.add('GET', '/topicbar/api/accounts/:id', (_req, _url, _peer, params) => ({
    status: 200, body: { ok: true, data: services.accounts.get(params.id) },
  }))
  router.add('PATCH', '/topicbar/api/accounts/:id', async (req, _url, _peer, params) => {
    const body = await readJson(req); const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    return { status: 200, body: { ok: true, data: await services.accounts.update(params.id, input) } }
  })
  router.add('DELETE', '/topicbar/api/accounts/:id', async (_req, _url, _peer, params) => ({
    status: 200, body: { ok: true, data: await services.accounts.remove(params.id) },
  }))
  router.add('POST', '/topicbar/api/accounts/:id/sync', async (req, _url, _peer, params) => {
    const body = await readJson(req); const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    return { status: 200, body: { ok: true, data: await services.accounts.sync({ id: params.id, accountId: input.accountId, limit: input.limit }) } }
  })
  router.add('GET', '/topicbar/api/accounts/:id/works', (_req, url, _peer, params) => {
    const q = url.searchParams
    return { status: 200, body: { ok: true, data: services.accounts.works(params.id, { sort: q.get('sort') ?? q.get('sortBy') ?? 'latest', limit: q.get('limit'), offset: q.get('offset') }) } }
  })
  router.add('GET', '/topicbar/api/accounts/:id/snapshots', (_req, url, _peer, params) => ({
    status: 200, body: { ok: true, data: services.accounts.snapshots(params.id, { limit: url.searchParams.get('limit') }) },
  }))
  router.add('POST', '/topicbar/api/account-sessions/:platform/login', async (_req, _url, _peer, params) => ({
    status: 200, body: { ok: true, data: await services.accounts.login(params.platform) },
  }))
  router.add('GET', '/topicbar/api/account-sessions/:platform/status', async (_req, _url, _peer, params) => ({
    status: 200, body: { ok: true, data: await services.accounts.status(params.platform) },
  }))
  router.add('POST', '/topicbar/api/account-sessions/:platform/logout', async (_req, _url, _peer, params) => ({
    status: 200, body: { ok: true, data: await services.accounts.logout(params.platform) },
  }))
  // M5.4 对标总览
  router.add('GET', '/topicbar/api/benchmark', async (_req, url) => {
    const q = url.searchParams
    const refresh = q.get('refresh') === '1' || q.get('refresh') === 'true'
    return { status: 200, body: { ok: true, data: await services.accounts.benchmark({ group: q.get('group'), refresh }) } }
  })
  router.add('POST', '/topicbar/api/benchmark/:id/refresh', async (req, _url, _peer, params) => {
    const body = await readJson(req); const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    return { status: 200, body: { ok: true, data: await services.accounts.refreshBenchmark(params.id, { limit: input.limit }) } }
  })
  // M6.2 数据备份/全量导出/导入
  router.add('GET', '/topicbar/api/backups', () => ({ status: 200, body: { ok: true, data: services.data.listBackups() } }))
  router.add('POST', '/topicbar/api/backups', () => ({ status: 200, body: { ok: true, data: services.data.createBackup() } }))
  router.add('POST', '/topicbar/api/backups/:name/restore', async (req, _url, _peer, params) => {
    const body = await readJson(req); const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    return { status: 200, body: { ok: true, data: services.data.restoreBackup(params.name, input) } }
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
  // v2 关键词订阅推送（本地收件箱）与情报信号/创作者偏好
  router.add('GET', '/topicbar/api/subscriptions', (_req, url) => ({
    status: 200,
    body: { ok: true, data: services.subscriptions.list({ enabledOnly: url.searchParams.get('enabledOnly') === '1' || url.searchParams.get('enabledOnly') === 'true' }) },
  }))
  router.add('POST', '/topicbar/api/subscriptions', async (req) => {
    const body = await readJson(req); const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    return { status: 200, body: { ok: true, data: services.subscriptions.create(input) } }
  })
  router.add('GET', '/topicbar/api/subscriptions/inbox', (_req, url) => {
    const q = url.searchParams
    return {
      status: 200,
      body: {
        ok: true,
        data: services.subscriptions.inbox({
          subscriptionId: q.get('subscriptionId'),
          state: q.get('state'),
          limit: q.get('limit'),
          offset: q.get('offset'),
        }),
      },
    }
  })
  router.add('GET', '/topicbar/api/subscriptions/unread', (_req, url) => ({
    status: 200,
    body: { ok: true, data: services.subscriptions.unreadCount({ subscriptionId: url.searchParams.get('subscriptionId') }) },
  }))
  router.add('POST', '/topicbar/api/subscriptions/hits', async (req) => {
    const body = await readJson(req); const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    return { status: 200, body: { ok: true, data: services.subscriptions.markHit(input) } }
  })
  router.add('POST', '/topicbar/api/subscriptions/:id/backfill', async (req, _url, _peer, params) => {
    const body = await readJson(req); const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    return { status: 200, body: { ok: true, data: services.subscriptions.backfill(params.id, input) } }
  })
  router.add('PATCH', '/topicbar/api/subscriptions/:id', async (req, _url, _peer, params) => {
    const body = await readJson(req); const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    return { status: 200, body: { ok: true, data: services.subscriptions.update(params.id, input) } }
  })
  router.add('DELETE', '/topicbar/api/subscriptions/:id', (_req, _url, _peer, params) => ({
    status: 200, body: { ok: true, data: services.subscriptions.remove(params.id) },
  }))
  router.add('GET', '/topicbar/api/signals/clusters', (_req, url) => {
    const q = url.searchParams
    return {
      status: 200,
      body: {
        ok: true,
        data: services.signals.clusters({
          windowHours: q.get('windowHours'),
          minPlatforms: q.get('minPlatforms'),
          platform: q.get('platform'),
          category: q.get('category'),
          limit: q.get('limit'),
          includeHidden: q.get('includeHidden') === '1' || q.get('includeHidden') === 'true',
        }),
      },
    }
  })
  router.add('GET', '/topicbar/api/signals/rising', (_req, url) => {
    const q = url.searchParams
    return {
      status: 200,
      body: {
        ok: true,
        data: services.signals.rising({
          windowHours: q.get('windowHours'),
          limit: q.get('limit'),
          includeHidden: q.get('includeHidden') === '1' || q.get('includeHidden') === 'true',
        }),
      },
    }
  })
  router.add('GET', '/topicbar/api/signals/quality', () => ({
    status: 200, body: { ok: true, data: services.signals.qualityReport() },
  }))
  router.add('GET', '/topicbar/api/signals/suggestions', (_req, url) => {
    const q = url.searchParams
    return {
      status: 200,
      body: { ok: true, data: services.signals.suggestions({ windowHours: q.get('windowHours'), limit: q.get('limit') }) },
    }
  })
  router.add('GET', '/topicbar/api/signals/profile', () => ({
    status: 200, body: { ok: true, data: services.signals.profile() },
  }))
  router.add('GET', '/topicbar/api/signals/feedback', (_req, url) => {
    const q = url.searchParams
    return {
      status: 200,
      body: { ok: true, data: services.signals.listSignals({ action: q.get('action'), limit: q.get('limit'), offset: q.get('offset') }) },
    }
  })
  router.add('POST', '/topicbar/api/signals/feedback', async (req) => {
    const body = await readJson(req); const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    return { status: 200, body: { ok: true, data: services.signals.recordSignal(input) } }
  })
  router.add('DELETE', '/topicbar/api/signals/feedback', () => ({
    status: 200, body: { ok: true, data: services.signals.clearSignals() },
  }))
  router.add('DELETE', '/topicbar/api/signals/feedback/:id', (_req, _url, _peer, params) => ({
    status: 200, body: { ok: true, data: services.signals.deleteSignal(params.id) },
  }))
  router.add('GET', '/topicbar/api/signals/rules', (_req, url) => {
    const q = url.searchParams
    return {
      status: 200,
      body: { ok: true, data: services.signals.listRules({ scope: q.get('scope'), stance: q.get('stance') }) },
    }
  })
  router.add('POST', '/topicbar/api/signals/rules', async (req) => {
    const body = await readJson(req); const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {}
    return { status: 200, body: { ok: true, data: services.signals.upsertRule(input) } }
  })
  router.add('DELETE', '/topicbar/api/signals/rules/:id', (_req, _url, _peer, params) => ({
    status: 200, body: { ok: true, data: services.signals.deleteRule(params.id) },
  }))
  return router
}
