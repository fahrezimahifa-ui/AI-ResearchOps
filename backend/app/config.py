from __future__ import annotations

import os
from contextvars import ContextVar
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)

# Ephemeral per-request BYOK Gemini API key (memory-only, never logged or persisted)
_request_gemini_key: ContextVar[str] = ContextVar("request_gemini_key", default="")


def set_request_gemini_key(key: str | None):
    cleaned = (key or "").strip()
    return _request_gemini_key.set(cleaned)


def reset_request_gemini_key(token) -> None:
    _request_gemini_key.reset(token)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="AIRESEARCH_", env_file=".env", extra="ignore")

    database_url: str = f"sqlite:///{(DATA_DIR / 'airesearchops.db').as_posix()}"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    gemini_embed_model: str = "text-embedding-004"
    disable_docs: bool = False
    trust_proxy_headers: bool = False
    cors_origins: str = "http://localhost:3002,http://127.0.0.1:3002"
    cors_origin_regex: str = r"^https://ai-researchops(-sagittarius2|-[a-z0-9]+-sagittarius2)?\.vercel\.app$"

    @property
    def is_postgres(self) -> bool:
        return self.database_url.startswith("postgresql")

    @property
    def effective_gemini_key(self) -> str:
        req_key = _request_gemini_key.get()
        if req_key:
            return req_key
        return (self.gemini_api_key or os.environ.get("GEMINI_API_KEY", "")).strip()

    @property
    def runtime_mode(self) -> str:
        return "gemini_live" if self.effective_gemini_key else "local_deterministic"

    @property
    def parsed_cors_origins(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()
