// M5.3 登录态搜索/读取共用工具：在每平台独立 profile 中复用账号登录态。
// 不读取 Cookie/Storage，只通过账号适配器的 status() 与页面 DOM/API 判断。
import { TopicBarError } from '../../../domain/errors.js'
import { num, toIso } from '../common.js'
import { assertPublicUrl } from '../../../infra/http/client.js'

const platformQueues = new Map()

// 登录态导航只允许平台自身域名（子域名自动匹配）与显式追加的公开跳转域名。
const PLATFORM_HOSTS = Object.freeze({
  zhihu: ['zhihu.com'],
  weibo: ['weibo.com', 'weibo.cn'],
  xiaohongshu: ['xiaohongshu.com'],
  douyin: ['douyin.com', 'iesdouyin.com'],
  kuaishou: ['kuaishou.com'],
  x: ['x.com', 'twitter.com'],
  wechat: ['mp.weixin.qq.com', 'news.google.com'],
  bilibili: ['bilibili.com'],
})

function hostAllowed(host, allowed) {
  const h = String(host || '').toLowerCase()
  return allowed.some((base) => h === base || h.endsWith(`.${base}`))
}

export function platformHostAllowlist(platform) {
  return [...(PLATFORM_HOSTS[platform] ?? [])]
}

/** 导航前检查：必须是公网 http(s) URL 且属于平台域名白名单，防止任意 URL / SSRF / 跳板。 */
export async function guardNavigationUrl(raw, { platform, allowedHosts = [], lookup } = {}) {
  let url
  try {
    url = await assertPublicUrl(raw, lookup ? { lookup } : undefined)
  } catch (e) {
    const code = e?.code === 'SOURCE_DOWN' ? 'SOURCE_DOWN' : 'INVALID_INPUT'
    throw new TopicBarError(code, `导航地址被安全策略阻断：${e?.message ?? String(e)}`, {
      platform: platform ?? null, reason: e?.code ?? 'INVALID_URL',
    })
  }
  const allowed = [...(PLATFORM_HOSTS[platform] ?? []), ...allowedHosts]
    .map((h) => String(h).toLowerCase().trim()).filter(Boolean)
  const port = url.port || ''
  if (port && port !== '80' && port !== '443') {
    throw new TopicBarError('INVALID_INPUT', `导航地址端口不允许：${port}`, { platform: platform ?? null })
  }
  if (allowed.length > 0 && !hostAllowed(url.hostname, allowed)) {
    throw new TopicBarError('INVALID_INPUT', `导航地址域名不在白名单：${url.hostname}`, {
      platform: platform ?? null, host: url.hostname,
    })
  }
  return url
}

/** 导航后检查实际落地 URL：必须是平台白名单内的公网地址，并识别登录跳转。 */
export async function validatePageUrl(page, { platform, loginUrl = null, allowedHosts = [], lookup } = {}) {
  let current = ''
  if (page && typeof page.currentUrl === 'function') {
    try { current = await page.currentUrl() } catch { current = '' }
  }
  if (!current) return ''
  await guardNavigationUrl(current, { platform, allowedHosts, lookup })
  if (/login|signin|passport/i.test(current)) {
    throw new TopicBarError('NOT_LOGGED_IN', `${platform} 需要登录`, {
      platform, loginUrl: loginUrl ?? null, state: 'logged_out', reason: 'redirected to login page',
    })
  }
  return current
}

export function loginSourceMeta(platform, suffix, kind, name, loginUrl, capabilities = [kind]) {
  return {
    id: `${platform}.${suffix}`, platform, kind, name, category: '登录态',
    auth: 'login', rateProfile: kind, loginUrl,
    capabilities: Array.isArray(capabilities) ? capabilities : [kind],
  }
}

export function parseTime(value) {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'number') return toIso(value)
  const s = String(value).trim()
  if (/^\d{10,13}$/.test(s)) return toIso(Number(s))
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

export function parseCount(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  const s = String(value ?? '').trim().replace(/,/g, '')
  if (!s) return null
  const m = s.match(/^(-?\d+(?:\.\d+)?)\s*([kKmMbB万wW亿])?/)
  if (!m) return num(value)
  let n = Number(m[1])
  if (!Number.isFinite(n)) return null
  const suffix = (m[2] ?? '').toLowerCase()
  if (suffix === 'k') n *= 1_000
  else if (suffix === 'm') n *= 1_000_000
  else if (suffix === 'b') n *= 1_000_000_000
  else if (suffix === '亿') n *= 100_000_000
  else if (suffix === '万' || suffix === 'w') n *= 10_000
  else if (s.includes('亿')) n *= 100_000_000
  else if (s.includes('万')) n *= 10_000
  return Math.round(n * 100) / 100
}

export function cleanText(value, max = 500) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
}

export function stripHtml(html) {
  return String(html ?? '')
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|h[1-6]|blockquote|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&amp;/gi, '&')
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim()
}

export function assertRows(rows, message) {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw Object.assign(new Error(message), { code: 'PARSE_ERROR' })
  }
  return rows
}

