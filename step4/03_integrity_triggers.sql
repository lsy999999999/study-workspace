-- 个人学习助手 · 跨表业务完整性（PostgreSQL 17+）
-- 执行顺序：01_schema.sql -> 02_indexes.sql -> 03_integrity_triggers.sql
-- 保留原21表结构；除原有一致性约束外，支持删除对话框时同步清理限定档案/图谱。
BEGIN;

-- A. 保护业务归属关系：禁止随意移动原本已有归属的记录。
-- 这些更新如果允许，将使既有多对多关联变成“跨项目”。归属变更应通过显式迁移流程处理。
CREATE FUNCTION sa_reject_ownership_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Protected ownership fields cannot be changed in %. Use an explicit migration.', TG_TABLE_NAME;
END;
$$;

CREATE TRIGGER trg_project_owner_immutable BEFORE UPDATE OF user_id ON study_project
FOR EACH ROW WHEN (OLD.user_id IS DISTINCT FROM NEW.user_id)
EXECUTE FUNCTION sa_reject_ownership_change();

CREATE TRIGGER trg_conversation_project_immutable BEFORE UPDATE OF project_id ON conversation
FOR EACH ROW WHEN (OLD.project_id IS DISTINCT FROM NEW.project_id)
EXECUTE FUNCTION sa_reject_ownership_change();

CREATE TRIGGER trg_message_scope_immutable BEFORE UPDATE OF conversation_id, message_role ON chat_message
FOR EACH ROW WHEN (OLD.conversation_id IS DISTINCT FROM NEW.conversation_id OR OLD.message_role IS DISTINCT FROM NEW.message_role)
EXECUTE FUNCTION sa_reject_ownership_change();

CREATE TRIGGER trg_material_project_immutable BEFORE UPDATE OF project_id ON teaching_material
FOR EACH ROW WHEN (OLD.project_id IS DISTINCT FROM NEW.project_id)
EXECUTE FUNCTION sa_reject_ownership_change();

CREATE TRIGGER trg_point_project_immutable BEFORE UPDATE OF project_id ON knowledge_point
FOR EACH ROW WHEN (OLD.project_id IS DISTINCT FROM NEW.project_id)
EXECUTE FUNCTION sa_reject_ownership_change();

CREATE TRIGGER trg_profile_project_immutable BEFORE UPDATE OF project_id ON learning_profile
FOR EACH ROW WHEN (OLD.project_id IS DISTINCT FROM NEW.project_id)
EXECUTE FUNCTION sa_reject_ownership_change();

CREATE TRIGGER trg_plan_profile_immutable BEFORE UPDATE OF profile_id ON review_plan
FOR EACH ROW WHEN (OLD.profile_id IS DISTINCT FROM NEW.profile_id)
EXECUTE FUNCTION sa_reject_ownership_change();

CREATE TRIGGER trg_question_task_immutable BEFORE UPDATE OF plan_id, task_no ON practice_question
FOR EACH ROW WHEN (OLD.plan_id IS DISTINCT FROM NEW.plan_id OR OLD.task_no IS DISTINCT FROM NEW.task_no)
EXECUTE FUNCTION sa_reject_ownership_change();

CREATE TRIGGER trg_graph_project_immutable BEFORE UPDATE OF project_id ON knowledge_graph
FOR EACH ROW WHEN (OLD.project_id IS DISTINCT FROM NEW.project_id)
EXECUTE FUNCTION sa_reject_ownership_change();

CREATE TRIGGER trg_profile_scope_id_immutable BEFORE UPDATE OF profile_id ON profile_conversation_scope
FOR EACH ROW WHEN (OLD.profile_id IS DISTINCT FROM NEW.profile_id)
EXECUTE FUNCTION sa_reject_ownership_change();

CREATE TRIGGER trg_graph_scope_id_immutable BEFORE UPDATE OF graph_id ON graph_conversation_scope
FOR EACH ROW WHEN (OLD.graph_id IS DISTINCT FROM NEW.graph_id)
EXECUTE FUNCTION sa_reject_ownership_change();

-- A2. 自动维护更新时间。聊天消息新增时刷新会话更新时间。
CREATE FUNCTION sa_touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at := CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$;
CREATE TRIGGER trg_touch_project_updated BEFORE UPDATE ON study_project
FOR EACH ROW EXECUTE FUNCTION sa_touch_updated_at();
CREATE TRIGGER trg_touch_conversation_updated BEFORE UPDATE ON conversation
FOR EACH ROW EXECUTE FUNCTION sa_touch_updated_at();

