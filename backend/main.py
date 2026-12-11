import logging
import re
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated

import httpx
import jwt
from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from psycopg import OperationalError, errors
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool, PoolTimeout
from pydantic import BaseModel, ConfigDict, StringConstraints
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile
from starlette.formparsers import MultiPartException, MultiPartParser
from starlette.staticfiles import StaticFiles

from . import catalog, provider_settings, store, workflow_routes
from .config import JWT_AUDIENCE, MAX_UPLOAD_BYTES, Settings
from .documents import extract, stage
from .models import Models
from .provider_settings import ModelSettingsRequest

logger = logging.getLogger(__name__)
ID_PATTERN = r"^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$"
BrowserID = Annotated[str, StringConstraints(pattern=ID_PATTERN)]
bearer = HTTPBearer(auto_error=False)
SETTINGS_ASSETS = Path(__file__).parent / "settings_page"
FRONTEND = Path(__file__).resolve().parent.parent / "frontend"


class AnswerRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    projectId: BrowserID
    conversationId: BrowserID
    messageId: BrowserID
    materialId: BrowserID | None = None
    question: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=12000, pattern=r"^[^\x00]+$")
    ]


def create_app(settings: Settings | None = None):
    settings = settings or Settings.from_env()

    @asynccontextmanager
    async def lifespan(app):
        settings.file_root.mkdir(mode=0o700, parents=True, exist_ok=True)
        with (
            ConnectionPool(
                settings.database_url,
                min_size=0,
                max_size=8,
                timeout=3,
                kwargs={"row_factory": dict_row, "connect_timeout": 3},
                open=True,
            ) as pool,
            httpx.Client(timeout=15, trust_env=False, follow_redirects=False) as client,
        ):
            app.state.pool = pool
            app.state.models = Models(settings, client)
            yield

    app = FastAPI(title="ClueDesk API", version="1.0.0", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_origins),
        allow_methods=["GET", "POST", "PUT", "DELETE"],
        allow_headers=["Content-Type", "Authorization"],
    )

    @app.exception_handler(PoolTimeout)
    @app.exception_handler(OperationalError)
    @app.exception_handler(errors.UndefinedTable)
    @app.exception_handler(errors.UndefinedColumn)
    @app.exception_handler(errors.UndefinedObject)
    async def db_unavailable(_request, exc):
        logger.warning("Database unavailable (%s)", type(exc).__name__)
        return JSONResponse({"detail": "Database unavailable or schema not initialized"}, status_code=503)

    @app.exception_handler(RequestValidationError)
    async def validation_error(request, exc):
        if request.url.path.rstrip("/") == "/api/v1/model-settings":
            return JSONResponse({"detail": "请检查 API 地址、模型名称和 API Key。"}, status_code=422)
        return await request_validation_exception_handler(request, exc)

    def user_id(
        request: Request, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]
    ):
        unauthorized = HTTPException(
            401, "A valid ClueDesk token is required", headers={"WWW-Authenticate": "Bearer"}
        )
        if settings.demo_user_id is not None:
            principal = settings.demo_user_id
        else:
            if not credentials:
                raise unauthorized
            try:
                payload = jwt.decode(
                    credentials.credentials,
                    settings.secret,
                    algorithms=["HS256"],
                    audience=JWT_AUDIENCE,
                    options={"require": ["exp", "sub", "aud"]},
                )
                principal = int(payload["sub"])
                if not 1 <= principal <= 2**63 - 1:
                    raise ValueError("Invalid principal")
            except (jwt.InvalidTokenError, ValueError) as exc:
                raise unauthorized from exc
        with request.app.state.pool.connection() as conn:
            user = conn.execute(
                "SELECT 1 FROM app_user WHERE user_id = %s AND user_status = 'active'", (principal,)
            ).fetchone()
        if not user:
            raise unauthorized
        return principal

    def settings_owner(owner: Annotated[int, Depends(user_id)]):
        if settings.demo_user_id is not None:
            raise HTTPException(403, "个人模型设置需要以 JWT 模式启动 ClueDesk。")
        return owner

    @app.get("/model-settings", include_in_schema=False)
    def model_settings_page():
        return FileResponse(
            SETTINGS_ASSETS / "index.html",
            headers={
                "Cache-Control": "no-store",
                "Referrer-Policy": "no-referrer",
                "Content-Security-Policy": "default-src 'none'; script-src 'self'; connect-src 'self'; "
                "style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
            },
        )

    @app.get("/model-settings.js", include_in_schema=False)
    def model_settings_script():
        return FileResponse(
            SETTINGS_ASSETS / "settings.js",
            media_type="text/javascript",
            headers={
                "X-Content-Type-Options": "nosniff",
            },
        )

    @app.get("/api/v1/model-settings")
    def model_status(request: Request, response: Response, owner: Annotated[int, Depends(settings_owner)]):
        response.headers["Cache-Control"] = "no-store"
        with request.app.state.pool.connection() as conn:
            return provider_settings.status(conn, owner, settings)

    @app.put("/api/v1/model-settings")
    def save_model(
        payload: ModelSettingsRequest,
        request: Request,
        response: Response,
        owner: Annotated[int, Depends(settings_owner)],
    ):
        response.headers["Cache-Control"] = "no-store"
        with request.app.state.pool.connection() as conn:
            return provider_settings.save(conn, owner, payload, settings)

    @app.delete("/api/v1/model-settings", status_code=204)
    def delete_model(request: Request, owner: Annotated[int, Depends(settings_owner)]):
        with request.app.state.pool.connection() as conn:
            provider_settings.remove(conn, owner)
        return Response(status_code=204, headers={"Cache-Control": "no-store"})

    @app.get("/api/v1/health")
    def health(request: Request, _owner: Annotated[int, Depends(user_id)]):
        with request.app.state.pool.connection() as conn:
            conn.execute("SELECT 1 FROM cluedesk.browser_answer LIMIT 0")
            conn.execute("SELECT embedding FROM material_chunk LIMIT 0")
            conn.execute("SELECT 1 FROM cluedesk.material_tag LIMIT 0")
            if settings.demo_user_id is None:
                conn.execute("SELECT 1 FROM cluedesk.user_model LIMIT 0")
        return {"status": "ok"}

    def upload_material(request, owner, project_id, material_id, file):
        with stage(file, settings.file_root) as upload:
            with request.app.state.pool.connection() as conn:
                project = store.ensure_project(conn, owner, project_id)
                existing = store.attach_existing_upload(conn, project, material_id, upload)
            if existing is not None:
                return existing

            chunks, page_count = extract(upload)
            models = request.app.state.models
            vectors = models.embed([item.text for item in chunks])
            classification = None
            try:
                with request.app.state.pool.connection() as conn:
                    provider = provider_settings.chat_provider(conn, owner, settings)
                classification = catalog.classify(models, provider, upload.filename, [c.text for c in chunks[:4]])
            except HTTPException as exc:
                logger.info("Material saved for later classification (HTTP %s)", exc.status_code)
            with request.app.state.pool.connection() as conn:
                return store.save_upload(
                    conn, project, material_id, upload, chunks, page_count, vectors, settings.file_root, classification
                )

    @app.post(
        "/api/v1/materials",
        openapi_extra={
            "requestBody": {
                "required": True,
                "content": {
                    "multipart/form-data": {
                        "schema": {
                            "type": "object",
                            "required": ["projectId", "materialId", "file"],
                            "properties": {
                                "projectId": {"type": "string"},
                                "materialId": {"type": "string"},
                                "file": {"type": "string", "format": "binary"},
                            },
                        }
                    }
                },
            }
        },
    )
    async def materials(request: Request, owner: Annotated[int, Depends(user_id)]):
        limit = MAX_UPLOAD_BYTES + 64 * 1024
        length = request.headers.get("content-length")
        if length and length.isdecimal() and int(length) > limit:
            raise HTTPException(413, "Upload exceeds 50 MiB")
        if not request.headers.get("content-type", "").lower().startswith("multipart/form-data"):
            raise HTTPException(415, "Expected multipart/form-data")

        async def bounded_stream():
            size = 0
            async for block in request.stream():
                size += len(block)
                if size > limit:
                    raise MultiPartException("Upload exceeds 50 MiB")
                yield block

        try:
            form = await MultiPartParser(
                request.headers, bounded_stream(), max_files=1, max_fields=2, max_part_size=1024
            ).parse()
        except MultiPartException as exc:
            status = 413 if exc.message == "Upload exceeds 50 MiB" else 400
            raise HTTPException(status, exc.message) from exc
        try:
            project_id, material_id, file = (form.get(key) for key in ("projectId", "materialId", "file"))
            if any(
                not isinstance(value, str) or not re.fullmatch(ID_PATTERN, value)
                for value in (project_id, material_id)
            ) or not isinstance(file, UploadFile):
                raise HTTPException(422, "Expected valid projectId, materialId, and file fields")
            return await run_in_threadpool(upload_material, request, owner, project_id, material_id, file)
        finally:
            await form.close()

    @app.post("/api/v1/answers")
    def answers(payload: AnswerRequest, request: Request, owner: Annotated[int, Depends(user_id)]):
        models = request.app.state.models
        pool = request.app.state.pool
        with pool.connection() as conn:
            project = store.ensure_project(conn, owner, payload.projectId)
            scoped = store.find_material(conn, project, payload.materialId) if payload.materialId else None
            conversation = store.ensure_conversation(conn, project, payload.conversationId)
            cached = store.saved_answer(
                conn, conversation, payload.messageId, payload.question, payload.materialId
            )
            if cached is not None:
                return cached
            provider = provider_settings.chat_provider(conn, owner, settings)
            previous = store.history(conn, conversation)

        (vector,) = models.embed(
            ["Instruct: Retrieve course material relevant to the question\nQuery: " + payload.question]
        )
        with pool.connection() as conn:
            sources = store.search(conn, owner, project, scoped, payload.materialId, vector)
        body, citations = models.answer(payload.question, previous, sources, provider)
        with pool.connection() as conn:
            return store.save_answer(
                conn,
                conversation,
                payload.messageId,
                payload.question,
                payload.materialId,
                body,
                citations,
                provider.model,
            )

    workflow_routes.register(app, settings, user_id)

    # Both appearances share an origin, browser records and authenticated API settings.
    # Keep these routes before the static mount so API/model settings retain priority.
    @app.get("/", include_in_schema=False)
    @app.get("/index.html", include_in_schema=False)
    def workspace_page():
        return workspace_html(FRONTEND / "index.html")

    @app.get("/story/", include_in_schema=False)
    @app.get("/story/index.html", include_in_schema=False)
    def story_page():
        return workspace_html(FRONTEND / "story" / "index.html")

    def workspace_html(path):
        content = path.read_text(encoding="utf-8").replace(
            '<meta name="study-api-base" content="">',
            '<meta name="study-api-base" content="/api/v1">',
        )
        return HTMLResponse(content, headers={"Cache-Control": "no-cache"})

    app.mount("/", StaticFiles(directory=FRONTEND, html=True), name="workspace")
    return app
