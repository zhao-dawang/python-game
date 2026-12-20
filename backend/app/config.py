from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


ROOT_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = Path(__file__).resolve().parent / "data"


class Settings(BaseSettings):
    ai_api_key: str = ""
    ai_base_url: str = "https://api.deepseek.com/v1"
    ai_model: str = "deepseek-chat"
    port: int = 7860
    rate_limit_per_hour: int = 30
    trust_proxy_headers: bool = False

    model_config = SettingsConfigDict(
        env_file=str(ROOT_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def ai_mode(self) -> str:
        return "online" if self.ai_api_key.strip() else "offline"


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
