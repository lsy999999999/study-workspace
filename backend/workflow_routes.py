from datetime import datetime
from typing import Annotated

from fastapi import Depends, HTTPException, Query, Request
from fastapi.responses import FileResponse
from psycopg.errors import UniqueViolation
from pydantic import BaseModel, Field, StringConstraints

from . import catalog, provider_settings, store, study_workflows as study

BrowserKey = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$")]
DatabaseID = Annotated[int, Field(ge=1, le=2**63 - 1)]


class Attempt(BaseModel):
    questionId: DatabaseID
    attemptId: BrowserKey
    choice: int = Field(ge=0, le=3, strict=True)


class CourseDetails(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120, pattern=r"^[^\x00]+$")]
    subject: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120, pattern=r"^[^\x00]+$")]
    description: Annotated[str, StringConstraints(max_length=2000, pattern=r"^[^\x00]*$")] = ""


def register(app, settings, user_id):
    Owner = Annotated[int, Depends(user_id)]

    @app.get("/api/v1/projects")
    def projects(request: Request, owner: Owner):
        with request.app.state.pool.connection() as conn:
            items = conn.execute("""
                SELECT b.client_id AS id, p.project_name AS name, p.course_name AS subject,
                       p.project_description AS description
                FROM cluedesk.browser_project b JOIN study_project p USING (project_id)
                WHERE b.user_id = %s AND p.user_id = b.user_id AND p.project_status = 'active'
                ORDER BY p.project_id
            """, (owner,)).fetchall()
        return {"items": items}

    @app.put("/api/v1/projects/{project_id}")
    def save_project(project_id: BrowserKey, body: CourseDetails, request: Request, owner: Owner):
        try:
            with request.app.state.pool.connection() as conn:
                internal = store.ensure_project(conn, owner, project_id)
                conn.execute("""
                    UPDATE study_project SET project_name = %s, course_name = %s, project_description = %s
                    WHERE project_id = %s AND user_id = %s
                """, (body.name, body.subject, body.description, internal, owner))
        except UniqueViolation as exc:
            raise HTTPException(409, "该账号已有同名课程。") from exc
        return {"id": project_id}

    @app.get("/api/v1/materials")
    def materials(request: Request, owner: Owner, projectId: BrowserKey | None = None,
                  tag: catalog.Label | None = None, category: catalog.Label | None = None,
                  before: DatabaseID | None = None):
        with request.app.state.pool.connection() as conn:
            rows = catalog.list_materials(conn, owner, projectId, tag, category, before=before)
        return {"items": rows[:100], "next": rows[99]["recordId"] if len(rows) > 100 else None}

    @app.put("/api/v1/projects/{project_id}/materials/{material_id}/labels")
    def material_labels(project_id: BrowserKey, material_id: BrowserKey, body: catalog.Labels,
                        request: Request, owner: Owner):
        with request.app.state.pool.connection() as conn:
            project, _ = study.project_scope(conn, owner, project_id, None)
            source = store.find_material(conn, project, material_id)
            catalog.update_labels(conn, source, body)
            return catalog.list_materials(conn, owner, project_id, selected=material_id)[0]

    @app.get("/api/v1/projects/{project_id}/materials/{material_id}/file")
    def material_file(project_id: BrowserKey, material_id: BrowserKey, request: Request, owner: Owner):
        with request.app.state.pool.connection() as conn:
            project, _ = study.project_scope(conn, owner, project_id, None)
            source = store.find_material(conn, project, material_id)
            row = conn.execute("SELECT original_filename, storage_path FROM teaching_material WHERE material_id = %s",
                               (source,)).fetchone()
        if not row:
            raise HTTPException(404, "资料原件不可用。")
        path = (settings.file_root / row["storage_path"]).resolve()
        if not path.is_relative_to(settings.file_root.resolve()) or not path.is_file():
            raise HTTPException(404, "资料原件不可用。")
        return FileResponse(path, filename=row["original_filename"], media_type="application/octet-stream",
                            headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"})

    @app.get("/api/v1/projects/{project_id}/materials/{material_id}")
    def material_details(project_id: BrowserKey, material_id: BrowserKey, request: Request, owner: Owner):
        with request.app.state.pool.connection() as conn:
            project, _ = study.project_scope(conn, owner, project_id, None)
            source = store.find_material(conn, project, material_id)
            chunks = conn.execute("""
                SELECT chunk_no AS no, page_or_slide_no AS page, COALESCE(section_title, '') AS title,
                       chunk_content AS text FROM material_chunk WHERE material_id = %s ORDER BY chunk_no
            """, (source,)).fetchall()
        return {"chunks": chunks}

    @app.post("/api/v1/projects/{project_id}/materials/{material_id}/classify")
    def classify_material(project_id: BrowserKey, material_id: BrowserKey, request: Request, owner: Owner):
        pool = request.app.state.pool
        with pool.connection() as conn:
            project, _ = study.project_scope(conn, owner, project_id, None)
            source = store.find_material(conn, project, material_id)
            row = catalog.list_materials(conn, owner, project_id, selected=material_id)[0]
            if row["categoryConfirmed"]:
                return row
            provider = provider_settings.chat_provider(conn, owner, settings)
            excerpts = conn.execute("SELECT left(chunk_content, 1200) AS text FROM material_chunk "
                                    "WHERE material_id = %s ORDER BY chunk_no LIMIT 4", (source,)).fetchall()
        result = catalog.classify(request.app.state.models, provider, row["name"], [x["text"] for x in excerpts])
        with pool.connection() as conn:
            catalog.save_classification(conn, source, result)
            entries = catalog.list_materials(conn, owner, project_id, selected=material_id)
            if not entries:
                raise HTTPException(404, "资料已移除。")
            return entries[0]

    @app.get("/api/v1/projects/exploration")
    def exploration(request: Request, owner: Owner):
        with request.app.state.pool.connection() as conn:
            return {"items": study.exploration(conn, owner)}

    @app.post("/api/v1/attempts")
    def attempt(body: Attempt, request: Request, owner: Owner):
        with request.app.state.pool.connection() as conn:
            return study.submit_attempt(conn, owner, body.questionId, body.attemptId, body.choice)

    @app.get("/api/v1/projects/{project_id}/history")
    def history(project_id: BrowserKey, request: Request, owner: Owner, q: str | None = Query(None, max_length=300),
                point: str | None = Query(None, max_length=180), start: datetime | None = None,
                end: datetime | None = None, before: DatabaseID | None = None):
        if any(value and value.utcoffset() is None for value in (start, end)):
            raise HTTPException(422, "时间范围需要包含时区。")
        if start and end and start >= end:
            raise HTTPException(422, "开始时间须早于结束时间。")
        if any(value and "\x00" in value for value in (q, point)):
            raise HTTPException(422, "请检查搜索条件。")
        with request.app.state.pool.connection() as conn:
            project, _ = study.project_scope(conn, owner, project_id, None)
            rows = study.search_messages(conn, project, q, point, start, end, before) if project else []
        return {"items": rows[:50], "next": rows[49]["id"] if len(rows) > 50 else None}

    @app.get("/api/v1/projects/{project_id}/profiles")
    def profile(project_id: BrowserKey, request: Request, owner: Owner, conversationId: BrowserKey | None = None):
        with request.app.state.pool.connection() as conn:
            project, conversation = study.project_scope(conn, owner, project_id, conversationId)
            return study.latest_profile(conn, project, conversation) if project else None

    @app.post("/api/v1/projects/{project_id}/profiles")
    def generate_profile(project_id: BrowserKey, request: Request, owner: Owner, conversationId: BrowserKey | None = None):
        pool = request.app.state.pool
        with pool.connection() as conn:
            project, conversation = study.project_scope(conn, owner, project_id, conversationId)
            messages, _ = study.evidence(conn, project, conversation)
            if not messages:
                raise HTTPException(409, "先完成一次课程问答，再生成学习档案。")
            provider = provider_settings.chat_provider(conn, owner, settings)
        draft = request.app.state.models.structured(provider, "分析提问者的理解、优势和薄弱处，附知识点及其消息 ID。"
            "仅引用输入中的消息 ID；掌握度是 0 到 1，证据不足则填 null。助手的回答本身不是用户掌握的证据。",
            {"messages": messages}, study.ProfileDraft)
        with pool.connection() as conn:
            return study.save_profile(conn, project, conversation, draft, messages, provider.model)

    @app.get("/api/v1/projects/{project_id}/graphs")
    def graph(project_id: BrowserKey, request: Request, owner: Owner, conversationId: BrowserKey | None = None):
        with request.app.state.pool.connection() as conn:
            project, conversation = study.project_scope(conn, owner, project_id, conversationId)
            return study.latest_graph(conn, project, conversation) if project else None

    @app.post("/api/v1/projects/{project_id}/graphs")
    def generate_graph(project_id: BrowserKey, request: Request, owner: Owner, conversationId: BrowserKey | None = None):
        pool = request.app.state.pool
        with pool.connection() as conn:
            project, conversation = study.project_scope(conn, owner, project_id, conversationId)
            messages, materials_ = study.evidence(conn, project, conversation, include_materials=True)
            if not messages and not materials_:
                raise HTTPException(409, "请先上传资料或完成一次课程问答。")
            points = conn.execute("SELECT point_name AS name FROM knowledge_point WHERE project_id = %s "
                                  "AND point_status = 'active' ORDER BY knowledge_point_id LIMIT 40", (project,)).fetchall()
            provider = provider_settings.chat_provider(conn, owner, settings)
        draft = request.app.state.models.structured(provider, "从消息和资料中选出知识点并标注关系。"
            "已有同义名称尽量复用；只选当前证据涵盖的点。以真实的前置、派生、包含或对比关系连边，"
            "用说明指出形成关系的依据；不要因为上传时间、页码或出现次序而连边。前置关系由基础指向后续概念。"
            "边的 source、target 使用 nodes 数组从 1 开始的序号。没有可说明的关系时让节点独立。",
            {"messages": messages, "materials": materials_, "knownPoints": points}, study.GraphDraft)
        with pool.connection() as conn:
            return study.save_graph(conn, project, conversation, draft, messages, materials_, provider.model)

    @app.get("/api/v1/projects/{project_id}/reviews")
    def review(project_id: BrowserKey, request: Request, owner: Owner, conversationId: BrowserKey | None = None):
        with request.app.state.pool.connection() as conn:
            project, conversation = study.project_scope(conn, owner, project_id, conversationId)
            return study.latest_review(conn, project, conversation, owner) if project else None

    @app.post("/api/v1/projects/{project_id}/reviews")
    def generate_review(project_id: BrowserKey, request: Request, owner: Owner, conversationId: BrowserKey | None = None):
        pool = request.app.state.pool
        with pool.connection() as conn:
            project, conversation = study.project_scope(conn, owner, project_id, conversationId)
            profile_ = study.latest_profile(conn, project, conversation) if project else None
            if not profile_:
                raise HTTPException(409, {"code": "profile_required", "message": "请先在同一范围生成学习档案。"})
            weak = {item["id"]: item for item in profile_["assessments"]
                    if item["mastery"] is not None and item["mastery"] < .55}
            if not weak:
                raise HTTPException(409, {"code": "no_weak_points", "message": "当前档案没有已确认的薄弱知识点。请先通过问答说明卡在哪里，再更新档案。"})
            provider = provider_settings.chat_provider(conn, owner, settings)
        draft = request.app.state.models.structured(provider, "为给定薄弱知识点生成近期复习计划和单项选择题。"
            "pointId 从输入选取；day 是从今天开始的天数偏移；correct 是正确选项从 0 开始的序号。每题给出解析。",
            {"weakPoints": list(weak.values())}, study.ReviewDraft)
        with pool.connection() as conn:
            return study.save_review(conn, project, conversation, owner, profile_, weak, draft, provider.model)
