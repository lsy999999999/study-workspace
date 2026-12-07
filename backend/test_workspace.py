"""The combined workspace must keep UI assets public and API routes protected."""
import tempfile
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

from .config import Settings
from .main import create_app


class WorkspaceTest(unittest.TestCase):
    def setUp(self):
        root = self.enterContext(tempfile.TemporaryDirectory())
        self.client = TestClient(create_app(Settings(
            "postgresql:///unused", Path(root), (), "http://ollama.test",
            "workspace-test-secret-with-at-least-32-bytes", None,
        )))

    def test_both_appearances_use_same_origin_api(self):
        for path in ("/", "/index.html", "/story/", "/story/index.html"):
            response = self.client.get(path)
            self.assertEqual(response.status_code, 200)
            self.assertIn('<meta name="study-api-base" content="/api/v1">', response.text)
        for path in ("/appearance.js", "/progress.js", "/story/integration.js",
                     "/story/assets/fresh-ocean/fonts/LearningHand.woff2"):
            self.assertEqual(self.client.get(path).status_code, 200, path)

    def test_api_and_model_settings_are_not_shadowed(self):
        self.assertEqual(self.client.get("/model-settings").status_code, 200)
        self.assertEqual(self.client.get("/api/v1/health").status_code, 401)
        self.assertEqual(self.client.get("/api/v1/model-settings").status_code, 401)
        self.assertEqual(self.client.post("/api/v1/answers", json={}).status_code, 401)
        self.assertEqual(self.client.get("/backend/config.py").status_code, 404)
        self.assertEqual(self.client.get("/story/../../backend/config.py").status_code, 404)
