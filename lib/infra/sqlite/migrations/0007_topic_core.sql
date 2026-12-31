-- 0007_topic_core.sql — v7 选题核心：领域（domains/domain_items）、选题-领域归属、创作者画像、
-- 账号分析缓存、选题评分快照列、素材来源列、证据三选一 + 复合外键 + 最少一条证据触发器。
-- 普通表 21 -> 26；旧表 keyword_subscriptions / subscription_hits 冻结只读，仅在此回填新表。

-- 创作者画像（单行，id 固定为 1）
CREATE TABLE IF NOT EXISTS creator_profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  positioning TEXT,
  audience TEXT,
  platforms_json TEXT,
  notes TEXT,
  onboarding_done INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

INSERT OR IGNORE INTO creator_profile (id, positioning, audience, platforms_json, notes, onboarding_done, created_at, updated_at)
  VALUES (1, NULL, NULL, NULL, NULL, 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));

-- 领域（取代 keyword_subscriptions；rule 为字面量词组规则，keywords 由规则派生）
CREATE TABLE IF NOT EXISTS domains (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  rule TEXT NOT NULL,
  keywords_json TEXT,
  platforms_json TEXT,
  auto_search INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  max_hits_per_run INTEGER,
  last_matched_at TEXT,
  last_attempt_at TEXT,
  last_searched_at TEXT,
  last_search_status TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

-- 领域命中流（合并来源：hot / search / read；空来源记 unknown）
CREATE TABLE IF NOT EXISTS domain_items (
  domain_id TEXT NOT NULL REFERENCES domains(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES content_items(id) ON DELETE CASCADE,
  origins_json TEXT NOT NULL DEFAULT '["unknown"]',
  first_seen_at TEXT NOT NULL,
  matched_terms_json TEXT,
  state TEXT NOT NULL DEFAULT 'unread' CHECK (state IN ('unread', 'read', 'saved', 'dismissed')),
  PRIMARY KEY (domain_id, item_id)
) STRICT;

CREATE INDEX IF NOT EXISTS idx_domain_items_item ON domain_items(item_id);

-- 选题-领域归属（manual 人工保留，auto 自动匹配重算）
CREATE TABLE IF NOT EXISTS topic_domains (
  topic_id TEXT NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  domain_id TEXT NOT NULL REFERENCES domains(id) ON DELETE CASCADE,
  source TEXT NOT NULL DEFAULT 'auto' CHECK (source IN ('manual', 'auto')),
  matched_at TEXT NOT NULL,
  PRIMARY KEY (topic_id, domain_id)
) STRICT;

CREATE INDEX IF NOT EXISTS idx_topic_domains_domain ON topic_domains(domain_id, topic_id);

-- 账号分析缓存（同步/删除账号时失效）
CREATE TABLE IF NOT EXISTS account_analyses (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  generated_at TEXT NOT NULL,
  sample_size INTEGER NOT NULL,
  summary_json TEXT NOT NULL
) STRICT;

-- topics 评分快照列：已有行视为 v1 评分（score_version=1），新行默认 v2。
ALTER TABLE topics ADD COLUMN reasons_json TEXT;
ALTER TABLE topics ADD COLUMN brief_json TEXT;
ALTER TABLE topics ADD COLUMN score_version INTEGER NOT NULL DEFAULT 2;
ALTER TABLE topics ADD COLUMN origin_json TEXT;
UPDATE topics SET score_version = 1;

CREATE INDEX IF NOT EXISTS idx_topics_created_at ON topics(created_at);

-- materials 来源列：general 普通素材 / own_article 我的历史文章。
ALTER TABLE materials ADD COLUMN origin TEXT NOT NULL DEFAULT 'general' CHECK (origin IN ('general', 'own_article'));
ALTER TABLE materials ADD COLUMN platform TEXT;
ALTER TABLE materials ADD COLUMN published_at TEXT;

CREATE INDEX IF NOT EXISTS idx_materials_origin ON materials(origin, created_at);

-- 重建 topic_evidence：三选一（item / material / work）+ 复合外键 RESTRICT + 全部索引 + 最少一条证据触发器。
CREATE TABLE topic_evidence_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  topic_id TEXT NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  item_id TEXT REFERENCES content_items(id) ON DELETE CASCADE,
  material_id TEXT REFERENCES materials(id) ON DELETE RESTRICT,
  account_id TEXT,
  work_item_id TEXT,
  work_relation TEXT,
  quote TEXT,
  weight REAL NOT NULL DEFAULT 1.0,
  CHECK ((item_id IS NOT NULL) + (material_id IS NOT NULL) + (work_item_id IS NOT NULL) = 1),
  CHECK (
    (work_item_id IS NULL AND account_id IS NULL AND work_relation IS NULL)
    OR (work_item_id IS NOT NULL AND account_id IS NOT NULL AND work_relation IS NOT NULL)
  ),
  FOREIGN KEY (account_id, work_item_id, work_relation)
    REFERENCES account_works(account_id, item_id, relation) ON DELETE RESTRICT
) STRICT;

INSERT INTO topic_evidence_new (id, topic_id, item_id, material_id, quote, weight)
  SELECT id, topic_id, item_id, material_id, quote, weight FROM topic_evidence;

DROP TABLE topic_evidence;
ALTER TABLE topic_evidence_new RENAME TO topic_evidence;

CREATE UNIQUE INDEX IF NOT EXISTS idx_evidence_item ON topic_evidence(topic_id, item_id) WHERE item_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_evidence_material ON topic_evidence(topic_id, material_id) WHERE material_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_evidence_work ON topic_evidence(topic_id, account_id, work_item_id, work_relation) WHERE work_item_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_evidence_work_ref ON topic_evidence(account_id, work_item_id, work_relation) WHERE work_item_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_evidence_item_ref ON topic_evidence(item_id) WHERE item_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_evidence_material_ref ON topic_evidence(material_id) WHERE material_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_evidence_topic ON topic_evidence(topic_id);

-- 直接删除选题的最后一条证据（含删除被引用内容导致的级联删除）时拦截；
-- 删除选题本身时父行已不存在，EXISTS 为假，不拦截级联清理。
CREATE TRIGGER IF NOT EXISTS trg_evidence_min_one
BEFORE DELETE ON topic_evidence
WHEN EXISTS (SELECT 1 FROM topics WHERE id = OLD.topic_id)
  AND (SELECT COUNT(*) FROM topic_evidence WHERE topic_id = OLD.topic_id) <= 1
BEGIN
  SELECT RAISE(ABORT, 'topic must keep at least one evidence');
END;

-- 回填 domains（来自 keyword_subscriptions；旧表冻结保留）
INSERT INTO domains (id, name, rule, keywords_json, platforms_json, auto_search, enabled, max_hits_per_run,
  last_matched_at, last_attempt_at, last_searched_at, last_search_status, created_at, updated_at)
  SELECT id,
    COALESCE(NULLIF(name, ''), rule),
    rule,
    NULL,
    platforms_json,
    0,
    enabled,
    max_hits_per_run,
    last_matched_at,
    NULL,
    NULL,
    NULL,
    created_at,
    updated_at
  FROM keyword_subscriptions;

-- 回填 domain_items（来自 subscription_hits；origins_json 按 sources.kind ∈ hot/read/search 去重排序，account 不计入，空则 unknown）
INSERT INTO domain_items (domain_id, item_id, origins_json, first_seen_at, matched_terms_json, state)
  SELECT h.subscription_id,
    h.item_id,
    COALESCE(
      (SELECT '[' || group_concat('"' || k || '"', ',') || ']'
        FROM (
          SELECT 'hot' AS k
            WHERE EXISTS (SELECT 1 FROM content_item_sources cis JOIN sources s ON s.id = cis.source_id
              WHERE cis.item_id = h.item_id AND s.kind = 'hot')
          UNION ALL
          SELECT 'read'
            WHERE EXISTS (SELECT 1 FROM content_item_sources cis JOIN sources s ON s.id = cis.source_id
              WHERE cis.item_id = h.item_id AND s.kind = 'read')
          UNION ALL
          SELECT 'search'
            WHERE EXISTS (SELECT 1 FROM content_item_sources cis JOIN sources s ON s.id = cis.source_id
              WHERE cis.item_id = h.item_id AND s.kind = 'search')
        ) kinds),
      '["unknown"]'
    ),
    h.matched_at,
    h.matched_terms_json,
    h.state
  FROM subscription_hits h;
