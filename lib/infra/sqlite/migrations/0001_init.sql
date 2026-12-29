-- 0001_init.sql — TopicBar 初始 schema（17 普通表 + 2 FTS 虚表）。
-- 唯一真源：docs/ARCHITECTURE.md §5.2/§5.3。历史迁移不可修改。
CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  checksum TEXT NOT NULL,
  applied_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY,
  platform TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('hot','search','read','account')),
  category TEXT,
  name TEXT NOT NULL,
  auth TEXT NOT NULL CHECK (auth IN ('none','cookie','login','api_key')),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)),
  rate_profile TEXT NOT NULL,
  config_json TEXT,
  last_success_at TEXT,
  last_error_at TEXT,
  error_count INTEGER NOT NULL DEFAULT 0
) STRICT;

CREATE TABLE IF NOT EXISTS content_items (
  id TEXT PRIMARY KEY,
  platform TEXT NOT NULL,
  native_id TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('article','video','note','post','answer','thread','page')),
  url TEXT NOT NULL,
  canonical_url TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT,
  body_md TEXT,
  author_id TEXT,
  author_name TEXT,
  author_avatar TEXT,
  published_at TEXT,
  fetched_at TEXT NOT NULL,
  cover_path TEXT,
  stats_json TEXT,
  tags_json TEXT,
  content_hash TEXT NOT NULL,
  dedupe_group TEXT,
  raw_json TEXT,
  deleted_at TEXT
) STRICT;

CREATE INDEX IF NOT EXISTS idx_items_platform ON content_items(platform, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_items_hash ON content_items(content_hash);
CREATE INDEX IF NOT EXISTS idx_items_dedupe ON content_items(dedupe_group);

CREATE TABLE IF NOT EXISTS metrics_snapshots (
  item_id TEXT NOT NULL REFERENCES content_items(id) ON DELETE CASCADE,
  captured_at TEXT NOT NULL,
  views INTEGER,
  likes INTEGER,
  comments INTEGER,
  shares INTEGER,
  favorites INTEGER,
  danmaku INTEGER,
  extra_json TEXT,
  PRIMARY KEY (item_id, captured_at)
) STRICT;

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  platform TEXT NOT NULL,
  native_id TEXT NOT NULL,
  handle TEXT,
  display_name TEXT,
  avatar_path TEXT,
  is_self INTEGER NOT NULL DEFAULT 0 CHECK (is_self IN (0,1)),
  group_name TEXT,
  login_state TEXT NOT NULL DEFAULT 'unverified'
    CHECK (login_state IN ('logged_in','logged_out','expired','unverified')),
  last_sync_at TEXT,
  meta_json TEXT
) STRICT;

CREATE TABLE IF NOT EXISTS account_snapshots (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  captured_at TEXT NOT NULL,
  followers INTEGER,
  following INTEGER,
  posts INTEGER,
  likes INTEGER,
  extra_json TEXT,
  PRIMARY KEY (account_id, captured_at)
) STRICT;

CREATE TABLE IF NOT EXISTS account_works (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES content_items(id) ON DELETE CASCADE,
  relation TEXT NOT NULL DEFAULT 'work' CHECK (relation IN ('work','favorite','like')),
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  PRIMARY KEY (account_id, item_id, relation)
) STRICT;

CREATE TABLE IF NOT EXISTS materials (
  id TEXT PRIMARY KEY,
  item_id TEXT REFERENCES content_items(id) ON DELETE SET NULL,
  type TEXT NOT NULL CHECK (type IN ('link','text','image','file')),
  title TEXT NOT NULL,
  text_content TEXT,                 -- 纯文本素材正文或文件提取文本
  note TEXT,
  source_url TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS material_assets (
  material_id TEXT NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
  path TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  mime TEXT,
  bytes INTEGER,
  kind TEXT NOT NULL CHECK (kind IN ('cover','media','content','attachment')),
  PRIMARY KEY (material_id, path)
) STRICT;

CREATE TABLE IF NOT EXISTS tags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  color TEXT
) STRICT;

CREATE TABLE IF NOT EXISTS material_tags (
  material_id TEXT NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
  tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (material_id, tag_id)
) STRICT;

