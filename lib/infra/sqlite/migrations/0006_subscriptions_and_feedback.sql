-- 0006_subscriptions_and_feedback.sql — 关键词订阅推送收件箱 + 创作者反馈账本 + 三态偏好规则（STRICT）。
-- 普通表 17 -> 21；历史迁移 0001-0005 不可修改。

CREATE TABLE IF NOT EXISTS keyword_subscriptions (
  id TEXT PRIMARY KEY CHECK (length(trim(id)) > 0),
  name TEXT,
  rule TEXT NOT NULL CHECK (length(trim(rule)) > 0),
  platforms_json TEXT,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)),
  max_hits_per_run INTEGER CHECK (max_hits_per_run IS NULL OR max_hits_per_run > 0),
  last_matched_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS idx_subscriptions_enabled ON keyword_subscriptions(enabled, updated_at DESC);

CREATE TABLE IF NOT EXISTS subscription_hits (
  subscription_id TEXT NOT NULL REFERENCES keyword_subscriptions(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES content_items(id) ON DELETE CASCADE,
  matched_at TEXT NOT NULL,
  matched_terms_json TEXT,
  state TEXT NOT NULL DEFAULT 'unread' CHECK (state IN ('unread','read','saved','dismissed')),
  PRIMARY KEY (subscription_id, item_id)
) STRICT;

CREATE INDEX IF NOT EXISTS idx_sub_hits_item ON subscription_hits(item_id);
CREATE INDEX IF NOT EXISTS idx_sub_hits_sub_state ON subscription_hits(subscription_id, state, matched_at DESC, item_id);
CREATE INDEX IF NOT EXISTS idx_sub_hits_state ON subscription_hits(state, matched_at DESC, subscription_id, item_id);

CREATE TABLE IF NOT EXISTS creator_signals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dedupe_key TEXT,
  item_id TEXT REFERENCES content_items(id) ON DELETE SET NULL,
  material_id TEXT REFERENCES materials(id) ON DELETE SET NULL,
  topic_id TEXT REFERENCES topics(id) ON DELETE SET NULL,
  action TEXT NOT NULL CHECK (action IN ('save','adopt','edit','tag','dismiss','mark_used')),
  terms_json TEXT,
  note TEXT,
  created_at TEXT NOT NULL
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_creator_signals_dedupe ON creator_signals(dedupe_key) WHERE dedupe_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_creator_signals_item ON creator_signals(item_id) WHERE item_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_creator_signals_material ON creator_signals(material_id) WHERE material_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_creator_signals_topic ON creator_signals(topic_id) WHERE topic_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_creator_signals_created ON creator_signals(created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS preference_rules (
  id TEXT PRIMARY KEY CHECK (length(trim(id)) > 0),
  facet TEXT NOT NULL CHECK (facet IN ('keyword','author','tag','platform')),
  value TEXT NOT NULL CHECK (length(trim(value)) > 0),
  scope TEXT NOT NULL DEFAULT '*' CHECK (length(trim(scope)) > 0),
  stance TEXT NOT NULL CHECK (stance IN ('boost','demote','hide')),
  note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (facet, value, scope)
) STRICT;

CREATE INDEX IF NOT EXISTS idx_preference_rules_scope ON preference_rules(scope, stance, facet);
