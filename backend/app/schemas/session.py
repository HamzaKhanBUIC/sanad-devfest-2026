from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

Severity = Literal["info", "warning", "critical"]
VerificationStatus = Literal["verified", "warning", "hard_veto", "requires_human_review"]


class TranscriptTurnCreate(BaseModel):
    speaker: str = Field(default="S1", min_length=1)
    text: str = Field(min_length=1)
    start_ms: int = Field(default=0, ge=0)
    end_ms: int = Field(default=0, ge=0)
    confidence: float = Field(default=0.95, ge=0.0, le=1.0)
    translated_en: str = ""


class TranscriptTurn(BaseModel):
    turn_id: str
    speaker: str
    role_label: str
    text: str
    redacted_text: str
    pii_masked_count: int = 0
    start_ms: int = 0
    end_ms: int = 0
    confidence: float = 0.95
    translated_en: str = ""
    created_at_ms: int


class EvidenceIngestRequest(BaseModel):
    doc_type: str = Field(default="document", min_length=1)
    title: str = Field(default="Uploaded Evidence", min_length=1)
    extracted_fields: dict[str, Any] = Field(default_factory=dict)
    raw_text: str = ""


class EvidenceDocument(BaseModel):
    evidence_id: str
    doc_type: str
    title: str
    extracted_fields: dict[str, Any] = Field(default_factory=dict)
    raw_text: str = ""
    blob_key: str | None = None
    created_at_ms: int


class SourceSpan(BaseModel):
    source_type: Literal["turn", "evidence"]
    source_id: str
    entity_class: str
    text: str
    char_start: int
    char_end: int


class VerificationAlert(BaseModel):
    alert_id: str
    tier: Literal["tier1_deterministic", "tier2_rag", "tier3_hitl"]
    rule_code: str
    title: str
    detail: str
    severity: Severity
    hard_veto: bool = False
    audio_start_ms: int | None = None
    field_diff: dict[str, Any] = Field(default_factory=dict)
    follow_up_ur: str = ""
    source_spans: list[SourceSpan] = Field(default_factory=list)


class RagCitation(BaseModel):
    chunk_id: str
    doc_id: str
    title: str
    section: str
    excerpt: str
    dense_score: float
    sparse_score: float
    fused_score: float
    embedding_model: str
    embedding_version: str


class RagSearchResult(BaseModel):
    pack_id: str
    query: str
    citations: list[RagCitation] = Field(default_factory=list)
    top_score: float = 0.0
    threshold: float = 0.72
    requires_human_review: bool = False


class AgentTraceStep(BaseModel):
    step_id: str
    tool_name: str
    summary: str
    status: Literal["ok", "warning", "veto", "escalated"] = "ok"
    duration_ms: int = 0
    timestamp_ms: int


class AuditEvent(BaseModel):
    seq: int
    session_id: str
    event_type: str
    timestamp_ms: int
    audio_start_ms: int | None = None
    audio_end_ms: int | None = None
    speaker: str | None = None
    role_label: str | None = None
    payload: dict[str, Any] = Field(default_factory=dict)
    prev_hash: str
    event_hash: str


class AuditVerifyResult(BaseModel):
    session_id: str
    valid: bool
    event_count: int
    head_hash: str
    broken_seq: int | None = None
    reason: str = ""


class PictorialCardItem(BaseModel):
    icon: str
    label_en: str
    label_ur: str
    detail: str
    severity: Severity = "info"


class EscalationRoute(BaseModel):
    authority: str
    helpline: str = ""
    portal_url: str = ""
    steps_en: list[str] = Field(default_factory=list)
    steps_ur: list[str] = Field(default_factory=list)


class AccessibleSummary(BaseModel):
    urdu_script: str
    roman_urdu: str
    english_summary: str
    cards: list[PictorialCardItem] = Field(default_factory=list)
    escalation: EscalationRoute | None = None
    critic_passed: bool = True
    critic_loops: int = 0


class SessionCreateRequest(BaseModel):
    pack_id: str = Field(min_length=2)
    language: Literal["ur", "en"] = "ur"
    operator_name: str = "Operator"
    title: str = ""


class SessionRecord(BaseModel):
    session_id: str
    pack_id: str
    language: Literal["ur", "en"] = "ur"
    operator_name: str = "Operator"
    title: str = ""
    status: VerificationStatus = "verified"
    requires_human_review: bool = False
    hard_veto_active: bool = False
    latest_seq: int = 0
    head_hash: str = "0" * 64
    turns: list[TranscriptTurn] = Field(default_factory=list)
    evidence: list[EvidenceDocument] = Field(default_factory=list)
    alerts: list[VerificationAlert] = Field(default_factory=list)
    rag_citations: list[RagCitation] = Field(default_factory=list)
    agent_trace: list[AgentTraceStep] = Field(default_factory=list)
    human_decisions: list[dict[str, Any]] = Field(default_factory=list)
    accessible_summary: AccessibleSummary | None = None
    created_at_ms: int
    updated_at_ms: int


class HumanReviewDecisionRequest(BaseModel):
    reviewer: str = Field(default="Supervisor", min_length=1)
    decision: Literal["approved_override", "confirmed_veto", "clarification_requested"]
    notes: str = ""


class RagChunkRecord(BaseModel):
    chunk_id: str
    pack_id: str
    doc_id: str
    title: str
    section: str
    chunk_index: int
    text: str
    content_sha256: str
    embedding_model: str
    embedding_version: str
    embedding: list[float] = Field(default_factory=list)


class VectorHit(BaseModel):
    chunk: RagChunkRecord
    dense_score: float


class SessionIntelligenceReport(BaseModel):
    session_id: str
    overall_sentiment: Literal["positive", "neutral", "negative", "urgent"] = "neutral"
    stress_score: float = Field(default=0.25, ge=0.0, le=1.0)
    topics: list[str] = Field(default_factory=list)
    summary_en: str = ""
    summary_ur: str = ""
    sentiment_engine: str = "urdu_safe_deterministic_router"
    pii_redacted_count: int = 0


class GroundedQaRequest(BaseModel):
    question: str = Field(min_length=2)


class GroundedQaResponse(BaseModel):
    session_id: str
    question: str
    answer_en: str
    answer_ur: str
    answer_roman_ur: str
    grounded: bool
    requires_human_review: bool
    citations: list[RagCitation] = Field(default_factory=list)


class TtsRequest(BaseModel):
    text: str = ""
    voice_name: str = "Kore"


class TtsFallbackResponse(BaseModel):
    mode: Literal["client_speech_synthesis"] = "client_speech_synthesis"
    language: str
    text: str
    roman_urdu: str = ""

