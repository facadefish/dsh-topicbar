// content_items + content_item_sources 仓储。
import { searchContent, probeFts } from '../fts.js'
import { escapeLike, quoteFtsMatch, chunkArray } from '../sql-utils.js'
import { pickPrimary, dedupeGroup } from '../../../domain/dedupe.js'
import { contentHash } from '../../../domain/ids.js'
import { appendEvent } from './event-helper.js'

const LIGHT_COLS = 'id, platform, native_id, kind, url, canonical_url, title, summary, author_id, author_name, author_avatar, published_at, fetched_at, cover_path, stats_json, tags_json, content_hash, dedupe_group, deleted_at'

function hotWhere({ platform = null, source = null, category = null, keyword = null } = {}) {
  const where = ['ci.deleted_at IS NULL', "s.kind = 'hot'"]
  const params = []
  if (platform) { where.push('ci.platform = ?'); params.push(platform) }
  if (source) { where.push('cis.source_id = ?'); params.push(source) }
  if (category) { where.push('s.category = ?'); params.push(category) }
  if (keyword) {
    const escaped = escapeLike(keyword)
    where.push("ci.title LIKE ? ESCAPE '\\'")
    params.push(`%${escaped}%`)
  }
  return { where: where.join(' AND '), params }
}

function statsNumber(row, key) {
  try {
    const value = Number(JSON.parse(row.stats_json || '{}')?.[key])
    return Number.isFinite(value) ? value : 0
  } catch { return 0 }
}

function rankOf(row) {
  const value = Number(row.rank)
  return Number.isFinite(value) ? value : 999999
}

function sortHotRows(rows, sort) {
  const sorted = [...rows]
  if (sort === 'latest') {
    sorted.sort((a, b) => {
      const ta = Date.parse(a.published_at ?? a.fetched_at ?? '') || 0
      const tb = Date.parse(b.published_at ?? b.fetched_at ?? '') || 0
      return (tb - ta) || (rankOf(a) - rankOf(b))
    })
  } else if (sort === 'heat') {
    sorted.sort((a, b) => {
      const va = statsNumber(a, 'views') || statsNumber(a, 'hot')
      const vb = statsNumber(b, 'views') || statsNumber(b, 'hot')
      return (vb - va) || (rankOf(a) - rankOf(b))
    })
  } else {
    sorted.sort((a, b) => {
      const ra = rankOf(a)
      const rb = rankOf(b)
      if (ra !== rb) return ra - rb
      return String(b.last_seen_at ?? '').localeCompare(String(a.last_seen_at ?? ''))
    })
  }
  return sorted
}

function parseJsonObj(raw) {
  if (!raw) return null
  try {
    const v = JSON.parse(raw)
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null
  } catch { return null }
}

function mergeStatsJson(prevJson, nextJson) {
  if (!nextJson) return prevJson ?? null
  if (!prevJson) return nextJson
  const prev = parseJsonObj(prevJson)
  const next = parseJsonObj(nextJson)
  if (!prev || !next) return nextJson
  const merged = { ...prev }
  for (const [k, v] of Object.entries(next)) {
    if (v !== null && v !== undefined && v !== '') merged[k] = v
  }
  return JSON.stringify(merged)
}

