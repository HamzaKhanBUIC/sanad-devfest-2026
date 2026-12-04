from __future__ import annotations

import time
import uuid
from typing import Annotated

from fastapi import APIRouter, File, HTTPException, Path, Query, Response, UploadFile, status
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

from app.agents.orchestrator import SanadOrchestrator
from app.config import SHARED_DIR
from app.deps import (
    IclSelectorDep,
    ModelRouterDep,
    OrchestratorDep,
    RagServiceDep,
    SettingsDep,
    StorageDep,
    WsHubDep,
)
from app.schemas.pack import IndustryPack
from app.schemas.session import (
    AccessibleSummary,
    AgentTraceStep,
    AuditEvent,
    AuditVerifyResult,
    EvidenceDocument,
    EvidenceIngestRequest,
    GroundedQaRequest,
    GroundedQaResponse,
    HumanReviewDecisionRequest,
    SessionCreateRequest,
    SessionIntelligenceReport,
    SessionRecord,
    TranscriptTurn,
    TranscriptTurnCreate,
    TtsFallbackResponse,
    TtsRequest,
)
from app.services.audit_chain import verify_audit_chain
from app.services.hybrid_rag import HybridRagService
from app.services.icl_service import DynamicICLSelector
from app.services.pdf_report import generate_audit_dossier_pdf
from app.services.speechmatics_service import analyze_session_intelligence
from app.services.tts_service import synthesize_urdu_speech
from app.services.vlm_service import extract_evidence_from_upload
from app.services.ws_hub import SessionBroadcastHub
from app.storage.base import StorageRepository
from app.verification.engine import run_tier1_verification
from app.verification.pii import redact_pii

router = APIRouter(prefix="/api/sessions", tags=["sessions"])


async def _broadcast_audit_event(
    ws_hub: SessionBroadcastHub,
    session_id: str,
    event: AuditEvent,
) -> None:
    await ws_hub.broadcast_event(session_id, event.model_dump())


async def _run_verification_pipeline(
    *,
    session: SessionRecord,
    pack: IndustryPack,
    rag_query: str,
    storage: StorageRepository,
    rag: HybridRagService,
    ws_hub: SessionBroadcastHub,
    icl_selector: DynamicICLSelector | None = None,
) -> None:
    t0 = time.perf_counter()
    t1_out = run_tier1_verification(pack, session.turns, session.evidence)
    t1_ms = max(1, int((time.perf_counter() - t0) * 1000))

    session.alerts = t1_out.alerts
    session.hard_veto_active = t1_out.hard_veto_active
    trace_t1 = AgentTraceStep(
        step_id=f"tr_{uuid.uuid4().hex[:8]}",
        tool_name="tier1_deterministic_verifier",
        summary=(
            f"Evaluated {len(session.turns)} turn(s) & {len(session.evidence)} evidence doc(s): "
            f"{len(t1_out.alerts)} alert(s), hard_veto={t1_out.hard_veto_active}"
        ),
        status="veto" if t1_out.hard_veto_active else ("warning" if t1_out.alerts else "ok"),
        duration_ms=t1_ms,
        timestamp_ms=int(time.time() * 1000),
    )
    session.agent_trace.append(trace_t1)

    if icl_selector and rag_query.strip():
        icl_hits = icl_selector.select_examples(pack.pack_id, rag_query, k=2)
        if icl_hits:
            session.agent_trace.append(
                AgentTraceStep(
                    step_id=f"tr_{uuid.uuid4().hex[:8]}",
                    tool_name="dynamic_icl_selector",
                    summary=f"Injected {len(icl_hits)} Urdish few-shot exemplar(s): {[e.id for e in icl_hits]}",
                    status="ok",
                    duration_ms=1,
                    timestamp_ms=int(time.time() * 1000),
                )
            )

    if rag_query.strip():
        t1 = time.perf_counter()
        rag_res = await rag.search(pack=pack, query=rag_query, top_k=3)
        rag_ms = max(1, int((time.perf_counter() - t1) * 1000))
        session.rag_citations = rag_res.citations
        session.requires_human_review = rag_res.requires_human_review or any(
            a.severity == "critical" for a in t1_out.alerts
        )
        session.agent_trace.append(
            AgentTraceStep(
                step_id=f"tr_{uuid.uuid4().hex[:8]}",
                tool_name="tier2_hybrid_rag_search",
                summary=(
                    f"Top score={rag_res.top_score:.2f} (threshold={rag_res.threshold:.2f}), "
                    f"citations={len(rag_res.citations)}, hitl={session.requires_human_review}"
                ),
                status="escalated" if rag_res.requires_human_review else "ok",
                duration_ms=rag_ms,
                timestamp_ms=int(time.time() * 1000),
            )
        )
    else:
        session.requires_human_review = any(a.severity == "critical" for a in t1_out.alerts)

    if session.hard_veto_active:
        session.status = "hard_veto"
    elif session.requires_human_review:
        session.status = "requires_human_review"
    elif session.alerts:
        session.status = "warning"
    else:
        session.status = "verified"

    for alert in t1_out.alerts:
        ev = await storage.append_event(
            session.session_id,
            "tier1_alert",
            alert.model_dump(),
            audio_start_ms=alert.audio_start_ms,
        )
        session.latest_seq = ev.seq
        session.head_hash = ev.event_hash
        await _broadcast_audit_event(ws_hub, session.session_id, ev)


