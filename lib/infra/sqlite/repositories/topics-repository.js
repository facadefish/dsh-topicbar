// topics / topic_evidence 仓储（M1 基础，M4 扩展，0005 增 keywords_json，0007 增评分快照/领域归属/三类证据）。
import { appendEvent } from './event-helper.js'
import { chunkArray } from '../sql-utils.js'

function toJsonOrNull(v) {
  if (v === undefined) return undefined
  if (v === null) return null
  return typeof v === 'string' ? v : JSON.stringify(v)
}

export function createTopicRepository(db) {
  return {
    create(t) {
      const now = new Date().toISOString()
      const id = t.id ?? globalThis.crypto.randomUUID()
      const keywordsJson = t.keywords !== undefined
        ? (Array.isArray(t.keywords) ? JSON.stringify(t.keywords) : null)
        : (t.keywords_json ?? null)
      const reasonsJson = t.reasons !== undefined ? toJsonOrNull(t.reasons) : (t.reasons_json ?? null)
      const briefJson = t.brief !== undefined ? toJsonOrNull(t.brief) : (t.brief_json ?? null)
      const originJson = t.origin !== undefined ? toJsonOrNull(t.origin) : (t.origin_json ?? null)
      const scoreVersion = t.scoreVersion ?? t.score_version ?? 2
      const status = t.status ?? 'idea'
      db.prepare(`INSERT INTO topics (id, title, angle, audience, platform, score_json, keywords_json, status, rationale,
          reasons_json, brief_json, score_version, origin_json, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, t.title ?? '', t.angle ?? null, t.audience ?? null,
          t.platform ?? null, t.score ? JSON.stringify(t.score) : null, keywordsJson, status, t.rationale ?? null,
          reasonsJson ?? null, briefJson ?? null, scoreVersion, originJson ?? null,
          t.createdAt ?? now, t.updatedAt ?? now)
      appendEvent(db, { type: 'topic.create', entityType: 'topic', entityId: id, payload: { title: t.title ?? '' } })
      if (status === 'used') {
        appendEvent(db, { type: 'topic.status', entityType: 'topic', entityId: id, payload: { status: 'used', from: null, via: 'create' } })
      }
      return id
    },
    getById(id) { return db.prepare('SELECT * FROM topics WHERE id = ?').get(id) ?? null },
    list({ limit = 50, offset = 0, status = null, platform = null, from = null, to = null } = {}) {
      const where = []
      const params = []
      if (status) { where.push('status = ?'); params.push(status) }
      if (platform) { where.push('platform = ?'); params.push(platform) }
      if (from) { where.push('created_at >= ?'); params.push(String(from)) }
      if (to) { where.push('created_at <= ?'); params.push(String(to)) }
      const sql = where.length ? ` WHERE ${where.join(' AND ')}` : ''
      return db.prepare(`SELECT * FROM topics${sql} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`).all(...params, limit, offset)
    },
    count() { return db.prepare('SELECT COUNT(*) AS n FROM topics').get().n },
    listAllIds() {
      return db.prepare('SELECT id FROM topics ORDER BY created_at DESC, id DESC').all().map((r) => r.id)
    },
    delete(id) {
      // 只删 topics 父行；topic_evidence / topic_domains 由外键级联清理，触发器 EXISTS topics 条件不拦截。
      const changes = db.prepare('DELETE FROM topics WHERE id = ?').run(id).changes
      if (changes > 0) appendEvent(db, { type: 'topic.delete', entityType: 'topic', entityId: id })
      return changes
    },
    updateStatus(id, status) {
      db.prepare('UPDATE topics SET status = ?, updated_at = ? WHERE id = ?').run(status, new Date().toISOString(), id)
      appendEvent(db, { type: 'topic.status', entityType: 'topic', entityId: id, payload: { status } })
    },
    // events 中 type='topic.status' 且 payload.status=? 的最近 created_at；无记录返回 null。
    lastStatusEventAt(topicId, status) {
      const row = db.prepare(`SELECT created_at FROM events
        WHERE type = 'topic.status' AND entity_type = 'topic' AND entity_id = ?
          AND json_extract(payload_json, '$.status') = ?
        ORDER BY created_at DESC, id DESC LIMIT 1`).get(topicId, status)
      return row?.created_at ?? null
    },
    updateScore(id, score, extra = {}) {
      const sets = ['score_json = ?', 'updated_at = ?']
      const params = [score ? JSON.stringify(score) : null, new Date().toISOString()]
      if (extra.reasons !== undefined || extra.reasons_json !== undefined) {
        sets.push('reasons_json = ?')
        params.push(extra.reasons !== undefined ? toJsonOrNull(extra.reasons) : extra.reasons_json)
      }
      if (extra.brief !== undefined || extra.brief_json !== undefined) {
        sets.push('brief_json = ?')
        params.push(extra.brief !== undefined ? toJsonOrNull(extra.brief) : extra.brief_json)
      }
      if (extra.scoreVersion !== undefined || extra.score_version !== undefined) {
        sets.push('score_version = ?')
        params.push(extra.scoreVersion ?? extra.score_version)
      }
      db.prepare(`UPDATE topics SET ${sets.join(', ')} WHERE id = ?`).run(...params, id)
    },
    update(id, f = {}) {
      const row = this.getById(id)
      if (!row) return 0
      const keywordsJson = f.keywords !== undefined
        ? (Array.isArray(f.keywords) ? JSON.stringify(f.keywords) : null)
        : (f.keywords_json !== undefined ? f.keywords_json : row.keywords_json)
      const reasonsJson = f.reasons !== undefined ? toJsonOrNull(f.reasons)
        : (f.reasons_json !== undefined ? f.reasons_json : row.reasons_json)
      const briefJson = f.brief !== undefined ? toJsonOrNull(f.brief)
        : (f.brief_json !== undefined ? f.brief_json : row.brief_json)
      const originJson = f.origin !== undefined ? toJsonOrNull(f.origin)
        : (f.origin_json !== undefined ? f.origin_json : row.origin_json)
      const scoreVersion = f.score_version === undefined ? row.score_version : f.score_version
      const res = db.prepare(`UPDATE topics SET title = ?, angle = ?, audience = ?, platform = ?, keywords_json = ?,
          rationale = ?, reasons_json = ?, brief_json = ?, score_version = ?, origin_json = ?, updated_at = ? WHERE id = ?`)
        .run(f.title ?? row.title, f.angle === undefined ? row.angle : f.angle, f.audience === undefined ? row.audience : f.audience,
          f.platform === undefined ? row.platform : f.platform, keywordsJson ?? null,
          f.rationale === undefined ? row.rationale : f.rationale,
          reasonsJson ?? null, briefJson ?? null, scoreVersion, originJson ?? null,
          new Date().toISOString(), id)
      return res.changes
    },
    addEvidence(topicId, e = {}) {
      const r = db.prepare(`INSERT INTO topic_evidence (topic_id, item_id, material_id, account_id, work_item_id, work_relation, quote, weight)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(topicId, e.itemId ?? e.item_id ?? null, e.materialId ?? e.material_id ?? null,
          e.accountId ?? e.account_id ?? null, e.workItemId ?? e.work_item_id ?? null,
          e.workRelation ?? e.work_relation ?? null, e.quote ?? null, e.weight ?? 1.0)
      appendEvent(db, { type: 'topic.evidence', entityType: 'topic', entityId: topicId, payload: { evidenceId: Number(r.lastInsertRowid) } })
      return Number(r.lastInsertRowid)
    },
    countEvidenceByMaterial(materialId) {
      return db.prepare('SELECT COUNT(*) AS n FROM topic_evidence WHERE material_id = ?').get(materialId)?.n ?? 0
    },
    countEvidence(topicId) {
      return db.prepare('SELECT COUNT(*) AS n FROM topic_evidence WHERE topic_id = ?').get(topicId)?.n ?? 0
    },
    countEvidenceByTopics(topicIds = null) {
      const out = {}
      if (topicIds === null || topicIds === undefined) {
        for (const r of db.prepare('SELECT topic_id, COUNT(*) AS n FROM topic_evidence GROUP BY topic_id').all()) {
          out[r.topic_id] = Number(r.n) || 0
        }
        return out
      }
      const ids = [...new Set(topicIds.filter(Boolean))]
      if (!ids.length) return out
      for (const chunk of chunkArray(ids)) {
        const rows = db.prepare(`SELECT topic_id, COUNT(*) AS n FROM topic_evidence WHERE topic_id IN (${chunk.map(() => '?').join(', ')}) GROUP BY topic_id`).all(...chunk)
        for (const r of rows) out[r.topic_id] = Number(r.n) || 0
      }
      return out
    },
    lastStatusEventAtByTopics(status, topicIds = null) {
      const out = {}
      if (topicIds === null || topicIds === undefined) {
        const rows = db.prepare(`SELECT entity_id, MAX(created_at) AS latest_at FROM events
          WHERE type = 'topic.status' AND entity_type = 'topic'
            AND json_extract(payload_json, '$.status') = ?
          GROUP BY entity_id`).all(status)
        for (const r of rows) {
          if (r.entity_id && r.latest_at) out[r.entity_id] = r.latest_at
        }
        return out
      }
      const ids = [...new Set(topicIds.filter(Boolean))]
      if (!ids.length) return out
      for (const chunk of chunkArray(ids)) {
        const rows = db.prepare(`SELECT entity_id, MAX(created_at) AS latest_at FROM events
          WHERE type = 'topic.status' AND entity_type = 'topic'
            AND json_extract(payload_json, '$.status') = ?
            AND entity_id IN (${chunk.map(() => '?').join(', ')})
          GROUP BY entity_id`).all(status, ...chunk)
        for (const r of rows) {
          if (r.entity_id && r.latest_at) out[r.entity_id] = r.latest_at
        }
      }
      return out
    },
    getEvidence(topicId, evidenceId) {
      return db.prepare('SELECT * FROM topic_evidence WHERE topic_id = ? AND id = ?').get(topicId, evidenceId) ?? null
    },
    // 新签名 updateEvidence(id, {quote, weight})；兼容旧签名 (topicId, evidenceId, patch)。
    updateEvidence(idOrTopicId, patchOrEvidenceId, maybePatch) {
      let row
      let patch
      if (typeof patchOrEvidenceId === 'number') {
        row = db.prepare('SELECT * FROM topic_evidence WHERE topic_id = ? AND id = ?').get(idOrTopicId, patchOrEvidenceId)
        patch = maybePatch ?? {}
      } else {
        row = db.prepare('SELECT * FROM topic_evidence WHERE id = ?').get(idOrTopicId)
        patch = patchOrEvidenceId ?? {}
      }
      if (!row) return null
      db.prepare('UPDATE topic_evidence SET quote = ?, weight = ? WHERE id = ?')
        .run(patch.quote === undefined ? row.quote : patch.quote, patch.weight === undefined ? row.weight : patch.weight, row.id)
      appendEvent(db, { type: 'topic.evidence.update', entityType: 'topic', entityId: row.topic_id, payload: { evidenceId: row.id } })
      return db.prepare('SELECT * FROM topic_evidence WHERE id = ?').get(row.id)
    },
    // 新签名 removeEvidence(id)；兼容旧签名 (topicId, evidenceId)。最后一条证据由触发器兜底拦截。
    removeEvidence(idOrTopicId, evidenceId) {
      let row
      if (evidenceId === undefined) {
        row = db.prepare('SELECT * FROM topic_evidence WHERE id = ?').get(idOrTopicId)
      } else {
        row = db.prepare('SELECT * FROM topic_evidence WHERE topic_id = ? AND id = ?').get(idOrTopicId, evidenceId)
      }
      if (!row) return 0
      const changes = db.prepare('DELETE FROM topic_evidence WHERE id = ?').run(row.id).changes
      if (changes > 0) {
        appendEvent(db, { type: 'topic.evidence.remove', entityType: 'topic', entityId: row.topic_id, payload: { evidenceId: row.id } })
      }
      return changes
    },
    listEvidence(topicId) { return db.prepare('SELECT * FROM topic_evidence WHERE topic_id = ? ORDER BY id').all(topicId) },
    listEvidenceByTopics(topicIds) {
      const ids = [...new Set((topicIds ?? []).filter(Boolean))]
      const map = new Map()
      if (!ids.length) return map
      for (const chunk of chunkArray(ids)) {
        const rows = db.prepare(`SELECT * FROM topic_evidence WHERE topic_id IN (${chunk.map(() => '?').join(', ')}) ORDER BY id`).all(...chunk)
        for (const r of rows) {
          if (!map.has(r.topic_id)) map.set(r.topic_id, [])
          map.get(r.topic_id).push(r)
        }
      }
      return map
    },
    listAllEvidence() {
      return db.prepare('SELECT * FROM topic_evidence ORDER BY topic_id ASC, id ASC').all()
    },
    listEvidenceByAccount(accountId, { workItemId = null, workRelation = null } = {}) {
      // work_item_id IS NOT NULL is implied by the schema CHECK for work evidence and keeps the partial idx_evidence_work_ref usable.
      const where = ['account_id = ?', 'work_item_id IS NOT NULL']
      const params = [accountId]
      if (workItemId) { where.push('work_item_id = ?'); params.push(workItemId) }
      if (workRelation) { where.push('work_relation = ?'); params.push(workRelation) }
      return db.prepare(`SELECT * FROM topic_evidence WHERE ${where.join(' AND ')} ORDER BY id ASC`).all(...params)
    },
  }
}
