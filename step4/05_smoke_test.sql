-- 可重复冒烟测试：21张表各插入至少一条合法数据，验证重复引用、典型拒绝场景及级联删除。
-- 运行前确保执行了01/02/03。本文件的全部数据在最后ROLLBACK，不会永久写入。
-- 请在用于测试的专用数据库执行；若ID与真实记录冲突请调整下方测试ID。
BEGIN;

INSERT INTO app_user(user_id,username,password_hash,email)
VALUES (91001,'sa_test_alice','$argon2id$example-not-a-real-hash','alice.test@example.invalid'),
       (91002,'sa_test_bob','$argon2id$example-not-a-real-hash','bob.test@example.invalid');
INSERT INTO study_project(project_id,user_id,project_name)
VALUES (92001,91001,'测试-数据库'),(92002,91002,'测试-金融');
INSERT INTO conversation(conversation_id,project_id,conversation_title)
VALUES (93001,92001,'第1章'),(93002,92002,'第2章');
INSERT INTO chat_message(message_id,conversation_id,parent_message_id,message_role,message_content,sequence_no)
VALUES (94001,93001,NULL,'user','什么是SQL?',1),
       (94002,93001,94001,'assistant','SQL是结构化查询语言。',2),
       (94003,93002,NULL,'user','什么是CAPM?',1);
INSERT INTO teaching_material(material_id,project_id,material_name,original_filename,storage_path,file_format,file_size_bytes,file_hash)
VALUES (95001,92001,'数据库讲义','db.pdf','materials/92001/aa/test.pdf','pdf',100,repeat('a',64)),
       (95002,92002,'金融讲义','finance.pdf','materials/92002/bb/test.pdf','pdf',100,repeat('b',64));
INSERT INTO material_chunk(material_id,chunk_no,page_or_slide_no,chunk_content)
VALUES (95001,1,1,'SQL知识'),(95002,1,1,'CAPM知识');
INSERT INTO knowledge_point(knowledge_point_id,project_id,point_name)
VALUES (96001,92001,'SQL'),(96002,92001,'关系代数'),(96003,92002,'CAPM');
INSERT INTO learning_profile(profile_id,project_id,analysis_level,overall_summary)
VALUES (97001,92001,'project','综合学习分析'),(97002,92001,'conversation','对话学习分析');
INSERT INTO profile_conversation_scope(profile_id,conversation_id) VALUES (97002,93001);
INSERT INTO review_plan(plan_id,profile_id,plan_name,start_date,end_date)
VALUES (98001,97001,'本月复习','2026-11-01','2026-12-01');
INSERT INTO review_task(plan_id,task_no,knowledge_point_id,planned_date,task_type)
VALUES (98001,1,96001,'2026-11-24','practice');
INSERT INTO practice_question(question_id,plan_id,task_no,question_type,question_text)
VALUES (99001,98001,1,'short_answer','SQL是什么？');
INSERT INTO answer_attempt(attempt_id,question_id,user_id,user_answer)
VALUES (99501,99001,91001,'结构化查询语言');
INSERT INTO knowledge_graph(graph_id,project_id,graph_level,graph_title)
VALUES (100001,92001,'project','项目图谱'),(100002,92001,'conversation','会话图谱');
INSERT INTO graph_conversation_scope(graph_id,conversation_id) VALUES (100002,93001);
INSERT INTO message_knowledge_point(message_id,knowledge_point_id) VALUES (94001,96001);
INSERT INTO message_citation(message_id,material_id,chunk_no,quoted_text,display_order)
VALUES (94002,95001,1,'SQL知识',1), (94002,95001,1,'SQL知识再次引用',2);
INSERT INTO chunk_knowledge_point(material_id,chunk_no,knowledge_point_id)
VALUES (95001,1,96001);
INSERT INTO profile_knowledge_assessment(profile_id,knowledge_point_id)
VALUES (97001,96001);
INSERT INTO graph_node(graph_id,knowledge_point_id,display_order)
VALUES (100001,96001,1),(100001,96002,2);
INSERT INTO graph_edge(graph_id,source_point_id,target_point_id,relation_type)
VALUES (100001,96001,96002,'related_to');

