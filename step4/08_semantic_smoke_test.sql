-- 语义向量功能测试：需先执行06_semantic_search.sql；所有改动ROLLBACK。
BEGIN;
INSERT INTO app_user (user_id, username, password_hash, email)
VALUES (8100001, 'sa_vector_test', 'test-hash-not-for-production', 'vector@example.invalid');
INSERT INTO study_project (project_id, user_id, project_name)
VALUES (8200001, 8100001, '向量检索测试');
INSERT INTO teaching_material (material_id,project_id,material_name,original_filename,storage_path,file_format,file_size_bytes,file_hash)
VALUES (8300001,8200001,'测试讲义','test.pdf','materials/test.pdf','pdf',100,repeat('c',64));
INSERT INTO material_chunk (material_id, chunk_no, chunk_content)
VALUES (8300001,1,'数据库的主键和外键');

-- 构造一个1024维测试向量，第1维1，其余0；仅用来验证维度/索引/检索SQL，不具有语义含义。
UPDATE material_chunk SET
  embedding = ('[' || array_to_string(ARRAY[1.0::real] || array_fill(0.0::real,ARRAY[1023]), ',') || ']')::vector(1024),
  embedding_model = 'synthetic-test-1024'
WHERE material_id=8300001 AND chunk_no=1;

DO $$
DECLARE matched INTEGER;
BEGIN
  SELECT count(*) INTO matched FROM (
    SELECT ch.material_id, ch.chunk_no
    FROM material_chunk ch JOIN teaching_material tm USING (material_id)
    WHERE tm.project_id=8200001 AND ch.embedding_model='synthetic-test-1024'
    ORDER BY ch.embedding <=> ('[' || array_to_string(ARRAY[1.0::real] || array_fill(0.0::real,ARRAY[1023]), ',') || ']')::vector(1024)
    LIMIT 3
  ) q;
  IF matched <> 1 THEN RAISE EXCEPTION 'FAIL: semantic lookup count %', matched; END IF;
END;
$$;

-- 更新正文必须清空旧向量。
UPDATE material_chunk SET chunk_content='关系规范化与索引' WHERE material_id=8300001 AND chunk_no=1;
DO $$
BEGIN
  IF EXISTS(SELECT 1 FROM material_chunk WHERE material_id=8300001 AND chunk_no=1 AND embedding IS NOT NULL)
  THEN RAISE EXCEPTION 'FAIL: stale embedding not invalidated'; END IF;
END;
$$;
SELECT 'OK: pgvector DDL, semantic query and stale embedding invalidation checks' AS result;
ROLLBACK;
