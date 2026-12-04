from __future__ import annotations

from typing import Any

from fastapi import APIRouter

from app.config import BrandConfig
from app.deps import ModelRouterDep, SettingsDep, StorageDep

router = APIRouter(tags=["system"])


@router.get("/healthz")
async def healthz(settings: SettingsDep) -> dict[str, Any]:
    brand = settings.load_brand()
    return {
        "status": "ok",
        "brand": brand.name,
        "version": brand.version,
    }


@router.get("/readyz")
async def readyz(
    settings: SettingsDep,
    storage: StorageDep,
    model_router: ModelRouterDep,
) -> dict[str, Any]:
    storage_health = await storage.healthcheck()
    return {
        "status": "ready" if storage_health.get("ok") else "degraded",
        "storage": storage_health,
        "model_router": model_router.status(),
        "speechmatics_configured": bool(settings.speechmatics_api_key),
        "rag_confidence_threshold": settings.rag_confidence_threshold,
        "max_verification_loops": settings.max_verification_loops,
    }


@router.get("/api/brand")
async def get_brand(settings: SettingsDep) -> BrandConfig:
    return settings.load_brand()
