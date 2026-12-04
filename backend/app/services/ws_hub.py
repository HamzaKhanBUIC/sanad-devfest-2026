from __future__ import annotations

import asyncio
from collections import defaultdict
from typing import Any

from fastapi import WebSocket


class SessionBroadcastHub:
    """Thread-safe async pub/sub hub pushing seq-stamped session events to Web & Mobile."""

    def __init__(self) -> None:
        self._connections: dict[str, set[WebSocket]] = defaultdict(set)
        self._lock = asyncio.Lock()

    async def connect(self, session_id: str, websocket: WebSocket) -> None:
        async with self._lock:
            self._connections[session_id].add(websocket)

    async def disconnect(self, session_id: str, websocket: WebSocket) -> None:
        async with self._lock:
            peers = self._connections.get(session_id)
            if peers:
                peers.discard(websocket)
                if not peers:
                    self._connections.pop(session_id, None)

    async def broadcast_event(self, session_id: str, event_dict: dict[str, Any]) -> None:
        async with self._lock:
            peers = list(self._connections.get(session_id, ()))

        if not peers:
            return

        dead: list[WebSocket] = []
        for ws in peers:
            try:
                await ws.send_json(event_dict)
            except Exception:
                dead.append(ws)

        if dead:
            async with self._lock:
                current = self._connections.get(session_id)
                if current:
                    for ws in dead:
                        current.discard(ws)
                    if not current:
                        self._connections.pop(session_id, None)
