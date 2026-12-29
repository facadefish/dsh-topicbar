-- 0003：素材被选题证据引用时禁止删除（数据库层 RESTRICT，防服务层绕过）。
-- SQLite 不能直接修改外键，重建 topic_evidence 并保留已有证据与唯一索引。
CREATE TABLE topic_evidence_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  topic_id TEXT NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  item_id TEXT REFERENCES content_items(id) ON DELETE CASCADE,
  material_id TEXT REFERENCES materials(id) ON DELETE RESTRICT,
  quote TEXT,
  weight REAL NOT NULL DEFAULT 1.0,
  CHECK ((item_id IS NOT NULL) + (material_id IS NOT NULL) = 1)
) STRICT;

INSERT INTO topic_evidence_new (id, topic_id, item_id, material_id, quote, weight)
  SELECT id, topic_id, item_id, material_id, quote, weight FROM topic_evidence;

DROP TABLE topic_evidence;
ALTER TABLE topic_evidence_new RENAME TO topic_evidence;

CREATE UNIQUE INDEX IF NOT EXISTS idx_evidence_item ON topic_evidence(topic_id, item_id) WHERE item_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_evidence_material ON topic_evidence(topic_id, material_id) WHERE material_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_evidence_topic ON topic_evidence(topic_id);