function mergeWithExisting(existing, incoming) {
  if (!existing) return incoming
  const keepIfMissing = (prev, next) => (next === null || next === undefined || next === '' ? prev : next)
  const body_md = keepIfMissing(existing.body_md, incoming.body_md)
  const title = keepIfMissing(existing.title, incoming.title)
  const author_name = keepIfMissing(existing.author_name, incoming.author_name)
  const recomputedHash = contentHash({ title: title ?? '', bodyMd: body_md ?? '', authorName: author_name ?? '' })
  const incomingComputedHash = contentHash({
    title: incoming.title ?? '',
    bodyMd: incoming.body_md ?? '',
    authorName: incoming.author_name ?? '',
  })
  const hasCustomIncomingHash = Boolean(incoming.content_hash) && incoming.content_hash !== incomingComputedHash
  const content_hash = hasCustomIncomingHash ? incoming.content_hash : recomputedHash
  const hasCustomIncomingGroup = Boolean(incoming.dedupe_group) && incoming.dedupe_group !== incoming.content_hash
  const hasCustomExistingGroup = Boolean(existing.dedupe_group) && existing.dedupe_group !== existing.content_hash
  const dedupe_group = hasCustomIncomingGroup
    ? incoming.dedupe_group
    : (hasCustomExistingGroup ? existing.dedupe_group : dedupeGroup(content_hash))
  return {
    ...incoming,
    native_id: keepIfMissing(existing.native_id, incoming.native_id),
    title,
    summary: keepIfMissing(existing.summary, incoming.summary),
    body_md,
    author_id: keepIfMissing(existing.author_id, incoming.author_id),
    author_name,
    author_avatar: keepIfMissing(existing.author_avatar, incoming.author_avatar),
    published_at: keepIfMissing(existing.published_at, incoming.published_at),
    cover_path: keepIfMissing(existing.cover_path, incoming.cover_path),
    stats_json: mergeStatsJson(existing.stats_json, incoming.stats_json),
    tags_json: keepIfMissing(existing.tags_json, incoming.tags_json),
    raw_json: keepIfMissing(existing.raw_json, incoming.raw_json),
    content_hash,
    dedupe_group,
  }
}

function rowItem(item) {
  return {
    id: item.id,
    platform: item.platform,
    native_id: item.native_id ?? item.nativeId ?? null,
    kind: item.kind,
    url: item.url,
    canonical_url: item.canonical_url ?? item.canonicalUrl ?? item.url,
    title: item.title,
    summary: item.summary ?? null,
    body_md: item.body_md ?? item.bodyMd ?? null,
    author_id: item.author_id ?? item.authorId ?? null,
    author_name: item.author_name ?? item.authorName ?? null,
    author_avatar: item.author_avatar ?? item.authorAvatar ?? null,
    published_at: item.published_at ?? item.publishedAt ?? null,
    fetched_at: item.fetched_at ?? item.fetchedAt ?? new Date().toISOString(),
    cover_path: item.cover_path ?? item.coverPath ?? null,
    stats_json: item.stats_json ?? (item.stats ? JSON.stringify(item.stats) : null),
    tags_json: item.tags_json ?? (item.tags ? JSON.stringify(item.tags) : null),
    content_hash: item.content_hash ?? item.contentHash,
    dedupe_group: item.dedupe_group ?? item.dedupeGroup ?? null,
    raw_json: item.raw_json ?? (item.raw ? JSON.stringify(item.raw) : null),
    deleted_at: item.deleted_at ?? null,
  }
}

const COLS = ['id', 'platform', 'native_id', 'kind', 'url', 'canonical_url', 'title', 'summary', 'body_md',
  'author_id', 'author_name', 'author_avatar', 'published_at', 'fetched_at', 'cover_path', 'stats_json',
  'tags_json', 'content_hash', 'dedupe_group', 'raw_json', 'deleted_at']

