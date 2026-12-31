// 0007 迁移钩子：在 0007 SQL 之后、写入 schema_migrations 之前于同一事务内执行。
// 对已有选题按证据文本与领域规则做确定性匹配，写入 topic_domains(source='auto')；幂等。
import { parseSubscriptionRule, matchSubscription } from '../../../domain/signals.js'

function joinText(...parts) {
  return parts.filter((p) => typeof p === 'string' && p.trim() !== '').join(' ')
}

// item / work 证据口径：content_items 的 title + summary + body_md + tags_json
function itemToMatchItem(item) {
  return {
    title: item.title,
    summary: item.summary,
    body_md: joinText(item.body_md, item.tags_json),
    author_name: item.author_name ?? null,
    platform: item.platform ?? null,
    deleted_at: item.deleted_at ?? null,
  }
}

// material 证据口径：materials 的 title + text_content + note
function materialToMatchItem(material) {
  return {
    title: material.title,
    summary: material.text_content,
    body_md: material.note,
    author_name: null,
    platform: material.platform ?? null,
    deleted_at: null,
  }
}

/**
 * 对已有选题回填领域自动归属（幂等：已有 (topic_id, domain_id) 行不覆盖，人工行不受影响）。
 * @returns {{scanned:number, matched:number}}
 */
export function backfillTopicDomains(db, { now = new Date().toISOString() } = {}) {
  const domains = db.prepare('SELECT * FROM domains WHERE enabled = 1 ORDER BY id ASC').all()
  if (!domains.length) return { scanned: 0, matched: 0 }

  const matchers = []
  for (const d of domains) {
    let rule
    try {
      rule = parseSubscriptionRule(d.rule)
    } catch {
      continue // 历史脏规则跳过，不阻塞迁移
    }
    matchers.push({ domain: d, subscription: { id: d.id, rule, platforms_json: d.platforms_json, enabled: d.enabled } })
  }
  if (!matchers.length) return { scanned: 0, matched: 0 }

  const getItem = db.prepare('SELECT * FROM content_items WHERE id = ?')
  const getMaterial = db.prepare('SELECT * FROM materials WHERE id = ?')
  const listEvidence = db.prepare('SELECT * FROM topic_evidence WHERE topic_id = ? ORDER BY id ASC')
  const insertLink = db.prepare(`INSERT INTO topic_domains (topic_id, domain_id, source, matched_at)
    VALUES (?, ?, 'auto', ?)
    ON CONFLICT(topic_id, domain_id) DO NOTHING`)

  const topics = db.prepare('SELECT id FROM topics ORDER BY created_at ASC, id ASC').all()
  let matchedTopics = 0
  for (const topic of topics) {
    const evidence = listEvidence.all(topic.id)
    if (!evidence.length) continue
    const matchedDomains = new Set()
    for (const ev of evidence) {
      let matchItem = null
      if (ev.item_id) {
        const item = getItem.get(ev.item_id)
        if (item) matchItem = itemToMatchItem(item)
      } else if (ev.material_id) {
        const material = getMaterial.get(ev.material_id)
        if (material) matchItem = materialToMatchItem(material)
      } else if (ev.work_item_id) {
        const item = getItem.get(ev.work_item_id)
        if (item) matchItem = itemToMatchItem(item)
      }
      if (!matchItem) continue
      for (const { domain, subscription } of matchers) {
        if (matchedDomains.has(domain.id)) continue
        if (matchSubscription(matchItem, subscription)) matchedDomains.add(domain.id)
      }
    }
    for (const domainId of matchedDomains) {
      const res = insertLink.run(topic.id, domainId, now)
      if (res.changes > 0) matchedTopics += 1
    }
  }
  return { scanned: topics.length, matched: matchedTopics }
}

export function up(db) {
  return backfillTopicDomains(db)
}
