import json
import os
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from io import BytesIO
from pathlib import Path
from uuid import uuid4

import httpx
import jwt
import psycopg
from cryptography.fernet import Fernet
from docx import Document
from fastapi.testclient import TestClient
from pptx import Presentation
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from .config import EMBEDDING_MODEL, JWT_AUDIENCE, Settings
from .main import create_app

TEST_DSN = os.getenv("CLUEDESK_TEST_DATABASE_URL")
ORIGIN = "http://127.0.0.1:5500"
MODEL_SETTINGS = "/api/v1/model-settings"
PROVIDERS = (
    {"baseUrl": "https://api.deepseek.com/v1", "model": "deepseek-chat", "apiKey": "fixture-deepseek-key"},
    {"baseUrl": "https://api.openai.com/v1", "model": "gpt-4.1-mini", "apiKey": "fixture-openai-key"},
)


@unittest.skipUnless(TEST_DSN, "Set CLUEDESK_TEST_DATABASE_URL to a migrated test database")
class IntegrationTest(unittest.TestCase):
    def setUp(self):
        self.file_root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.secret = uuid4().hex + uuid4().hex
        self.cipher = Fernet(Fernet.generate_key())
        self.users = [self.new_user(), self.new_user()]
        self.app = create_app(
            Settings(
                TEST_DSN,
                self.file_root,
                (ORIGIN,),
                "http://ollama.test",
                self.secret,
                None,
                model_cipher=self.cipher,
            )
        )
        self.client = self.enterContext(TestClient(self.app))
        provider = self.enterContext(httpx.Client(transport=httpx.MockTransport(self.provider)))
        self.app.state.models.client = provider
        self.model_failure = False
        self.model_calls = []
        self.answer_sources = []
        self.completions = []

    def set_models(self):
        for index, config in enumerate(PROVIDERS):
            response = self.client.put(MODEL_SETTINGS, headers=self.auth(index), json=config)
            self.assertEqual(response.status_code, 200, response.text)

    def new_user(self):
        name = "cluedesk-test-" + uuid4().hex
        with psycopg.connect(TEST_DSN) as conn:
            user = conn.execute(
                """
                INSERT INTO app_user (username, password_hash, email) VALUES (%s, '!', %s)
                RETURNING user_id
            """,
                (name, f"{name}@example.test"),
            ).fetchone()[0]
        self.addCleanup(self.delete_user, user)
        return user

    def delete_user(self, user):
        with psycopg.connect(TEST_DSN) as conn:
            conn.execute("DELETE FROM app_user WHERE user_id = %s", (user,))

    def auth(self, user=0):
        token = jwt.encode(
            {
                "sub": str(self.users[user]),
                "aud": JWT_AUDIENCE,
                "exp": datetime.now(UTC) + timedelta(minutes=5),
            },
            self.secret,
            algorithm="HS256",
        )
        return {"Authorization": f"Bearer {token}"}

    def provider(self, request: httpx.Request):
        data = json.loads(request.content)
        self.model_calls.append(request.url.path)
        if request.url.path == "/api/embed":
            self.assertNotIn("Authorization", request.headers)
            self.assertEqual(data["model"], EMBEDDING_MODEL)
            self.assertEqual(data["dimensions"], 1024)
            vectors = []
            for text in data["input"]:
                vector = [0] * 1024
                vector[1 if "索引" in text else 0] = 1
                vectors.append(vector)
            return httpx.Response(200, json={"embeddings": vectors})

        self.assertEqual(request.url.path, "/v1/chat/completions")
        self.completions.append((request.url.host, data["model"], request.headers["authorization"]))
        if self.model_failure:
            return httpx.Response(503)
        supplied = json.loads(data["messages"][-1]["content"])
        instruction = data["messages"][0]["content"]
        structured = None
        if '"title": "Classification"' in instruction:
            structured = {"category": "课件", "confidence": .92}
        elif '"title": "ProfileDraft"' in instruction:
            structured = {"summary": "规范化学习档案", "strengths": "认识候选键", "weaknesses": "传递依赖需要复习",
                          "assessments": [{"name": "第三范式", "mastery": .2, "evidence": "询问范式定义",
                                           "messageIds": [supplied["messages"][0]["id"]]}]}
        elif '"title": "GraphDraft"' in instruction:
            structured = {"title": "数据库范式图", "nodes": [{"name": "第三范式", "description": "限制传递依赖"},
                          {"name": "传递依赖", "description": "相关概念"}], "edges": [{"source": 1, "target": 2,
                          "relation": "依赖", "description": "第三范式限制非主属性的传递依赖"}]}
        elif '"title": "ReviewDraft"' in instruction:
            structured = {"title": "范式复习计划", "goal": "辨认传递依赖", "questions": [
                {"pointId": supplied["weakPoints"][0]["id"], "day": 0, "prompt": "第三范式主要处理什么？",
                 "choices": ["传递依赖", "排序", "索引", "投影"], "correct": 0, "explanation": "非主属性的传递依赖。"}]}
        if structured is not None:
            return httpx.Response(200, json={"choices": [{"message": {"content": json.dumps(structured)}}]})
        sources = supplied["sources"]
        self.answer_sources = sources
        body = "答案见 [[1]]，再次引用 [[1]]。[[99]]" if sources else "当前课程暂无相关资料。"
        return httpx.Response(200, json={"choices": [{"message": {"content": body}}]})

    def upload(self, content, material="z-first", project="db", filename="笔记.txt", user=0):
        return self.client.post(
            "/api/v1/materials",
            headers=self.auth(user),
            data={"projectId": project, "materialId": material},
            files={"file": (filename, content)},
        )

    def answer(self, message="m-1", question="3NF 是什么？", material=None, project="db", user=0):
        return self.client.post(
            "/api/v1/answers",
            headers=self.auth(user),
            json={
                "projectId": project,
                "conversationId": "conv-1",
                "messageId": message,
                "question": question,
                "materialId": material,
            },
        )

    def test_upload_retrieval_and_idempotency(self):
        self.set_models()
        normalized = "第三范式限制非主属性的传递依赖。"
        first = self.upload(normalized.encode())
        self.assertEqual(first.status_code, 200, first.text)
        self.assertEqual(first.json()["chunks"][0]["text"], normalized)
        self.assertEqual(self.upload("索引用来加速查询。".encode(), material="index").status_code, 200)

        a = self.answer()
        self.assertEqual(a.status_code, 200, a.text)
        self.assertEqual(a.json()["body"], "答案见 [1]，再次引用 [2]。")
        self.assertEqual([c["order"] for c in a.json()["citations"]], [1, 2])
        self.assertEqual([c["quoted"] for c in a.json()["citations"]], [normalized, normalized])
        self.assertEqual({c["materialId"] for c in a.json()["citations"]}, {"z-first"})

        call_count = len(self.model_calls)
        self.assertEqual(self.upload(normalized.encode(), material="a-duplicate").json(), first.json())
        self.assertEqual(self.answer().json(), a.json())
        self.assertEqual(len(self.model_calls), call_count)
        self.assertEqual(self.upload(b"changed file").status_code, 409)
        mismatched = self.upload(normalized.encode(), material="wrong-format", filename="fake.pdf")
        self.assertEqual(mismatched.status_code, 415)
        self.assertEqual(self.answer(question="different question").status_code, 409)
        targeted = self.answer(message="m-2", material="a-duplicate").json()
        self.assertEqual({c["materialId"] for c in targeted["citations"]}, {"a-duplicate"})

        with psycopg.connect(TEST_DSN) as conn:
            rows = conn.execute(
                """
                SELECT tm.storage_path, ch.embedding_model, vector_dims(ch.embedding)
                FROM teaching_material tm JOIN material_chunk ch USING (material_id)
                JOIN study_project p USING (project_id) WHERE p.user_id = %s ORDER BY tm.material_id
            """,
                (self.users[0],),
            ).fetchall()
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[0][1:], (EMBEDDING_MODEL, 1024))
        self.assertEqual((self.file_root / rows[0][0]).read_text(encoding="utf-8"), normalized)

    def test_auth_cors_isolation_and_provider_retry(self):
        self.set_models()
        self.assertEqual(self.client.get("/api/v1/health").status_code, 401)
        self.assertEqual(self.client.get("/api/v1/health", headers=self.auth()).json(), {"status": "ok"})
        preflight = self.client.options(
            "/api/v1/materials",
            headers={
                "Origin": ORIGIN,
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "authorization,content-type",
            },
        )
        self.assertEqual(preflight.headers["access-control-allow-origin"], ORIGIN)
        self.assertEqual(self.upload(b"private reference").status_code, 200)
        self.assertEqual(self.answer(material="z-first", user=1).status_code, 404)
        self.assertEqual(self.answer(material="z-first", project="different").status_code, 404)
        self.assertEqual(self.answer(user=1).json()["citations"], [])

        self.model_failure = True
        self.assertEqual(self.answer().status_code, 502)
        self.model_failure = False
        with ThreadPoolExecutor(2) as workers:
            first, second = list(workers.map(lambda _: self.answer(), range(2)))
        self.assertEqual(first.status_code, 200, first.text)
        self.assertEqual(second.json(), first.json())
        with psycopg.connect(TEST_DSN) as conn:
            count = conn.execute(
                """
                SELECT count(*) FROM chat_message JOIN conversation USING (conversation_id)
                JOIN study_project USING (project_id) WHERE user_id = %s
            """,
                (self.users[0],),
            ).fetchone()[0]
        self.assertEqual(count, 2)

    def test_user_model_binding_and_isolated_dispatch(self):
        self.assertEqual(self.client.get(MODEL_SETTINGS).status_code, 401)
        self.assertEqual(self.answer().status_code, 409)
        self.assertEqual(self.model_calls, [])
        for api_url in (
            "http://localhost:11434/v1",
            "https://api.deepseek.com@localhost/v1",
            "https://api.deepseek.com/v1/elsewhere",
            "https://api.deepseek.com/v1?next=a",
        ):
            bad = self.client.put(
                MODEL_SETTINGS, headers=self.auth(), json={**PROVIDERS[0], "baseUrl": api_url}
            )
            self.assertEqual(bad.status_code, 422)
            self.assertNotIn(PROVIDERS[0]["apiKey"], bad.text)

        too_long = "private-" * 600
        bad = self.client.put(MODEL_SETTINGS, headers=self.auth(), json={**PROVIDERS[0], "apiKey": too_long})
        self.assertEqual(bad.status_code, 422)
        self.assertNotIn("private-", bad.text)
        self.set_models()
        with ThreadPoolExecutor(2) as workers:
            responses = list(workers.map(lambda user: self.answer(user=user), range(2)))
        self.assertTrue(all(response.status_code == 200 for response in responses))
        self.assertCountEqual(
            self.completions,
            [
                ("api.deepseek.com", "deepseek-chat", f"Bearer {PROVIDERS[0]['apiKey']}"),
                ("api.openai.com", "gpt-4.1-mini", f"Bearer {PROVIDERS[1]['apiKey']}"),
            ],
        )

        with psycopg.connect(TEST_DSN) as conn:
            ciphertext = conn.execute(
                "SELECT encrypted_api_key FROM cluedesk.user_model WHERE user_id = %s", (self.users[0],)
            ).fetchone()[0]
        self.assertNotIn(PROVIDERS[0]["apiKey"].encode(), ciphertext)
        self.assertEqual(self.cipher.decrypt(ciphertext).decode(), PROVIDERS[0]["apiKey"])
        status = self.client.get(MODEL_SETTINGS, headers=self.auth()).json()
        self.assertEqual(status["model"], "deepseek-chat")
        self.assertNotIn("apiKey", status)

        replacement = self.client.put(
            MODEL_SETTINGS,
            headers=self.auth(),
            json={
                **PROVIDERS[0],
                "apiKey": "rotated-key",
            },
        )
        self.assertEqual(replacement.status_code, 200, replacement.text)
        self.assertNotIn("rotated-key", replacement.text)
        self.assertEqual(self.answer(message="rotated").status_code, 200)
        self.assertEqual(self.completions[-1][2], "Bearer rotated-key")
        self.assertEqual(self.client.delete(MODEL_SETTINGS, headers=self.auth()).status_code, 204)
        self.assertFalse(self.client.get(MODEL_SETTINGS, headers=self.auth()).json()["configured"])
        self.assertEqual(self.answer(message="deleted").status_code, 409)
        self.assertEqual(self.answer(message="other-user", user=1).status_code, 200)
        self.assertEqual(self.completions[-1][0], "api.openai.com")

    def test_document_formats_and_invalid_uploads(self):
        document = Document()
        document.add_paragraph("Normalization in a Word document")
        slides = Presentation()
        slides.slides.add_slide(slides.slide_layouts[0]).shapes.title.text = "Normalization on a slide"
        pdf = PdfWriter()
        page = pdf.add_blank_page(width=200, height=200)
        font = DictionaryObject(
            {
                NameObject("/Type"): NameObject("/Font"),
                NameObject("/Subtype"): NameObject("/Type1"),
                NameObject("/BaseFont"): NameObject("/Helvetica"),
            }
        )
        page[NameObject("/Resources")] = DictionaryObject(
            {NameObject("/Font"): DictionaryObject({NameObject("/F1"): font})}
        )
        stream = DecodedStreamObject()
        stream.set_data(b"BT /F1 12 Tf 10 100 Td (Normalization in a PDF) Tj ET")
        page[NameObject("/Contents")] = stream
        for extension, write, expected_page, excerpt in (
            ("docx", document.save, None, "Word document"),
            ("pptx", slides.save, 1, "on a slide"),
            ("pdf", pdf.write, 1, "in a PDF"),
        ):
            with self.subTest(extension=extension):
                stream = BytesIO()
                write(stream)
                response = self.upload(stream.getvalue(), material=extension, filename=f"fixture.{extension}")
                self.assertEqual(response.status_code, 200, response.text)
                self.assertEqual(response.json()["pageCount"], expected_page)
                self.assertIn(excerpt, response.json()["chunks"][0]["text"])

        self.assertEqual(self.upload(b"# Review", material="md", filename="review.md").status_code, 200)
        self.assertEqual(self.upload(b"not a PDF", filename="bad.pdf").status_code, 415)
        self.assertEqual(self.upload(b"").status_code, 422)
        self.assertEqual(self.upload(b"binary\x00text").status_code, 415)
        too_large = self.client.post(
            "/api/v1/materials", headers={**self.auth(), "Content-Length": str(51 * 1024 * 1024)}
        )
        self.assertEqual(too_large.status_code, 413)

    def test_material_tags_and_backend_study_workflows(self):
        self.set_models()
        auth = self.auth()
        material = "第三范式限制传递依赖。"
        uploaded = self.upload(material.encode())
        self.assertEqual(uploaded.json()["category"], "课件", uploaded.text)
        self.assertEqual(self.upload(b"Another course", project="other").status_code, 200)
        self.assertEqual(self.upload(b"Private", user=1).status_code, 200)
        for project in ("db", "other"):
            result = self.client.put(f"/api/v1/projects/{project}/materials/z-first/labels", headers=auth,
                                     json={"tags": ["期末复习", "SQL", "ｓｑｌ"], "category": "复习讲义"})
            self.assertEqual(result.status_code, 200, result.text)
            self.assertEqual(len(result.json()["tags"]), 2)
        result = self.client.get("/api/v1/materials", headers=auth, params={"tag": "ＳＱＬ"})
        self.assertEqual({item["projectId"] for item in result.json()["items"]}, {"db", "other"})
        self.assertEqual(self.client.get("/api/v1/materials", params={"tag": "SQL"},
                                         headers=self.auth(1)).json()["items"], [])
        self.assertEqual(self.client.get("/api/v1/projects/db/materials/z-first/file", headers=auth).text, material)
        protected = self.client.post("/api/v1/projects/db/materials/z-first/classify", headers=auth)
        self.assertEqual(protected.json()["category"], "复习讲义")

        answer = self.answer()
        self.assertEqual(answer.status_code, 200, answer.text)
        prefix = "/api/v1/projects/db/"
        project_profile = self.client.post(prefix + "profiles", headers=auth)
        self.assertEqual(project_profile.status_code, 200, project_profile.text)
        self.assertEqual(project_profile.json()["messageCount"], 2)
        scope = {"conversationId": "conv-1"}
        for resource in ("profiles", "graphs"):
            for version in (1, 2):
                response = self.client.post(prefix + resource, params=scope, headers=auth)
                self.assertEqual(response.status_code, 200, response.text)
                self.assertEqual(self.client.get(prefix + resource, params=scope, headers=auth).json()["version"], version)
        self.assertEqual(self.client.get(prefix + "profiles", headers=auth).json()["version"], 1)
        history = self.client.get(prefix + "history", params={"point": "第三范式", "q": "3NF"}, headers=auth)
        self.assertEqual(len(history.json()["items"]), 1, history.text)
        self.assertEqual(self.client.get(prefix + "history", params={"start": "2099-01-01T00:00:00Z"},
                                         headers=auth).json()["items"], [])

        response = self.client.post(prefix + "reviews", headers=auth)
        self.assertEqual(response.status_code, 200, response.text)
        question = response.json()["questions"][0]
        self.assertNotIn("correct", question)
        endpoint = "/api/v1/attempts"
        data = {"questionId": question["id"], "attemptId": "try-1", "choice": 0}
        self.assertEqual(self.client.post(endpoint, json=data, headers=self.auth(1)).status_code, 404)
        graded = self.client.post(endpoint, json=data, headers=auth)
        self.assertEqual(graded.status_code, 200, graded.text)
        self.assertTrue(graded.json()["correct"])
        self.assertEqual(self.client.post(endpoint, json=data, headers=auth).json(), graded.json())
        self.assertEqual(self.client.post(endpoint, json={**data, "choice": 1}, headers=auth).status_code, 409)
        self.assertEqual(self.client.get(prefix + "reviews", headers=auth).json()["status"], "completed")
        ranking = self.client.get("/api/v1/projects/exploration", headers=auth)
        self.assertEqual(ranking.status_code, 200, ranking.text)
        self.assertEqual([(i["known"], i["attempts"]) for i in ranking.json()["items"] if i["projectId"] == "db"], [(1, 1)])

    def test_compound_question_covers_terms_outside_global_top_six(self):
        self.set_models()
        for index in range(7):
            self.assertEqual(self.upload(f"关系的性质 {index}".encode(), material=f"decoy-{index}").status_code, 200)
        for label in ("候选码", "外码", "超码"):
            self.assertEqual(self.upload(f"定义：{label}。".encode(), material=f"term-{len(self.model_calls)}").status_code, 200)
        self.assertEqual(self.upload("隔离课程的外码定义".encode(), project="other").status_code, 200)
        response = self.answer(question="请解释候选码、外码和超码的区别")
        self.assertEqual(response.status_code, 200, response.text)
        found = {source["text"] for source in self.answer_sources}
        self.assertTrue({"定义：候选码。", "定义：外码。", "定义：超码。"} <= found)
        self.assertNotIn("隔离课程的外码定义", found)

    def test_material_summary_samples_later_sections(self):
        self.set_models()
        content = "\n".join(f"第{section:02}节 " + "课程正文" * 290 for section in range(1, 21))
        uploaded = self.upload(content.encode(), material="complete-notes")
        self.assertEqual(uploaded.status_code, 200, uploaded.text)
        response = self.answer(question="帮我梳理这份课件的核心重点", material="complete-notes")
        self.assertEqual(response.status_code, 200, response.text)
        seen = "\n".join(item["text"] for item in self.answer_sources)
        self.assertIn("第01节", seen)
        self.assertIn("第20节", seen)

    def test_saved_project_and_uploaded_details_are_account_scoped(self):
        self.set_models()
        course = {"name": "同步课程", "subject": "数据库"}
        owner = self.auth()
        self.assertEqual(self.client.put("/api/v1/projects/synced", json=course, headers=owner).status_code, 200)
        self.assertEqual(self.client.get("/api/v1/projects", headers=owner).json()["items"][0]["name"], course["name"])
        self.assertEqual(self.client.get("/api/v1/projects", headers=self.auth(1)).json()["items"], [])
        self.assertEqual(self.upload(b"Remote notes", project="synced").status_code, 200)
        entry = "/api/v1/projects/synced/materials/z-first"
        self.assertEqual(self.client.get(entry, headers=owner).json()["chunks"][0]["text"], "Remote notes")
        self.assertEqual(self.client.get(entry, headers=self.auth(1)).status_code, 404)
        review = self.client.post("/api/v1/projects/synced/reviews", headers=owner)
        self.assertEqual((review.status_code, review.json()["detail"]["code"]), (409, "profile_required"))