async def apply_turn_to_session(
    *,
    session: SessionRecord,
    pack: IndustryPack,
    body: TranscriptTurnCreate,
    storage: StorageRepository,
    rag: HybridRagService,
    ws_hub: SessionBroadcastHub,
    orchestrator: SanadOrchestrator | None = None,
    icl_selector: DynamicICLSelector | None = None,
) -> SessionRecord:
    role_label = pack.speaker_roles.get(body.speaker, body.speaker)
    if pack.pii_redaction_enabled:
        pii = redact_pii(body.text)
        redacted_text = pii.redacted_text
        pii_count = pii.masked_count
    else:
        redacted_text = body.text
        pii_count = 0

    translated_en = body.translated_en
    if not translated_en and orchestrator is not None and session.language == "ur":
        translated_en = await orchestrator.translate_turn_to_english(
            redacted_text, session.language, pack
        )

    now_ms = int(time.time() * 1000)
    turn = TranscriptTurn(
        turn_id=f"turn_{uuid.uuid4().hex[:8]}",
        speaker=body.speaker,
        role_label=role_label,
        text=body.text,
        redacted_text=redacted_text,
        pii_masked_count=pii_count,
        start_ms=body.start_ms,
        end_ms=body.end_ms,
        confidence=body.confidence,
        translated_en=translated_en,
        created_at_ms=now_ms,
    )
    session.turns.append(turn)

    turn_ev = await storage.append_event(
        session.session_id,
        "transcript_turn",
        {
            "turn_id": turn.turn_id,
            "redacted_text": turn.redacted_text,
            "pii_masked_count": turn.pii_masked_count,
            "confidence": turn.confidence,
            "translated_en": turn.translated_en,
        },
        speaker=turn.speaker,
        role_label=turn.role_label,
        audio_start_ms=turn.start_ms,
        audio_end_ms=turn.end_ms,
    )
    session.latest_seq = turn_ev.seq
    session.head_hash = turn_ev.event_hash
    await _broadcast_audit_event(ws_hub, session.session_id, turn_ev)

    rag_query = " ".join(t.redacted_text for t in session.turns[-3:])
    await _run_verification_pipeline(
        session=session,
        pack=pack,
        rag_query=rag_query,
        storage=storage,
        rag=rag,
        ws_hub=ws_hub,
        icl_selector=icl_selector,
    )
    session.updated_at_ms = int(time.time() * 1000)
    await storage.update_session(session)
    return session


async def apply_evidence_to_session(
    *,
    session: SessionRecord,
    pack: IndustryPack,
    body: EvidenceIngestRequest,
    blob_key: str | None,
    storage: StorageRepository,
    rag: HybridRagService,
    ws_hub: SessionBroadcastHub,
    icl_selector: DynamicICLSelector | None = None,
) -> SessionRecord:
    now_ms = int(time.time() * 1000)
    doc = EvidenceDocument(
        evidence_id=f"ev_{uuid.uuid4().hex[:8]}",
        doc_type=body.doc_type,
        title=body.title,
        extracted_fields=body.extracted_fields,
        raw_text=body.raw_text,
        blob_key=blob_key,
        created_at_ms=now_ms,
    )
    session.evidence.append(doc)

    ev_log = await storage.append_event(
        session.session_id,
        "evidence_ingested",
        {
            "evidence_id": doc.evidence_id,
            "doc_type": doc.doc_type,
            "title": doc.title,
            "extracted_fields": doc.extracted_fields,
            "blob_key": blob_key,
        },
    )
    session.latest_seq = ev_log.seq
    session.head_hash = ev_log.event_hash
    await _broadcast_audit_event(ws_hub, session.session_id, ev_log)

    rag_query = f"{doc.title} {doc.raw_text}".strip() or " ".join(
        t.redacted_text for t in session.turns[-3:]
    )
    await _run_verification_pipeline(
        session=session,
        pack=pack,
        rag_query=rag_query,
        storage=storage,
        rag=rag,
        ws_hub=ws_hub,
        icl_selector=icl_selector,
    )
    session.updated_at_ms = int(time.time() * 1000)
    await storage.update_session(session)
    return session


