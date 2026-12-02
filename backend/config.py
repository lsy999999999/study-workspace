import os
from dataclasses import dataclass, field
from pathlib import Path

import httpx
from cryptography.fernet import Fernet

EMBEDDING_MODEL = "qwen3-embedding:0.6b"
EMBEDDING_DIMENSIONS = 1024
MAX_UPLOAD_BYTES = 50 * 1024 * 1024
JWT_AUDIENCE = "cluedesk-api"
DEFAULT_CHAT_URLS = (
    "https://api.deepseek.com/v1",
    "https://api.openai.com/v1",
    "https://dashscope.aliyuncs.com/compatible-mode/v1",
    "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
)


def database_url() -> str:
    return os.environ["CLUEDESK_DATABASE_URL"]


def jwt_secret() -> str:
    secret = os.getenv("CLUEDESK_JWT_SECRET", "")
    if len(secret.encode()) < 32:
        raise ValueError("CLUEDESK_JWT_SECRET must contain at least 32 bytes")
    return secret


def normalize_chat_url(value: str) -> str:
    url = httpx.URL(value.strip().rstrip("/"))
    if (
        url.scheme != "https"
        or not url.host
        or url.userinfo
        or url.query
        or url.fragment
        or url.path.removesuffix("/").endswith("/chat/completions")
    ):
        raise ValueError("Expected an HTTPS model API base URL")
    return str(url).rstrip("/")


@dataclass(frozen=True)
class ChatProvider:
    base_url: str
    model: str
    api_key: str = field(repr=False)


@dataclass(frozen=True)
class Settings:
    database_url: str
    file_root: Path
    cors_origins: tuple[str, ...]
    ollama_url: str
    secret: str | None = field(repr=False)
    demo_user_id: int | None
    demo_chat: ChatProvider | None = None
    model_cipher: Fernet | None = field(default=None, repr=False)
    allowed_chat_urls: tuple[str, ...] = DEFAULT_CHAT_URLS

    @classmethod
    def from_env(cls):
        demo = os.getenv("CLUEDESK_DEMO_USER_ID")
        origins = os.getenv("CLUEDESK_CORS_ORIGINS", "http://127.0.0.1:5500,http://localhost:5500")
        demo_chat = None
        cipher = None
        if demo:
            chat_model = os.environ["CLUEDESK_CHAT_MODEL"].strip()
            if not 1 <= len(chat_model) <= 100:
                raise ValueError("CLUEDESK_CHAT_MODEL must contain 1 to 100 characters")
            demo_chat = ChatProvider(
                os.getenv("CLUEDESK_CHAT_URL", "http://127.0.0.1:11434/v1").rstrip("/"),
                chat_model,
                os.getenv("CLUEDESK_CHAT_KEY", ""),
            )
        else:
            try:
                cipher = Fernet(os.environ["CLUEDESK_MODEL_KEY_ENCRYPTION_KEY"])
            except (KeyError, ValueError) as exc:
                raise ValueError("Configure CLUEDESK_MODEL_KEY_ENCRYPTION_KEY with a Fernet key") from exc
        extra_urls = os.getenv("CLUEDESK_EXTRA_CHAT_URLS", "").split(",")
        allowed_urls = tuple(
            dict.fromkeys(
                (*DEFAULT_CHAT_URLS, *(normalize_chat_url(url) for url in extra_urls if url.strip()))
            )
        )
        return cls(
            database_url(),
            Path(os.getenv("CLUEDESK_FILE_ROOT", Path(__file__).parent / "data")).resolve(),
            tuple(origin.strip() for origin in origins.split(",") if origin.strip()),
            os.getenv("CLUEDESK_OLLAMA_URL", "http://127.0.0.1:11434").rstrip("/"),
            None if demo else jwt_secret(),
            int(demo) if demo else None,
            demo_chat,
            cipher,
            allowed_urls,
        )
