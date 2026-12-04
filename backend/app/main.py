from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.agents.orchestrator import SanadOrchestrator
from app.config import Settings, get_cached_settings
from app.routers.a2a import router as a2a_router
from app.routers.eval import router as eval_router
from app.routers.packs import router as packs_router
from app.routers.realtime import router as realtime_router
from app.routers.sessions import router as sessions_router
from app.routers.system import router as system_router
from app.services.hybrid_rag import HybridRagService
from app.services.icl_service import DynamicICLSelector
from app.services.model_router import ModelRouter
from app.services.pack_loader import load_compiled_packs
from app.services.ws_hub import SessionBroadcastHub
from app.storage.factory import create_storage_repository


def create_app(settings_override: Settings | None = None) -> FastAPI:
    settings = settings_override or get_cached_settings()
    brand = settings.load_brand()

    @asynccontextmanager
    async def lifespan(app_instance: FastAPI) -> AsyncIterator[None]:
        storage = create_storage_repository(settings)
        await storage.init()
        model_router = ModelRouter(settings)
        rag_service = HybridRagService(storage=storage, router=model_router, settings=settings)
        icl_selector = DynamicICLSelector(settings.shared_packs_dir)
        ws_hub = SessionBroadcastHub()
        orchestrator = SanadOrchestrator(
            settings=settings,
            model_router=model_router,
            rag=rag_service,
            icl_selector=icl_selector,
        )
        await load_compiled_packs(settings=settings, storage=storage, rag=rag_service)

        app_instance.state.settings = settings
        app_instance.state.storage = storage
        app_instance.state.model_router = model_router
        app_instance.state.rag_service = rag_service
        app_instance.state.icl_selector = icl_selector
        app_instance.state.ws_hub = ws_hub
        app_instance.state.orchestrator = orchestrator

        try:
            yield
        finally:
            await storage.close()

    fastapi_app = FastAPI(
        title=f"{brand.name} API",
        version=brand.version,
        description=brand.tagline,
        lifespan=lifespan,
    )

    fastapi_app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    fastapi_app.include_router(system_router)
    fastapi_app.include_router(packs_router)
    fastapi_app.include_router(sessions_router)
    fastapi_app.include_router(realtime_router)
    fastapi_app.include_router(eval_router)
    fastapi_app.include_router(a2a_router)
    return fastapi_app


app = create_app()
