from datetime import timedelta
from typing import Annotated

from fastapi import HTTPException
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field, StringConstraints, model_validator

from .store import lock_project

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160,
                                       pattern=r"^[^\x00]+$")]
Note = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1200,
                                       pattern=r"^[^\x00]+$")]
Probability = Annotated[float, Field(ge=0, le=1)]


class Assessment(BaseModel):
    name: Name
    mastery: Probability | None
    evidence: Note
    messageIds: list[int] = Field(min_length=1, max_length=16)


class ProfileDraft(BaseModel):
    summary: Note
    strengths: Note
    weaknesses: Note
    assessments: list[Assessment] = Field(min_length=1, max_length=10)


class GraphNode(BaseModel):
    name: Name
    description: Note


class GraphEdge(BaseModel):
    source: int = Field(ge=1, le=12)
    target: int = Field(ge=1, le=12)
    relation: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60,
                                               pattern=r"^[^\x00]+$")]
    description: Note


class GraphDraft(BaseModel):
    title: Name
    nodes: list[GraphNode] = Field(min_length=1, max_length=12)
    edges: list[GraphEdge] = Field(max_length=20)

    @model_validator(mode="after")
    def validate_edges(self):
        if len({node.name for node in self.nodes}) != len(self.nodes):
            raise ValueError("Graph nodes must be unique")
        if any(edge.source == edge.target or max(edge.source, edge.target) > len(self.nodes) for edge in self.edges):
            raise ValueError("Invalid graph edge")
        return self


class QuestionDraft(BaseModel):
    pointId: int = Field(ge=1)
    day: int = Field(ge=0, le=6)
    prompt: Note
    choices: list[Name] = Field(min_length=4, max_length=4)
    correct: int = Field(ge=0, le=3)
    explanation: Note

    @model_validator(mode="after")
    def validate_choices(self):
        if len({choice.casefold() for choice in self.choices}) != 4:
            raise ValueError("Answer choices must be distinct")
        return self


class ReviewDraft(BaseModel):
    title: Name
    goal: Note
    questions: list[QuestionDraft] = Field(min_length=1, max_length=6)


def project_scope(conn, owner, project_key, conversation_key):
    project = conn.execute("""
        SELECT p.project_id FROM cluedesk.browser_project b JOIN study_project p USING (project_id)
        WHERE b.user_id = %s AND b.client_id = %s AND p.user_id = b.user_id AND p.project_status = 'active'
    """, (owner, project_key)).fetchone()
    if not project:
        return None, None
    project_id = project["project_id"]
    if conversation_key is None:
        return project_id, None
    row = conn.execute("""
        SELECT c.conversation_id FROM cluedesk.browser_conversation b JOIN conversation c USING (conversation_id)
        WHERE b.project_id = %s AND b.client_id = %s AND c.project_id = b.project_id
    """, (project_id, conversation_key)).fetchone()
    if not row:
        raise HTTPException(404, "该对话还没有同步记录，请先完成一次问答。")
    return project_id, row["conversation_id"]


def evidence(conn, project_id, conversation_id, include_materials=False):
    messages = conn.execute("""
        SELECT m.message_id AS id, m.message_role AS role, left(m.message_content, 1300) AS text, m.sent_at
        FROM chat_message m JOIN conversation c USING (conversation_id)
        WHERE c.project_id = %s AND (%s::bigint IS NULL OR c.conversation_id = %s)
          AND m.generation_status = 'completed' AND m.message_role IN ('user', 'assistant')
        ORDER BY m.sent_at DESC, m.message_id DESC LIMIT 24
    """, (project_id, conversation_id, conversation_id)).fetchall()[::-1]
    if not include_materials:
        return messages, []
    materials = conn.execute("""
        SELECT t.material_id AS id, t.material_name AS name,
               array(SELECT left(chunk_content, 1000) FROM material_chunk ch
                     WHERE ch.material_id = t.material_id ORDER BY chunk_no LIMIT 3) AS excerpts
        FROM teaching_material t WHERE t.project_id = %s AND t.material_status = 'active'
          AND t.parsing_status = 'completed' AND (%s::bigint IS NULL OR EXISTS (
              SELECT 1 FROM message_citation mc JOIN chat_message m USING (message_id)
              WHERE mc.material_id = t.material_id AND m.conversation_id = %s))
        ORDER BY t.material_id DESC LIMIT 10
    """, (project_id, conversation_id, conversation_id)).fetchall()
    return messages, materials