@router.post("/", status_code=status.HTTP_201_CREATED)
async def create_session(
    body: SessionCreateRequest,
    storage: StorageDep,
    ws_hub: WsHubDep,
) -> SessionRecord:
    pack = await storage.get_pack(body.pack_id)
    if not pack:
        raise HTTPException(status_code=404, detail=f"Pack '{body.pack_id}' not found.")

    now_ms = int(time.time() * 1000)
    session_id = f"sess_{uuid.uuid4().hex[:10]}"
    session = SessionRecord(
        session_id=session_id,
        pack_id=pack.pack_id,
        language=body.language,
        operator_name=body.operator_name,
        title=body.title or f"{pack.short_name or pack.name} Session",
        created_at_ms=now_ms,
        updated_at_ms=now_ms,
    )
    await storage.create_session(session)
    ev = await storage.append_event(
        session_id,
        "session_started",
        {"pack_id": pack.pack_id, "language": body.language, "operator": body.operator_name},
    )
    session.latest_seq = ev.seq
    session.head_hash = ev.event_hash
    await storage.update_session(session)
    await _broadcast_audit_event(ws_hub, session_id, ev)
    return session


@router.get("/")
async def list_sessions(
    storage: StorageDep,
    limit: Annotated[int, Query(ge=1, le=100)] = 25,
) -> list[SessionRecord]:
    return await storage.list_sessions(limit=limit)


@router.get("/{session_id}")
async def get_session(
    session_id: Annotated[str, Path(min_length=3)],
    storage: StorageDep,
) -> SessionRecord:
    session = await storage.get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail=f"Session '{session_id}' not found.")
    return session


@router.get("/{session_id}/events")
async def get_session_events(
    session_id: Annotated[str, Path(min_length=3)],
    storage: StorageDep,
    after_seq: Annotated[int, Query(ge=0)] = 0,
) -> list[AuditEvent]:
    session = await storage.get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail=f"Session '{session_id}' not found.")
    return await storage.get_events(session_id, after_seq=after_seq)


@router.post("/{session_id}/turns")
async def ingest_transcript_turn(
    session_id: Annotated[str, Path(min_length=3)],
    body: TranscriptTurnCreate,
    storage: StorageDep,
    rag: RagServiceDep,
    ws_hub: WsHubDep,
    orchestrator: OrchestratorDep,
    icl_selector: IclSelectorDep,
) -> SessionRecord:
    session = await storage.get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail=f"Session '{session_id}' not found.")
    pack = await storage.get_pack(session.pack_id)
    if not pack:
        raise HTTPException(status_code=404, detail=f"Pack '{session.pack_id}' not found.")

    return await apply_turn_to_session(
        session=session,
        pack=pack,
        body=body,
        storage=storage,
        rag=rag,
        ws_hub=ws_hub,
        orchestrator=orchestrator,
        icl_selector=icl_selector,
    )


@router.post("/{session_id}/evidence")
async def ingest_evidence_document(
    session_id: Annotated[str, Path(min_length=3)],
    body: EvidenceIngestRequest,
    storage: StorageDep,
    rag: RagServiceDep,
    ws_hub: WsHubDep,
) -> SessionRecord:
    session = await storage.get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail=f"Session '{session_id}' not found.")
    pack = await storage.get_pack(session.pack_id)
    if not pack:
        raise HTTPException(status_code=404, detail=f"Pack '{session.pack_id}' not found.")

    return await apply_evidence_to_session(
        session=session,
        pack=pack,
        body=body,
        blob_key=None,
        storage=storage,
        rag=rag,
        ws_hub=ws_hub,
    )