CREATE FUNCTION sa_touch_conversation_from_message() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE conversation
    SET updated_at = GREATEST(updated_at, NEW.sent_at)
    WHERE conversation_id = NEW.conversation_id;
    RETURN NULL;
END;
$$;
CREATE TRIGGER trg_touch_conversation_on_message
AFTER INSERT ON chat_message FOR EACH ROW
EXECUTE FUNCTION sa_touch_conversation_from_message();

-- B. 父消息存在时，必须属于同一个对话框；并禁止递归形成回复环。
CREATE FUNCTION sa_check_parent_message() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    parent_conversation BIGINT;
    is_cycle BOOLEAN;
BEGIN
    IF NEW.parent_message_id IS NULL THEN
        RETURN NEW;
    END IF;
    SELECT conversation_id INTO parent_conversation
    FROM chat_message WHERE message_id = NEW.parent_message_id;
    IF parent_conversation IS NULL OR parent_conversation <> NEW.conversation_id THEN
        RAISE EXCEPTION 'Parent message % must be in conversation %', NEW.parent_message_id, NEW.conversation_id;
    END IF;
    WITH RECURSIVE chain AS (
      SELECT m.message_id, m.parent_message_id, ARRAY[m.message_id] AS visited
      FROM chat_message m WHERE m.message_id = NEW.parent_message_id
      UNION ALL
      SELECT m.message_id, m.parent_message_id, chain.visited || m.message_id
      FROM chat_message m
      JOIN chain ON m.message_id = chain.parent_message_id
      WHERE NOT (m.message_id = ANY(chain.visited))
    )
    SELECT EXISTS (SELECT 1 FROM chain WHERE message_id = NEW.message_id)
    INTO is_cycle;
    IF is_cycle THEN
        RAISE EXCEPTION 'Reply chain cannot contain a cycle: message %', NEW.message_id;
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER trg_check_parent_message
BEFORE INSERT OR UPDATE OF parent_message_id ON chat_message
FOR EACH ROW EXECUTE FUNCTION sa_check_parent_message();

-- C. 项目级档案必须没有限定行；对话框级档案必须恰有一行，且同项目。
-- 延迟到事务提交检查，允许一个事务中先插入档案、再插入限定行。
CREATE FUNCTION sa_check_profile_scope() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    the_id BIGINT;
    parent_project BIGINT;
    the_level VARCHAR(20);
    scope_conversation BIGINT;
    scope_project BIGINT;
BEGIN
    IF TG_OP = 'DELETE' THEN the_id := OLD.profile_id;
    ELSE the_id := NEW.profile_id;
    END IF;
    SELECT project_id, analysis_level INTO parent_project, the_level
    FROM learning_profile WHERE profile_id = the_id;
    IF NOT FOUND THEN RETURN NULL; END IF;
    SELECT s.conversation_id, c.project_id INTO scope_conversation, scope_project
    FROM profile_conversation_scope s
    JOIN conversation c ON c.conversation_id = s.conversation_id
    WHERE s.profile_id = the_id;
    IF the_level = 'project' AND scope_conversation IS NOT NULL THEN
        RAISE EXCEPTION 'Project-level profile % must have no conversation scope', the_id;
    ELSIF the_level = 'conversation' AND scope_conversation IS NULL THEN
        RAISE EXCEPTION 'Conversation-level profile % must have exactly one conversation scope', the_id;
    ELSIF scope_conversation IS NOT NULL AND parent_project <> scope_project THEN
        RAISE EXCEPTION 'Profile % and scoped conversation belong to different projects', the_id;
    END IF;
    RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER ctr_profile_scope_on_profile
AFTER INSERT OR UPDATE ON learning_profile
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
EXECUTE FUNCTION sa_check_profile_scope();
CREATE CONSTRAINT TRIGGER ctr_profile_scope_on_link
AFTER INSERT OR UPDATE OR DELETE ON profile_conversation_scope
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
EXECUTE FUNCTION sa_check_profile_scope();

-- D. 图谱作用范围：规则与档案相同。
CREATE FUNCTION sa_check_graph_scope() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    the_id BIGINT;
    parent_project BIGINT;
    the_level VARCHAR(20);
    scope_conversation BIGINT;
    scope_project BIGINT;