def point(conn, project_id, name, description=None):
    return conn.execute("""
        INSERT INTO knowledge_point (project_id, point_name, point_description, creation_source)
        VALUES (%s, %s, %s, 'model') ON CONFLICT (project_id, point_name)
        DO UPDATE SET point_description = COALESCE(knowledge_point.point_description, EXCLUDED.point_description)
        RETURNING knowledge_point_id AS id
    """, (project_id, name, description)).fetchone()["id"]


def latest_profile(conn, project_id, conversation_id):
    row = conn.execute("""
        SELECT lp.profile_id AS id, lp.profile_version AS version, overall_summary AS summary,
               strengths_summary AS strengths, weaknesses_summary AS weaknesses,
               source_message_count AS "messageCount", generated_at AS "generatedAt", model_id AS model
        FROM learning_profile lp LEFT JOIN profile_conversation_scope s USING (profile_id)
        WHERE lp.project_id = %s AND s.conversation_id IS NOT DISTINCT FROM %s::bigint
        ORDER BY lp.profile_version DESC, lp.profile_id DESC LIMIT 1
    """, (project_id, conversation_id)).fetchone()
    if row:
        row["assessments"] = conn.execute("""
            SELECT k.knowledge_point_id AS id, point_name AS name, mastery_score::float AS mastery,
                   evidence_summary AS evidence, related_qa_count AS "questionCount"
            FROM profile_knowledge_assessment a JOIN knowledge_point k USING (knowledge_point_id)
            WHERE a.profile_id = %s ORDER BY mastery_score NULLS LAST, point_name
        """, (row["id"],)).fetchall()
    return row


def save_profile(conn, project_id, conversation_id, draft, messages, model):
    originals = {item["id"]: item for item in messages}
    if len({item.name for item in draft.assessments}) != len(draft.assessments) or any(
        set(item.messageIds) - originals.keys() for item in draft.assessments
    ):
        raise HTTPException(502, "模型返回了重复知识点或无效消息引用，请重新生成。")
    lock_project(conn, project_id)
    previous = latest_profile(conn, project_id, conversation_id)
    version = previous["version"] + 1 if previous else 1
    profile_id = conn.execute("""
        INSERT INTO learning_profile (project_id, analysis_level, overall_summary, strengths_summary,
          weaknesses_summary, analysis_start_at, analysis_end_at, source_message_count, model_id,
          prompt_version, profile_version) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,'study-profile-v1',%s)
        RETURNING profile_id
    """, (project_id, "conversation" if conversation_id else "project", draft.summary, draft.strengths,
          draft.weaknesses, messages[0]["sent_at"], messages[-1]["sent_at"], len(messages), model, version)
    ).fetchone()["profile_id"]
    if conversation_id:
        conn.execute("INSERT INTO profile_conversation_scope VALUES (%s, %s)", (profile_id, conversation_id))
    for item in sorted(draft.assessments, key=lambda item: item.name):
        point_id = point(conn, project_id, item.name)
        sources = set(item.messageIds)
        user_messages = [originals[id_]["text"].strip().casefold() for id_ in sources if originals[id_]["role"] == "user"]
        conn.execute("""
            INSERT INTO profile_knowledge_assessment (profile_id, knowledge_point_id, mastery_score,
                   evidence_summary, related_qa_count, repeat_question_count) VALUES (%s,%s,%s,%s,%s,%s)
        """, (profile_id, point_id, item.mastery, item.evidence, len(user_messages),
              len(user_messages) - len(set(user_messages))))
        with conn.cursor() as cursor:
            cursor.executemany("""
                INSERT INTO message_knowledge_point (message_id, knowledge_point_id, annotation_source)
                VALUES (%s,%s,'model') ON CONFLICT DO NOTHING
            """, [(id_, point_id) for id_ in sorted(sources)])
    return latest_profile(conn, project_id, conversation_id)


