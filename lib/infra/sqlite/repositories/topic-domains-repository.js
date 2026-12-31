// topic_domains 仓储（v7）：选题—领域归属（manual 人工保留 / auto 自动匹配）。
import { chunkArray } from '../sql-utils.js'

export function createTopicDomainRepository(db) {
  return {
    listByTopic(topicId) {
      return db.prepare('SELECT * FROM topic_domains WHERE topic_id = ? ORDER BY domain_id ASC').all(topicId)
    },
    listByTopics(topicIds) {
      const ids = [...new Set((topicIds ?? []).filter(Boolean))]
      if (!ids.length) return []
      const out = []
      for (const chunk of chunkArray(ids)) {
        out.push(...db.prepare(`SELECT * FROM topic_domains WHERE topic_id IN (${chunk.map(() => '?').join(', ')})
          ORDER BY topic_id ASC, domain_id ASC`).all(...chunk))
      }
      return out
    },
    // 人工归属：删除不在集合中的 manual 行；其余 UPSERT 为 manual。
    setManual(topicId, domainIds, nowIso) {
      const ids = [...new Set((domainIds ?? []).filter(Boolean))]
      const existingManual = db.prepare("SELECT domain_id FROM topic_domains WHERE topic_id = ? AND source = 'manual'").all(topicId).map((r) => r.domain_id)
      const keep = new Set(ids)
      for (const old of existingManual) {
        if (!keep.has(old)) db.prepare('DELETE FROM topic_domains WHERE topic_id = ? AND domain_id = ?').run(topicId, old)
      }
      const upsert = db.prepare(`INSERT INTO topic_domains (topic_id, domain_id, source, matched_at) VALUES (?, ?, 'manual', ?)
        ON CONFLICT(topic_id, domain_id) DO UPDATE SET source = 'manual', matched_at = excluded.matched_at`)
      for (const domainId of ids) upsert.run(topicId, domainId, nowIso)
      return ids.length
    },
    // 自动归属：删除不在集合中的 auto 行；命中行 UPSERT（人工行保留 manual，不降级）。
    replaceAuto(topicId, domainIds, nowIso) {
      const ids = [...new Set((domainIds ?? []).filter(Boolean))]
      const existingAuto = db.prepare("SELECT domain_id FROM topic_domains WHERE topic_id = ? AND source = 'auto'").all(topicId).map((r) => r.domain_id)
      const keep = new Set(ids)
      for (const old of existingAuto) {
        if (!keep.has(old)) db.prepare('DELETE FROM topic_domains WHERE topic_id = ? AND domain_id = ?').run(topicId, old)
      }
      const upsert = db.prepare(`INSERT INTO topic_domains (topic_id, domain_id, source, matched_at) VALUES (?, ?, 'auto', ?)
        ON CONFLICT(topic_id, domain_id) DO UPDATE SET matched_at = excluded.matched_at,
          source = CASE WHEN topic_domains.source = 'manual' THEN 'manual' ELSE 'auto' END`)
      for (const domainId of ids) upsert.run(topicId, domainId, nowIso)
      return ids.length
    },
    countRecentTopicsByDomains(domainIds, sinceIso, excludeTopicId = null) {
      const ids = [...new Set((domainIds ?? []).filter(Boolean))]
      if (!ids.length) return 0
      // INDEXED BY pins the intended plan: topics via created_at range + domain membership via idx_topic_domains_domain.
      const params = [sinceIso]
      let exclude = ''
      if (excludeTopicId) { exclude = ' AND t.id <> ?'; params.push(excludeTopicId) }
      params.push(...ids)
      const row = db.prepare(`SELECT COUNT(DISTINCT t.id) AS n
        FROM topics t INDEXED BY idx_topics_created_at
        WHERE t.created_at >= ? AND t.status <> 'archived'${exclude}
          AND t.id IN (SELECT td.topic_id FROM topic_domains td INDEXED BY idx_topic_domains_domain
            WHERE td.domain_id IN (${ids.map(() => '?').join(', ')}))`)
        .get(...params)
      return Number(row?.n ?? 0)
    },
    listDomainLastTopicAt() {
      return db.prepare(`SELECT td.domain_id, MAX(t.created_at) AS last_topic_at
        FROM topic_domains td JOIN topics t ON t.id = td.topic_id
        WHERE t.status <> 'archived'
        GROUP BY td.domain_id ORDER BY td.domain_id ASC`).all()
    },
  }
}
