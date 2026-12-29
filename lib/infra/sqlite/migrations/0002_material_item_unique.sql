-- 0002_material_item_unique.sql — 每个内容条目最多一条素材（item_id 部分唯一索引）。
-- 先合并历史上可能存在的重复素材：保留最早 id 的素材行，字段按去重拼接保留，子表引用迁到保留行后删重复。
CREATE TEMP TABLE _material_dupes AS
SELECT m.id AS dup_id,
       (SELECT k.id FROM materials k
         WHERE k.item_id = m.item_id
         ORDER BY k.created_at ASC, k.id ASC LIMIT 1) AS keep_id
  FROM materials m
 WHERE m.item_id IS NOT NULL
   AND m.id <> (SELECT k.id FROM materials k
                 WHERE k.item_id = m.item_id
                 ORDER BY k.created_at ASC, k.id ASC LIMIT 1);

INSERT OR IGNORE INTO material_assets (material_id, path, sha256, mime, bytes, kind)
SELECT d.keep_id, a.path, a.sha256, a.mime, a.bytes, a.kind
  FROM material_assets a JOIN _material_dupes d ON a.material_id = d.dup_id;
DELETE FROM material_assets WHERE material_id IN (SELECT dup_id FROM _material_dupes);

INSERT OR IGNORE INTO material_tags (material_id, tag_id)
SELECT d.keep_id, t.tag_id
  FROM material_tags t JOIN _material_dupes d ON t.material_id = d.dup_id;
DELETE FROM material_tags WHERE material_id IN (SELECT dup_id FROM _material_dupes);

-- 合并重复素材的文本字段：所有不同正文/备注以分隔线拼接，多个来源 URL 以 ' | ' 拼接，保留最新 updated_at。
-- 不能只挑「最早一行」：否则晚录入的正文、备注和来源会永久丢失。
UPDATE materials AS m
   SET text_content = (
         SELECT group_concat(q.t, char(10) || char(10) || '---' || char(10) || char(10))
           FROM (SELECT DISTINCT x.text_content AS t
                   FROM materials x
                  WHERE x.item_id = m.item_id
                    AND x.text_content IS NOT NULL
                    AND trim(x.text_content) <> ''
                  ORDER BY x.created_at, x.id) q
       ),
       note = (
         SELECT group_concat(q.t, char(10) || char(10) || '---' || char(10) || char(10))
           FROM (SELECT DISTINCT x.note AS t
                   FROM materials x
                  WHERE x.item_id = m.item_id
                    AND x.note IS NOT NULL
                    AND trim(x.note) <> ''
                  ORDER BY x.created_at, x.id) q
       ),
       source_url = (
         SELECT group_concat(q.u, ' | ')
           FROM (SELECT DISTINCT x.source_url AS u
                   FROM materials x
                  WHERE x.item_id = m.item_id
                    AND x.source_url IS NOT NULL
                    AND trim(x.source_url) <> ''
                  ORDER BY x.created_at, x.id) q
       ),
       updated_at = (SELECT MAX(x.updated_at) FROM materials x WHERE x.item_id = m.item_id)
 WHERE m.id IN (SELECT keep_id FROM _material_dupes);

-- 同 topic 下重复素材的证据不能因 UNIQUE(topic,material) 冲突被丢弃：
-- 不同 quote 去重后以分隔线拼接为一条，weight 取 MAX，保留最小 id 的 evidence 行。
CREATE TEMP TABLE _evidence_scoped AS
SELECT e.id AS id,
       e.topic_id AS topic_id,
       COALESCE(d.keep_id, e.material_id) AS keep_id,
       e.quote AS quote,
       e.weight AS weight
  FROM topic_evidence e
  LEFT JOIN _material_dupes d ON e.material_id = d.dup_id
 WHERE e.material_id IS NOT NULL
   AND (e.material_id IN (SELECT dup_id FROM _material_dupes)
        OR e.material_id IN (SELECT keep_id FROM _material_dupes));

CREATE TEMP TABLE _evidence_merge AS
SELECT s.keep_id AS keep_id,
       s.topic_id AS topic_id,
       MIN(s.id) AS target_id,
       (SELECT group_concat(q.quote, char(10) || char(10) || '---' || char(10) || char(10))
          FROM (SELECT DISTINCT x.quote AS quote
                  FROM _evidence_scoped x
                 WHERE x.keep_id = s.keep_id
                   AND x.topic_id = s.topic_id
                   AND x.quote IS NOT NULL
                   AND trim(x.quote) <> '') q) AS quote,
       MAX(s.weight) AS weight
  FROM _evidence_scoped s
 GROUP BY s.keep_id, s.topic_id;

DELETE FROM topic_evidence
 WHERE id IN (SELECT id FROM _evidence_scoped)
   AND id NOT IN (SELECT target_id FROM _evidence_merge);

UPDATE topic_evidence
   SET material_id = (SELECT m.keep_id FROM _evidence_merge m WHERE m.target_id = topic_evidence.id),
       quote = (SELECT m.quote FROM _evidence_merge m WHERE m.target_id = topic_evidence.id),
       weight = (SELECT m.weight FROM _evidence_merge m WHERE m.target_id = topic_evidence.id)
 WHERE id IN (SELECT target_id FROM _evidence_merge);

DROP TABLE _evidence_merge;
DROP TABLE _evidence_scoped;

DELETE FROM materials WHERE id IN (SELECT dup_id FROM _material_dupes);
DROP TABLE _material_dupes;

CREATE UNIQUE INDEX IF NOT EXISTS idx_materials_item_unique
  ON materials(item_id) WHERE item_id IS NOT NULL;
