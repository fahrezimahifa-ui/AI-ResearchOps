from __future__ import annotations

from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="AIRESEARCH_", env_file=".env", extra="ignore")

    database_url: str = f"sqlite:///{(DATA_DIR / 'airesearchops.db').as_posix()}"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    gemini_embed_model: str = "text-embedding-004"
    disable_docs: bool = False
    cors_origins: str = "http://localhost:3002,http://127.0.0.1:3002"
    cors_origin_regex: str = r"^https://ai-researchops(-sagittarius2|-[a-z0-9]+-sagittarius2)?\.vercel\.app$"

    @property
    def is_postgres(self) -> bool:
        return self.database_url.startswith("postgresql")

    @property
    def runtime_mode(self) -> str:
        import os

        key = self.gemini_api_key or os.environ.get("GEMINI_API_KEY", "")
        return "gemini_live" if key.strip() else "local_deterministic"

    @property
    def effective_gemini_key(self) -> str:
        import os

        return (self.gemini_api_key or os.environ.get("GEMINI_API_KEY", "")).strip()

    @property
    def parsed_cors_origins(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()
