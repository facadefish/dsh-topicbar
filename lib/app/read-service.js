// ReadService：公开阅读统一入口（URL → adapter.read）、条目详情与「读后收藏」。
import { assertInput, TopicBarError } from '../domain/errors.js'
import { canonicalizeUrl } from '../domain/canonical-url.js'
import { normalizeRawItem } from '../domain/normalize.js'
import { withTimeout } from './async-utils.js'
import { validateMaterialNote, validateMaterialTags } from './library-service.js'

function codeOf(e) { return typeof e?.code === 'string' ? e.code : 'SOURCE_DOWN' }
function messageOf(e) { return String(e?.message ?? e).slice(0, 300) }

// URL → 平台推断（仅用于素材 platform 元信息；无法识别时返回 null，不阻断阅读）。
const PLATFORM_HOST_SUFFIXES = [
  ['bilibili.com', 'bilibili'], ['b23.tv', 'bilibili'],
  ['zhihu.com', 'zhihu'], ['weibo.com', 'weibo'], ['weibo.cn', 'weibo'],
  ['xiaohongshu.com', 'xiaohongshu'], ['xhslink.com', 'xiaohongshu'],
  ['douyin.com', 'douyin'], ['iesdouyin.com', 'douyin'],
  ['weixin.qq.com', 'wechat'], ['weixin.com', 'wechat'],
  ['x.com', 'x'], ['twitter.com', 'x'],
  ['kuaishou.com', 'kuaishou'], ['github.com', 'github'], ['v2ex.com', 'v2ex'],
  ['juejin.cn', 'juejin'], ['youtube.com', 'youtube'], ['youtu.be', 'youtube'],
  ['xueqiu.com', 'xueqiu'], ['news.ycombinator.com', 'hackernews'],
  ['sspai.com', 'sspai'], ['tieba.baidu.com', 'tieba'], ['toutiao.com', 'toutiao'],
]

function inferPlatformFromUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null
  try {
    const host = new URL(rawUrl).hostname.toLowerCase()
    for (const [suffix, platform] of PLATFORM_HOST_SUFFIXES) {
      if (host === suffix || host.endsWith(`.${suffix}`)) return platform
    }
  } catch { /* ignore */ }
  return null
}