CREATE TABLE IF NOT EXISTS topics (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  angle TEXT,
  audience TEXT,
  platform TEXT,
  score_json TEXT,
  status TEXT NOT NULL DEFAULT 'idea'
    CHECK (status IN ('idea','researching','ready','used','archived')),
  rationale TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS topic_evidence (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  topic_id TEXT NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
  item_id TEXT REFERENCES content_items(id) ON DELETE CASCADE,
  material_id TEXT REFERENCES materials(id) ON DELETE CASCADE,
  quote TEXT,
  weight REAL NOT NULL DEFAULT 1.0,
  CHECK ((item_id IS NOT NULL) + (material_id IS NOT NULL) = 1)
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_evidence_item ON topic_evidence(topic_id, item_id) WHERE item_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_evidence_material ON topic_evidence(topic_id, material_id) WHERE material_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_evidence_topic ON topic_evidence(topic_id);

CREATE TABLE IF NOT EXISTS fetch_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_id TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  status TEXT NOT NULL CHECK (status IN ('running','ok','partial','error')),
  items_count INTEGER NOT NULL DEFAULT 0,
  error_code TEXT,
  error_message TEXT,
  duration_ms INTEGER
) STRICT;

-- 内容与来源的关联：同一内容可来自热榜/搜索/账号作品，多来源均可查
CREATE TABLE IF NOT EXISTS content_item_sources (
  item_id TEXT NOT NULL REFERENCES content_items(id) ON DELETE CASCADE,
  source_id TEXT NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  fetch_run_id INTEGER REFERENCES fetch_runs(id) ON DELETE SET NULL,
  rank INTEGER,
  PRIMARY KEY (item_id, source_id)
) STRICT;

CREATE INDEX IF NOT EXISTS idx_cis_source ON content_item_sources(source_id, last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_cis_run ON content_item_sources(fetch_run_id, item_id);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  payload_json TEXT,
  created_at TEXT NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS idx_events_entity ON events(entity_type, entity_id, created_at);

-- FTS5 虚表与同步触发器（ARCHITECTURE §5.3）
CREATE VIRTUAL TABLE IF NOT EXISTS content_fts USING fts5(
  title, summary, body_md, author_name,
  content='content_items', content_rowid='rowid',
  tokenize='trigram'
);

CREATE VIRTUAL TABLE IF NOT EXISTS material_fts USING fts5(
  title, note, text_content,
  content='materials', content_rowid='rowid',
  tokenize='trigram'
);

CREATE TRIGGER IF NOT EXISTS content_items_ai AFTER INSERT ON content_items BEGIN
  INSERT INTO content_fts(rowid, title, summary, body_md, author_name) VALUES (new.rowid, new.title, new.summary, new.body_md, new.author_name);
END;
CREATE TRIGGER IF NOT EXISTS content_items_ad AFTER DELETE ON content_items BEGIN
  INSERT INTO content_fts(content_fts, rowid, title, summary, body_md, author_name) VALUES ('delete', old.rowid, old.title, old.summary, old.body_md, old.author_name);
END;
CREATE TRIGGER IF NOT EXISTS content_items_au AFTER UPDATE ON content_items BEGIN
  INSERT INTO content_fts(content_fts, rowid, title, summary, body_md, author_name) VALUES ('delete', old.rowid, old.title, old.summary, old.body_md, old.author_name);
  INSERT INTO content_fts(rowid, title, summary, body_md, author_name) VALUES (new.rowid, new.title, new.summary, new.body_md, new.author_name);
END;

CREATE TRIGGER IF NOT EXISTS materials_ai AFTER INSERT ON materials BEGIN
  INSERT INTO material_fts(rowid, title, note, text_content) VALUES (new.rowid, new.title, new.note, new.text_content);
END;
CREATE TRIGGER IF NOT EXISTS materials_ad AFTER DELETE ON materials BEGIN
  INSERT INTO material_fts(material_fts, rowid, title, note, text_content) VALUES ('delete', old.rowid, old.title, old.note, old.text_content);
END;
CREATE TRIGGER IF NOT EXISTS materials_au AFTER UPDATE ON materials BEGIN
  INSERT INTO material_fts(material_fts, rowid, title, note, text_content) VALUES ('delete', old.rowid, old.title, old.note, old.text_content);
  INSERT INTO material_fts(rowid, title, note, text_content) VALUES (new.rowid, new.title, new.note, new.text_content);
END;
