from __future__ import annotations

from typing import Annotated

from fastapi import Depends
from fastapi.requests import HTTPConnection

from app.agents.orchestrator import SanadOrchestrator
from app.config import Settings
from app.services.hybrid_rag import HybridRagService
from app.services.icl_service import DynamicICLSelector
from app.services.model_router import ModelRouter
from app.services.ws_hub import SessionBroadcastHub
from app.storage.base import StorageRepository


async def get_settings(conn: HTTPConnection) -> Settings:
    return conn.app.state.settings


async def get_storage(conn: HTTPConnection) -> StorageRepository:
    return conn.app.state.storage


async def get_model_router(conn: HTTPConnection) -> ModelRouter:
    return conn.app.state.model_router


async def get_rag_service(conn: HTTPConnection) -> HybridRagService:
    return conn.app.state.rag_service


async def get_ws_hub(conn: HTTPConnection) -> SessionBroadcastHub:
    return conn.app.state.ws_hub


async def get_orchestrator(conn: HTTPConnection) -> SanadOrchestrator:
    return conn.app.state.orchestrator


async def get_icl_selector(conn: HTTPConnection) -> DynamicICLSelector:
    return conn.app.state.icl_selector


SettingsDep = Annotated[Settings, Depends(get_settings)]
StorageDep = Annotated[StorageRepository, Depends(get_storage)]
ModelRouterDep = Annotated[ModelRouter, Depends(get_model_router)]
RagServiceDep = Annotated[HybridRagService, Depends(get_rag_service)]
WsHubDep = Annotated[SessionBroadcastHub, Depends(get_ws_hub)]
OrchestratorDep = Annotated[SanadOrchestrator, Depends(get_orchestrator)]
IclSelectorDep = Annotated[DynamicICLSelector, Depends(get_icl_selector)]
