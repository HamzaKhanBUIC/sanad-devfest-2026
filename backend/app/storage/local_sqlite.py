from __future__ import annotations

import asyncio
import json
import time
from pathlib import Path
from typing import Any

import aiosqlite
import numpy as np

from app.schemas.pack import IndustryPack
from app.schemas.session import AuditEvent, RagChunkRecord, SessionRecord, VectorHit
from app.services.audit_chain import (
    GENESIS_HASH,
    build_event_envelope_for_hash,
    compute_event_hash,
)
from app.storage.base import StorageRepository


class LocalSQLiteRepository(StorageRepository):
    """Offline-capable SQLite + NumPy cosine similarity + local blob vault."""

    backend_name = "local"

    def __init__(self, data_dir: Path) -> None:
        self.data_dir = data_dir
        self.db_path = data_dir / "sanad_local.db"
        self.blobs_dir = data_dir / "blobs"
        self._conn: aiosqlite.Connection | None = None
        self._lock = asyncio.Lock()

    async def init(self) -> None:
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.blobs_dir.mkdir(parents=True, exist_ok=True)
        self._conn = await aiosqlite.connect(self.db_path)
        self._conn.row_factory = aiosqlite.Row
        await self._conn.execute("PRAGMA journal_mode=WAL;")
        await self._conn.execute("PRAGMA foreign_keys=ON;")
        await self._conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS packs (
                pack_id TEXT PRIMARY KEY,
                payload_json TEXT NOT NULL,
                updated_at_ms INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS rag_chunks (
                chunk_id TEXT PRIMARY KEY,
                pack_id TEXT NOT NULL,
                doc_id TEXT NOT NULL,
                title TEXT NOT NULL,
                section TEXT NOT NULL,
                chunk_index INTEGER NOT NULL,
                text TEXT NOT NULL,
                content_sha256 TEXT NOT NULL,
                embedding_model TEXT NOT NULL,
                embedding_version TEXT NOT NULL,
                embedding_json TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_rag_pack ON rag_chunks(pack_id);
            CREATE INDEX IF NOT EXISTS idx_rag_pack_doc ON rag_chunks(pack_id, doc_id);

            CREATE TABLE IF NOT EXISTS sessions (
                session_id TEXT PRIMARY KEY,
                pack_id TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                updated_at_ms INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_sessions_updated ON sessions(updated_at_ms DESC);

            CREATE TABLE IF NOT EXISTS session_events (
                session_id TEXT NOT NULL,
                seq INTEGER NOT NULL,
                event_type TEXT NOT NULL,
                timestamp_ms INTEGER NOT NULL,
                audio_start_ms INTEGER,
                audio_end_ms INTEGER,
                speaker TEXT,
                role_label TEXT,
                payload_json TEXT NOT NULL,
                prev_hash TEXT NOT NULL,
                event_hash TEXT NOT NULL,
                PRIMARY KEY (session_id, seq)
            );
            """
        )
        await self._conn.commit()

    async def close(self) -> None:
        if self._conn is not None:
            await self._conn.close()
            self._conn = None

    def _require_conn(self) -> aiosqlite.Connection:
        if self._conn is None:
            raise RuntimeError("LocalSQLiteRepository is not initialized.")
        return self._conn

    async def healthcheck(self) -> dict[str, Any]:
        conn = self._require_conn()
        async with conn.execute("SELECT COUNT(*) AS c FROM packs") as cur:
            row = await cur.fetchone()
        return {
            "backend": self.backend_name,
            "ok": True,
            "db_path": str(self.db_path),
            "pack_count": int(row["c"]) if row else 0,
        }

    async def upsert_pack(self, pack: IndustryPack) -> None:
        conn = self._require_conn()
        now_ms = int(time.time() * 1000)
        async with self._lock:
            await conn.execute(
                """
                INSERT INTO packs (pack_id, payload_json, updated_at_ms)
                VALUES (?, ?, ?)
                ON CONFLICT(pack_id) DO UPDATE SET
                    payload_json = excluded.payload_json,
                    updated_at_ms = excluded.updated_at_ms
                """,
                (pack.pack_id, pack.model_dump_json(), now_ms),
            )
            await conn.commit()

    async def get_pack(self, pack_id: str) -> IndustryPack | None:
        conn = self._require_conn()
        async with conn.execute(
            "SELECT payload_json FROM packs WHERE pack_id = ?", (pack_id,)
        ) as cur:
            row = await cur.fetchone()
        if not row:
            return None
        return IndustryPack.model_validate_json(row["payload_json"])

    async def list_packs(self) -> list[IndustryPack]:
        conn = self._require_conn()
        async with conn.execute("SELECT payload_json FROM packs ORDER BY pack_id ASC") as cur:
            rows = await cur.fetchall()
        return [IndustryPack.model_validate_json(r["payload_json"]) for r in rows]

    async def upsert_chunks(
        self, pack_id: str, doc_id: str, chunks: list[RagChunkRecord]
    ) -> None:
        conn = self._require_conn()
        async with self._lock:
            await conn.execute(
                "DELETE FROM rag_chunks WHERE pack_id = ? AND doc_id = ?",
                (pack_id, doc_id),
            )
            await conn.executemany(
                """
                INSERT INTO rag_chunks (
                    chunk_id, pack_id, doc_id, title, section, chunk_index,
                    text, content_sha256, embedding_model, embedding_version, embedding_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                [
                    (
                        c.chunk_id,
                        c.pack_id,
                        c.doc_id,
                        c.title,
                        c.section,
                        c.chunk_index,
                        c.text,
                        c.content_sha256,
                        c.embedding_model,
                        c.embedding_version,
                        json.dumps(c.embedding),
                    )
                    for c in chunks
                ],
            )
            await conn.commit()

    async def list_chunks(self, pack_id: str) -> list[RagChunkRecord]:
        conn = self._require_conn()
        async with conn.execute(
            """
            SELECT chunk_id, pack_id, doc_id, title, section, chunk_index,
                   text, content_sha256, embedding_model, embedding_version, embedding_json
            FROM rag_chunks WHERE pack_id = ?
            ORDER BY doc_id ASC, chunk_index ASC
            """,
            (pack_id,),
        ) as cur:
            rows = await cur.fetchall()
        return [
            RagChunkRecord(
                chunk_id=r["chunk_id"],
                pack_id=r["pack_id"],
                doc_id=r["doc_id"],
                title=r["title"],
                section=r["section"],
                chunk_index=r["chunk_index"],
                text=r["text"],
                content_sha256=r["content_sha256"],
                embedding_model=r["embedding_model"],
                embedding_version=r["embedding_version"],
                embedding=json.loads(r["embedding_json"]),
            )
            for r in rows
        ]

    async def vector_search(
        self, pack_id: str, query_vector: list[float], limit: int = 15
    ) -> list[VectorHit]:
        chunks = await self.list_chunks(pack_id)
        if not chunks or not query_vector:
            return []
        q = np.asarray(query_vector, dtype=np.float32)
        q_norm = float(np.linalg.norm(q))
        if q_norm == 0.0:
            return []
        q = q / q_norm

        scored: list[VectorHit] = []
        for chunk in chunks:
            if not chunk.embedding or len(chunk.embedding) != len(query_vector):
                continue
            v = np.asarray(chunk.embedding, dtype=np.float32)
            v_norm = float(np.linalg.norm(v))
            if v_norm == 0.0:
                continue
            cosine = float(np.dot(q, v / v_norm))
            scored.append(VectorHit(chunk=chunk, dense_score=max(0.0, min(1.0, cosine))))

        scored.sort(key=lambda h: h.dense_score, reverse=True)
        return scored[:limit]

    async def create_session(self, session: SessionRecord) -> SessionRecord:
        conn = self._require_conn()
        async with self._lock:
            await conn.execute(
                """
                INSERT INTO sessions (session_id, pack_id, payload_json, updated_at_ms)
                VALUES (?, ?, ?, ?)
                """,
                (
                    session.session_id,
                    session.pack_id,
                    session.model_dump_json(),
                    session.updated_at_ms,
                ),
            )
            await conn.commit()
        return session

    async def get_session(self, session_id: str) -> SessionRecord | None:
        conn = self._require_conn()
        async with conn.execute(
            "SELECT payload_json FROM sessions WHERE session_id = ?", (session_id,)
        ) as cur:
            row = await cur.fetchone()
        if not row:
            return None
        return SessionRecord.model_validate_json(row["payload_json"])

    async def list_sessions(self, limit: int = 50) -> list[SessionRecord]:
        conn = self._require_conn()
        async with conn.execute(
            "SELECT payload_json FROM sessions ORDER BY updated_at_ms DESC LIMIT ?",
            (limit,),
        ) as cur:
            rows = await cur.fetchall()
        return [SessionRecord.model_validate_json(r["payload_json"]) for r in rows]

    async def update_session(self, session: SessionRecord) -> None:
        conn = self._require_conn()
        async with self._lock:
            await conn.execute(
                """
                UPDATE sessions
                SET payload_json = ?, updated_at_ms = ?
                WHERE session_id = ?
                """,
                (session.model_dump_json(), session.updated_at_ms, session.session_id),
            )
            await conn.commit()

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
        conn = self._require_conn()
        async with self._lock:
            async with conn.execute(
                """
                SELECT seq, event_hash FROM session_events
                WHERE session_id = ?
                ORDER BY seq DESC LIMIT 1
                """,
                (session_id,),
            ) as cur:
                last = await cur.fetchone()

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

            await conn.execute(
                """
                INSERT INTO session_events (
                    session_id, seq, event_type, timestamp_ms,
                    audio_start_ms, audio_end_ms, speaker, role_label,
                    payload_json, prev_hash, event_hash
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    session_id,
                    next_seq,
                    event_type,
                    ts_ms,
                    audio_start_ms,
                    audio_end_ms,
                    speaker,
                    role_label,
                    json.dumps(payload, ensure_ascii=False),
                    prev_hash,
                    event_hash,
                ),
            )
            await conn.commit()

        return AuditEvent(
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

    async def get_events(self, session_id: str, after_seq: int = 0) -> list[AuditEvent]:
        conn = self._require_conn()
        async with conn.execute(
            """
            SELECT session_id, seq, event_type, timestamp_ms,
                   audio_start_ms, audio_end_ms, speaker, role_label,
                   payload_json, prev_hash, event_hash
            FROM session_events
            WHERE session_id = ? AND seq > ?
            ORDER BY seq ASC
            """,
            (session_id, after_seq),
        ) as cur:
            rows = await cur.fetchall()
        return [
            AuditEvent(
                seq=int(r["seq"]),
                session_id=r["session_id"],
                event_type=r["event_type"],
                timestamp_ms=int(r["timestamp_ms"]),
                audio_start_ms=r["audio_start_ms"],
                audio_end_ms=r["audio_end_ms"],
                speaker=r["speaker"],
                role_label=r["role_label"],
                payload=json.loads(r["payload_json"]),
                prev_hash=r["prev_hash"],
                event_hash=r["event_hash"],
            )
            for r in rows
        ]

    async def save_blob(self, blob_key: str, data: bytes, content_type: str) -> str:
        safe_key = blob_key.lstrip("/").replace("..", "_")
        target = self.blobs_dir / safe_key
        target.parent.mkdir(parents=True, exist_ok=True)
        await asyncio.to_thread(target.write_bytes, data)
        return f"local://{safe_key}"

    async def read_blob(self, blob_key: str) -> bytes | None:
        safe_key = blob_key.replace("local://", "").lstrip("/").replace("..", "_")
        target = self.blobs_dir / safe_key
        if not target.exists():
            return None
        return await asyncio.to_thread(target.read_bytes)
