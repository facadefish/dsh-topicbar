// 账号登录会话管理：login 窗口、status 轮询与登录成功自动同步、logout 与 guard 清理。
import { assertInput, TopicBarError } from '../../domain/errors.js'
import {
  DEFAULT_SYNC_LIMIT, PUBLIC_PROFILE_SUFFIX, parseMeta,
  closeGuard, closePage,
} from './dto.js'

export function createSessionManager({
  repos, browser, lookup, guardFactory, guardUrl, enqueue,
  accountPlatforms, resolvePlatform, getAdapter, myAccount,
  ensureBrowserAvailable, requireBrowser, markAccountError,
  syncSelfWithPage, accountDto, nowIso,
}) {
  const loginGuards = new Map()

  async function closeLoginGuard(platform) {
    const guard = loginGuards.get(platform)
    loginGuards.delete(platform)
    await closeGuard(guard)
  }

  async function login(rawPlatform) {
    const platform = resolvePlatform(rawPlatform)
    const adapter = getAdapter(platform)
    assertInput(adapter, `未找到账号适配器：${platform}`)
    await ensureBrowserAvailable()
    return enqueue(platform, async () => {
      await closeLoginGuard(platform)
      try { await browser.stop?.(platform) } catch { /* ignore */ }
      let page = null
      let guard = null
      try {
        page = await browser.newSession({ platform, headless: false, timeoutMs: 45_000 })
        guard = await guardFactory(page, { platform, lookup })
        const loginUrl = adapter.meta.loginUrl
        await guardUrl(loginUrl, { platform, lookup })
        await page.goto(loginUrl, { timeoutMs: 30_000 })
        if (typeof page.currentUrl === 'function') {
          const current = await page.currentUrl()
          if (current) await guardUrl(current, { platform, lookup })
        }
        const blocked = await guard.takeBlocked()
        if (blocked) throw blocked
        loginGuards.set(platform, guard)
        guard = null
        page = null
        const existing = myAccount(platform)
        return {
          platform,
          state: 'pending',
          loggedIn: false,
          running: true,
          windowOpen: true,
          loginUrl,
          account: existing ? accountDto(existing) : null,
          message: '请在已打开的浏览器窗口中完成登录，完成后保存状态等待同步。',
        }
      } catch (error) {
        await closeGuard(guard)
        await closePage(page)
        try { await browser.stop?.(platform) } catch { /* ignore */ }
        if (error instanceof TopicBarError) throw error
        throw new TopicBarError('SOURCE_DOWN', `打开登录窗口失败：${String(error?.message ?? error).slice(0, 200)}`, { platform })
      }
    })
  }

  async function sessionStatus(rawPlatform) {
    const platform = resolvePlatform(rawPlatform)
    const adapter = getAdapter(platform)
    assertInput(adapter, `未找到账号适配器：${platform}`)
    // 与 login/logout/sync 共用平台串行队列，避免轮询和显式同步并发写账号/快照。
    return enqueue(platform, async () => {
      const existing = myAccount(platform)
      const loginUrl = adapter.meta.loginUrl ?? parseMeta(existing?.meta_json).loginUrl ?? null
      const inst = browser?.get?.(platform) ?? null
      if (!inst || inst.headless !== false) {
        const state = existing?.login_state === 'logged_in' ? 'logged_in' : (existing?.login_state === 'expired' ? 'expired' : 'logged_out')
        return {
          platform, state, loggedIn: state === 'logged_in', running: false, windowOpen: false,
          loginUrl, account: existing ? accountDto(existing) : null,
        }
      }
      let page = null
      let guard = null
      try {
        page = await browser.newSession({ platform, headless: false, timeoutMs: 30_000 })
        guard = await guardFactory(page, { platform, lookup })
        const status = await adapter.status({ page })
        const checkBlocked = async () => {
          const blocked = await guard.takeBlocked()
          if (blocked) throw blocked
        }
        await checkBlocked()
        if (status?.state === 'logged_in') {
          const result = await syncSelfWithPage(existing, page, status, { limit: DEFAULT_SYNC_LIMIT, checkBlocked })
          await closeGuard(guard); guard = null
          await closePage(page); page = null
          await closeLoginGuard(platform)
          try { await browser.stop?.(platform) } catch { /* ignore */ }
          return {
            platform, state: 'logged_in', loggedIn: true, running: false, windowOpen: false,
            loginUrl, account: result.account, synced: result.synced, limitations: result.limitations ?? [],
          }
        }
        const state = status?.state === 'unknown' ? 'failed' : (status?.state ?? 'logged_out')
        let current = existing
        if (existing && existing.login_state === 'logged_in' && state !== 'logged_in') {
          const oldMeta = parseMeta(existing.meta_json)
          const meta = {
            ...oldMeta,
            lastError: status?.reason ? { code: 'NOT_LOGGED_IN', message: status.reason, at: nowIso() } : oldMeta.lastError ?? null,
          }
          current = repos.accounts.update(existing.id, { loginState: 'expired', meta })
        }
        const failed = state === 'failed'
        if (failed) {
          // 无法判定登录状态时停止轮询并关闭登录窗口，前端据此显示失败原因，而不是继续等到超时。
          await closeGuard(guard); guard = null
          await closePage(page); page = null
          await closeLoginGuard(platform)
          try { await browser.stop?.(platform) } catch { /* ignore */ }
        }
        return {
          platform,
          state,
          loggedIn: false,
          running: !failed,
          windowOpen: !failed,
          loginUrl,
          account: current ? accountDto(current) : null,
          reason: status?.reason ?? null,
        }
      } catch (error) {
        // 记录错误失败不能跳过清理，否则会遗留浏览器窗口与 profile 占用；原错误始终向上抛出。
        if (existing) {
          try { markAccountError(repos.accounts.getById(existing.id) ?? existing, error) } catch { /* keep original error */ }
        }
        try { await closeGuard(guard) } catch { /* ignore */ }
        guard = null
        try { await closePage(page) } catch { /* ignore */ }
        page = null
        try { await closeLoginGuard(platform) } catch { /* ignore */ }
        try { await browser.stop?.(platform) } catch { /* ignore */ }
        throw error
      } finally {
        await closeGuard(guard)
        await closePage(page)
      }
    })
  }

  async function status(platform = null) {
    if (platform !== null && platform !== undefined && platform !== '') return sessionStatus(platform)
    const items = []
    for (const p of accountPlatforms) items.push(await sessionStatus(p))
    return { items }
  }

  async function logout(rawPlatform) {
    const platform = resolvePlatform(rawPlatform)
    requireBrowser()
    return enqueue(platform, async () => {
      await closeLoginGuard(platform)
      try { await browser.stop?.(platform) } catch { /* ignore */ }
      const publicProfile = `${platform}${PUBLIC_PROFILE_SUFFIX}`
      try { await browser.stop?.(publicProfile) } catch { /* ignore */ }
      try { await browser.removeProfileDir?.(platform) } catch (error) {
        if (error?.code !== 'BROWSER_UNAVAILABLE') throw error
      }
      try { await browser.removeProfileDir?.(publicProfile) } catch (error) {
        if (error?.code !== 'BROWSER_UNAVAILABLE') throw error
      }
      const rows = repos.accounts.list({ role: 'my', platform })
      for (const row of rows) {
        const meta = { ...parseMeta(row.meta_json), cooldownUntil: null, cooldownLevel: 0, lastError: null, loggedOutAt: nowIso() }
        repos.accounts.update(row.id, { loginState: 'logged_out', meta })
      }
      return {
        platform,
        loggedOut: true,
        profileRemoved: true,
        accounts: rows.map((row) => accountDto(repos.accounts.getById(row.id))),
      }
    })
  }

  async function clearCooldown(rawPlatform = null) {
    const platform = rawPlatform === null || rawPlatform === undefined || rawPlatform === ''
      ? null : resolvePlatform(rawPlatform)
    const rows = repos.accounts.list()
    const targets = platform ? rows.filter((row) => row.platform === platform) : rows
    let cleared = 0
    for (const row of targets) {
      const meta = parseMeta(row.meta_json)
      if (meta.cooldownUntil || meta.cooldownLevel) {
        repos.accounts.update(row.id, { meta: { ...meta, cooldownUntil: null, cooldownLevel: 0 } })
        cleared++
      }
    }
    return { platform, cleared }
  }

  return { login, status, logout, closeLoginGuard, clearCooldown }
}
