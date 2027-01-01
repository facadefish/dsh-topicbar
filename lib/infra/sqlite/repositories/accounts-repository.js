// accounts / account_snapshots / account_works 仓储（M1 基础，M5 扩展）。
import { appendEvent } from './event-helper.js'

function parseMeta(raw) {
  if (!raw) return {}
  try {
    const v = JSON.parse(raw)
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {}
  } catch { return {} }
}

export function createAccountRepository(db) {
  function getById(id) { return db.prepare('SELECT * FROM accounts WHERE id = ?').get(id) ?? null }

  return {
    create(a) {
      const id = a.id ?? `${a.platform}:${a.nativeId ?? a.native_id}`
      db.prepare(`INSERT INTO accounts (id, platform, native_id, handle, display_name, avatar_path, is_self, group_name, login_state, last_sync_at, meta_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET handle=excluded.handle, display_name=excluded.display_name, avatar_path=excluded.avatar_path,
          is_self=excluded.is_self, group_name=excluded.group_name, login_state=excluded.login_state,
          last_sync_at=excluded.last_sync_at, meta_json=excluded.meta_json`).run(
        id, a.platform, a.nativeId ?? a.native_id ?? '', a.handle ?? null, a.displayName ?? a.display_name ?? null,
        a.avatarPath ?? a.avatar_path ?? null, a.isSelf ? 1 : 0, a.groupName ?? a.group_name ?? null,
        a.loginState ?? a.login_state ?? 'unverified', a.lastSyncAt ?? a.last_sync_at ?? null,
        a.meta ? JSON.stringify(a.meta) : (a.meta_json ?? null))
      appendEvent(db, { type: 'account.upsert', entityType: 'account', entityId: id, payload: { platform: a.platform } })
      return id
    },
    list({ role = null, platform = null, group = null } = {}) {
      const where = []
      const args = []
      if (role === 'my') where.push('is_self = 1')
      else if (role === 'benchmark') where.push('is_self = 0')
      if (platform) { where.push('platform = ?'); args.push(platform) }
      if (group !== null && group !== undefined) {
        if (group === '未分组' || group === '') where.push("(group_name IS NULL OR group_name = '')")
        else { where.push('group_name = ?'); args.push(group) }
      }
      const sql = `SELECT * FROM accounts${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY platform, id`
      return db.prepare(sql).all(...args)
    },
    getById,
    count() { return db.prepare('SELECT COUNT(*) AS n FROM accounts').get().n },
    update(id, patch = {}) {
      const current = getById(id)
      if (!current) return null
      const meta = patch.meta !== undefined ? patch.meta : parseMeta(current.meta_json)
      const next = {
        nativeId: patch.nativeId ?? patch.native_id ?? current.native_id,
        handle: patch.handle !== undefined ? patch.handle : current.handle,
        displayName: patch.displayName ?? patch.display_name ?? current.display_name,
        avatarPath: patch.avatarPath ?? patch.avatar_path ?? current.avatar_path,
        groupName: patch.groupName !== undefined ? patch.groupName : (patch.group_name !== undefined ? patch.group_name : current.group_name),
        loginState: patch.loginState ?? patch.login_state ?? current.login_state,
        lastSyncAt: patch.lastSyncAt !== undefined ? patch.lastSyncAt : (patch.last_sync_at !== undefined ? patch.last_sync_at : current.last_sync_at),
        meta,
      }
      db.prepare(`UPDATE accounts SET native_id=?, handle=?, display_name=?, avatar_path=?, group_name=?, login_state=?, last_sync_at=?, meta_json=? WHERE id=?`)
        .run(next.nativeId, next.handle ?? null, next.displayName ?? null, next.avatarPath ?? null, next.groupName ?? null,
          next.loginState ?? 'unverified', next.lastSyncAt ?? null, JSON.stringify(meta ?? {}), id)
      appendEvent(db, { type: 'account.update', entityType: 'account', entityId: id, payload: { platform: current.platform } })
      return getById(id)
    },
    remove(id) {
      const current = getById(id)
      if (!current) return false
      db.prepare('DELETE FROM accounts WHERE id = ?').run(id)
      appendEvent(db, { type: 'account.remove', entityType: 'account', entityId: id, payload: { platform: current.platform } })
      return true
    },
    addSnapshot({ accountId, capturedAt, followers = null, following = null, posts = null, likes = null, extra = null } = {}) {
      const at = capturedAt ?? new Date().toISOString()
      db.prepare(`INSERT INTO account_snapshots (account_id, captured_at, followers, following, posts, likes, extra_json)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(account_id, captured_at) DO UPDATE SET followers=excluded.followers, following=excluded.following,
          posts=excluded.posts, likes=excluded.likes, extra_json=excluded.extra_json`)
        .run(accountId, at, followers ?? null, following ?? null, posts ?? null, likes ?? null, extra ? JSON.stringify(extra) : null)
      appendEvent(db, { type: 'account.snapshot', entityType: 'account', entityId: accountId, payload: { capturedAt: at } })
      return at
    },
    listSnapshots(accountId, { limit = 90 } = {}) {
      const n = Number.isFinite(Number(limit)) && Number(limit) > 0 ? Math.min(Math.floor(Number(limit)), 365) : 90
      const rows = db.prepare('SELECT * FROM account_snapshots WHERE account_id = ? ORDER BY captured_at DESC LIMIT ?').all(accountId, n)
      return rows.reverse()
    },
    linkWork({ accountId, itemId, relation = 'work', now = new Date().toISOString() } = {}) {
      db.prepare(`INSERT INTO account_works (account_id, item_id, relation, first_seen_at, last_seen_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(account_id, item_id, relation) DO UPDATE SET last_seen_at=excluded.last_seen_at`)
        .run(accountId, itemId, relation, now, now)
      appendEvent(db, { type: 'account.work_link', entityType: 'account', entityId: accountId, payload: { itemId, relation } })
      return true
    },
    listWorks(accountId, { relation = 'work' } = {}) {
      return db.prepare(`SELECT ci.*, aw.account_id, aw.relation, aw.first_seen_at, aw.last_seen_at
        FROM account_works aw JOIN content_items ci ON ci.id = aw.item_id
        WHERE aw.account_id = ? AND aw.relation = ? AND ci.deleted_at IS NULL
        ORDER BY COALESCE(ci.published_at, ci.fetched_at) DESC, ci.id DESC`).all(accountId, relation)
    },
    listWorksByAccounts(accountIds, { relation = 'work', light = false } = {}) {
      const ids = [...new Set((Array.isArray(accountIds) ? accountIds : []).filter(Boolean))]
      if (!ids.length) return []
      const cols = light
        ? 'ci.id, ci.platform, ci.title, ci.url, ci.canonical_url, ci.published_at, ci.fetched_at, ci.stats_json, aw.account_id, aw.relation, aw.first_seen_at, aw.last_seen_at'
        : 'ci.*, aw.account_id, aw.relation, aw.first_seen_at, aw.last_seen_at'
      const rows = []
      const CHUNK = 500
      for (let i = 0; i < ids.length; i += CHUNK) {
        const slice = ids.slice(i, i + CHUNK)
        const ph = slice.map(() => '?').join(',')
        const part = db.prepare(`SELECT ${cols}
          FROM account_works aw JOIN content_items ci ON ci.id = aw.item_id
          WHERE aw.account_id IN (${ph}) AND aw.relation = ? AND ci.deleted_at IS NULL
          ORDER BY COALESCE(ci.published_at, ci.fetched_at) DESC, aw.account_id ASC, ci.id DESC`).all(...slice, relation)
        for (const r of part) rows.push(r)
      }
      return rows
    },
    countWorksByAccounts(accountIds, { relation = 'work' } = {}) {
      const out = new Map()
      const ids = [...new Set((Array.isArray(accountIds) ? accountIds : []).filter(Boolean))]
      if (!ids.length) return out
      const CHUNK = 500
      for (let i = 0; i < ids.length; i += CHUNK) {
        const slice = ids.slice(i, i + CHUNK)
        const ph = slice.map(() => '?').join(',')
        const rows = db.prepare(`SELECT aw.account_id, COUNT(*) AS n
          FROM account_works aw JOIN content_items ci ON ci.id = aw.item_id
          WHERE aw.account_id IN (${ph}) AND aw.relation = ? AND ci.deleted_at IS NULL
          GROUP BY aw.account_id`).all(...slice, relation)
        for (const r of rows) out.set(String(r.account_id), Number(r.n) || 0)
      }
      return out
    },
  }
}
