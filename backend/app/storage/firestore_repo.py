from __future__ import annotations

import asyncio
import time
from typing import Any

from app.schemas.pack import IndustryPack
from app.schemas.session import AuditEvent, RagChunkRecord, SessionRecord, VectorHit
from app.services.audit_chain import (
    GENESIS_HASH,
    build_event_envelope_for_hash,
    compute_event_hash,
)
from app.storage.base import StorageRepository


def _vector_to_list(vec: Any) -> list[float]:
    if vec is None:
        return []
    if hasattr(vec, "to_map_value"):
        mapped = vec.to_map_value()
        if isinstance(mapped, dict) and "value" in mapped:
            return [float(x) for x in mapped["value"]]
    return [float(x) for x in vec]


class FirestoreRepository(StorageRepository):
    """Google Cloud Firestore + Native Vector Search + GCS repository."""

    backend_name = "firestore"

    def __init__(self, project_id: str, gcs_bucket_name: str = "") -> None:
        self.project_id = project_id
        self.gcs_bucket_name = gcs_bucket_name
        self._db: Any = None
        self._gcs_client: Any = None
        self._lock = asyncio.Lock()

    async def init(self) -> None:
        from google.cloud import firestore

        self._db = firestore.AsyncClient(project=self.project_id or None)
        if self.gcs_bucket_name:
            from google.cloud import storage

            self._gcs_client = storage.Client(project=self.project_id or None)

    async def close(self) -> None:
        if self._db is not None:
            await self._db.close()
            self._db = None

    def _require_db(self) -> Any:
        if self._db is None:
            raise RuntimeError("FirestoreRepository is not initialized.")
        return self._db

    async def healthcheck(self) -> dict[str, Any]:
        db = self._require_db()
        docs = [d async for d in db.collection("packs").limit(1).stream()]
        return {
            "backend": self.backend_name,
            "ok": True,
            "project_id": self.project_id,
            "sample_pack_present": len(docs) > 0,
        }

    async def upsert_pack(self, pack: IndustryPack) -> None:
        db = self._require_db()
        data = pack.model_dump()
        data["updated_at_ms"] = int(time.time() * 1000)
        await db.collection("packs").document(pack.pack_id).set(data)

    async def get_pack(self, pack_id: str) -> IndustryPack | None:
        db = self._require_db()
        snap = await db.collection("packs").document(pack_id).get()
        if not snap.exists:
            return None
        return IndustryPack.model_validate(snap.to_dict())

    async def list_packs(self) -> list[IndustryPack]:
        db = self._require_db()
        packs: list[IndustryPack] = []
        async for doc in db.collection("packs").stream():
            packs.append(IndustryPack.model_validate(doc.to_dict()))
        packs.sort(key=lambda p: p.pack_id)
        return packs

    async def upsert_chunks(
        self, pack_id: str, doc_id: str, chunks: list[RagChunkRecord]
    ) -> None:
        from google.cloud.firestore_v1.vector import Vector

        db = self._require_db()
        existing = db.collection("rag_chunks").where("pack_id", "==", pack_id).where(
            "doc_id", "==", doc_id
        )
        async for doc in existing.stream():
            await doc.reference.delete()

        for chunk in chunks:
            payload = chunk.model_dump()
            payload["embedding"] = Vector(chunk.embedding)
            await db.collection("rag_chunks").document(chunk.chunk_id).set(payload)

    async def list_chunks(self, pack_id: str) -> list[RagChunkRecord]:
        db = self._require_db()
        results: list[RagChunkRecord] = []
        async for doc in db.collection("rag_chunks").where("pack_id", "==", pack_id).stream():
            raw = doc.to_dict()
            raw["embedding"] = _vector_to_list(raw.get("embedding"))
            results.append(RagChunkRecord.model_validate(raw))
        results.sort(key=lambda c: (c.doc_id, c.chunk_index))
        return results

    async def vector_search(
        self, pack_id: str, query_vector: list[float], limit: int = 15
    ) -> list[VectorHit]:
        from google.cloud.firestore_v1.base_vector_query import DistanceMeasure
        from google.cloud.firestore_v1.vector import Vector

        db = self._require_db()
        query = (
            db.collection("rag_chunks")
            .where("pack_id", "==", pack_id)
            .find_nearest(
                vector_field="embedding",
                query_vector=Vector(query_vector),
                distance_measure=DistanceMeasure.COSINE,
                limit=limit,
                distance_result_field="vector_distance",
            )
        )
        hits: list[VectorHit] = []
        async for doc in query.stream():
            raw = doc.to_dict()
            dist = float(raw.pop("vector_distance", 1.0))
            raw["embedding"] = _vector_to_list(raw.get("embedding"))
            chunk = RagChunkRecord.model_validate(raw)
            cosine_sim = max(0.0, min(1.0, 1.0 - dist))
            hits.append(VectorHit(chunk=chunk, dense_score=cosine_sim))
        return hits

    async def create_session(self, session: SessionRecord) -> SessionRecord:
        db = self._require_db()
        await db.collection("sessions").document(session.session_id).set(session.model_dump())
        return session

    async def get_session(self, session_id: str) -> SessionRecord | None:
        db = self._require_db()
        snap = await db.collection("sessions").document(session_id).get()
        if not snap.exists:
            return None
        return SessionRecord.model_validate(snap.to_dict())

    async def list_sessions(self, limit: int = 50) -> list[SessionRecord]:
        from google.cloud import firestore

        db = self._require_db()
        sessions: list[SessionRecord] = []
        query = (
            db.collection("sessions")
            .order_by("updated_at_ms", direction=firestore.Query.DESCENDING)
            .limit(limit)
        )
        async for doc in query.stream():
            sessions.append(SessionRecord.model_validate(doc.to_dict()))
        return sessions

    async def update_session(self, session: SessionRecord) -> None:
        db = self._require_db()
        await db.collection("sessions").document(session.session_id).set(session.model_dump())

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
    ) -> AuditEvent:
        from google.cloud import firestore

        db = self._require_db()
        events_ref = db.collection("sessions").document(session_id).collection("events")
        async with self._lock:
            last_docs = [
                d
                async for d in events_ref.order_by("seq", direction=firestore.Query.DESCENDING)
                .limit(1)
                .stream()
            ]
            last = last_docs[0].to_dict() if last_docs else None
            next_seq = (int(last["seq"]) + 1) if last else 1
            prev_hash = str(last["event_hash"]) if last else GENESIS_HASH
            ts_ms = int(time.time() * 1000)

            envelope = build_event_envelope_for_hash(
                seq=next_seq,
                session_id=session_id,
                event_type=event_type,
                timestamp_ms=ts_ms,
                audio_start_ms=audio_start_ms,
                audio_end_ms=audio_end_ms,
                speaker=speaker,
                role_label=role_label,
                payload=payload,
            )
            event_hash = compute_event_hash(prev_hash, envelope)
            event = AuditEvent(
                seq=next_seq,
                session_id=session_id,
                event_type=event_type,
                timestamp_ms=ts_ms,
                audio_start_ms=audio_start_ms,
                audio_end_ms=audio_end_ms,
                speaker=speaker,
                role_label=role_label,
                payload=payload,
                prev_hash=prev_hash,
                event_hash=event_hash,
            )
            await events_ref.document(f"{next_seq:08d}").set(event.model_dump())
            return event

    async def get_events(self, session_id: str, after_seq: int = 0) -> list[AuditEvent]:
        from google.cloud import firestore

        db = self._require_db()
        events_ref = db.collection("sessions").document(session_id).collection("events")
        query = events_ref.where("seq", ">", after_seq).order_by(
            "seq", direction=firestore.Query.ASCENDING
        )
        return [AuditEvent.model_validate(d.to_dict()) async for d in query.stream()]

    async def save_blob(self, blob_key: str, data: bytes, content_type: str) -> str:
        if not self._gcs_client or not self.gcs_bucket_name:
            raise RuntimeError("GCS_BUCKET_NAME is required when STORAGE_BACKEND=firestore.")
        bucket = self._gcs_client.bucket(self.gcs_bucket_name)
        blob = bucket.blob(blob_key)
        await asyncio.to_thread(blob.upload_from_string, data, content_type=content_type)
        return f"gs://{self.gcs_bucket_name}/{blob_key}"

    async def read_blob(self, blob_key: str) -> bytes | None:
        if not self._gcs_client or not self.gcs_bucket_name:
            return None
        clean_key = blob_key.replace(f"gs://{self.gcs_bucket_name}/", "")
        bucket = self._gcs_client.bucket(self.gcs_bucket_name)
        blob = bucket.blob(clean_key)
        exists = await asyncio.to_thread(blob.exists)
        if not exists:
            return None
        return await asyncio.to_thread(blob.download_as_bytes)