def latest_graph(conn, project_id, conversation_id):
    row = conn.execute("""
        SELECT g.graph_id AS id, g.graph_version AS version, graph_title AS title, generated_at AS "generatedAt",
               model_id AS model, source_message_count AS "messageCount", source_material_count AS "materialCount"
        FROM knowledge_graph g LEFT JOIN graph_conversation_scope s USING (graph_id)
        WHERE g.project_id = %s AND s.conversation_id IS NOT DISTINCT FROM %s::bigint
        ORDER BY g.graph_version DESC, g.graph_id DESC LIMIT 1
    """, (project_id, conversation_id)).fetchone()
    if row:
        row["nodes"] = conn.execute("""
            SELECT k.knowledge_point_id AS id, point_name AS name, point_description AS description
            FROM graph_node n JOIN knowledge_point k USING (knowledge_point_id)
            WHERE n.graph_id = %s ORDER BY n.display_order
        """, (row["id"],)).fetchall()
        row["edges"] = conn.execute("""
            SELECT source_point_id AS source, target_point_id AS target, relation_type AS relation,
                   relation_description AS description FROM graph_edge WHERE graph_id = %s
            ORDER BY source_point_id, target_point_id, relation_type
        """, (row["id"],)).fetchall()
    return row


def save_graph(conn, project_id, conversation_id, draft, messages, materials, model):
    lock_project(conn, project_id)
    previous = latest_graph(conn, project_id, conversation_id)
    graph_id = conn.execute("""
        INSERT INTO knowledge_graph (project_id, graph_level, graph_title, graph_version,
          source_message_count, source_material_count, model_id) VALUES (%s,%s,%s,%s,%s,%s,%s) RETURNING graph_id
    """, (project_id, "conversation" if conversation_id else "project", draft.title,
          previous["version"] + 1 if previous else 1, len(messages), len(materials), model)).fetchone()["graph_id"]
    if conversation_id:
        conn.execute("INSERT INTO graph_conversation_scope VALUES (%s,%s)", (graph_id, conversation_id))
    nodes = [point(conn, project_id, node.name, node.description) for node in draft.nodes]
    with conn.cursor() as cursor:
        cursor.executemany("INSERT INTO graph_node (graph_id, knowledge_point_id, display_order) VALUES (%s,%s,%s)",
                           [(graph_id, id_, order) for order, id_ in enumerate(nodes, 1)])
        cursor.executemany("""
            INSERT INTO graph_edge (graph_id, source_point_id, target_point_id, relation_type, relation_description)
            VALUES (%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING
        """, [(graph_id, nodes[e.source - 1], nodes[e.target - 1], e.relation, e.description) for e in draft.edges])
    return latest_graph(conn, project_id, conversation_id)


def latest_review(conn, project_id, conversation_id, owner):
    row = conn.execute("""
        SELECT r.plan_id AS id, r.plan_name AS title, learning_goal AS goal, start_date AS "startDate",
               end_date AS "endDate", plan_status AS status, r.profile_id AS "profileId"
        FROM review_plan r JOIN learning_profile lp USING (profile_id)
        LEFT JOIN profile_conversation_scope s USING (profile_id)
        WHERE lp.project_id = %s AND s.conversation_id IS NOT DISTINCT FROM %s::bigint
          AND r.plan_status IN ('active', 'completed') ORDER BY r.plan_id DESC LIMIT 1
    """, (project_id, conversation_id)).fetchone()
    if row:
        row["questions"] = conn.execute("""
            SELECT q.question_id AS id, k.point_name AS point, t.planned_date AS date,
                   q.question_text AS prompt, c.choices, t.completion_status = 'completed' AS completed,
                   a.is_correct AS "lastCorrect", a.model_feedback AS feedback
            FROM practice_question q JOIN cluedesk.question_choices c USING (question_id)
            JOIN review_task t USING (plan_id, task_no) JOIN knowledge_point k USING (knowledge_point_id)
            LEFT JOIN LATERAL (SELECT is_correct, model_feedback FROM answer_attempt
                WHERE question_id = q.question_id AND user_id = %s ORDER BY attempt_id DESC LIMIT 1) a ON true
            WHERE q.plan_id = %s ORDER BY t.planned_date, t.task_no
        """, (owner, row["id"])).fetchall()
    return row


