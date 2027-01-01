// domains / domain_items 仓储（v7）：领域规则、命中流、自动搜索调度状态。
import crypto from 'node:crypto'
import { appendEvent } from './event-helper.js'

const STATES = new Set(['unread', 'read', 'saved', 'dismissed'])

function parseOrigins(raw) {
  try {
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) return parsed.filter((x) => typeof x === 'string' && x)
  } catch { /* ignore */ }
  return []
}

export function createDomainRepository(db) {
  const repo = {
    create(d = {}) {
      const now = new Date().toISOString()
      const id = d.id ?? `dom_${crypto.randomUUID().slice(0, 12)}`
      const keywordsJson = Array.isArray(d.keywords) ? JSON.stringify(d.keywords) : (d.keywords_json ?? null)
      const platformsJson = Array.isArray(d.platforms)
        ? (d.platforms.length ? JSON.stringify(d.platforms) : null)
        : (d.platforms_json ?? null)
      const createdAt = d.createdAt ?? d.created_at ?? now
      const updatedAt = d.updatedAt ?? d.updated_at ?? createdAt
      db.prepare(`INSERT INTO domains (id, name, rule, keywords_json, platforms_json, auto_search, enabled,
        max_hits_per_run, last_matched_at, last_attempt_at, last_searched_at, last_search_status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, String(d.name ?? ''), String(d.rule ?? ''), keywordsJson, platformsJson,
          d.autoSearch ? 1 : 0, d.enabled === undefined ? 1 : (d.enabled ? 1 : 0),
          d.maxHitsPerRun ?? d.max_hits_per_run ?? null,
          d.lastMatchedAt ?? d.last_matched_at ?? null,
          d.lastAttemptAt ?? d.last_attempt_at ?? null,
          d.lastSearchedAt ?? d.last_searched_at ?? null,
          d.lastSearchStatus ?? d.last_search_status ?? null,
          createdAt, updatedAt)
      appendEvent(db, {
        type: 'domain.create', entityType: 'domain', entityId: id,
        payload: { enabled: d.enabled === undefined ? true : Boolean(d.enabled), autoSearch: Boolean(d.autoSearch) },
        createdAt,
      })
      return id
    },
    getById(id) {
      return db.prepare('SELECT * FROM domains WHERE id = ?').get(id) ?? null
    },
    list({ enabled = undefined, autoSearch = undefined } = {}) {
      const where = []
      const params = []
      if (enabled !== undefined && enabled !== null) { where.push('enabled = ?'); params.push(enabled ? 1 : 0) }
      if (autoSearch !== undefined && autoSearch !== null) { where.push('auto_search = ?'); params.push(autoSearch ? 1 : 0) }
      const sql = where.length ? ` WHERE ${where.join(' AND ')}` : ''
      return db.prepare(`SELECT * FROM domains${sql} ORDER BY created_at ASC, id ASC`).all(...params)
    },
    remove(id) {
      const changes = db.prepare('DELETE FROM domains WHERE id = ?').run(id).changes
      if (changes > 0) appendEvent(db, { type: 'domain.remove', entityType: 'domain', entityId: id })
      return changes
    },
    // f 可含 name, rule, keywords_json, platforms_json, auto_search, enabled, max_hits_per_run（兼容 keywords/platforms 数组）。
    update(id, f = {}) {
      const cur = this.getById(id)
      if (!cur) return 0
      const name = f.name === undefined ? cur.name : String(f.name)
      const rule = f.rule === undefined ? cur.rule : String(f.rule)
      let keywordsJson = cur.keywords_json
      if (f.keywords_json !== undefined) keywordsJson = f.keywords_json
      else if (f.keywords !== undefined) keywordsJson = Array.isArray(f.keywords) ? JSON.stringify(f.keywords) : null
      let platformsJson = cur.platforms_json
      if (f.platforms_json !== undefined) platformsJson = f.platforms_json
      else if (f.platforms !== undefined) platformsJson = Array.isArray(f.platforms) && f.platforms.length ? JSON.stringify(f.platforms) : null
      const autoSearch = f.auto_search === undefined
        ? cur.auto_search
        : (f.auto_search === true ? 1 : f.auto_search === false ? 0 : Number(f.auto_search))
      const enabled = f.enabled === undefined
        ? cur.enabled
        : (f.enabled === true ? 1 : f.enabled === false ? 0 : Number(f.enabled))
      const maxHits = f.max_hits_per_run === undefined ? cur.max_hits_per_run : f.max_hits_per_run
      const updatedAt = f.updated_at ?? new Date().toISOString()
      const res = db.prepare(`UPDATE domains SET name = ?, rule = ?, keywords_json = ?, platforms_json = ?,
        auto_search = ?, enabled = ?, max_hits_per_run = ?, updated_at = ? WHERE id = ?`)
        .run(name, rule, keywordsJson, platformsJson, autoSearch, enabled, maxHits, updatedAt, id)
      if (res.changes > 0) {
        appendEvent(db, { type: 'domain.update', entityType: 'domain', entityId: id, payload: { fields: Object.keys(f) } })
      }
      return res.changes
    },
    dueForAutoSearch(nowIso, intervalMs = 6 * 3600e3, limit = 3) {
      const nowMs = Date.parse(nowIso)
      if (!Number.isFinite(nowMs)) throw new Error(`invalid now for dueForAutoSearch: ${nowIso}`)
      const cutoff = new Date(nowMs - intervalMs).toISOString()
      return db.prepare(`SELECT * FROM domains
        WHERE auto_search = 1 AND enabled = 1
          AND (last_attempt_at IS NULL OR last_attempt_at <= ?)
        ORDER BY COALESCE(last_attempt_at, '') ASC, id ASC LIMIT ?`).all(cutoff, limit)
    },
    recordAttempt(id, { at, status, searchedAt = null } = {}) {
      const changes = db.prepare(`UPDATE domains
        SET last_attempt_at = ?, last_search_status = ?, last_searched_at = COALESCE(?, last_searched_at)
        WHERE id = ?`).run(at ?? null, status ?? null, searchedAt ?? null, id).changes
      return changes
    },
    setLastMatched(id, at) {
      return db.prepare('UPDATE domains SET last_matched_at = ? WHERE id = ?').run(at ?? null, id).changes
    },
    // 同 (domain_id,item_id) 合并 origins 并集，保留已有 state/first_seen_at；新行 state='unread'。
    addItem(domainId, itemId, { origin = 'unknown', firstSeenAt = null, matchedTerms = null } = {}) {
      const originValue = typeof origin === 'string' && origin ? origin : 'unknown'
      const cur = repo.getItem(domainId, itemId)
      const termsJson = matchedTerms === undefined || matchedTerms === null
        ? null
        : (typeof matchedTerms === 'string' ? matchedTerms : JSON.stringify(matchedTerms))
      if (!cur) {
        const seenAt = firstSeenAt ?? new Date().toISOString()
        const origins = [originValue]
        db.prepare(`INSERT INTO domain_items (domain_id, item_id, origins_json, first_seen_at, matched_terms_json, state)
          VALUES (?, ?, ?, ?, ?, 'unread')`)
          .run(domainId, itemId, JSON.stringify(origins), seenAt, termsJson)
        return repo.getItem(domainId, itemId)
      }
      const existing = parseOrigins(cur.origins_json)
      // 已有真实来源时去掉 unknown 占位；保留已有顺序，新来源追加。
      const base = originValue === 'unknown' ? existing : existing.filter((o) => o !== 'unknown')
      const origins = base.includes(originValue) ? base : [...base, originValue]
      const nextOriginsJson = origins.length ? JSON.stringify(origins) : '["unknown"]'
      const nextTerms = termsJson !== null ? termsJson : cur.matched_terms_json
      db.prepare('UPDATE domain_items SET origins_json = ?, matched_terms_json = ? WHERE domain_id = ? AND item_id = ?')
        .run(nextOriginsJson, nextTerms, domainId, itemId)
      return repo.getItem(domainId, itemId)
    },
    getItem(domainId, itemId) {
      return db.prepare('SELECT * FROM domain_items WHERE domain_id = ? AND item_id = ?').get(domainId, itemId) ?? null
    },
    setItemState(domainId, itemId, state) {
      if (!STATES.has(state)) throw new Error(`invalid domain_items state: ${state}`)
      return db.prepare('UPDATE domain_items SET state = ? WHERE domain_id = ? AND item_id = ?').run(state, domainId, itemId).changes
    },
    listItems(domainId, { state = null, limit = 50, offset = 0 } = {}) {
      const where = ['di.domain_id = ?']
      const params = [domainId]
      if (state) { where.push('di.state = ?'); params.push(state) }
      return db.prepare(`SELECT di.domain_id, d.name AS domain_name, d.rule AS domain_rule, di.item_id,
          di.first_seen_at AS matched_at, di.matched_terms_json, di.state, di.origins_json,
          ci.platform, ci.title, ci.summary, ci.url, ci.canonical_url, ci.author_name,
          ci.published_at, ci.fetched_at, ci.tags_json, ci.stats_json
        FROM domain_items di
        JOIN domains d ON d.id = di.domain_id
        JOIN content_items ci ON ci.id = di.item_id
        WHERE ${where.join(' AND ')}
        ORDER BY di.first_seen_at DESC, di.item_id ASC
        LIMIT ? OFFSET ?`).all(...params, limit, offset)
    },
    countItems(domainId, { state = null } = {}) {
      const where = ['domain_id = ?']
      const params = [domainId]
      if (state) { where.push('state = ?'); params.push(state) }
      return db.prepare(`SELECT COUNT(*) AS n FROM domain_items WHERE ${where.join(' AND ')}`).get(...params).n
    },
    countUnread(domainId = null) {
      if (domainId) {
        return db.prepare("SELECT COUNT(*) AS n FROM domain_items WHERE domain_id = ? AND state = 'unread'").get(domainId).n
      }
      return db.prepare("SELECT COUNT(*) AS n FROM domain_items WHERE state = 'unread'").get().n
    },
    countHitsByDomain() {
      const out = {}
      const rows = db.prepare(`SELECT domain_id,
          COUNT(*) AS total_hits,
          SUM(CASE WHEN state = 'unread' THEN 1 ELSE 0 END) AS unread_count
        FROM domain_items
        GROUP BY domain_id`).all()
      for (const r of rows) {
        out[r.domain_id] = {
          totalHits: Number(r.total_hits) || 0,
          unreadCount: Number(r.unread_count) || 0,
        }
      }
      return out
    },
    countItemsInWindow(sinceIso, domainIds = null) {
      const out = {}
      if (Array.isArray(domainIds)) {
        const ids = [...new Set(domainIds.filter(Boolean))]
        if (!ids.length) return out
        for (const id of ids) out[id] = 0
        const rows = db.prepare(`SELECT di.domain_id, COUNT(DISTINCT di.item_id) AS n
          FROM domain_items di
          JOIN domains d ON d.id = di.domain_id
          JOIN content_items ci ON ci.id = di.item_id
          WHERE d.enabled = 1
            AND ci.deleted_at IS NULL
            AND COALESCE(ci.published_at, ci.fetched_at) >= ?
            AND di.domain_id IN (${ids.map(() => '?').join(', ')})
          GROUP BY di.domain_id`).all(String(sinceIso), ...ids)
        for (const r of rows) out[r.domain_id] = Number(r.n) || 0
        return out
      }
      const enabled = db.prepare('SELECT id FROM domains WHERE enabled = 1').all()
      for (const d of enabled) out[d.id] = 0
      const rows = db.prepare(`SELECT di.domain_id, COUNT(DISTINCT di.item_id) AS n
        FROM domain_items di
        JOIN domains d ON d.id = di.domain_id
        JOIN content_items ci ON ci.id = di.item_id
        WHERE d.enabled = 1
          AND ci.deleted_at IS NULL
          AND COALESCE(ci.published_at, ci.fetched_at) >= ?
        GROUP BY di.domain_id`).all(String(sinceIso))
      for (const r of rows) out[r.domain_id] = Number(r.n) || 0
      return out
    },
    listDomainIdsForItem(itemId) {
      return db.prepare('SELECT domain_id FROM domain_items WHERE item_id = ? ORDER BY domain_id ASC').all(itemId).map((r) => r.domain_id)
    },
    listLinks({ domainId = null, states = null } = {}) {
      const where = []
      const params = []
      if (domainId) { where.push('di.domain_id = ?'); params.push(domainId) }
      if (Array.isArray(states) && states.length) {
        where.push(`di.state IN (${states.map(() => '?').join(', ')})`)
        params.push(...states)
      }
      const sql = where.length ? ` WHERE ${where.join(' AND ')}` : ''
      return db.prepare(`SELECT di.domain_id, di.item_id, di.origins_json, di.matched_terms_json, di.state, di.first_seen_at,
          d.name AS domain_name, d.rule AS domain_rule, d.keywords_json AS domain_keywords_json,
          d.platforms_json AS domain_platforms_json, d.enabled AS domain_enabled
        FROM domain_items di
        JOIN domains d ON d.id = di.domain_id${sql}
        ORDER BY di.first_seen_at DESC, di.domain_id ASC, di.item_id ASC`).all(...params)
    },
  }
  return repo
}
