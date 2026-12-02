-- 【可选】PostgreSQL pg_trgm 模糊匹配加速。需要安装了pg_trgm扩展且账号有CREATE权限。
-- 该索引适合LIKE/ILIKE包含查询；中文分词、语义检索效果仍需实际测试。
-- 不执行本文件，不影响21张表的创建、约束和通常的查询。
BEGIN;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX idx_message_content_trgm ON chat_message USING GIN (message_content gin_trgm_ops);
CREATE INDEX idx_message_title_trgm   ON chat_message USING GIN (message_title gin_trgm_ops);
CREATE INDEX idx_chunk_content_trgm   ON material_chunk USING GIN (chunk_content gin_trgm_ops);
COMMIT;
