from __future__ import annotations

import hashlib
import json
from typing import Any

from app.schemas.session import AuditEvent, AuditVerifyResult

GENESIS_HASH = "0" * 64


def compute_event_hash(prev_hash: str, event_envelope: dict[str, Any]) -> str:
    """Compute deterministic SHA-256 hash chaining prev_hash with canonical JSON."""
    canonical = json.dumps(
        event_envelope,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
    )
    material = f"{prev_hash}:{canonical}".encode()
    return hashlib.sha256(material).hexdigest()


def build_event_envelope_for_hash(
    *,
    seq: int,
    session_id: str,
    event_type: str,
    timestamp_ms: int,
    audio_start_ms: int | None,
    audio_end_ms: int | None,
    speaker: str | None,
    role_label: str | None,
    payload: dict[str, Any],
) -> dict[str, Any]:
    return {
        "seq": seq,
        "session_id": session_id,
        "event_type": event_type,
        "timestamp_ms": timestamp_ms,
        "audio_start_ms": audio_start_ms,
        "audio_end_ms": audio_end_ms,
        "speaker": speaker,
        "role_label": role_label,
        "payload": payload,
    }


def verify_audit_chain(session_id: str, events: list[AuditEvent]) -> AuditVerifyResult:
    """Verify monotonic seq continuity, prev_hash links, and SHA-256 digests."""
    if not events:
        return AuditVerifyResult(
            session_id=session_id,
            valid=True,
            event_count=0,
            head_hash=GENESIS_HASH,
            reason="Empty ledger (genesis state valid).",
        )

    expected_prev = GENESIS_HASH
    for idx, event in enumerate(events, start=1):
        if event.seq != idx:
            return AuditVerifyResult(
                session_id=session_id,
                valid=False,
                event_count=len(events),
                head_hash=events[-1].event_hash,
                broken_seq=event.seq,
                reason=f"Sequence gap or out-of-order event: expected seq {idx}, got {event.seq}.",
            )
        if event.prev_hash != expected_prev:
            return AuditVerifyResult(
                session_id=session_id,
                valid=False,
                event_count=len(events),
                head_hash=events[-1].event_hash,
                broken_seq=event.seq,
                reason=f"prev_hash mismatch at seq {event.seq}.",
            )
        envelope = build_event_envelope_for_hash(
            seq=event.seq,
            session_id=event.session_id,
            event_type=event.event_type,
            timestamp_ms=event.timestamp_ms,
            audio_start_ms=event.audio_start_ms,
            audio_end_ms=event.audio_end_ms,
            speaker=event.speaker,
            role_label=event.role_label,
            payload=event.payload,
        )
        recomputed = compute_event_hash(event.prev_hash, envelope)
        if recomputed != event.event_hash:
            return AuditVerifyResult(
                session_id=session_id,
                valid=False,
                event_count=len(events),
                head_hash=events[-1].event_hash,
                broken_seq=event.seq,
                reason=f"SHA-256 payload digest mismatch at seq {event.seq}.",
            )
        expected_prev = event.event_hash

    return AuditVerifyResult(
        session_id=session_id,
        valid=True,
        event_count=len(events),
        head_hash=events[-1].event_hash,
        reason="All events verified against SHA-256 chain.",
    )