-- 用户明确允许重复引用相同片段；相同消息+片段，两条不同显示顺序应被接受。
DO $$
BEGIN
  IF (SELECT COUNT(*) FROM message_citation
      WHERE message_id=94002 AND material_id=95001 AND chunk_no=1) <> 2 THEN
      RAISE EXCEPTION 'FAIL: repeated citations were not stored';
  END IF;
END;
$$;

-- 下面四个反例必须失败。如果任何一条反例被接受，会使整个测试抛出异常。
DO $$
DECLARE rejected BOOLEAN;
BEGIN
    rejected := FALSE;
    BEGIN
        INSERT INTO message_knowledge_point(message_id, knowledge_point_id) VALUES (94001,96003);
    EXCEPTION WHEN OTHERS THEN rejected := TRUE;
    END;
    IF NOT rejected THEN RAISE EXCEPTION 'FAIL: cross-project message topic was accepted'; END IF;

    rejected := FALSE;
    BEGIN
        INSERT INTO message_citation(message_id,material_id,chunk_no,quoted_text,display_order)
        VALUES (94001,95001,1,'SQL知识',2);
    EXCEPTION WHEN OTHERS THEN rejected := TRUE;
    END;
    IF NOT rejected THEN RAISE EXCEPTION 'FAIL: user message citation was accepted'; END IF;

    rejected := FALSE;
    BEGIN
        INSERT INTO graph_edge(graph_id,source_point_id,target_point_id,relation_type)
        VALUES (100001,96001,96003,'related_to');
    EXCEPTION WHEN OTHERS THEN rejected := TRUE;
    END;
    IF NOT rejected THEN RAISE EXCEPTION 'FAIL: edge to a node outside graph was accepted'; END IF;

    rejected := FALSE;
    BEGIN
        INSERT INTO review_task(plan_id,task_no,knowledge_point_id,planned_date,task_type)
        VALUES (98001,2,96003,'2026-11-25','practice');
    EXCEPTION WHEN OTHERS THEN rejected := TRUE;
    END;
    IF NOT rejected THEN RAISE EXCEPTION 'FAIL: cross-project review task was accepted'; END IF;
END;
$$;

-- 额外测试：删除对话时连带删除该对话的专属学习档案/知识图谱，保留项目级记录。
DELETE FROM conversation WHERE conversation_id=93001;
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM learning_profile WHERE profile_id=97002)
 OR EXISTS(SELECT 1 FROM knowledge_graph WHERE graph_id=100002)
 OR EXISTS(SELECT 1 FROM chat_message WHERE conversation_id=93001)
 THEN RAISE EXCEPTION 'FAIL: scoped assets were not cascaded'; END IF;
 IF NOT EXISTS(SELECT 1 FROM learning_profile WHERE profile_id=97001)
 THEN RAISE EXCEPTION 'FAIL: unrelated project profile was removed'; END IF;
END;
$$;
-- 删除整个账号将删除所属项目、资料、知识点、复习训练与回答引用。
DELETE FROM app_user WHERE user_id=91001;
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM study_project WHERE user_id=91001)
 OR EXISTS(SELECT 1 FROM teaching_material WHERE project_id=92001)
 OR EXISTS(SELECT 1 FROM knowledge_point WHERE project_id=92001)
 OR EXISTS(SELECT 1 FROM learning_profile WHERE project_id=92001)
 OR EXISTS(SELECT 1 FROM knowledge_graph WHERE project_id=92001)
 OR EXISTS(SELECT 1 FROM message_citation WHERE message_id=94002)
 THEN RAISE EXCEPTION 'FAIL: account data was not deleted'; END IF;
 IF NOT EXISTS(SELECT 1 FROM study_project WHERE project_id=92002)
 THEN RAISE EXCEPTION 'FAIL: another users project was accidentally deleted'; END IF;
END;
$$;

-- 立刻执行延迟约束检查，确认档案与图谱的限定关系合法。
SET CONSTRAINTS ALL IMMEDIATE;
SELECT 'OK: all 21 tables can be populated; representative invalid links were rejected' AS result;
ROLLBACK;
