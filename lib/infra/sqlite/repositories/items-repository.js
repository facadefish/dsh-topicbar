// content_items + content_item_sources 仓储。
import { searchContent } from '../fts.js'
import { pickPrimary } from '../../../domain/dedupe.js'
import { appendEvent } from './event-helper.js'

function hotWhere({ platform = null, source = null, category = null, keyword = null } = {}) {
  const where = ['ci.deleted_at IS NULL', "s.kind = 'hot'"]
  const params = []
  if (platform) { where.push('ci.platform = ?'); params.push(platform) }
  if (source) { where.push('cis.source_id = ?'); params.push(source) }
  if (category) { where.push('s.category = ?'); params.push(category) }
  if (keyword) {
    const escaped = String(keyword).replace(/[\\%_]/g, '\\$&')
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
      const r = rowItem(item)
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
    list({ limit = 20, offset = 0, platform = null } = {}) {
      if (platform) return db.prepare('SELECT * FROM content_items WHERE deleted_at IS NULL AND platform = ? ORDER BY COALESCE(published_at, fetched_at) DESC LIMIT ? OFFSET ?').all(platform, limit, offset)
      return db.prepare('SELECT * FROM content_items WHERE deleted_at IS NULL ORDER BY COALESCE(published_at, fetched_at) DESC LIMIT ? OFFSET ?').all(limit, offset)
    },
    count() { return db.prepare('SELECT COUNT(*) AS n FROM content_items WHERE deleted_at IS NULL').get().n },
    linkSource({ itemId, sourceId, fetchRunId = null, rank = null, now = new Date().toISOString() }) {
      const res = db.prepare(`INSERT INTO content_item_sources (item_id, source_id, first_seen_at, last_seen_at, fetch_run_id, rank)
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
    listDedupeGroup(itemOrId) {
      const item = typeof itemOrId === 'string' ? db.prepare('SELECT * FROM content_items WHERE id = ?').get(itemOrId) : itemOrId
      if (!item) return []
      const key = item.dedupe_group || item.content_hash
      if (!key) return [item]
      return db.prepare(`SELECT * FROM content_items
        WHERE deleted_at IS NULL AND COALESCE(NULLIF(dedupe_group, ''), NULLIF(content_hash, ''), id) = ?
        ORDER BY COALESCE(published_at, fetched_at) ASC, id ASC`).all(key)
    },
    primaryFor(itemOrId) {
      return pickPrimary(this.listDedupeGroup(itemOrId))
    },
    countRecentByKeyword(keyword, since) {
      const q = String(keyword ?? '').trim()
      if (!q) return 0
      const escaped = q.replace(/[\\%_]/g, '\\$&')
      const like = `%${escaped}%`
      return db.prepare("SELECT COUNT(*) AS n FROM content_items WHERE deleted_at IS NULL AND COALESCE(published_at, fetched_at) >= ? AND (title LIKE ? ESCAPE '\\' OR summary LIKE ? ESCAPE '\\' OR body_md LIKE ? ESCAPE '\\')")
        .get(String(since), like, like, like).n
    },
    search(query, limit = 20) { return searchContent(db, query, limit) },
  }
}
