from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_DIR = Path(__file__).resolve().parents[2]
SHARED_DIR = ROOT_DIR / "shared"


class BrandConfig(BaseModel):
    name: str = "Sanad"
    urdu_name: str = "سند"
    tagline: str = "Verifiable Bilingual Voice-to-Action & Accessibility Agent Platform"
    version: str = "0.1.0"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    storage_backend: Literal["local", "firestore"] = "local"
    local_data_dir: str = "./local_data"

    google_cloud_project: str = ""
    google_cloud_location: str = "us-central1"
    gcs_bucket_name: str = ""

    gemini_api_keys: str = ""
    gemini_api_key: str = ""

    fallback_openai_base_url: str = ""
    fallback_openai_api_key: str = ""
    fallback_openai_model: str = "llama-3.3-70b-versatile"

    speechmatics_api_key: str = ""

    rag_confidence_threshold: float = Field(default=0.72, ge=0.0, le=1.0)
    max_verification_loops: int = Field(default=2, ge=1, le=5)
    embedding_model: str = "gemini-embedding-001"
    embedding_version: str = "2026-v1"
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    @property
    def gemini_key_pool(self) -> list[str]:
        keys: list[str] = []
        for raw in self.gemini_api_keys.split(","):
            cleaned = raw.strip()
            if cleaned and cleaned not in keys:
                keys.append(cleaned)
        single = self.gemini_api_key.strip()
        if single and single not in keys:
            keys.append(single)
        return keys

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def local_data_path(self) -> Path:
        p = Path(self.local_data_dir)
        if not p.is_absolute():
            p = Path(__file__).resolve().parents[1] / p
        return p

    @property
    def shared_packs_dir(self) -> Path:
        return SHARED_DIR / "packs"

    def load_brand(self) -> BrandConfig:
        brand_file = SHARED_DIR / "brand.json"
        if brand_file.exists():
            data = json.loads(brand_file.read_text(encoding="utf-8"))
            return BrandConfig.model_validate(data)
        return BrandConfig()


@lru_cache(maxsize=1)
def get_cached_settings() -> Settings:
    return Settings()