function detailOf(repos, item, preferredMaterialId = null) {
  const { raw_json: _raw, ...safe } = item
  const group = repos?.items?.listDedupeGroup?.(item) ?? []
  const groupIds = group.length ? group.map((x) => x.id) : [item.id]
  let material = null
  if (preferredMaterialId && repos?.materials?.getById) {
    material = repos.materials.getById(preferredMaterialId) ?? null
  }
  if (!material && repos?.materials) {
    const primary = repos?.items?.primaryFor?.(item) ?? item
    const groupMaterials = repos.materials.findByItemIds?.(groupIds) ?? []
    material = groupMaterials.find((m) => m.item_id === primary.id)
      ?? repos.materials.findByItemId?.(item.id)
      ?? groupMaterials[0]
      ?? null
  }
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
  settings = null, onItemsIngested = null, onCreatorSignal = null,
} = {}) {
  const nowIso = () => (clock?.nowIso ? clock.nowIso() : new Date().toISOString())
  const nowMs = () => (clock?.now ? clock.now().getTime() : Date.now())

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

  function saveMaterial(row, meta = {}) {
    return repos.transaction(() => {
      const primary = repos.items.primaryFor?.(row) ?? row
      const group = repos.items.listDedupeGroup?.(row) ?? [row]
      const existingMaterials = repos.materials.findByItemIds?.(group.map((x) => x.id)) ?? []
      const existing = existingMaterials.find((m) => m.item_id === primary.id)
        ?? existingMaterials[0]
        ?? repos.materials.findByItemId(primary.id)
      let materialId
      if (existing) {
        if (existing.item_id !== primary.id && typeof repos.materials.moveToItem === 'function') {
          repos.materials.moveToItem(existing.id, primary.id)
        }
        // 保护用户已有的正文或附件提取文本：仅当原素材正文为空时才用抓到的正文补齐，不覆写已有内容。
        const patch = {}
        if ((!existing.text_content || !String(existing.text_content).trim()) && row.body_md) {
          patch.text_content = row.body_md
        }
        if (!existing.source_url && (row.canonical_url ?? row.url)) {
          patch.source_url = row.canonical_url ?? row.url
        }
        // 旧素材没有来源元信息时补齐（保留用户已有值，不改写 origin）
        const existingPlatform = row.platform ?? primary.platform ?? meta.platform ?? inferPlatformFromUrl(primary.canonical_url ?? primary.url ?? row.canonical_url ?? row.url)
        if (!existing.platform && existingPlatform) patch.platform = existingPlatform
        const existingPublishedAt = primary.published_at ?? row.published_at ?? null
        if (!existing.published_at && existingPublishedAt) patch.published_at = existingPublishedAt
        if (meta.hasNote) patch.note = meta.note
        if (Object.keys(patch).length) repos.materials.update(existing.id, patch)
        materialId = existing.id
      } else {
        const platform = row.platform ?? primary.platform ?? meta.platform ?? inferPlatformFromUrl(primary.canonical_url ?? primary.url ?? row.canonical_url ?? row.url)
        const publishedAt = primary.published_at ?? row.published_at ?? null
        materialId = repos.materials.create({
          itemId: primary.id, type: 'link', title: primary.title, sourceUrl: primary.canonical_url ?? primary.url,
          textContent: row.body_md ?? null,
          origin: 'general',
          platform: platform ?? null,
          publishedAt,
          ...(meta.hasNote ? { note: meta.note } : {}),
        })
      }
      if (meta.hasTags && meta.tags !== null) {
        repos.materials.setTags(materialId, meta.tags)
      }
      return materialId
    })
  }

  async function readByUrl(url, { save = false, meta = {}, signal = undefined } = {}) {
    let cleanUrl
    try { cleanUrl = canonicalizeUrl(url) } catch (e) { throw new TopicBarError('INVALID_INPUT', e?.message ?? 'invalid url') }
    const adapter = pickAdapter(cleanUrl)
    if (!adapter) throw new TopicBarError('NOT_FOUND', 'no read adapter for this url')
    const adMeta = adapter.meta
    if (cooldown?.isCooling?.(adMeta.platform)) {
      throw new TopicBarError('RATE_LIMITED', 'platform cooling down', {
        platform: adMeta.platform,
        retryAt: cooldown?.get?.(adMeta.platform)?.until ?? null,
      })
    }
    const started = nowMs()
    let runId = null
    try {
      if (rateLimiter) await rateLimiter.acquire(`read:${adMeta.platform}`, adMeta.rateProfile ?? 'read', { signal })
      if (repos) runId = repos.fetchRuns.start({ sourceId: adMeta.id, startedAt: nowIso() })
      const raw = await withTimeout(
        Promise.resolve().then(() => adapter.read(cleanUrl, { http, logger, clock, config, signal, browser, accountRegistry, lookup })),
        timeoutMs,
        signal,
        { timeoutMessage: 'read timeout', abortMessage: 'read aborted' },
      )
      if (!raw) throw new TopicBarError('NOT_FOUND', 'content not found')
      const ts = nowIso()
      const row = normalizeRawItem(raw, adMeta.platform, ts)
      if (repos) {
        repos.transaction(() => {
          repos.items.upsert(row)
          repos.items.linkSource({ itemId: row.id, sourceId: adMeta.id, fetchRunId: runId, now: ts })
          if (row.stats_json) { try { repos.metrics.add(row.id, { capturedAt: ts, ...JSON.parse(row.stats_json) }) } catch { /* ignore */ } }
        })
        repos.fetchRuns.finish(runId, { status: 'ok', itemsCount: 1, durationMs: Math.max(0, nowMs() - started), finishedAt: nowIso() })
        repos.sources.markSuccess(adMeta.id, nowIso())
      }
      // 数据已经成功落库：冷却存储清理失败不得把成功结果改判为失败。
      try { if (cooldown?.clear) cooldown.clear(adMeta.platform) } catch { /* ignore */ }
      const savedItem = repos?.items?.getById?.(row.id) ?? row
      if (typeof onItemsIngested === 'function') {
        try { onItemsIngested([savedItem]) } catch { /* ignore hook errors */ }
      }
      let materialId = null
      if (save && repos) {
        materialId = saveMaterial(savedItem, { ...meta, platform: adMeta.platform })
        if (typeof onCreatorSignal === 'function') {
          try {
            const primaryId = (repos.items.primaryFor?.(savedItem) ?? savedItem).id
            onCreatorSignal({
              dedupeKey: `save:${primaryId}`,
              itemId: primaryId,
              materialId,
              action: 'save',
            })
          } catch { /* ignore hook errors */ }
        }
      }
      const detail = detailOf(repos, savedItem, materialId)
      if (save) {
        detail.materialId = materialId
        detail.saved = true
      }
      return detail
    } catch (e) {
      const code = codeOf(e)
      if (repos && runId !== null) {
        repos.fetchRuns.finish(runId, { status: 'error', itemsCount: 0, errorCode: code, errorMessage: messageOf(e), durationMs: Math.max(0, nowMs() - started), finishedAt: nowIso() })
        if (code !== 'ABORTED') repos.sources.markFailure(adMeta.id, nowIso())
      }
      if (code === 'RATE_LIMITED' && cooldown?.recordRateLimited) cooldown.recordRateLimited(adMeta.platform)
      if (code === 'NOT_LOGGED_IN') {
        const details = { ...(e?.details && typeof e.details === 'object' ? e.details : {}) }
        if (!details.loginUrl && adMeta.loginUrl) details.loginUrl = adMeta.loginUrl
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
    // 在任何网络抓取或数据库写入前先校验 note / tags，避免无效参数导致脏写。
    const hasNote = input.note !== undefined
    const hasTags = input.tags !== undefined
    const meta = {
      hasNote,
      note: hasNote ? validateMaterialNote(input.note) : null,
      hasTags,
      tags: hasTags ? validateMaterialTags(input.tags) : null,
    }
    if (hasItem) {
      const existingItem = repos.items.getById(input.itemId)
      if (!existingItem) throw new TopicBarError('NOT_FOUND', 'content item not found', { itemId: input.itemId })
      if (existingItem.body_md) {
        let materialId = null
        if (input.save === true && repos) {
          materialId = saveMaterial(existingItem, meta)
          if (typeof onCreatorSignal === 'function') {
            try {
              const primaryId = (repos.items.primaryFor?.(existingItem) ?? existingItem).id
              onCreatorSignal({ dedupeKey: `save:${primaryId}`, itemId: primaryId, materialId, action: 'save' })
            } catch { /* ignore hook errors */ }
          }
        }
        const detail = detailOf(repos, existingItem, materialId)
        return {
          ...detail,
          fromCache: true,
          ...(input.save === true ? { materialId, saved: true } : {}),
        }
      }
      if (!existingItem.url) throw new TopicBarError('NOT_FOUND', 'item has no url to read')
      const got = await readByUrl(existingItem.url, { save: input.save === true, meta, signal: input.signal })
      return { ...got, fromItemId: input.itemId }
    }
    return readByUrl(input.url, { save: input.save === true, meta, signal: input.signal })
  }

  return { read, getItem }
}