def save_review(conn, project_id, conversation_id, owner, profile, weak, draft, model):
    if any(item.pointId not in weak for item in draft.questions):
        raise HTTPException(502, "模型生成了不属于薄弱知识点的题目，请重新生成。")
    lock_project(conn, project_id)
    start = conn.execute("SELECT CURRENT_DATE AS date").fetchone()["date"]
    end = start + timedelta(days=max(q.day for q in draft.questions))
    plan_id = conn.execute("""
        INSERT INTO review_plan (profile_id, plan_name, learning_goal, start_date, end_date, plan_status)
        VALUES (%s,%s,%s,%s,%s,'active') RETURNING plan_id
    """, (profile["id"], draft.title, draft.goal, start, end)).fetchone()["plan_id"]
    for i, item in enumerate(draft.questions, 1):
        conn.execute("""
            INSERT INTO review_task (plan_id, task_no, knowledge_point_id, planned_date, task_type, target_question_count)
            VALUES (%s,%s,%s,%s,'multiple_choice',1)
        """, (plan_id, i, item.pointId, start + timedelta(days=item.day)))
        question = conn.execute("""
            INSERT INTO practice_question (plan_id, task_no, question_type, question_text, standard_answer,
                   answer_explanation, generation_model) VALUES (%s,%s,'multiple_choice',%s,%s,%s,%s)
            RETURNING question_id
        """, (plan_id, i, item.prompt, str(item.correct), item.explanation, model)).fetchone()["question_id"]
        conn.execute("INSERT INTO cluedesk.question_choices VALUES (%s,%s)", (question, Jsonb(item.choices)))
    return latest_review(conn, project_id, conversation_id, owner)


def submit_attempt(conn, owner, question_id, key, choice):
    # Serialize retries and task completion for this plan.
    row = conn.execute("""
        SELECT q.plan_id, q.task_no, q.standard_answer, q.answer_explanation, c.choices
        FROM practice_question q JOIN cluedesk.question_choices c USING (question_id)
        JOIN review_plan r USING (plan_id) JOIN learning_profile lp USING (profile_id)
        JOIN study_project p USING (project_id)
        WHERE q.question_id = %s AND p.user_id = %s AND p.project_status = 'active'
          AND q.question_status = 'active' AND r.plan_status IN ('active','completed')
        FOR NO KEY UPDATE OF r
    """, (question_id, owner)).fetchone()
    if not row:
        raise HTTPException(404, "未找到该练习题。")
    conn.execute("SELECT user_id FROM app_user WHERE user_id = %s FOR NO KEY UPDATE", (owner,))
    previous = conn.execute("""
        SELECT a.attempt_id AS id, question_id, user_answer, is_correct AS correct,
               a.score::float AS score, model_feedback AS feedback
        FROM cluedesk.browser_attempt b JOIN answer_attempt a USING (attempt_id)
        WHERE b.user_id = %s AND b.client_id = %s
    """, (owner, key)).fetchone()
    if previous:
        if previous.pop("question_id") != question_id or previous.pop("user_answer") != str(choice):
            raise HTTPException(409, "该答题记录已用不同答案提交。")
        return previous

    correct = str(choice) == row["standard_answer"]
    feedback = row["answer_explanation"]
    result = conn.execute("""
        INSERT INTO answer_attempt (question_id, user_id, user_answer, is_correct, score, model_feedback)
        VALUES (%s,%s,%s,%s,%s,%s) RETURNING attempt_id AS id, is_correct AS correct,
          score::float AS score, model_feedback AS feedback
    """, (question_id, owner, str(choice), correct, 100 if correct else 0, feedback)).fetchone()
    conn.execute("INSERT INTO cluedesk.browser_attempt VALUES (%s,%s,%s)", (owner, key, result["id"]))
    conn.execute("""
        UPDATE review_task SET completion_status = 'completed', completed_at = CURRENT_TIMESTAMP
        WHERE plan_id = %s AND task_no = %s AND completion_status <> 'completed'
    """, (row["plan_id"], row["task_no"]))
    conn.execute("""
        UPDATE review_plan SET plan_status = 'completed' WHERE plan_id = %s AND plan_status = 'active'
          AND NOT EXISTS (SELECT 1 FROM review_task WHERE plan_id = %s AND completion_status <> 'completed')
    """, (row["plan_id"], row["plan_id"]))
    return result


