-- 0004：跨平台同 content_hash 归同一 dedupe_group；回填历史行。
UPDATE content_items
SET dedupe_group = content_hash
WHERE content_hash IS NOT NULL AND content_hash <> ''
  AND (dedupe_group IS NULL OR dedupe_group = '');