BEGIN
    IF TG_OP = 'DELETE' THEN the_id := OLD.graph_id;
    ELSE the_id := NEW.graph_id;
    END IF;
    SELECT project_id, graph_level INTO parent_project, the_level
    FROM knowledge_graph WHERE graph_id = the_id;
    IF NOT FOUND THEN RETURN NULL; END IF;
    SELECT s.conversation_id, c.project_id INTO scope_conversation, scope_project
    FROM graph_conversation_scope s
    JOIN conversation c ON c.conversation_id = s.conversation_id
    WHERE s.graph_id = the_id;
    IF the_level = 'project' AND scope_conversation IS NOT NULL THEN
        RAISE EXCEPTION 'Project-level graph % must have no conversation scope', the_id;
    ELSIF the_level = 'conversation' AND scope_conversation IS NULL THEN
        RAISE EXCEPTION 'Conversation-level graph % must have exactly one conversation scope', the_id;
    ELSIF scope_conversation IS NOT NULL AND parent_project <> scope_project THEN
        RAISE EXCEPTION 'Graph % and scoped conversation belong to different projects', the_id;
    END IF;
    RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER ctr_graph_scope_on_graph
AFTER INSERT OR UPDATE ON knowledge_graph
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
EXECUTE FUNCTION sa_check_graph_scope();
CREATE CONSTRAINT TRIGGER ctr_graph_scope_on_link
AFTER INSERT OR UPDATE OR DELETE ON graph_conversation_scope
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
EXECUTE FUNCTION sa_check_graph_scope();

-- E. 关联表不得跨项目。归属列已被A节禁止跨项目更新。
CREATE FUNCTION sa_check_link_projects() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    left_project BIGINT;
    right_project BIGINT;
BEGIN
    CASE TG_TABLE_NAME
      WHEN 'message_knowledge_point' THEN
        SELECT c.project_id INTO left_project
        FROM chat_message m JOIN conversation c ON c.conversation_id = m.conversation_id
        WHERE m.message_id = NEW.message_id;
        SELECT k.project_id INTO right_project FROM knowledge_point k WHERE k.knowledge_point_id = NEW.knowledge_point_id;
      WHEN 'chunk_knowledge_point' THEN
        SELECT tm.project_id INTO left_project FROM teaching_material tm WHERE tm.material_id = NEW.material_id;
        SELECT k.project_id INTO right_project FROM knowledge_point k WHERE k.knowledge_point_id = NEW.knowledge_point_id;
      WHEN 'profile_knowledge_assessment' THEN
        SELECT p.project_id INTO left_project FROM learning_profile p WHERE p.profile_id = NEW.profile_id;
        SELECT k.project_id INTO right_project FROM knowledge_point k WHERE k.knowledge_point_id = NEW.knowledge_point_id;
      WHEN 'graph_node' THEN
        SELECT g.project_id INTO left_project FROM knowledge_graph g WHERE g.graph_id = NEW.graph_id;
        SELECT k.project_id INTO right_project FROM knowledge_point k WHERE k.knowledge_point_id = NEW.knowledge_point_id;
      ELSE
        RAISE EXCEPTION 'Unexpected table for sa_check_link_projects: %', TG_TABLE_NAME;
    END CASE;
    IF left_project IS NULL OR right_project IS NULL OR left_project <> right_project THEN
        RAISE EXCEPTION 'Cross-project link forbidden in %', TG_TABLE_NAME;
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER trg_mkp_same_project BEFORE INSERT OR UPDATE ON message_knowledge_point
FOR EACH ROW EXECUTE FUNCTION sa_check_link_projects();
CREATE TRIGGER trg_ckp_same_project BEFORE INSERT OR UPDATE ON chunk_knowledge_point
FOR EACH ROW EXECUTE FUNCTION sa_check_link_projects();
CREATE TRIGGER trg_pka_same_project BEFORE INSERT OR UPDATE ON profile_knowledge_assessment
FOR EACH ROW EXECUTE FUNCTION sa_check_link_projects();
CREATE TRIGGER trg_graph_node_same_project BEFORE INSERT OR UPDATE ON graph_node
FOR EACH ROW EXECUTE FUNCTION sa_check_link_projects();

-- F. 只有assistant消息能够引用本项目中的资料片段。
CREATE FUNCTION sa_check_message_citation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    message_project BIGINT;
    material_project BIGINT;
    message_role_value VARCHAR(20);
BEGIN
    SELECT c.project_id, m.message_role INTO message_project, message_role_value
    FROM chat_message m JOIN conversation c ON c.conversation_id = m.conversation_id
    WHERE m.message_id = NEW.message_id;
    SELECT project_id INTO material_project FROM teaching_material WHERE material_id = NEW.material_id;
    IF message_role_value IS DISTINCT FROM 'assistant' THEN
        RAISE EXCEPTION 'Citation must belong to an assistant message (message_id=%)', NEW.message_id;
    END IF;
    IF message_project IS NULL OR material_project IS NULL OR message_project <> material_project THEN
        RAISE EXCEPTION 'Citation message and material must belong to the same project';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER trg_message_citation_same_project