@router.post("/{session_id}/evidence/upload")
async def upload_evidence_file(
    session_id: Annotated[str, Path(min_length=3)],
    file: Annotated[UploadFile, File()],
    storage: StorageDep,
    rag: RagServiceDep,
    model_router: ModelRouterDep,
    ws_hub: WsHubDep,
    icl_selector: IclSelectorDep,
) -> SessionRecord:
    session = await storage.get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail=f"Session '{session_id}' not found.")
    pack = await storage.get_pack(session.pack_id)
    if not pack:
        raise HTTPException(status_code=404, detail=f"Pack '{session.pack_id}' not found.")

    file_bytes = await file.read()
    filename = file.filename or "evidence.bin"
    content_type = file.content_type or "application/octet-stream"
    blob_key = await storage.save_blob(
        f"sessions/{session_id}/{uuid.uuid4().hex[:8]}_{filename}",
        file_bytes,
        content_type,
    )

    t0 = time.perf_counter()
    doc_type, title, fields, raw_text, mode = await extract_evidence_from_upload(
        file_bytes=file_bytes,
        filename=filename,
        content_type=content_type,
        pack=pack,
        model_router=model_router,
    )
    vlm_ms = max(1, int((time.perf_counter() - t0) * 1000))
    session.agent_trace.append(
        AgentTraceStep(
            step_id=f"tr_{uuid.uuid4().hex[:8]}",
            tool_name="vlm_evidence_extractor",
            summary=f"Extracted {len(fields)} field(s) from '{filename}' via {mode}",
            status="ok",
            duration_ms=vlm_ms,
            timestamp_ms=int(time.time() * 1000),
        )
    )

    return await apply_evidence_to_session(
        session=session,
        pack=pack,
        body=EvidenceIngestRequest(
            doc_type=doc_type,
            title=title,
            extracted_fields=fields,
            raw_text=raw_text,
        ),
        blob_key=blob_key,
        storage=storage,
        rag=rag,
        ws_hub=ws_hub,
        icl_selector=icl_selector,
    )


@router.post("/{session_id}/evidence/sample")
async def run_sample_image_vlm(
    session_id: Annotated[str, Path(min_length=3)],
    storage: StorageDep,
    rag: RagServiceDep,
    model_router: ModelRouterDep,
    ws_hub: WsHubDep,
    icl_selector: IclSelectorDep,
) -> SessionRecord:
    session = await storage.get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail=f"Session '{session_id}' not found.")
    pack = await storage.get_pack(session.pack_id)
    if not pack:
        raise HTTPException(status_code=404, detail=f"Pack '{session.pack_id}' not found.")

    sample_path = SHARED_DIR / "samples" / f"{pack.pack_id}.png"
    if not sample_path.exists():
        raise HTTPException(
            status_code=404, detail=f"No sample PNG document available for pack '{pack.pack_id}'."
        )

    file_bytes = sample_path.read_bytes()
    filename = f"{pack.pack_id}_sample.png"
    blob_key = await storage.save_blob(
        f"sessions/{session_id}/{uuid.uuid4().hex[:8]}_{filename}",
        file_bytes,
        "image/png",
    )

    t0 = time.perf_counter()
    doc_type, title, fields, raw_text, mode = await extract_evidence_from_upload(
        file_bytes=file_bytes,
        filename=filename,
        content_type="image/png",
        pack=pack,
        model_router=model_router,
    )
    vlm_ms = max(1, int((time.perf_counter() - t0) * 1000))
    session.agent_trace.append(
        AgentTraceStep(
            step_id=f"tr_{uuid.uuid4().hex[:8]}",
            tool_name="vlm_evidence_extractor",
            summary=f"Live VLM scanned '{filename}' -> {len(fields)} field(s) via {mode}",
            status="ok",
            duration_ms=vlm_ms,
            timestamp_ms=int(time.time() * 1000),
        )
    )

    return await apply_evidence_to_session(
        session=session,
        pack=pack,
        body=EvidenceIngestRequest(
            doc_type=doc_type,
            title=title,
            extracted_fields=fields,
            raw_text=raw_text,
        ),
        blob_key=blob_key,
        storage=storage,
        rag=rag,
        ws_hub=ws_hub,
        icl_selector=icl_selector,
    )


