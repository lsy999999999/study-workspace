import os
from dataclasses import dataclass
from pathlib import Path

EMBEDDING_MODEL = "qwen3-embedding:0.6b"
EMBEDDING_DIMENSIONS = 1024
MAX_UPLOAD_BYTES = 50 * 1024 * 1024
JWT_AUDIENCE = "cluedesk-api"


def database_url() -> str:
    return os.environ["CLUEDESK_DATABASE_URL"]


def jwt_secret() -> str:
    secret = os.getenv("CLUEDESK_JWT_SECRET", "")
    if len(secret.encode()) < 32:
        raise ValueError("CLUEDESK_JWT_SECRET must contain at least 32 bytes")
    return secret


@dataclass(frozen=True)
class Settings:
    database_url: str
    file_root: Path
    cors_origins: tuple[str, ...]
    ollama_url: str
    chat_url: str
    chat_key: str
    chat_model: str
    secret: str | None
    demo_user_id: int | None

    @classmethod
    def from_env(cls):
        demo = os.getenv("CLUEDESK_DEMO_USER_ID")
        origins = os.getenv("CLUEDESK_CORS_ORIGINS", "http://127.0.0.1:5500,http://localhost:5500")
        chat_model = os.environ["CLUEDESK_CHAT_MODEL"].strip()
        if not 1 <= len(chat_model) <= 100:
            raise ValueError("CLUEDESK_CHAT_MODEL must contain 1 to 100 characters")
        return cls(
            database_url(),
            Path(os.getenv("CLUEDESK_FILE_ROOT", Path(__file__).parent / "data")).resolve(),
            tuple(origin.strip() for origin in origins.split(",") if origin.strip()),
            os.getenv("CLUEDESK_OLLAMA_URL", "http://127.0.0.1:11434").rstrip("/"),
            os.getenv("CLUEDESK_CHAT_URL", "http://127.0.0.1:11434/v1").rstrip("/"),
            os.getenv("CLUEDESK_CHAT_KEY", ""),
            chat_model,
            None if demo else jwt_secret(),
            int(demo) if demo else None,
        )
