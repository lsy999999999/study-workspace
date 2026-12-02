-- 个人学习助手 · 中文语义级检索: pgvector 向量存储与索引（PostgreSQL 17+）
-- 运行条件：管理员已为当前PostgreSQL服务器安装pgvector扩展文件。
-- 在01/02/03执行后，在study_assistant数据库执行本文件。
-- 已选用Qwen3-Embedding-0.6B，Ollama模型ID：qwen3-embedding:0.6b，固定输出1024维。
-- 本文件不产生向量；后端调用Ollama /api/embed，将1024维结果写入embedding列，模型标识写入embedding_model。
-- 保留原21张表，只给消息、资料片段添加4个派生物理属性。
BEGIN;
CREATE EXTENSION IF NOT EXISTS vector;

ALTER TABLE chat_message
    ADD COLUMN embedding vector(1024),
    ADD COLUMN embedding_model VARCHAR(120),
    ADD CONSTRAINT ck_chat_message_embedding_pair
      CHECK ((embedding IS NULL) = (embedding_model IS NULL)),
    ADD CONSTRAINT ck_chat_message_embedding_model_nonempty
      CHECK (embedding_model IS NULL OR length(btrim(embedding_model)) > 0);

ALTER TABLE material_chunk
    ADD COLUMN embedding vector(1024),
    ADD COLUMN embedding_model VARCHAR(120),
    ADD CONSTRAINT ck_material_chunk_embedding_pair
      CHECK ((embedding IS NULL) = (embedding_model IS NULL)),
    ADD CONSTRAINT ck_material_chunk_embedding_model_nonempty
      CHECK (embedding_model IS NULL OR length(btrim(embedding_model)) > 0);

-- cosine距离：越小越相近。HNSW为近似最近邻索引，不保证100%召回。
CREATE INDEX idx_chat_message_embedding_hnsw
    ON chat_message USING hnsw (embedding vector_cosine_ops)
    WHERE embedding IS NOT NULL;
CREATE INDEX idx_material_chunk_embedding_hnsw
    ON material_chunk USING hnsw (embedding vector_cosine_ops)
    WHERE embedding IS NOT NULL;

-- 当文本变化时失效原向量，防止以旧向量检索新正文。
CREATE FUNCTION sa_invalidate_content_embedding() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_TABLE_NAME = 'chat_message' AND NEW.message_content IS DISTINCT FROM OLD.message_content THEN
       NEW.embedding := NULL;
       NEW.embedding_model := NULL;
    ELSIF TG_TABLE_NAME = 'material_chunk' AND NEW.chunk_content IS DISTINCT FROM OLD.chunk_content THEN
       NEW.embedding := NULL;
       NEW.embedding_model := NULL;
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER trg_chat_message_embedding_stale
    BEFORE UPDATE OF message_content ON chat_message
    FOR EACH ROW EXECUTE FUNCTION sa_invalidate_content_embedding();
CREATE TRIGGER trg_material_chunk_embedding_stale
    BEFORE UPDATE OF chunk_content ON material_chunk
    FOR EACH ROW EXECUTE FUNCTION sa_invalidate_content_embedding();
COMMIT;