@router.post("/{session_id}/replay")
async def replay_pack_scenario(
    session_id: Annotated[str, Path(min_length=3)],
    storage: StorageDep,
    rag: RagServiceDep,
    orchestrator: OrchestratorDep,
    ws_hub: WsHubDep,
    icl_selector: IclSelectorDep,
) -> SessionRecord:
    session = await storage.get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail=f"Session '{session_id}' not found.")
    pack = await storage.get_pack(session.pack_id)
    if not pack or not pack.sample_scenario:
        raise HTTPException(
            status_code=400,
            detail=f"Pack '{session.pack_id}' has no interactive sample scenario configured.",
        )

    scenario = pack.sample_scenario
    for st in scenario.turns:
        session = await apply_turn_to_session(
            session=session,
            pack=pack,
            body=TranscriptTurnCreate(
                speaker=st.speaker,
                text=st.text,
                start_ms=st.start_ms,
                end_ms=st.end_ms,
                confidence=0.96,
            ),
            storage=storage,
            rag=rag,
            ws_hub=ws_hub,
            orchestrator=orchestrator,
            icl_selector=icl_selector,
        )

    if scenario.evidence:
        session = await apply_evidence_to_session(
            session=session,
            pack=pack,
            body=EvidenceIngestRequest(
                doc_type=scenario.evidence.doc_type,
                title=scenario.evidence.title,
                extracted_fields=scenario.evidence.extracted_fields,
                raw_text=scenario.evidence.raw_text,
            ),
            blob_key=None,
            storage=storage,
            rag=rag,
            ws_hub=ws_hub,
        )

    summary = await orchestrator.synthesize_accessible_summary(session, pack)
    session.accessible_summary = summary
    session.agent_trace.append(
        AgentTraceStep(
            step_id=f"tr_{uuid.uuid4().hex[:8]}",
            tool_name="grounding_critic_agent",
            summary=(
                f"Goldfish stateless critic verified={summary.critic_passed} in {summary.critic_loops} loop(s); "
                f"escalation={summary.escalation.authority if summary.escalation else 'none'}"
            ),
            status="ok" if summary.critic_passed else "warning",
            duration_ms=1,
            timestamp_ms=int(time.time() * 1000),
        )
    )
    ev = await storage.append_event(
        session.session_id,
        "accessibility_synthesized",
        {"card_count": len(summary.cards)},
    )
    session.latest_seq = ev.seq
    session.head_hash = ev.event_hash
    session.updated_at_ms = int(time.time() * 1000)
    await storage.update_session(session)
    await _broadcast_audit_event(ws_hub, session.session_id, ev)
    return session


@router.post("/{session_id}/accessibility")
async def generate_accessibility_card(
    session_id: Annotated[str, Path(min_length=3)],
    storage: StorageDep,
    orchestrator: OrchestratorDep,
    ws_hub: WsHubDep,
) -> AccessibleSummary:
    session = await storage.get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail=f"Session '{session_id}' not found.")
    pack = await storage.get_pack(session.pack_id)
    if not pack:
        raise HTTPException(status_code=404, detail=f"Pack '{session.pack_id}' not found.")

    summary = await orchestrator.synthesize_accessible_summary(session, pack)
    session.accessible_summary = summary
    session.agent_trace.append(
        AgentTraceStep(
            step_id=f"tr_{uuid.uuid4().hex[:8]}",
            tool_name="grounding_critic_agent",
            summary=(
                f"Goldfish stateless critic verified={summary.critic_passed} in {summary.critic_loops} loop(s); "
                f"escalation={summary.escalation.authority if summary.escalation else 'none'}"
            ),
            status="ok" if summary.critic_passed else "warning",
            duration_ms=1,
            timestamp_ms=int(time.time() * 1000),
        )
    )
    ev = await storage.append_event(
        session_id,
        "accessibility_synthesized",
        {"card_count": len(summary.cards)},
    )
    session.latest_seq = ev.seq
    session.head_hash = ev.event_hash
    session.updated_at_ms = int(time.time() * 1000)
    await storage.update_session(session)
    await _broadcast_audit_event(ws_hub, session_id, ev)
    return summary


@router.post("/{session_id}/qa")
async def session_grounded_qa(
    session_id: Annotated[str, Path(min_length=3)],
    body: GroundedQaRequest,
    storage: StorageDep,
    orchestrator: OrchestratorDep,
) -> GroundedQaResponse:
    session = await storage.get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail=f"Session '{session_id}' not found.")
    pack = await storage.get_pack(session.pack_id)
    if not pack:
        raise HTTPException(status_code=404, detail=f"Pack '{session.pack_id}' not found.")
    return await orchestrator.answer_grounded_qa(session, pack, body.question)


