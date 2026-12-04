from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any

from app.schemas.pack import IndustryPack
from app.schemas.session import AuditEvent, RagChunkRecord, SessionRecord, VectorHit


class StorageRepository(ABC):
    """Unified async storage contract for Local SQLite+Cosine and Cloud Firestore+GCS."""

    backend_name: str = "base"

    @abstractmethod
    async def init(self) -> None: ...

    @abstractmethod
    async def close(self) -> None: ...

    @abstractmethod
    async def healthcheck(self) -> dict[str, Any]: ...

    @abstractmethod
    async def upsert_pack(self, pack: IndustryPack) -> None: ...

    @abstractmethod
    async def get_pack(self, pack_id: str) -> IndustryPack | None: ...

    @abstractmethod
    async def list_packs(self) -> list[IndustryPack]: ...

    @abstractmethod
    async def upsert_chunks(
        self, pack_id: str, doc_id: str, chunks: list[RagChunkRecord]
    ) -> None: ...

    @abstractmethod
    async def list_chunks(self, pack_id: str) -> list[RagChunkRecord]: ...

    @abstractmethod
    async def vector_search(
        self, pack_id: str, query_vector: list[float], limit: int = 15
    ) -> list[VectorHit]: ...

    @abstractmethod
    async def create_session(self, session: SessionRecord) -> SessionRecord: ...

    @abstractmethod
    async def get_session(self, session_id: str) -> SessionRecord | None: ...

    @abstractmethod
    async def list_sessions(self, limit: int = 50) -> list[SessionRecord]: ...

    @abstractmethod
    async def update_session(self, session: SessionRecord) -> None: ...

    @abstractmethod
    async def append_event(
        self,
        session_id: str,
        event_type: str,
        payload: dict[str, Any],
        *,
        speaker: str | None = None,
        role_label: str | None = None,
        audio_start_ms: int | None = None,
        audio_end_ms: int | None = None,
    ) -> AuditEvent: ...

    @abstractmethod
    async def get_events(self, session_id: str, after_seq: int = 0) -> list[AuditEvent]: ...

    @abstractmethod
    async def save_blob(self, blob_key: str, data: bytes, content_type: str) -> str: ...

    @abstractmethod
    async def read_blob(self, blob_key: str) -> bytes | None: ...
