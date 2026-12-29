// 我的账号同步：在已确认登录态的页面会话内同步资料、作品与收藏。
import { assertInput, TopicBarError } from '../../domain/errors.js'
import { accountId } from '../../domain/ids.js'
import { normalizeRawItem } from '../../domain/normalize.js'
import {
  DEFAULT_SYNC_LIMIT, clampInt, errorInfo, isRateLimited, parseMeta, pick,
  closeGuard, closePage,
} from './dto.js'

export function persistWorks(repos, accountKey, works, platform, now, relation = 'work') {
  const out = { count: 0, errors: [] }
  for (const work of works) {
    let row
    try {
      row = normalizeRawItem(work, platform, now)
    } catch (error) {
      out.errors.push({ title: work?.title ?? null, message: String(error?.message ?? error).slice(0, 200) })
      continue
    }
    // 归一化失败属于单条数据问题，记录后跳过；数据库写入失败必须向上抛出并回滚事务。
    repos.items.upsert(row)
    repos.accounts.linkWork({ accountId: accountKey, itemId: row.id, relation, now })
    if (work.stats && typeof work.stats === 'object') {
      repos.metrics.add(row.id, { capturedAt: now, ...work.stats })
    }
    out.count += 1
  }
  return out
}

export function createSelfSync({
  repos, browser, lookup, guardFactory, enqueue,
  resolvePlatform, getAdapter, assertNotCooling, markAccountError,
  ensureBrowserAvailable, accountDto, nowIso,
}) {
  function assertStatusLoggedIn(status, platform, adapter) {
    if (status?.state === 'logged_in') return
    throw new TopicBarError('NOT_LOGGED_IN', `${adapter?.meta?.name ?? platform}需要登录`, {
      platform,
      loginUrl: adapter?.meta?.loginUrl ?? null,
      state: status?.state ?? 'unknown',
      reason: status?.reason ?? null,
    })
  }

  async function syncSelfWithPage(existing, page, status, { limit = DEFAULT_SYNC_LIMIT, checkBlocked = null } = {}) {
    const platform = resolvePlatform(existing?.platform ?? status?.platform ?? page?.platform)
    const adapter = getAdapter(platform)
    assertStatusLoggedIn(status, platform, adapter)
    const now = nowIso()
    const existingMeta = existing ? parseMeta(existing.meta_json) : {}
    const profileCap = adapter?.meta?.capabilities?.profile !== false
    const worksCap = adapter?.meta?.capabilities?.works !== false
    const favoritesCap = adapter?.meta?.capabilities?.favorites === true && typeof adapter.favorites === 'function'
    const partialErrors = []
    const recordPartial = (scope, error) => {
      if (isRateLimited(error) || error?.code === 'NOT_LOGGED_IN') throw error
      partialErrors.push({ scope, ...errorInfo(error, now), at: now })
    }

    let profile = null
    let profileSynced = false
    let profileSupported = profileCap
    if (profileCap) {
      try {
        profile = await adapter.profile({ page, precomputedStatus: status })
        profileSynced = true
      } catch (error) {
        if (error?.code === 'NOT_IMPLEMENTED') profileSupported = false
        else recordPartial('profile', error)
      }
    }
    await checkBlocked?.()

    let works = []
    let worksError = null
    let worksSupported = worksCap
    if (worksCap) {
      try {
        const result = await adapter.works({ page, precomputedStatus: status, limit })
        works = Array.isArray(result) ? result : (Array.isArray(result?.items) ? result.items : [])
      } catch (error) {
        if (isRateLimited(error) || error?.code === 'NOT_LOGGED_IN') throw error
        if (error?.code === 'NOT_IMPLEMENTED') worksSupported = false
        else { worksError = error; recordPartial('works', error) }
      }
    }
    await checkBlocked?.()

    let favorites = []
    let favoritesError = null
    let favoritesSupported = favoritesCap
    if (favoritesCap) {
      try {
        const result = await adapter.favorites({ page, precomputedStatus: status, limit })
        favorites = Array.isArray(result) ? result : (Array.isArray(result?.items) ? result.items : [])
      } catch (error) {
        if (isRateLimited(error) || error?.code === 'NOT_LOGGED_IN') throw error
        if (error?.code === 'NOT_IMPLEMENTED') favoritesSupported = false
        else { favoritesError = error; recordPartial('favorites', error) }
      }
    }
    await checkBlocked?.()

    const statusAccount = status?.account ?? {}
    const nativeId = String(pick(
      profile?.nativeId, statusAccount.mid, statusAccount.id, statusAccount.nativeId,
      existing?.native_id, 'self',
    ))
    const id = existing?.id ?? accountId(platform, nativeId)
    const conflict = existing ? null : repos.accounts.getById(id)
    if (conflict && !conflict.is_self) {
      throw new TopicBarError('CONFLICT', '该账号已作为对标账号存在', { platform, accountId: id })
    }
    const handle = pick(profile?.handle, statusAccount.urlToken, statusAccount.handle, existing?.handle, nativeId)
    const displayName = pick(
      profile?.displayName, statusAccount.uname, statusAccount.name, statusAccount.nickname,
      statusAccount.displayName, existing?.display_name,
    )
    const followers = pick(profile?.followers, existingMeta.followers)
    const following = pick(profile?.following, existingMeta.following)
    const worksCount = pick(profile?.worksCount, existingMeta.worksCount, worksSupported ? works.length : null)
    // 收藏读取失败或平台不支持时保留上次成功同步的数量，不能用空数组覆盖旧值。
    const favoritesCount = pick(
      favoritesSupported && !favoritesError ? favorites.length : null,
      existingMeta.favoritesCount,
    )
    const limitations = []
    if (!profileSupported) limitations.push('该平台暂不支持资料同步')
    if (!worksSupported) limitations.push('该平台暂不支持作品同步')
    if (!favoritesSupported) limitations.push('该平台暂不支持收藏同步')
    else if (favoritesError) limitations.push('收藏同步失败，已保留上次收藏数据')
    const meta = {
      ...existingMeta,
      loginUrl: adapter?.meta?.loginUrl ?? existingMeta.loginUrl ?? null,
      loginAt: now,
      syncedAt: now,
      avatarUrl: pick(profile?.avatarUrl, existingMeta.avatarUrl),
      bio: pick(profile?.bio, existingMeta.bio),
      profileUrl: pick(profile?.profileUrl, existingMeta.profileUrl),
      followers,
      following,
      worksCount,
      favoritesCount,
      favoritesSupported,
      verified: Boolean(pick(profile?.verified, existingMeta.verified, false)),
      limitations,
      worksStopReason: worksSupported ? (worksError ? 'error' : (works.length >= limit ? 'limit' : 'partial')) : 'unsupported',
      worksRequested: limit,
      worksSynced: null,
      favoritesSynced: null,
      favoritesError: favoritesError ? { ...errorInfo(favoritesError, now), at: now } : null,
      partialErrors,
      lastError: worksError
        ? { ...errorInfo(worksError, now), at: now }
        : (partialErrors[0] ? { code: partialErrors[0].code, message: partialErrors[0].message, at: now } : null),
      cooldownUntil: null,
      cooldownLevel: 0,
    }

    let accountRow = null
    let stored = { count: 0, errors: [] }
    let storedFavorites = { count: 0, errors: [] }
    repos.transaction(() => {
      const accountKey = repos.accounts.create({
        id,
        platform,
        nativeId,
        handle,
        displayName,
        avatarPath: existing?.avatar_path ?? null,
        isSelf: true,
        groupName: existing?.group_name ?? null,
        loginState: 'logged_in',
        lastSyncAt: now,
        meta,
      })
      stored = persistWorks(repos, accountKey, works, platform, now)
      meta.worksSynced = stored.count
      if (favoritesSupported && !favoritesError) {
        storedFavorites = persistWorks(repos, accountKey, favorites, platform, now, 'favorite')
        meta.favoritesSynced = storedFavorites.count
        meta.favoritesCount = storedFavorites.count
      } else {
        meta.favoritesSynced = favoritesError ? (existingMeta.favoritesSynced ?? null) : null
      }
      const shouldSnapshot = followers !== null || following !== null || worksCount !== null || stored.count > 0
      if (shouldSnapshot) {
        repos.accounts.addSnapshot({
          accountId: accountKey,
          capturedAt: now.slice(0, 10),
          followers: followers === null ? null : Number(followers),
          following: following === null ? null : Number(following),
          posts: worksCount === null ? null : Number(worksCount),
          likes: null,
          extra: {
            source: 'sync', worksSynced: stored.count, worksTotal: works.length,
            worksStopReason: meta.worksStopReason, favoritesSynced: storedFavorites.count,
          },
        })
      }
      if (stored.errors.length > 0 && !meta.lastError) {
        meta.lastError = { code: 'PARSE_ERROR', message: `部分作品未能保存：${stored.errors.length} 条`, at: now }
      }
      if (storedFavorites.errors.length > 0 && !meta.lastError) {
        meta.lastError = { code: 'PARSE_ERROR', message: `部分收藏未能保存：${storedFavorites.errors.length} 条`, at: now }
      }
      repos.accounts.update(accountKey, { meta })
      accountRow = repos.accounts.getById(accountKey)
    })

    return {
      account: accountDto(accountRow),
      synced: {
        profile: profileSynced,
        works: worksSupported && !worksError,
        worksCount: stored.count,
        totalWorks: works.length,
        skippedWorks: stored.errors.length,
        favorites: favoritesSupported && !favoritesError,
        favoritesCount: storedFavorites.count,
        totalFavorites: favorites.length,
        skippedFavorites: storedFavorites.errors.length,
        syncedAt: now,
      },
      worksError: worksError ? errorInfo(worksError, now) : null,
      favoritesError: favoritesError ? errorInfo(favoritesError, now) : null,
      partialErrors: partialErrors.map(({ scope, code, message, at }) => ({ scope, code, message, at })),
      limitations: meta.limitations,
    }
  }

  async function syncSelfAccount(account, { limit = DEFAULT_SYNC_LIMIT } = {}) {
    const platform = resolvePlatform(account.platform)
    const adapter = getAdapter(platform)
    assertInput(adapter, `未找到账号适配器：${platform}`)
    const safeLimit = clampInt(limit, DEFAULT_SYNC_LIMIT, 1, 100)
    return enqueue(platform, async () => {
      const latest = repos.accounts.getById(account.id)
      if (!latest) throw new TopicBarError('NOT_FOUND', `账号不存在：${account.id}`)
      assertInput(latest.is_self, '该账号不是“我的账号”')
      assertNotCooling(latest)
      await ensureBrowserAvailable()
      const inst = browser?.get?.(platform) ?? null
      const headless = inst?.headless !== false
      let page = null
      let guard = null
      try {
        page = await browser.newSession({ platform, headless, timeoutMs: 30_000 })
        guard = await guardFactory(page, { platform, lookup })
        const status = await adapter.status({ page })
        const checkBlocked = async () => {
          const blocked = await guard.takeBlocked()
          if (blocked) throw blocked
        }
        await checkBlocked()
        assertStatusLoggedIn(status, platform, adapter)
        return await syncSelfWithPage(latest, page, status, { limit: safeLimit, checkBlocked })
      } catch (error) {
        markAccountError(repos.accounts.getById(account.id) ?? latest, error)
        throw error
      } finally {
        await closeGuard(guard)
        await closePage(page)
      }
    })
  }

  return { syncSelfWithPage, syncSelfAccount }
}