export function createItemRepository(db) {
  return {
    upsert(item) {
      const incoming = rowItem(item)
      const existing = db.prepare('SELECT * FROM content_items WHERE id = ?').get(incoming.id) ?? null
      const r = mergeWithExisting(existing, incoming)
      db.prepare(`INSERT INTO content_items (${COLS.join(', ')})
        VALUES (${COLS.map(() => '?').join(', ')})
        ON CONFLICT(id) DO UPDATE SET
          platform=excluded.platform, native_id=excluded.native_id, kind=excluded.kind, url=excluded.url,
          canonical_url=excluded.canonical_url, title=excluded.title, summary=excluded.summary,
          body_md=excluded.body_md, author_id=excluded.author_id, author_name=excluded.author_name,
          author_avatar=excluded.author_avatar, published_at=excluded.published_at,
          fetched_at=excluded.fetched_at, cover_path=excluded.cover_path, stats_json=excluded.stats_json,
          tags_json=excluded.tags_json, content_hash=excluded.content_hash, dedupe_group=excluded.dedupe_group,
          raw_json=excluded.raw_json, deleted_at=excluded.deleted_at`)
        .run(...COLS.map((c) => r[c] ?? null))
      appendEvent(db, { type: 'item.upsert', entityType: 'content_item', entityId: r.id, payload: { platform: r.platform, title: r.title } })
      return r.id
    },
    getById(id) { return db.prepare('SELECT * FROM content_items WHERE id = ?').get(id) ?? null },
    getByIds(ids, { light = false } = {}) {
      const unique = [...new Set((ids ?? []).filter(Boolean))]
      if (!unique.length) return []
      const cols = light ? LIGHT_COLS : '*'
      const out = []
      for (const chunk of chunkArray(unique)) {
        const rows = db.prepare(`SELECT ${cols} FROM content_items WHERE id IN (${chunk.map(() => '?').join(', ')})`).all(...chunk)
        out.push(...rows)
      }
      return out
    },
    list({ platform = null, limit = 20, offset = 0 } = {}) {
      return platform
        ? db.prepare('SELECT * FROM content_items WHERE platform = ? AND deleted_at IS NULL ORDER BY COALESCE(published_at, fetched_at) DESC LIMIT ? OFFSET ?').all(platform, limit, offset)
        : db.prepare('SELECT * FROM content_items WHERE deleted_at IS NULL ORDER BY COALESCE(published_at, fetched_at) DESC LIMIT ? OFFSET ?').all(limit, offset)
    },
    // v7 候选池只读查询：窗口内全部未删除内容条目（含最佳榜位），按发布/抓取时间倒序。
    listRecent({ since = null, platform = null, limit = 1000 } = {}) {
      const safeLimit = Math.max(1, Math.min(5000, Number(limit) || 1000))
      const where = ['ci.deleted_at IS NULL']
      const params = []
      if (since) { where.push('COALESCE(ci.published_at, ci.fetched_at) >= ?'); params.push(String(since)) }
      if (platform) { where.push('ci.platform = ?'); params.push(String(platform)) }
      return db.prepare(`SELECT ${LIGHT_COLS.split(', ').map((c) => `ci.${c}`).join(', ')},
          (SELECT MIN(cis.rank) FROM content_item_sources cis WHERE cis.item_id = ci.id) AS best_rank
        FROM content_items ci
        WHERE ${where.join(' AND ')}
        ORDER BY COALESCE(ci.published_at, ci.fetched_at) DESC, ci.id DESC
        LIMIT ?`).all(...params, safeLimit)
    },
    count() { return db.prepare('SELECT COUNT(*) AS n FROM content_items WHERE deleted_at IS NULL').get().n },
    linkSource({ itemId, sourceId, fetchRunId = null, rank = null, now = new Date().toISOString() }) {
      db.prepare(`INSERT INTO content_item_sources (item_id, source_id, first_seen_at, last_seen_at, fetch_run_id, rank)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(item_id, source_id) DO UPDATE SET last_seen_at = excluded.last_seen_at,
          fetch_run_id = COALESCE(excluded.fetch_run_id, content_item_sources.fetch_run_id),
          rank = COALESCE(excluded.rank, content_item_sources.rank)`)
        .run(itemId, sourceId, now, now, fetchRunId, rank)
      appendEvent(db, { type: 'item.source_link', entityType: 'content_item', entityId: itemId, payload: { sourceId, rank } })
      return true
    },
    listSourceLinks(itemId) { return db.prepare('SELECT * FROM content_item_sources WHERE item_id = ? ORDER BY source_id').all(itemId) },
    listBySource(sourceId, limit = 20) {
      return db.prepare(`SELECT ci.*, cis.source_id AS source_id, cis.rank AS rank, cis.last_seen_at AS last_seen_at
        FROM content_item_sources cis JOIN content_items ci ON ci.id = cis.item_id
        WHERE cis.source_id = ? AND ci.deleted_at IS NULL
        ORDER BY COALESCE(cis.rank, 999999), ci.published_at DESC LIMIT ?`).all(sourceId, limit)
    },
    listHot({ platform = null, source = null, category = null, keyword = null, sort = 'rank', limit = 20, offset = 0 } = {}) {
      const { where, params } = hotWhere({ platform, source, category, keyword })
      const rows = db.prepare(`SELECT ci.id, ci.platform, ci.native_id, ci.kind, ci.url, ci.canonical_url, ci.title, ci.summary,
          ci.author_id, ci.author_name, ci.author_avatar, ci.published_at, ci.fetched_at, ci.cover_path,
          ci.stats_json, ci.tags_json, ci.content_hash, ci.dedupe_group,
          cis.source_id AS source_id, cis.rank AS rank, cis.last_seen_at AS last_seen_at, s.category AS source_category
        FROM content_item_sources cis
        JOIN content_items ci ON ci.id = cis.item_id
        JOIN sources s ON s.id = cis.source_id
        WHERE ${where}`).all(...params)
      const groups = new Map()
      for (const row of rows) {
        const key = row.dedupe_group || row.content_hash || row.id
        if (!groups.has(key)) groups.set(key, [])
        groups.get(key).push(row)
      }
      const primaryRows = []
      for (const group of groups.values()) {
        // 同一内容可能挂多个来源（source link），重复数应按内容条目去重，不能按连接行计数。
        const byItem = new Map()
        for (const row of group) {
          const prev = byItem.get(row.id)
          if (!prev || rankOf(row) < rankOf(prev)) byItem.set(row.id, row)
        }
        const uniqueItems = [...byItem.values()]
        const primary = pickPrimary(uniqueItems)
        primaryRows.push({ ...primary, duplicate_count: uniqueItems.length - 1 })
      }
      const start = Math.max(0, Number(offset) || 0)
      return sortHotRows(primaryRows, sort).slice(start, start + limit)
    },
    countHot({ platform = null, source = null, category = null, keyword = null } = {}) {
      const { where, params } = hotWhere({ platform, source, category, keyword })
      return db.prepare(`SELECT COUNT(DISTINCT COALESCE(NULLIF(ci.dedupe_group, ''), NULLIF(ci.content_hash, ''), ci.id)) AS n FROM content_item_sources cis
        JOIN content_items ci ON ci.id = cis.item_id
        JOIN sources s ON s.id = cis.source_id
        WHERE ${where}`).get(...params).n
    },
    /**
     * 信号专用热榜时间窗查询：保留跨平台同文/同 dedupe_group 观测，仅按 ci.id 合并多来源链接，并带完整正文供规则/硬屏蔽判定。
     */
    listHotForSignals({ since = null, platform = null, category = null, limit = 1000 } = {}) {
      const { where, params } = hotWhere({ platform, category })
      const safeLimit = Math.max(1, Math.min(1500, Number(limit) || 1000))
      const rowCap = Math.min(5000, safeLimit * 3)
      const timeClause = since ? ' AND COALESCE(ci.published_at, cis.last_seen_at, ci.fetched_at) >= ?' : ''
      const timeParams = since ? [String(since)] : []
      const rows = db.prepare(`SELECT ci.id, ci.platform, ci.native_id, ci.kind, ci.url, ci.canonical_url, ci.title, ci.summary,
          ci.body_md, ci.author_id, ci.author_name, ci.author_avatar, ci.published_at, ci.fetched_at, ci.cover_path,
          ci.stats_json, ci.tags_json, ci.content_hash, ci.dedupe_group,
          cis.source_id AS source_id, cis.rank AS rank, cis.first_seen_at AS first_seen_at,
          cis.last_seen_at AS last_seen_at, s.category AS source_category
        FROM content_item_sources cis
        JOIN content_items ci ON ci.id = cis.item_id
        JOIN sources s ON s.id = cis.source_id
        WHERE ${where}${timeClause}
        ORDER BY COALESCE(ci.published_at, cis.last_seen_at, ci.fetched_at) DESC, COALESCE(cis.rank, 999999) ASC, ci.id ASC
        LIMIT ?`).all(...params, ...timeParams, rowCap)
      // 同一内容条目可能挂多个热榜来源，仅按 ci.id 去重（取最佳榜位），不折叠 dedupe_group。
      const byItem = new Map()
      for (const row of rows) {
        const prev = byItem.get(row.id)
        if (!prev || rankOf(row) < rankOf(prev)) byItem.set(row.id, row)
      }
      return [...byItem.values()].slice(0, safeLimit)
    },
    countFirstSeenSince(sinceIso) {
      if (!sinceIso) return 0
      return db.prepare(`SELECT COUNT(*) AS n
        FROM content_items ci
        LEFT JOIN (
          SELECT item_id, MIN(first_seen_at) AS first_seen
          FROM content_item_sources
          GROUP BY item_id
        ) fs ON fs.item_id = ci.id
        WHERE ci.deleted_at IS NULL
          AND COALESCE(fs.first_seen, ci.fetched_at) >= ?`).get(String(sinceIso)).n
    },
    listDedupeGroup(itemOrId) {
      const item = typeof itemOrId === 'string' ? db.prepare('SELECT * FROM content_items WHERE id = ?').get(itemOrId) : itemOrId
      if (!item) return []
      const key = item.dedupe_group || item.content_hash
      if (!key) return [item]
      // 分支命中 idx_items_dedupe / idx_items_hash，避免 COALESCE(...) 导致全表扫描。
      const rows = db.prepare(`SELECT * FROM content_items
        WHERE deleted_at IS NULL AND (
          dedupe_group = ?
          OR ((dedupe_group IS NULL OR dedupe_group = '') AND content_hash = ?)
        )
        ORDER BY COALESCE(published_at, fetched_at) ASC, id ASC`).all(key, key)
      return rows.length ? rows : [item]
    },
    listDedupeGroupLight(keys) {
      const unique = [...new Set((keys ?? []).filter(Boolean))]
      if (!unique.length) return []
      const out = []
      const seen = new Set()
      for (const chunk of chunkArray(unique)) {
        const ph = chunk.map(() => '?').join(', ')
        const rows = db.prepare(`SELECT ${LIGHT_COLS} FROM content_items
          WHERE deleted_at IS NULL AND (
            dedupe_group IN (${ph})
            OR ((dedupe_group IS NULL OR dedupe_group = '') AND content_hash IN (${ph}))
          )`).all(...chunk, ...chunk)
        for (const r of rows) {
          if (!seen.has(r.id)) { seen.add(r.id); out.push(r) }
        }
      }
      return out
    },
    primaryFor(itemOrId) {
      return pickPrimary(this.listDedupeGroup(itemOrId))
    },
    countRecentByKeyword(keyword, since) {
      const q = String(keyword ?? '').trim()
      if (!q) return 0
      const p = probeFts(db)
      if (p.available && p.trigram && q.length >= 3) {
        return db.prepare(`SELECT COUNT(*) AS n FROM content_fts f
          JOIN content_items c ON c.rowid = f.rowid
          WHERE content_fts MATCH ? AND c.deleted_at IS NULL AND COALESCE(c.published_at, c.fetched_at) >= ?`)
          .get(quoteFtsMatch(q), String(since)).n
      }
      const like = `%${escapeLike(q)}%`
      return db.prepare("SELECT COUNT(*) AS n FROM content_items WHERE deleted_at IS NULL AND COALESCE(published_at, fetched_at) >= ? AND (title LIKE ? ESCAPE '\\' OR summary LIKE ? ESCAPE '\\' OR body_md LIKE ? ESCAPE '\\')")
        .get(String(since), like, like, like).n
    },
    search(query, limit = 20) { return searchContent(db, query, limit) },
  }
}
