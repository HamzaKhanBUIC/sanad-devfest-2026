from __future__ import annotations

import hashlib
import json
import time
import uuid
from typing import Any

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from app.deps import RagServiceDep, SettingsDep, StorageDep
from app.schemas.session import EvidenceDocument, TranscriptTurn
from app.verification.engine import compute_escalation_route, run_tier1_verification
from app.verification.pii import redact_pii

router = APIRouter(tags=["a2a"])


class A2AJsonRpcRequest(BaseModel):
    jsonrpc: str = "2.0"
    id: str | int | None = None
    method: str
    params: dict[str, Any] = Field(default_factory=dict)


@router.get("/.well-known/agent-card.json")
@router.get("/.well-known/agent.json")
async def get_a2a_agent_card(
    request: Request,
    settings: SettingsDep,
    storage: StorageDep,
) -> dict[str, Any]:
    """A2A v1.0 Agent Card advertising Sanad packs & verifiable Urdu/English audit skills."""
    brand = settings.load_brand()
    packs = await storage.list_packs()
    base_url = str(request.base_url).rstrip("/")

    skills = [
        {
            "id": p.pack_id,
            "name": p.name,
            "description": p.description,
            "tags": ["pakistan", "urdu", "neuro-symbolic", "sha256", p.pack_id, p.industry.lower()],
            "examples": [
                f"Verify Urdu/English dialogue and evidence under {p.short_name or p.name}."
            ],
        }
        for p in packs
    ]

    return {
        "name": f"{brand.name} ({brand.urdu_name}) Verification Agent",
        "description": (
            f"{brand.tagline}. Combines Speechmatics Urdish diarization, deterministic Tier-1 "
            "regulatory hard gates, pack-isolated Hybrid Vector+BM25 RAG, exact character-offset "
            "source grounding, and tamper-evident SHA-256 audit proofs."
        ),
        "version": brand.version,
        "url": f"{base_url}/a2a",
        "provider": {
            "name": brand.name,
            "url": base_url,
        },
        "supportedInterfaces": [
            {
                "url": f"{base_url}/a2a",
                "protocolBinding": "JSONRPC",
                "protocolVersion": "1.0",
            }
        ],
        "capabilities": {
            "streaming": True,
            "pushNotifications": False,
            "extendedAgentCard": False,
        },
        "defaultInputModes": ["text/plain", "application/json", "audio/pcm"],
        "defaultOutputModes": ["application/json", "text/plain", "audio/wav"],
        "skills": skills,
    }


def _extract_a2a_text(params: dict[str, Any]) -> str:
    if isinstance(params.get("text"), str):
        return params["text"]
    message = params.get("message") or {}
    parts = message.get("parts") or []
    texts: list[str] = []
    for part in parts:
        if isinstance(part, dict) and isinstance(part.get("text"), str):
            texts.append(part["text"])
        elif isinstance(part, str):
            texts.append(part)
    return "\n".join(texts).strip()


@router.post("/a2a")
async def a2a_jsonrpc_endpoint(
    body: A2AJsonRpcRequest,
    storage: StorageDep,
    rag: RagServiceDep,
) -> JSONResponse:
    """A2A v1.0 JSON-RPC 2.0 handler supporting message/send and tasks/send."""
    if body.method not in ("message/send", "tasks/send"):
        return JSONResponse(
            status_code=400,
            content={
                "jsonrpc": "2.0",
                "id": body.id,
                "error": {
                    "code": -32601,
                    "message": f"Method not found: {body.method}. Supported: message/send, tasks/send",
                },
            },
        )

    params = body.params or {}
    pack_id = str(params.get("pack_id") or "healthcare-pk")
    pack = await storage.get_pack(pack_id)
    if pack is None:
        return JSONResponse(
            status_code=404,
            content={
                "jsonrpc": "2.0",
                "id": body.id,
                "error": {"code": -32602, "message": f"Unknown pack_id '{pack_id}'"},
            },
        )

    raw_text = _extract_a2a_text(params)
    if not raw_text:
        return JSONResponse(
            status_code=400,
            content={
                "jsonrpc": "2.0",
                "id": body.id,
                "error": {"code": -32602, "message": "Missing message text in params.message.parts"},
            },
        )

    pii = redact_pii(raw_text)
    now_ms = int(time.time() * 1000)
    turn = TranscriptTurn(
        turn_id="a2a_turn_1",
        speaker="S1",
        role_label=pack.speaker_roles.get("S1", "Citizen"),
        text=raw_text,
        redacted_text=pii.redacted_text,
        pii_masked_count=pii.masked_count,
        created_at_ms=now_ms,
    )
    empty_ev: list[EvidenceDocument] = []
    t1_out = run_tier1_verification(pack, [turn], empty_ev)
    rag_res = await rag.search(pack=pack, query=pii.redacted_text, top_k=3)
    escalation = compute_escalation_route(pack, t1_out.alerts, [turn])

    verdict = (
        "hard_veto"
        if t1_out.hard_veto_active
        else (
            "requires_human_review"
            if (rag_res.requires_human_review and not t1_out.alerts)
            else ("warning" if t1_out.alerts else "verified")
        )
    )
    payload_proof = {
        "pack_id": pack.pack_id,
        "verdict": verdict,
        "alerts": [a.model_dump() for a in t1_out.alerts],
        "citations": [c.model_dump() for c in rag_res.citations],
        "escalation": escalation.model_dump(),
        "pii_masked_count": pii.masked_count,
    }
    sha256_proof = hashlib.sha256(
        json.dumps(payload_proof, sort_keys=True, ensure_ascii=False).encode("utf-8")
    ).hexdigest()

    task_id = f"task_{uuid.uuid4().hex[:12]}"
    return JSONResponse(
        content={
            "jsonrpc": "2.0",
            "id": body.id,
            "result": {
                "id": task_id,
                "status": {
                    "state": "input-required" if t1_out.hard_veto_active else "completed",
                    "timestamp_ms": now_ms,
                },
                "artifacts": [
                    {
                        "name": "sanad-verification-report",
                        "parts": [
                            {
                                "type": "data",
                                "data": {
                                    **payload_proof,
                                    "sha256_proof": sha256_proof,
                                },
                            }
                        ],
                    }
                ],
            },
        }
    )
