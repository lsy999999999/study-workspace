from typing import Annotated

import httpx
from cryptography.fernet import InvalidToken
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, SecretStr, StringConstraints

from .config import ChatProvider, Settings, normalize_chat_url


class ModelSettingsRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    baseUrl: Annotated[str, StringConstraints(min_length=1, max_length=500)]
    model: Annotated[
        str,
        StringConstraints(
            strip_whitespace=True, min_length=1, max_length=100, pattern=r"^[^\x00-\x1f\x7f]+$"
        ),
    ]
    apiKey: SecretStr = Field(min_length=1, max_length=4096)


def status(conn, owner, settings: Settings):
    row = conn.execute(
        "SELECT base_url, model_id FROM cluedesk.user_model WHERE user_id = %s", (owner,)
    ).fetchone()
    return {
        "configured": row is not None,
        "baseUrl": row["base_url"] if row else None,
        "model": row["model_id"] if row else None,
        "availableBaseUrls": settings.allowed_chat_urls,
    }


def save(conn, owner, data: ModelSettingsRequest, settings: Settings):
    try:
        base_url = normalize_chat_url(data.baseUrl)
    except (httpx.InvalidURL, ValueError):
        raise HTTPException(422, "请输入服务列表中的 HTTPS API 地址。") from None
    if base_url not in settings.allowed_chat_urls:
        raise HTTPException(422, "请选择服务列表中的 API 地址。")

    api_key = data.apiKey.get_secret_value().strip()
    if not api_key or any(not "!" <= char <= "~" for char in api_key):
        raise HTTPException(422, "请输入有效的 API Key。")
    encrypted = settings.model_cipher.encrypt(api_key.encode("ascii"))
    conn.execute(
        """
        INSERT INTO cluedesk.user_model (user_id, base_url, model_id, encrypted_api_key)
        VALUES (%s, %s, %s, %s)
        ON CONFLICT (user_id) DO UPDATE SET base_url = EXCLUDED.base_url,
            model_id = EXCLUDED.model_id, encrypted_api_key = EXCLUDED.encrypted_api_key
    """,
        (owner, base_url, data.model, encrypted),
    )
    return status(conn, owner, settings)


def remove(conn, owner):
    conn.execute("DELETE FROM cluedesk.user_model WHERE user_id = %s", (owner,))


def chat_provider(conn, owner, settings: Settings) -> ChatProvider:
    if settings.demo_chat is not None:
        return settings.demo_chat
    row = conn.execute(
        """
        SELECT base_url, model_id, encrypted_api_key FROM cluedesk.user_model WHERE user_id = %s
    """,
        (owner,),
    ).fetchone()
    if not row or row["base_url"] not in settings.allowed_chat_urls:
        raise HTTPException(409, "请先在 /model-settings 配置你自己的模型 API。")
    try:
        api_key = settings.model_cipher.decrypt(row["encrypted_api_key"]).decode("ascii")
    except InvalidToken:
        raise HTTPException(503, "无法读取已保存的 API Key，请重新保存模型设置。") from None
    return ChatProvider(row["base_url"], row["model_id"], api_key)