@router.post("/{session_id}/tts")
async def session_urdu_tts(
    session_id: Annotated[str, Path(min_length=3)],
    body: TtsRequest,
    storage: StorageDep,
    model_router: ModelRouterDep,
    orchestrator: OrchestratorDep,
) -> Response:
    session = await storage.get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail=f"Session '{session_id}' not found.")
    pack = await storage.get_pack(session.pack_id)
    if not pack:
        raise HTTPException(status_code=404, detail=f"Pack '{session.pack_id}' not found.")

    summary = session.accessible_summary
    if not summary:
        summary = await orchestrator.synthesize_accessible_summary(session, pack)

    text_to_speak = body.text.strip() or summary.urdu_script or summary.english_summary
    wav_bytes, _engine = await synthesize_urdu_speech(
        text_to_speak, model_router, voice_name=body.voice_name
    )
    if wav_bytes:
        return Response(content=wav_bytes, media_type="audio/wav")

    fallback = TtsFallbackResponse(
        language=session.language,
        text=text_to_speak,
        roman_urdu=summary.roman_urdu,
    )
    return JSONResponse(content=fallback.model_dump())


@router.post("/{session_id}/intelligence")
async def session_intelligence(
    session_id: Annotated[str, Path(min_length=3)],
    storage: StorageDep,
    model_router: ModelRouterDep,
) -> SessionIntelligenceReport:
    session = await storage.get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail=f"Session '{session_id}' not found.")
    pack = await storage.get_pack(session.pack_id)
    if not pack:
        raise HTTPException(status_code=404, detail=f"Pack '{session.pack_id}' not found.")
    return await analyze_session_intelligence(session, pack, model_router)


@router.post("/{session_id}/human-review")
async def record_human_review(
    session_id: Annotated[str, Path(min_length=3)],
    body: HumanReviewDecisionRequest,
    storage: StorageDep,
    ws_hub: WsHubDep,
) -> SessionRecord:
    session = await storage.get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail=f"Session '{session_id}' not found.")

    decision_entry = {
        "reviewer": body.reviewer,
        "decision": body.decision,
        "notes": body.notes,
        "timestamp_ms": int(time.time() * 1000),
    }
    session.human_decisions.append(decision_entry)

    ev = await storage.append_event(
        session_id,
        "human_review_decision",
        decision_entry,
    )
    session.latest_seq = ev.seq
    session.head_hash = ev.event_hash

    if body.decision == "approved_override":
        session.requires_human_review = False
        session.hard_veto_active = False
        session.status = "verified"
    elif body.decision == "confirmed_veto":
        session.requires_human_review = False
        session.hard_veto_active = True
        session.status = "hard_veto"
    else:
        session.requires_human_review = True
        session.status = "requires_human_review"

    session.updated_at_ms = int(time.time() * 1000)
    await storage.update_session(session)
    await _broadcast_audit_event(ws_hub, session_id, ev)
    return session


@router.get("/{session_id}/audit/verify")
async def verify_session_audit(
    session_id: Annotated[str, Path(min_length=3)],
    storage: StorageDep,
) -> AuditVerifyResult:
    session = await storage.get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail=f"Session '{session_id}' not found.")
    events = await storage.get_events(session_id, after_seq=0)
    return verify_audit_chain(session_id, events)


@router.get("/{session_id}/dossier.pdf")
async def download_dossier_pdf(
    session_id: Annotated[str, Path(min_length=3)],
    storage: StorageDep,
    settings: SettingsDep,
) -> Response:
    session = await storage.get_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail=f"Session '{session_id}' not found.")
    pack = await storage.get_pack(session.pack_id)
    if not pack:
        raise HTTPException(status_code=404, detail=f"Pack '{session.pack_id}' not found.")

    events = await storage.get_events(session_id, after_seq=0)
    audit_verify = verify_audit_chain(session_id, events)
    brand = settings.load_brand()
    pdf_bytes = await run_in_threadpool(
        generate_audit_dossier_pdf, brand, session, pack, audit_verify, events
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{session_id}-dossier.pdf"',
        },
    )
