from __future__ import annotations

import asyncio
import logging
from typing import Annotated

from fastapi import APIRouter, Path, Query, WebSocket, WebSocketDisconnect

from app.deps import (
    IclSelectorDep,
    OrchestratorDep,
    RagServiceDep,
    SettingsDep,
    StorageDep,
    WsHubDep,
)
from app.routers.sessions import apply_turn_to_session
from app.schemas.session import TranscriptTurnCreate
from app.services.speechmatics_service import run_speechmatics_audio_proxy

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/ws/sessions", tags=["realtime"])


@router.websocket("/{session_id}/events")
async def subscribe_session_events(
    websocket: WebSocket,
    session_id: Annotated[str, Path(min_length=3)],
    storage: StorageDep,
    ws_hub: WsHubDep,
    after_seq: Annotated[int, Query(ge=0)] = 0,
) -> None:
    session = await storage.get_session(session_id)
    if not session:
        await websocket.close(code=4404, reason="Session not found")
        return

    await websocket.accept()
    await ws_hub.connect(session_id, websocket)
    try:
        missed = await storage.get_events(session_id, after_seq=after_seq)
        for ev in missed:
            await websocket.send_json(ev.model_dump())

        while True:
            # Keep-alive / ping listener so client disconnects are detected promptly
            text = await websocket.receive_text()
            if text == "ping":
                await websocket.send_text("pong")
    except WebSocketDisconnect:
        pass
    finally:
        await ws_hub.disconnect(session_id, websocket)


@router.websocket("/{session_id}/audio")
async def stream_session_audio(
    websocket: WebSocket,
    session_id: Annotated[str, Path(min_length=3)],
    storage: StorageDep,
    rag: RagServiceDep,
    settings: SettingsDep,
    ws_hub: WsHubDep,
    orchestrator: OrchestratorDep,
    icl_selector: IclSelectorDep,
    language: Annotated[str | None, Query(pattern="^(ur|en)$")] = None,
) -> None:
    session = await storage.get_session(session_id)
    if not session:
        await websocket.close(code=4404, reason="Session not found")
        return
    pack = await storage.get_pack(session.pack_id)
    if not pack:
        await websocket.close(code=4404, reason="Pack not found")
        return

    async def _handle_turn(turn_create: TranscriptTurnCreate) -> None:
        try:
            fresh = await storage.get_session(session_id)
            if fresh is not None:
                await apply_turn_to_session(
                    session=fresh,
                    pack=pack,
                    body=turn_create,
                    storage=storage,
                    rag=rag,
                    ws_hub=ws_hub,
                    orchestrator=orchestrator,
                    icl_selector=icl_selector,
                )
        except Exception as exc:
            logger.exception("Failed to apply live audio turn for session %s: %s", session_id, exc)

    try:
        await run_speechmatics_audio_proxy(
            websocket=websocket,
            session_id=session_id,
            language=language or session.language,
            pack=pack,
            speechmatics_api_key=settings.speechmatics_api_key,
            ws_hub=ws_hub,
            on_final_turn=_handle_turn,
        )
    except (WebSocketDisconnect, asyncio.CancelledError):
        return
    except Exception as exc:
        logger.exception("Unhandled error on /ws/sessions/%s/audio: %s", session_id, exc)
        try:
            await websocket.send_json(
                {
                    "type": "rt_status",
                    "event_type": "rt_status",
                    "connected": False,
                    "status": "error",
                    "language": session.language,
                    "error": str(exc),
                }
            )
            await websocket.close(code=1011, reason="Audio stream interrupted")
        except Exception:
            pass