BEFORE INSERT OR UPDATE ON message_citation
FOR EACH ROW EXECUTE FUNCTION sa_check_message_citation();

-- G. 复习任务针对的知识点应属于计划来源档案的项目；任务日期在计划日期范围内。
CREATE FUNCTION sa_check_review_task() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    plan_project BIGINT;
    point_project BIGINT;
    plan_start DATE;
    plan_end DATE;
BEGIN
    SELECT lp.project_id, rp.start_date, rp.end_date INTO plan_project, plan_start, plan_end
    FROM review_plan rp JOIN learning_profile lp ON lp.profile_id = rp.profile_id
    WHERE rp.plan_id = NEW.plan_id;
    SELECT project_id INTO point_project FROM knowledge_point WHERE knowledge_point_id = NEW.knowledge_point_id;
    IF plan_project IS NULL OR point_project IS NULL OR plan_project <> point_project THEN
        RAISE EXCEPTION 'Review task points to a knowledge point from a different project';
    END IF;
    IF NEW.planned_date < plan_start OR NEW.planned_date > plan_end THEN
        RAISE EXCEPTION 'Review task date % outside plan range [% .. %]', NEW.planned_date, plan_start, plan_end;
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER trg_review_task_same_project_and_date
BEFORE INSERT OR UPDATE ON review_task
FOR EACH ROW EXECUTE FUNCTION sa_check_review_task();

-- 修改计划日期时同样不能把已存在任务排除在范围外。
CREATE FUNCTION sa_check_review_plan_dates() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM review_task rt
        WHERE rt.plan_id = NEW.plan_id
          AND (rt.planned_date < NEW.start_date OR rt.planned_date > NEW.end_date)
    ) THEN
        RAISE EXCEPTION 'Plan date change leaves an existing review task outside the new range';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER trg_review_plan_dates_children
BEFORE UPDATE OF start_date, end_date ON review_plan
FOR EACH ROW EXECUTE FUNCTION sa_check_review_plan_dates();

-- H. 答题记录的用户必须是该题所属项目的拥有者（符合单人学习助手范围）。
CREATE FUNCTION sa_check_attempt_owner() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    owner_id BIGINT;
BEGIN
    SELECT sp.user_id INTO owner_id
    FROM practice_question q
    JOIN review_plan rp ON rp.plan_id = q.plan_id
    JOIN learning_profile lp ON lp.profile_id = rp.profile_id
    JOIN study_project sp ON sp.project_id = lp.project_id
    WHERE q.question_id = NEW.question_id;
    IF owner_id IS NULL OR owner_id <> NEW.user_id THEN
        RAISE EXCEPTION 'Answer attempt owner does not match the owner of question project';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER trg_attempt_owner
BEFORE INSERT OR UPDATE ON answer_attempt
FOR EACH ROW EXECUTE FUNCTION sa_check_attempt_owner();

-- I. 图谱边的两端必须已包含在图谱节点中：已由01_schema.sql中的两个组合FK静态保证。
-- J. 需由服务端保证：权限核验、模型输出可信性、原文是否真包含引用文本、文件存在性、日志备份原子性。

-- K. 删除某个对话框时，对话框级档案/图谱也应一起删除。
-- 注意：它们主体表只拥有project_id，若仅CASCADE删除限定关系，会留下丢失作用范围的主体记录。
-- 因此先删除conversation级的档案/图谱，再删除conversation；其复习计划、图谱节点等继续按FK级联。
CREATE FUNCTION sa_delete_scoped_artifacts_with_conversation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM learning_profile lp
    USING profile_conversation_scope pcs
    WHERE pcs.profile_id = lp.profile_id AND pcs.conversation_id = OLD.conversation_id;

    DELETE FROM knowledge_graph kg
    USING graph_conversation_scope gcs
    WHERE gcs.graph_id = kg.graph_id AND gcs.conversation_id = OLD.conversation_id;
    RETURN OLD;
END;
$$;
CREATE TRIGGER trg_delete_conversation_scoped_artifacts
BEFORE DELETE ON conversation FOR EACH ROW
EXECUTE FUNCTION sa_delete_scoped_artifacts_with_conversation();

COMMIT;
