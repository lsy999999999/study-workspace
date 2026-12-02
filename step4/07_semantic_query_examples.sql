-- 语义检索查询模板（SQL examples; 不在部署时直接执行）
-- $1: 应用层调用embedding模型生成的1024维查询向量，例如'[0.1,...]'
-- $2: 已认证的当前用户id  $3: 项目id  $4: embedding_model  $5: Top K数量
-- 应用层必须用参数化绑定，不允许拼接用户输入的SQL。

-- 1) 同一项目的教学资料片段语义检索
SELECT ch.material_id, ch.chunk_no, ch.chunk_content, ch.page_or_slide_no,
       tm.material_name, (ch.embedding <=> $1::vector(1024)) AS cosine_distance
FROM material_chunk ch
JOIN teaching_material tm ON tm.material_id = ch.material_id
JOIN study_project p ON p.project_id = tm.project_id
WHERE p.user_id = $2
  AND p.project_id = $3
  AND ch.embedding_model = $4
  AND ch.embedding IS NOT NULL
ORDER BY ch.embedding <=> $1::vector(1024)
LIMIT $5;

-- 2) 同一项目的历史对话语义检索
SELECT m.message_id, m.conversation_id, m.message_title, m.message_content,
       m.sent_at, (m.embedding <=> $1::vector(1024)) AS cosine_distance
FROM chat_message m
JOIN conversation c ON c.conversation_id = m.conversation_id
JOIN study_project p ON p.project_id = c.project_id
WHERE p.user_id = $2
  AND p.project_id = $3
  AND m.embedding_model = $4
  AND m.embedding IS NOT NULL
ORDER BY m.embedding <=> $1::vector(1024)
LIMIT $5;

-- 规模较小、严格需要项目内精确Top K时，建议用MATERIALIZED CTE在过滤后计算距离。
-- 数据量大时，可使用HNSW + 项目过滤，并通过EXPLAIN ANALYZE评估选择率与召回；
-- 严格隔离的多租户场景不要以向量近似检索代替后端用户授权判断。