export function enqueue(platform, fn) {
  const prev = platformQueues.get(platform) ?? Promise.resolve()
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const next = prev.then(() => gate)
  platformQueues.set(platform, next)
  return prev.catch(() => {}).then(fn).finally(() => {
    release()
    if (platformQueues.get(platform) === next) platformQueues.delete(platform)
  })
}

/**
 * 打开平台会话并确认登录态；每个平台串行复用 profile，避免并发争抢同一浏览器。
 * 只信任明确的 logged_in 信号；unknown（页面受限/信号不足）按未登录处理，避免登录墙页误报成功。
 */
export async function withLoginPage(ctx, platform, fn, { requiresLogin = true } = {}) {
  const browser = ctx?.browser
  const accountRegistry = ctx?.accountRegistry
  if (!browser || typeof browser.newSession !== 'function') {
    throw new TopicBarError('BROWSER_UNAVAILABLE', '浏览器运行时不可用，无法执行登录态操作')
  }
  const account = requiresLogin ? accountRegistry?.get?.(platform) : null
  if (requiresLogin && !account) throw new TopicBarError('NOT_LOGGED_IN', `${platform} 未配置登录适配器`, { platform })

  return enqueue(platform, async () => {
    let page = null
    let requestGuard = null
    try {
      try {
        page = await browser.newSession({ platform, headless: ctx.headless !== false, timeoutMs: ctx.browserTimeoutMs ?? 45_000 })
      } catch (e) {
        if (e instanceof TopicBarError) throw e
        throw new TopicBarError('BROWSER_UNAVAILABLE', `无法打开 ${platform} 浏览器会话：${e?.message ?? e}`)
      }
      requestGuard = await installRequestGuard(page, { platform, lookup: ctx.lookup })
      let status = null
      if (requiresLogin) {
        try { status = await account.status({ page }) } catch (e) {
          if (e instanceof TopicBarError) throw e
          throw new TopicBarError('SOURCE_DOWN', `${platform} 登录状态检测失败：${e?.message ?? e}`)
        }
      }
      const loginUrl = account?.meta?.loginUrl ?? null
      const displayName = account?.meta?.name ?? platform
      // 登录态能力只信任明确的 logged_in 信号；logged_out 与 unknown（页面受限/信号不足）
      // 一律按未登录处理，避免在登录墙页面上误报解析错误或产出空壳成功结果。
      if (requiresLogin && status?.state !== 'logged_in') {
        throw new TopicBarError('NOT_LOGGED_IN', `${displayName} 需要登录`, {
          platform, loginUrl, state: status?.state ?? 'unknown', reason: status?.reason ?? '登录状态未确认',
        })
      }
      const result = await fn(page, status)
      const blocked = await requestGuard.takeBlocked()
      if (blocked) throw blocked
      return result
    } catch (error) {
      const blocked = await requestGuard?.takeBlocked?.()
      if (blocked) throw blocked
      throw error
    } finally {
      try { await requestGuard?.close?.() } catch { /* ignore */ }
      try { await page?.close?.() } catch { /* ignore */ }
    }
  })
}

/** 导航前做公网+白名单校验；导航后校验落地 URL 并识别登录跳转。 */
export async function gotoChecked(page, url, { platform, loginUrl, timeoutMs = 30_000, allowedHosts = [], lookup } = {}) {
  await guardNavigationUrl(url, { platform, allowedHosts, lookup })
  try {
    await page.goto(url, { timeoutMs })
  } catch (e) {
    if (e instanceof TopicBarError) throw e
    if (e?.code === 'NAVIGATION_FAILED' || e?.code === 'NAVIGATION_TIMEOUT') {
      throw new TopicBarError('NOT_LOGGED_IN', `${platform} 需要登录`, {
        platform, loginUrl: loginUrl ?? null, state: 'logged_out',
        reason: `navigation failed: ${String(e?.message ?? e).slice(0, 160)}`,
      })
    }
    throw e
  }
  const current = await validatePageUrl(page, { platform, loginUrl, allowedHosts, lookup })
  if (current && /login|signin|passport/i.test(current)) {
    throw new TopicBarError('NOT_LOGGED_IN', `${platform} 需要登录`, {
      platform, loginUrl: loginUrl ?? null, state: 'logged_out', reason: 'redirected to login page',
    })
  }
  return current
}

/** 公开页跳转：同样做公网+白名单校验，但不把登录页视为失败（公开入口可自行决定跳过）。 */
export async function gotoPublic(page, url, { platform, allowedHosts = [], timeoutMs = 30_000, lookup } = {}) {
  await guardNavigationUrl(url, { platform, allowedHosts, lookup })
  await page.goto(url, { timeoutMs })
  return validatePageUrl(page, { platform, allowedHosts, lookup })
}

/**
 * CDP Fetch 请求前守卫：在请求真正发出前校验 URL，而不是等 Page.navigate 落地后再看 location。
 * 文档请求同时校验平台白名单；子资源只要求公网，避免页面内脚本/图片把浏览器引向内网。
 * 真实会话缺少 CDP 能力或 Fetch.enable 失败时必须失败关闭，不能静默放行导航。
 */
