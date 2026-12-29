// keyword_subscriptions & subscription_hits 仓储。
import crypto from 'node:crypto'

export function createSubscriptionRepository(db) {
  return {
    list({ enabledOnly = false } = {}) {
      return enabledOnly
        ? db.prepare('SELECT * FROM keyword_subscriptions WHERE enabled = 1 ORDER BY updated_at DESC, id ASC').all()
        : db.prepare('SELECT * FROM keyword_subscriptions ORDER BY updated_at DESC, id ASC').all()
    },
    getById(id) {
      return db.prepare('SELECT * FROM keyword_subscriptions WHERE id = ?').get(id) ?? null
    },
    create({ id = null, name = null, rule, platforms = null, enabled = true, maxHitsPerRun = null, now = new Date().toISOString() }) {
      const subId = id ?? `sub_${crypto.randomUUID().slice(0, 12)}`
      db.prepare(`INSERT INTO keyword_subscriptions (id, name, rule, platforms_json, enabled, max_hits_per_run, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(
          subId,
          name ? String(name).trim() : null,
          String(rule).trim(),
          Array.isArray(platforms) && platforms.length ? JSON.stringify(platforms) : null,
          enabled ? 1 : 0,
          maxHitsPerRun ?? null,
          now,
          now,
        )
      return subId
    },
    update(id, patch = {}, now = new Date().toISOString()) {
      const cur = this.getById(id)
      if (!cur) return 0
      const name = patch.name === undefined ? cur.name : (patch.name ? String(patch.name).trim() : null)
      const rule = patch.rule === undefined ? cur.rule : String(patch.rule).trim()
      const platformsJson = patch.platforms === undefined
        ? cur.platforms_json
        : (Array.isArray(patch.platforms) && patch.platforms.length ? JSON.stringify(patch.platforms) : null)
      const enabled = patch.enabled === undefined ? cur.enabled : (patch.enabled ? 1 : 0)
      const maxHits = patch.maxHitsPerRun === undefined ? cur.max_hits_per_run : (patch.maxHitsPerRun ?? null)
      return db.prepare(`UPDATE keyword_subscriptions
        SET name = ?, rule = ?, platforms_json = ?, enabled = ?, max_hits_per_run = ?, updated_at = ?
        WHERE id = ?`).run(name, rule, platformsJson, enabled, maxHits, now, id).changes
    },
    touchMatched(id, matchedAt) {
      return db.prepare('UPDATE keyword_subscriptions SET last_matched_at = ? WHERE id = ?').run(matchedAt, id).changes
    },
    remove(id) {
      return db.prepare('DELETE FROM keyword_subscriptions WHERE id = ?').run(id).changes
    },
    /**
     * 幂等写入命中：ON CONFLICT DO NOTHING，绝不重置已读/已收藏/已忽略状态或时间。
     * 返回实际新增行数。
     */
    insertHit({ subscriptionId, itemId, matchedTerms = [], matchedAt = new Date().toISOString() }) {
      const res = db.prepare(`INSERT INTO subscription_hits (subscription_id, item_id, matched_at, matched_terms_json, state)
        VALUES (?, ?, ?, ?, 'unread')
        ON CONFLICT(subscription_id, item_id) DO NOTHING`)
        .run(subscriptionId, itemId, matchedAt, JSON.stringify(matchedTerms))
      return Number(res.changes ?? 0)
    },
    getHit(subscriptionId, itemId) {
      return db.prepare('SELECT * FROM subscription_hits WHERE subscription_id = ? AND item_id = ?').get(subscriptionId, itemId) ?? null
    },
    markHit(subscriptionId, itemId, state) {
      return db.prepare('UPDATE subscription_hits SET state = ? WHERE subscription_id = ? AND item_id = ?')
        .run(state, subscriptionId, itemId).changes
    },
    listHits({ subscriptionId = null, state = null, limit = 30, offset = 0 } = {}) {
      const where = ['ci.deleted_at IS NULL']
      const params = []
      if (subscriptionId) { where.push('h.subscription_id = ?'); params.push(subscriptionId) }
      if (state) { where.push('h.state = ?'); params.push(state) }
      const rows = db.prepare(`SELECT h.subscription_id, h.item_id, h.matched_at, h.matched_terms_json, h.state,
          s.name AS subscription_name, s.rule AS subscription_rule,
          ci.platform, ci.title, ci.summary, ci.url, ci.canonical_url, ci.author_name, ci.published_at, ci.fetched_at, ci.stats_json, ci.tags_json
        FROM subscription_hits h
        JOIN keyword_subscriptions s ON s.id = h.subscription_id
        JOIN content_items ci ON ci.id = h.item_id
        WHERE ${where.join(' AND ')}
        ORDER BY h.matched_at DESC, h.item_id ASC
        LIMIT ? OFFSET ?`).all(...params, limit, offset)
      const total = db.prepare(`SELECT COUNT(*) AS n
        FROM subscription_hits h
        JOIN content_items ci ON ci.id = h.item_id
        WHERE ${where.join(' AND ')}`).get(...params).n
      return { items: rows, total: Number(total) }
    },
    unreadCount({ subscriptionId = null } = {}) {
      if (subscriptionId) {
        return Number(db.prepare(`SELECT COUNT(*) AS n FROM subscription_hits h
          JOIN content_items ci ON ci.id = h.item_id
          WHERE h.subscription_id = ? AND h.state = 'unread' AND ci.deleted_at IS NULL`).get(subscriptionId).n)
      }
      return Number(db.prepare(`SELECT COUNT(*) AS n FROM subscription_hits h
        JOIN content_items ci ON ci.id = h.item_id
        WHERE h.state = 'unread' AND ci.deleted_at IS NULL`).get().n)
    },
    countHitsBySubscription() {
      const rows = db.prepare(`SELECT h.subscription_id,
          SUM(CASE WHEN h.state = 'unread' THEN 1 ELSE 0 END) AS unread_count,
          COUNT(*) AS total_count
        FROM subscription_hits h
        JOIN content_items ci ON ci.id = h.item_id
        WHERE ci.deleted_at IS NULL
        GROUP BY h.subscription_id`).all()
      return new Map(rows.map((r) => [r.subscription_id, { unread: Number(r.unread_count ?? 0), total: Number(r.total_count ?? 0) }]))
    },
  }
}
