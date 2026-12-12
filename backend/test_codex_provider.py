import json
import subprocess
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import HTTPException

from .codex_provider import complete


class CodexProviderTest(unittest.TestCase):
    def test_text_and_strict_schema_with_no_user_config(self):
        def execute(command, **kwargs):
            self.assertIn("--ignore-user-config", command)
            self.assertIn("--ephemeral", command)
            self.assertEqual(command[-1], "-")
            self.assertIn("课程", kwargs["input"])
            schema = json.loads(Path(command[command.index("--output-schema") + 1]).read_text(encoding="utf-8"))
            self.assertFalse(schema["additionalProperties"])
            self.assertEqual(schema["required"], ["answer"])
            Path(command[command.index("--output-last-message") + 1]).write_text('{"answer":"3"}', encoding="utf-8")

        with patch("backend.codex_provider.shutil.which", return_value="/usr/bin/codex"), patch(
            "backend.codex_provider.subprocess.run", side_effect=execute
        ):
            result = complete([{"role": "user", "content": "课程测试"}], {
                "type": "object", "properties": {"answer": {"type": "string"}}
            })
        self.assertEqual(json.loads(result), {"answer": "3"})

    def test_timeout_returns_actionable_error(self):
        with patch("backend.codex_provider.shutil.which", return_value="/usr/bin/codex"), patch(
            "backend.codex_provider.subprocess.run", side_effect=subprocess.TimeoutExpired("codex", 180)
        ):
            with self.assertRaises(HTTPException) as raised:
                complete([])
        self.assertEqual(raised.exception.status_code, 504)
