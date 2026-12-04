from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class VocabEntry(BaseModel):
    content: str = Field(min_length=1)
    sounds_like: list[str] = Field(default_factory=list)


class BrandGenericEntry(BaseModel):
    brand: str = Field(min_length=1)
    generic: str = Field(min_length=1)
    drug_class: str = ""
    max_daily_mg: float | None = None


class ChecklistRequirement(BaseModel):
    id: str = Field(min_length=1)
    label: str = Field(min_length=1)
    keywords: list[str] = Field(default_factory=list)
    hard_veto: bool = False
    severity: Literal["info", "warning", "critical"] = "warning"
    follow_up_ur: str = ""


class NumericThresholdRule(BaseModel):
    field: str = Field(min_length=1)
    label: str = Field(min_length=1)
    min_value: float | None = None
    max_value: float | None = None
    severity: Literal["info", "warning", "critical"] = "warning"
    hard_veto: bool = False


class SpokenVsDocRule(BaseModel):
    field: str = Field(min_length=1)
    label: str = Field(min_length=1)
    tolerance_pct: float = Field(default=5.0, ge=0.0)
    severity: Literal["info", "warning", "critical"] = "critical"
    hard_veto: bool = True


class PackRulesConfig(BaseModel):
    brand_generics: list[BrandGenericEntry] = Field(default_factory=list)
    allergy_map: dict[str, list[str]] = Field(default_factory=dict)
    checklists: list[ChecklistRequirement] = Field(default_factory=list)
    numeric_thresholds: list[NumericThresholdRule] = Field(default_factory=list)
    spoken_vs_doc_fields: list[SpokenVsDocRule] = Field(default_factory=list)


class ScenarioTurn(BaseModel):
    speaker: str = "S1"
    text: str
    start_ms: int = 0
    end_ms: int = 0


class ScenarioEvidence(BaseModel):
    doc_type: str = "document"
    title: str = "Sample Evidence"
    extracted_fields: dict[str, Any] = Field(default_factory=dict)
    raw_text: str = ""


class SampleScenario(BaseModel):
    title: str
    language: Literal["ur", "en"] = "ur"
    turns: list[ScenarioTurn] = Field(default_factory=list)
    evidence: ScenarioEvidence | None = None


class IndustryPack(BaseModel):
    pack_id: str = Field(min_length=2, pattern=r"^[a-z0-9-]+$")
    name: str = Field(min_length=2)
    short_name: str = ""
    industry: str = Field(min_length=2)
    description: str = ""
    language_default: Literal["ur", "en"] = "ur"
    speaker_roles: dict[str, str] = Field(default_factory=lambda: {"S1": "Operator", "S2": "Citizen"})
    dense_weight: float = Field(default=0.60, ge=0.0, le=1.0)
    sparse_weight: float = Field(default=0.40, ge=0.0, le=1.0)
    pii_redaction_enabled: bool = True
    is_custom: bool = False
    additional_vocab: list[VocabEntry] = Field(default_factory=list)
    rules: PackRulesConfig = Field(default_factory=PackRulesConfig)
    sample_scenario: SampleScenario | None = None


class PackSummary(BaseModel):
    pack_id: str
    name: str
    short_name: str
    industry: str
    description: str
    language_default: Literal["ur", "en"]
    speaker_roles: dict[str, str]
    is_custom: bool
    vocab_count: int
    rule_count: int


class PackCreateRequest(BaseModel):
    pack_id: str = Field(min_length=2, pattern=r"^[a-z0-9-]+$")
    name: str = Field(min_length=2)
    short_name: str = ""
    industry: str = Field(min_length=2)
    description: str = ""
    language_default: Literal["ur", "en"] = "ur"
    speaker_roles: dict[str, str] = Field(default_factory=lambda: {"S1": "Agent", "S2": "User"})
    dense_weight: float = Field(default=0.60, ge=0.0, le=1.0)
    sparse_weight: float = Field(default=0.40, ge=0.0, le=1.0)
    pii_redaction_enabled: bool = True
    additional_vocab: list[VocabEntry] = Field(default_factory=list)
    rules: PackRulesConfig = Field(default_factory=PackRulesConfig)


class PolicyIngestRequest(BaseModel):
    doc_id: str = Field(min_length=2)
    title: str = Field(min_length=2)
    content: str = Field(min_length=10)


class PolicyIngestResponse(BaseModel):
    pack_id: str
    doc_id: str
    title: str
    content_sha256: str
    chunks_indexed: int
    skipped_unchanged: bool
    embedding_model: str
    embedding_version: str


class RagSearchRequest(BaseModel):
    query: str = Field(min_length=2)
    top_k: int = Field(default=4, ge=1, le=10)
