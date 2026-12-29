-- 0005：选题关键词显式持久化，避免重开编辑或证据增删重算时丢失用户关键词。
-- 历史数据与显式空数组在应用层按标题分词回退；score_json 保持 PRD 固定五维结构。
ALTER TABLE topics ADD COLUMN keywords_json TEXT;