export async function installRequestGuard(page, { platform, allowedHosts = [], lookup } = {}) {
  // 运行时传入的是 createPageSession 门面：真正的 CDP PageSession 在 page.page，
  // 门面本身没有 browser/sessionId/send。必须解包，否则守卫会静默降级为 no-op。
  const target = page?.page ?? page
  const connection = target?.browser?.connection
  if (!connection || typeof connection.on !== 'function' || typeof target.send !== 'function' || !target.sessionId) {
    throw new TopicBarError('BROWSER_UNAVAILABLE', '浏览器请求守卫不可用：缺少 CDP 会话能力', {
      platform: platform ?? null,
    })
  }
  let lastBlocked = null
  let enabled = false
  const pending = new Set()
  const handlePaused = async (event) => {
    if (event?.sessionId && target.sessionId && event.sessionId !== target.sessionId) return
    const params = event?.params ?? {}
    const requestId = params.requestId
    if (!requestId) return
    let blockedByGuard = false
    try {
      const rawUrl = String(params.request?.url ?? '')
      if (/^(about:|data:|blob:)/i.test(rawUrl)) {
        // inline/local resources are not network requests
      } else if (/^https?:/i.test(rawUrl)) {
        const isDocument = params.resourceType === 'Document'
        await guardNavigationUrl(rawUrl, {
          platform: isDocument ? platform : null,
          allowedHosts: isDocument ? allowedHosts : [],
          lookup,
        })
      } else {
        throw new TopicBarError('INVALID_INPUT', `请求协议不允许：${rawUrl.slice(0, 80)}`, { platform: platform ?? null })
      }
    } catch (error) {
      lastBlocked = error
      blockedByGuard = true
    }
    try {
      if (blockedByGuard) {
        await target.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' })
      } else {
        await target.send('Fetch.continueRequest', { requestId })
      }
    } catch { /* page/target may be gone */ }
  }
  const onPaused = (event) => {
    const task = handlePaused(event)
      .catch(() => {})
      .finally(() => pending.delete(task))
    pending.add(task)
  }
  const flush = async () => {
    while (pending.size > 0) await Promise.allSettled([...pending])
  }
  const off = connection.on('Fetch.requestPaused', onPaused)
  try {
    await target.send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] })
    enabled = true
  } catch (error) {
    off()
    throw new TopicBarError('BROWSER_UNAVAILABLE', `浏览器请求守卫启用失败：${error?.message ?? error}`, {
      platform: platform ?? null,
    })
  }
  return {
    async takeBlocked() {
      await flush()
      const error = lastBlocked
      lastBlocked = null
      return error
    },
    async flush() {
      await flush()
    },
    async close() {
      off()
      await flush()
      if (!enabled) return
      enabled = false
      try {
        await target.send('Fetch.disable')
      } catch (error) {
        throw new TopicBarError('BROWSER_UNAVAILABLE', `浏览器请求守卫关闭失败：${error?.message ?? error}`, {
          platform: platform ?? null,
        })
      }
    },
  }
}

/**
 * 统一登录墙检测：只依赖页面 URL / 可见密码框 / 明确的登录提示文本。
 * 调用方在提取结果后执行；任何 DOM 信号都不读取 Cookie/Storage。
 */
export async function detectLoginWall(page) {
  if (!page || typeof page.evaluate !== 'function') return { wall: false, reason: null }
  let res = null
  try {
    res = await page.evaluate(`(() => {
      const url = String(location.href || '');
      const title = String(document.title || '');
      const text = String(document.body?.innerText || '').slice(0, 4000);
      const password = Array.from(document.querySelectorAll('input[type="password"]'))
        .some((el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length));
      const urlWall = /(?:^|[/.])login(?:[/?#.]|$)|signin|passport/i.test(url);
      const textWall = /(请先?登录|登录后查看|登录后查看更多|登录后可见|登录已过期|重新登录|扫码登录|Log in to X|Sign in to X|Log in to Twitter|Sign in to Twitter)/i.test(title + '\\n' + text);
      const wall = urlWall || password || textWall;
      return {
        wall,
        reason: urlWall ? 'url looks like login page' : password ? 'visible password input' : textWall ? 'login prompt text' : null,
      };
    })()`)
  } catch { return { wall: false, reason: null } }
  if (!res || typeof res !== 'object') return { wall: false, reason: null }
  return { wall: res.wall === true, reason: res.reason ?? null }
}

const LOGIN_WALL_TEXT = /(请先?登录|登录后查看|登录后查看更多|登录后可见|登录已过期|重新登录|扫码登录|Log in to X|Sign in to X|Log in to Twitter|Sign in to Twitter)/i

/** 提取结果本身的登录墙文案兜底：防止站点把登录提示塞进 title/正文后被当作成功内容。 */
export function looksLikeLoginWall(data) {
  if (!data || typeof data !== 'object') return false
  const fields = [data.title, data.text, data.desc, data.caption, data.contentHtml, data.body, data.summary]
  return fields.some((v) => typeof v === 'string' && LOGIN_WALL_TEXT.test(v))
}

export function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)) }
