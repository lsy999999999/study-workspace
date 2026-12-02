-- 个人学习助手 · 索引策略：针对真实访问路径，不重复建立主键/UNIQUE已提供的索引
-- 依赖 01_schema.sql，先执行表定义。
BEGIN;

-- 列出某用户的课程项目；单纯user_id=条件可利用uq_study_project_user_name，但排序时本索引更适合。
CREATE INDEX idx_project_user_created ON study_project(user_id, created_at DESC);

-- 项目内按归档/置顶/更新顺序列出对话框。
CREATE INDEX idx_conversation_project_list ON conversation(project_id, is_archived, is_pinned DESC, updated_at DESC);

-- 查询对话历史：conversation_id + 发送时间倒序。按序号正序可用 uq_chat_message_sequence。
CREATE INDEX idx_message_conversation_sent ON chat_message(conversation_id, sent_at DESC, message_id DESC);

-- 项目内按资料类别、上传时间检索。
CREATE INDEX idx_material_project_category ON teaching_material(project_id, material_category, uploaded_at DESC);

-- 文件内快速定位PDF页/幻灯片；按片段序号查询已由复合主键覆盖。
CREATE INDEX idx_chunk_material_page ON material_chunk(material_id, page_or_slide_no);

-- 章节内列出知识点；项目+名称的查找已由uq_knowledge_point_project_name覆盖。
CREATE INDEX idx_point_project_chapter ON knowledge_point(project_id, chapter_name);

-- 列出项目级/对话框级学习档案的最新版本。
CREATE INDEX idx_profile_project_latest ON learning_profile(project_id, analysis_level, generated_at DESC);
CREATE INDEX idx_profile_scope_conversation ON profile_conversation_scope(conversation_id);

-- 复习计划、当天任务、题目、作答历史。
CREATE INDEX idx_review_plan_profile_start ON review_plan(profile_id, start_date DESC);
CREATE INDEX idx_review_task_plan_date ON review_task(plan_id, planned_date, completion_status);
CREATE INDEX idx_review_task_point ON review_task(knowledge_point_id);
CREATE INDEX idx_question_task ON practice_question(plan_id, task_no);
CREATE INDEX idx_attempt_user_recent ON answer_attempt(user_id, submitted_at DESC);
CREATE INDEX idx_attempt_question_recent ON answer_attempt(question_id, submitted_at DESC);

-- 图谱版本与对话框作用范围。
CREATE INDEX idx_graph_project_latest ON knowledge_graph(project_id, graph_level, generated_at DESC);
CREATE INDEX idx_graph_scope_conversation ON graph_conversation_scope(conversation_id);

-- 知识点 -> 消息/资料片段的反向检索：按消息/片段出发已由各复合主键覆盖。
CREATE INDEX idx_mkp_point_message ON message_knowledge_point(knowledge_point_id, message_id);
CREATE INDEX idx_ckp_point_chunk ON chunk_knowledge_point(knowledge_point_id, material_id, chunk_no);

-- 反向来源查找：被引用片段 -> 回答消息；回答内按顺序读引用已由uq_message_citation_order覆盖。
CREATE INDEX idx_citation_chunk_reverse ON message_citation(material_id, chunk_no);

-- 某知识点在不同档案中的评估。
CREATE INDEX idx_assessment_point_profile ON profile_knowledge_assessment(knowledge_point_id, profile_id);

-- 反向图谱节点、入边检索；图谱出边可由图谱边主键前缀覆盖。
CREATE INDEX idx_graph_node_point_graph ON graph_node(knowledge_point_id, graph_id);
CREATE INDEX idx_graph_edge_target ON graph_edge(graph_id, target_point_id);

COMMIT;