def exploration(conn, owner):
    return conn.execute("""
        WITH owned AS (
            SELECT p.project_id, b.client_id, p.project_name
            FROM study_project p JOIN cluedesk.browser_project b USING (project_id)
            WHERE p.user_id = %s AND b.user_id = p.user_id AND p.project_status = 'active'
        ), scores AS (
            SELECT t.knowledge_point_id, avg(a.score) / 100 AS mastery, count(*) AS attempts
            FROM answer_attempt a JOIN practice_question q USING (question_id) JOIN review_task t USING (plan_id,task_no)
            WHERE a.user_id = %s GROUP BY t.knowledge_point_id
        ), evaluations AS (
            SELECT DISTINCT ON (a.knowledge_point_id) a.knowledge_point_id, a.mastery_score
            FROM profile_knowledge_assessment a JOIN learning_profile l USING (profile_id)
            JOIN owned p USING (project_id)
            ORDER BY a.knowledge_point_id, (l.analysis_level = 'project') DESC, l.profile_id DESC
        ), points AS (
            SELECT p.project_id, k.knowledge_point_id, k.point_name, COALESCE(s.mastery, e.mastery_score) AS mastery,
                   COALESCE(s.attempts, 0) AS attempts
            FROM owned p JOIN knowledge_point k USING (project_id)
            LEFT JOIN scores s USING (knowledge_point_id) LEFT JOIN evaluations e USING (knowledge_point_id)
            WHERE k.point_status = 'active'
        )
        SELECT p.client_id AS "projectId", p.project_name AS name, count(k.knowledge_point_id) AS total,
               count(*) FILTER (WHERE k.mastery >= .5) AS known, count(k.mastery) AS assessed,
               COALESCE(round(100.0 * count(*) FILTER (WHERE k.mastery >= .5)
                              / NULLIF(count(k.knowledge_point_id),0)),0)::int AS exploration,
               COALESCE(sum(k.attempts),0)::int AS attempts,
               COALESCE(jsonb_agg(jsonb_build_object('name', k.point_name, 'mastery', k.mastery, 'attempts', k.attempts)
                                  ORDER BY k.point_name) FILTER (WHERE k.knowledge_point_id IS NOT NULL), '[]') AS points
        FROM owned p LEFT JOIN points k USING (project_id)
        GROUP BY p.client_id, p.project_name ORDER BY exploration DESC, p.client_id
    """, (owner, owner)).fetchall()


def search_messages(conn, project_id, query, point_name, start, end, before):
    return conn.execute("""
        SELECT m.message_id::text AS id, b.client_id AS "conversationId", m.message_role AS role,
               COALESCE(m.message_title, left(m.message_content,70)) AS title,
               COALESCE(m.message_summary, left(m.message_content,300)) AS summary, m.sent_at AS date
        FROM chat_message m JOIN conversation c USING (conversation_id)
        JOIN cluedesk.browser_conversation b ON b.conversation_id = c.conversation_id AND b.project_id = c.project_id
        WHERE c.project_id = %(project)s AND m.generation_status = 'completed'
          AND (%(query)s::text IS NULL OR strpos(lower(concat_ws(' ', m.message_title,
                m.message_summary, m.message_content)), lower(%(query)s)) > 0)
          AND (%(point)s::text IS NULL OR EXISTS (SELECT 1 FROM message_knowledge_point mk
              JOIN knowledge_point k USING (knowledge_point_id) WHERE mk.message_id = m.message_id
              AND lower(k.point_name) = lower(%(point)s)))
          AND (%(start)s::timestamptz IS NULL OR m.sent_at >= %(start)s)
          AND (%(end)s::timestamptz IS NULL OR m.sent_at < %(end)s)
          AND (%(before)s::bigint IS NULL OR m.message_id < %(before)s)
        ORDER BY m.message_id DESC LIMIT 51
    """, dict(project=project_id, query=query, point=point_name, start=start, end=end, before=before)).fetchall()
