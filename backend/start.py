"""Start the local ClueDesk demo with its database and both frontends."""

import json
import argparse
import os
import shutil
import subprocess
import sys
from hashlib import sha256
from pathlib import Path
from urllib.error import URLError
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parent.parent
VENV = ROOT / "backend/.venv"
DEFAULT_DATABASE = "postgresql://cluedesk:cluedesk-local-demo@127.0.0.1:55432/cluedesk_demo"


def run(*command, env=None):
    subprocess.run(command, cwd=ROOT, env=env, check=True)


def local_python():
    if sys.version_info < (3, 11):
        raise RuntimeError("请使用 Python 3.11 或更新版本。")
    if sys.prefix != sys.base_prefix:
        return
    python = VENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    if not python.exists():
        run(sys.executable, "-m", "venv", str(VENV))
    requirements = ROOT / "backend/requirements.txt"
    fingerprint = sha256(requirements.read_bytes()).hexdigest()
    marker = VENV / "cluedesk-requirements.txt"
    if not marker.exists() or marker.read_text(encoding="ascii") != fingerprint:
        run(str(python), "-m", "pip", "install", "-r", str(requirements))
        marker.write_text(fingerprint, encoding="ascii")
    raise SystemExit(subprocess.call((str(python), "-m", "backend.start", *sys.argv[1:]), cwd=ROOT))


def migrate(dsn):
    import psycopg

    migrations = (
        ("SELECT to_regclass('public.app_user') IS NOT NULL", "step4/01_schema.sql"),
        ("SELECT to_regclass('public.idx_project_user_created') IS NOT NULL", "step4/02_indexes.sql"),
        ("SELECT to_regprocedure('public.sa_check_parent_message()') IS NOT NULL", "step4/03_integrity_triggers.sql"),
        ("SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='material_chunk' "
         "AND table_schema='public' AND column_name='embedding')", "step4/06_semantic_search.sql"),
        ("SELECT to_regclass('cluedesk.browser_answer') IS NOT NULL", "backend/01_browser_ids.sql"),
        ("SELECT false", "backend/02_embedding_trigger.sql"),
        ("SELECT to_regclass('cluedesk.user_model') IS NOT NULL", "backend/03_user_model.sql"),
        ("SELECT to_regclass('cluedesk.question_choices') IS NOT NULL", "backend/04_study_workflows.sql"),
    )
    with psycopg.connect(dsn, autocommit=True, connect_timeout=5) as conn:
        conn.execute("SELECT pg_advisory_lock(81232121)")
        for check, relative in migrations:
            if not conn.execute(check).fetchone()[0]:
                print(f"初始化 {relative}", flush=True)
                conn.execute((ROOT / relative).read_text(encoding="utf-8"))
        return conn.execute("""
            INSERT INTO app_user (username, email, password_hash)
            VALUES ('cluedesk-local-demo', 'cluedesk-local-demo@example.test', '!')
            ON CONFLICT (username) DO UPDATE SET user_status = 'active' RETURNING user_id
        """).fetchone()[0]


def list_models(url):
    with urlopen(url + "/api/tags", timeout=3) as response:
        return {item["name"] for item in json.load(response)["models"]}


def prepare_ollama(url, models):
    try:
        installed = list_models(url)
    except (URLError, TimeoutError):
        raise RuntimeError("请先打开 Ollama 应用，等它启动后重新运行。") from None
    command = shutil.which("ollama") or "/Applications/Ollama.app/Contents/Resources/ollama"
    for model in models:
        if model not in installed:
            if not Path(command).is_file():
                raise RuntimeError(f"请在 Ollama 中先下载模型 {model}。")
            print(f"首次下载模型 {model}，请等待完成。", flush=True)
            run(command, "pull", model, env={**os.environ, "OLLAMA_HOST": url})


def main():
    local_python()
    import uvicorn

    from .config import EMBEDDING_MODEL

    parser = argparse.ArgumentParser(description="启动 ClueDesk 本机演示")
    parser.add_argument("--ai", choices=("ollama", "codex"), default="ollama",
                        help="问答来源。codex 使用本机已登录的 Codex 账号，ollama 使用本地 Qwen")
    args = parser.parse_args()

    dsn = os.getenv("CLUEDESK_DATABASE_URL")
    if not dsn:
        if not shutil.which("docker"):
            raise RuntimeError("请安装并打开 Docker Desktop。")
        print("正在启动本地演示数据库。", flush=True)
        run("docker", "compose", "up", "-d", "--wait", "db")
        dsn = DEFAULT_DATABASE
    ollama = os.getenv("CLUEDESK_OLLAMA_URL", "http://127.0.0.1:11434").rstrip("/")
    chat = os.getenv("CLUEDESK_CHAT_MODEL", "qwen2.5:3b")
    chat_url = os.getenv("CLUEDESK_CHAT_URL", ollama + "/v1").rstrip("/")
    if args.ai == "codex":
        if not shutil.which("codex"):
            raise RuntimeError("请先安装 Codex 命令行并执行 codex login。")
        result = subprocess.run(["codex", "login", "status"], capture_output=True, text=True, timeout=15)
        if result.returncode:
            raise RuntimeError("请先执行 codex login，登录你的 Codex 账号。")
        chat, chat_url = "codex", "codex://local"
    prepare_ollama(ollama, [EMBEDDING_MODEL] + ([chat] if chat_url == ollama + "/v1" else []))
    user = migrate(dsn)
    os.environ.update(CLUEDESK_DATABASE_URL=dsn, CLUEDESK_DEMO_USER_ID=str(user),
                      CLUEDESK_CHAT_MODEL=chat, CLUEDESK_CHAT_URL=chat_url, CLUEDESK_OLLAMA_URL=ollama)
    port = int(os.getenv("CLUEDESK_PORT", "8000"))
    print(f"ClueDesk · 问答来源：{'Codex 已登录账号' if args.ai == 'codex' else chat}\n极简版 http://127.0.0.1:{port}/?appearance=minimal\n"
          f"航海版 http://127.0.0.1:{port}/story/?appearance=story", flush=True)
    uvicorn.run("backend.main:create_app", factory=True, host="127.0.0.1", port=port)


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, subprocess.CalledProcessError) as exc:
        sys.exit(f"启动失败。{exc}")
