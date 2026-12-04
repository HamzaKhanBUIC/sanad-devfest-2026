from __future__ import annotations

import json
import time
from typing import Any

from pydantic import BaseModel, Field

from app.config import ROOT_DIR, Settings
from app.schemas.pack import IndustryPack
from app.schemas.session import EvidenceDocument, RagCitation, TranscriptTurn
from app.services.hybrid_rag import HybridRagService
from app.services.icl_service import DynamicICLSelector, IclExample
from app.services.model_router import ModelRouter
from app.storage.base import StorageRepository
from app.verification.engine import run_tier1_verification


class GoldenEvalCase(BaseModel):
    case_id: str
    pack_id: str
    query: str
    expected_in_domain: bool
    expected_keywords: list[str] = Field(default_factory=list)
    forbidden_pack_prefix: str = ""


class EvalCaseResult(BaseModel):
    case_id: str
    pack_id: str
    query: str
    expected_in_domain: bool
    passed: bool
    top_score: float
    requires_human_review: bool
    isolated: bool
    icl_selected_ids: list[str] = Field(default_factory=list)
    top_section: str = ""


class StrategyPillarSummary(BaseModel):
    pillar_id: str
    name: str
    status: str
    hallucination_risk: str
    urdu_code_switch_support: str
    notes: str


class BenchmarkReport(BaseModel):
    total_cases: int
    recall_at_3: float
    pack_isolation_rate: float
    abstention_precision: float
    icl_packs_loaded: int
    icl_total_examples: int
    dataset_counts: dict[str, int] = Field(default_factory=dict)
    colab_benchmark: dict[str, Any] | None = None
    token_telemetry: dict[str, Any] = Field(default_factory=dict)
    strategy_matrix: list[StrategyPillarSummary] = Field(default_factory=list)
    cases: list[EvalCaseResult] = Field(default_factory=list)


class StrategyCompareRequest(BaseModel):
    pack_id: str
    query: str = Field(min_length=3)
    speaker: str = "S1"


class StrategyColumnResult(BaseModel):
    strategy: str
    latency_ms: int
    answer: str
    urdu_guidance: str = ""
    confidence: float | None = None
    hard_veto: bool = False
    requires_human_review: bool = False
    prompt_tokens: int = 0
    output_tokens: int = 0
    cache_hit: bool = False
    icl_examples: list[IclExample] = Field(default_factory=list)
    citations: list[RagCitation] = Field(default_factory=list)
    alerts: list[str] = Field(default_factory=list)


class StrategyCompareResponse(BaseModel):
    pack_id: str
    query: str
    columns: list[StrategyColumnResult]


GOLDEN_EVAL_CASES: list[GoldenEvalCase] = [
    # Healthcare (includes secondary Dengue/Pediatric manual + isolation + abstention)
    GoldenEvalCase(
        case_id="hc_dup_penicillin",
        pack_id="healthcare-pk",
        query="Augmentin Calamox amoxicillin duplicate penicillin allergy",
        expected_in_domain=True,
        expected_keywords=["amoxicillin", "penicillin", "augmentin"],
        forbidden_pack_prefix="banking-sbp:",
    ),
    GoldenEvalCase(
        case_id="hc_dengue_nsaid",
        pack_id="healthcare-pk",
        query="dengue fever platelets Brufen aspirin contraindication Paracetamol",
        expected_in_domain=True,
        expected_keywords=["dengue", "brufen", "paracetamol"],
        forbidden_pack_prefix="legal-civic:",
    ),
    GoldenEvalCase(
        case_id="hc_polypharmacy_geriatric",
        pack_id="healthcare-pk",
        query="geriatric polypharmacy 5 concurrent medications non-adherence pictorial",
        expected_in_domain=True,
        expected_keywords=["polypharmacy", "5", "pictorial"],
        forbidden_pack_prefix="banking-sbp:",
    ),
    GoldenEvalCase(
        case_id="hc_warfarin_bleed",
        pack_id="healthcare-pk",
        query="Warfarin Loprin Ascard NSAID Brufen Voltaren hemorrhage",
        expected_in_domain=True,
        expected_keywords=["warfarin", "brufen", "hemorrhage"],
        forbidden_pack_prefix="field-ops:",
    ),
    GoldenEvalCase(
        case_id="hc_cross_pack_iso",
        pack_id="healthcare-pk",
        query="Banking Mohtasib JazzCash cooling-off Takaful",
        expected_in_domain=False,
        forbidden_pack_prefix="banking-sbp:",
    ),
    GoldenEvalCase(
        case_id="hc_offtopic_abstain",
        pack_id="healthcare-pk",
        query="quantum spacecraft propulsion orbital velocity Saturn",
        expected_in_domain=False,
    ),
    # Banking SBP
    GoldenEvalCase(
        case_id="bk_disclosures",
        pack_id="banking-sbp",
        query="SBP markup APR processing fee cooling-off disclosure",
        expected_in_domain=True,
        expected_keywords=["sbp", "cooling-off", "processing"],
        forbidden_pack_prefix="healthcare-pk:",
    ),
    GoldenEvalCase(
        case_id="bk_raast_jazzcash",
        pack_id="banking-sbp",
        query="JazzCash Easypaisa Raast unauthorized debit 10 business days Mohtasib",
        expected_in_domain=True,
        expected_keywords=["jazzcash", "raast", "10"],
        forbidden_pack_prefix="field-ops:",
    ),
    GoldenEvalCase(
        case_id="bk_otp_mule_trap",
        pack_id="banking-sbp",
        query="OTP MPIN accidental Raast transfer mule freeze bank reversal",
        expected_in_domain=True,
        expected_keywords=["otp", "raast", "freeze"],
        forbidden_pack_prefix="healthcare-pk:",
    ),
    GoldenEvalCase(
        case_id="bk_bancassurance_missell",
        pack_id="banking-sbp",
        query="Bancassurance Takaful fixed deposit surrender penalty cooling-off",
        expected_in_domain=True,
        expected_keywords=["bancassurance", "surrender", "takaful"],
        forbidden_pack_prefix="legal-civic:",
    ),
    GoldenEvalCase(
        case_id="bk_cross_pack_iso",
        pack_id="banking-sbp",
        query="transformer LOTO 150 PSI boiler relief valve",
        expected_in_domain=False,
        forbidden_pack_prefix="field-ops:",
    ),
    GoldenEvalCase(
        case_id="bk_offtopic_abstain",
        pack_id="banking-sbp",
        query="volcanic basalt tectonic magma geology",
        expected_in_domain=False,
    ),
    # Field Ops
    GoldenEvalCase(
        case_id="fo_loto_transformer",
        pack_id="field-ops",
        query="LOTO zero-energy transformer top-oil temperature 85C",
        expected_in_domain=True,
        expected_keywords=["loto", "85", "transformer"],
        forbidden_pack_prefix="banking-sbp:",
    ),
    GoldenEvalCase(
        case_id="fo_boiler_arcflash",
        pack_id="field-ops",
        query="boiler 150 PSI safety relief valve arc-flash boundary",
        expected_in_domain=True,
        expected_keywords=["150", "psi", "arc-flash"],
        forbidden_pack_prefix="legal-civic:",
    ),
    GoldenEvalCase(
        case_id="fo_ptw_earthing_lineman",
        pack_id="field-ops",
        query="11kV WAPDA DISCO Permit-to-Work PTW dual earthing back-feed",
        expected_in_domain=True,
        expected_keywords=["ptw", "earthing", "back-feed"],
        forbidden_pack_prefix="legal-civic:",
    ),
    GoldenEvalCase(
        case_id="fo_solar_dc_spd",
        pack_id="field-ops",
        query="Solar net-metering DC SPD DC breakers Grade-B solar_kw",
        expected_in_domain=True,
        expected_keywords=["solar", "spd", "earthing"],
        forbidden_pack_prefix="banking-sbp:",
    ),
    GoldenEvalCase(
        case_id="fo_cross_pack_iso",
        pack_id="field-ops",
        query="LESCO detection bill Punjab Rented Premises tenancy",
        expected_in_domain=False,
        forbidden_pack_prefix="legal-civic:",
    ),
    GoldenEvalCase(
        case_id="fo_offtopic_abstain",
        pack_id="field-ops",
        query="medieval Byzantine cathedral mosaic painting",
        expected_in_domain=False,
    ),
    # Legal & Civic
    GoldenEvalCase(
        case_id="lc_lesco_tenancy",
        pack_id="legal-civic",
        query="LESCO overbilling meter reading photo Punjab Rented Premises security deposit",
        expected_in_domain=True,
        expected_keywords=["lesco", "meter", "deposit"],
        forbidden_pack_prefix="healthcare-pk:",
    ),
    GoldenEvalCase(
        case_id="lc_fia_consumer",
        pack_id="legal-civic",
        query="FIA NR3C 1991 cyber fraud Consumer Court 15-day notice",
        expected_in_domain=True,
        expected_keywords=["1991", "consumer", "notice"],
        forbidden_pack_prefix="banking-sbp:",
    ),
    GoldenEvalCase(
        case_id="lc_detection_bill_nepra",
        pack_id="legal-civic",
        query="NEPRA Section 39 illegal detection bill prior notice site inspection report",
        expected_in_domain=True,
        expected_keywords=["nepra", "detection", "inspection"],
        forbidden_pack_prefix="field-ops:",
    ),
    GoldenEvalCase(
        case_id="lc_nccia_drf_cyber",
        pack_id="legal-civic",
        query="NCCIA 1991 Digital Rights Foundation 0800-39393 harassment blackmail WhatsApp",
        expected_in_domain=True,
        expected_keywords=["1991", "0800-39393", "nccia"],
        forbidden_pack_prefix="healthcare-pk:",
    ),
    GoldenEvalCase(
        case_id="lc_cross_pack_iso",
        pack_id="legal-civic",
        query="Augmentin Calamox pediatric paracetamol dosing",
        expected_in_domain=False,
        forbidden_pack_prefix="healthcare-pk:",
    ),
    GoldenEvalCase(
        case_id="lc_offtopic_abstain",
        pack_id="legal-civic",
        query="deep sea hydrothermal vent tube worms",
        expected_in_domain=False,
    ),
]


def _load_ml_metadata() -> tuple[dict[str, int], dict[str, Any] | None]:
    ml_dir = ROOT_DIR / "ml-training"
    data_dir = ml_dir / "data"
    counts: dict[str, int] = {}
    for split in ("train", "val", "test"):
        fp = data_dir / f"{split}.jsonl"
        if fp.exists():
            counts[split] = sum(1 for line in fp.read_text(encoding="utf-8").splitlines() if line.strip())
    for candidate in (
        ml_dir / "artifacts" / "benchmark_results.json",
        data_dir / "benchmark_results.json",
        ml_dir / "benchmark_results.json",
    ):
        if candidate.exists():
            return counts, json.loads(candidate.read_text(encoding="utf-8"))
    return counts, None


async def run_rag_and_icl_benchmark(
    *,
    storage: StorageRepository,
    rag: HybridRagService,
    icl_selector: DynamicICLSelector,
    settings: Settings,
    model_router: ModelRouter | None = None,
) -> BenchmarkReport:
    results: list[EvalCaseResult] = []
    in_domain_total = 0
    in_domain_hits = 0
    off_domain_total = 0
    off_domain_abstained = 0
    isolated_count = 0

    packs_cache: dict[str, IndustryPack] = {}
    for case in GOLDEN_EVAL_CASES:
        pack = packs_cache.get(case.pack_id)
        if pack is None:
            loaded = await storage.get_pack(case.pack_id)
            if loaded is None:
                continue
            packs_cache[case.pack_id] = loaded
            pack = loaded

        rag_res = await rag.search(pack=pack, query=case.query, top_k=3)
        icl_hits = icl_selector.select_examples(case.pack_id, case.query, k=2)

        # Chunk IDs are prefixed "<pack_id>:"
        isolated = all(c.chunk_id.startswith(f"{case.pack_id}:") for c in rag_res.citations)
        if case.forbidden_pack_prefix:
            isolated = isolated and not any(
                c.chunk_id.startswith(case.forbidden_pack_prefix) for c in rag_res.citations
            )
        if isolated:
            isolated_count += 1

        if case.expected_in_domain:
            in_domain_total += 1
            joined = " ".join(
                f"{c.title} {c.section} {c.excerpt}".lower() for c in rag_res.citations
            )
            kw_hit = any(kw.lower() in joined for kw in case.expected_keywords)
            passed = len(rag_res.citations) > 0 and kw_hit and isolated
            if passed:
                in_domain_hits += 1
        else:
            off_domain_total += 1
            passed = rag_res.requires_human_review and isolated
            if rag_res.requires_human_review:
                off_domain_abstained += 1

        results.append(
            EvalCaseResult(
                case_id=case.case_id,
                pack_id=case.pack_id,
                query=case.query,
                expected_in_domain=case.expected_in_domain,
                passed=passed,
                top_score=rag_res.top_score,
                requires_human_review=rag_res.requires_human_review,
                isolated=isolated,
                icl_selected_ids=[e.id for e in icl_hits],
                top_section=rag_res.citations[0].section if rag_res.citations else "",
            )
        )

    icl_counts = icl_selector.pack_counts()
    dataset_counts, colab_bench = _load_ml_metadata()
    recall_at_3 = round(in_domain_hits / max(1, in_domain_total), 4)
    iso_rate = round(isolated_count / max(1, len(results)), 4)
    abs_prec = round(off_domain_abstained / max(1, off_domain_total), 4)

    strategy_matrix = [
        StrategyPillarSummary(
            pillar_id="prompt_only",
            name="1. Zero-Shot Prompt Engineering",
            status="baseline",
            hallucination_risk="High on unseen local brands & regulatory edge cases",
            urdu_code_switch_support="Moderate (misses DRAP/SBP brand nuance)",
            notes="Fastest latency, no deterministic safety veto or SOP grounding.",
        ),
        StrategyPillarSummary(
            pillar_id="dynamic_icl",
            name="2. Dynamic In-Context Learning (ICL)",
            status="active_live",
            hallucination_risk="Medium (guided by k=2 retrieved Pakistani exemplars)",
            urdu_code_switch_support=f"High ({sum(icl_counts.values())} curated Urdish exemplars)",
            notes="Injects pack-matched Urdu-English reasoning examples dynamically per turn.",
        ),
        StrategyPillarSummary(
            pillar_id="hybrid_rag_neurosymbolic",
            name="3. Hybrid RAG + Tier-1 Hard Gates (Production Core)",
            status="active_live",
            hallucination_risk=f"Minimal (Recall@3={recall_at_3:.0%}, Isolation={iso_rate:.0%}, Abstain={abs_prec:.0%})",
            urdu_code_switch_support="Production-grade (BM25 + 768-dim Dense + Python hard_veto)",
            notes=f"Pre-filtered by pack_id; score < {settings.rag_confidence_threshold} escalates to HITL.",
        ),
        StrategyPillarSummary(
            pillar_id="colab_qlora",
            name=(
                f"4. Google Colab QLoRA + rsLoRA ({colab_bench.get('base_model', 'Qwen2.5-3B')})"
                if colab_bench
                else "4. Google Colab QLoRA + rsLoRA Adapter"
            ),
            status="measured_on_colab_gpu" if colab_bench else "colab_kit_ready",
            hallucination_risk=(
                f"Fine-Tuned Macro-F1={colab_bench['fine_tuned']['status_macro_f1']:.2%} "
                f"(vs Base {colab_bench['base']['status_macro_f1']:.2%}), Strict JSON={colab_bench['fine_tuned']['strict_json_validity_rate']:.0%}"
                if colab_bench and isinstance(colab_bench.get("fine_tuned"), dict) and isinstance(colab_bench.get("base"), dict)
                else "Low for JSON extraction when paired with Tier-1 gates"
            ),
            urdu_code_switch_support=(
                f"Trained on {sum(dataset_counts.values())} disjoint Urdish rows ({colab_bench.get('gpu_name', 'Colab GPU')})"
                if colab_bench
                else (
                    f"Dataset ready ({sum(dataset_counts.values())} Urdish samples)"
                    if dataset_counts
                    else "Ready in /ml-training"
                )
            ),
            notes="Trained via Colab CLI; plugs into ModelRouter FALLBACK_OPENAI_BASE_URL.",
        ),
    ]

    return BenchmarkReport(
        total_cases=len(results),
        recall_at_3=recall_at_3,
        pack_isolation_rate=iso_rate,
        abstention_precision=abs_prec,
        icl_packs_loaded=len(icl_counts),
        icl_total_examples=sum(icl_counts.values()),
        dataset_counts=dataset_counts,
        colab_benchmark=colab_bench,
        token_telemetry=model_router.token_tracker.snapshot() if model_router else {},
        strategy_matrix=strategy_matrix,
        cases=results,
    )


class _CompareGenOutput(BaseModel):
    answer: str
    urdu_guidance: str


async def compare_strategies_live(
    *,
    pack: IndustryPack,
    query: str,
    speaker: str,
    rag: HybridRagService,
    icl_selector: DynamicICLSelector,
    model_router: ModelRouter,
) -> StrategyCompareResponse:
    # Column 1: Zero-Shot Prompt Only
    b0 = model_router.token_tracker.snapshot()
    t0 = time.perf_counter()
    zs_parsed, zs_prov = await model_router.generate_structured(
        f"You are an assistant for {pack.name}. Briefly evaluate this query: {query}",
        _CompareGenOutput,
        tier="fast",
    )
    a0 = model_router.token_tracker.snapshot()
    zs_ms = max(1, int((time.perf_counter() - t0) * 1000))
    zs_col = StrategyColumnResult(
        strategy="1. Zero-Shot Prompt Only",
        latency_ms=zs_ms,
        answer=(
            zs_parsed.answer
            if zs_parsed
            else "Offline baseline: Zero-shot prompt cannot enforce deterministic safety rules or cite local manuals."
        ),
        urdu_guidance=zs_parsed.urdu_guidance if zs_parsed else "",
        prompt_tokens=max(0, a0["prompt_tokens"] - b0["prompt_tokens"]),
        output_tokens=max(0, a0["output_tokens"] - b0["output_tokens"]),
        cache_hit=zs_prov.startswith("cache:"),
    )

    # Column 2: Dynamic In-Context Learning (ICL)
    b1 = model_router.token_tracker.snapshot()
    t1 = time.perf_counter()
    icl_examples = icl_selector.select_examples(pack.pack_id, query, k=2)
    icl_block = icl_selector.format_prompt_block(icl_examples)
    icl_parsed, icl_prov = await model_router.generate_structured(
        f"Industry: {pack.name}\n\n{icl_block}\n\nNow evaluate: {query}",
        _CompareGenOutput,
        tier="fast",
    )
    a1 = model_router.token_tracker.snapshot()
    icl_ms = max(1, int((time.perf_counter() - t1) * 1000))
    icl_col = StrategyColumnResult(
        strategy="2. Dynamic Few-Shot ICL",
        latency_ms=icl_ms,
        answer=(
            icl_parsed.answer
            if icl_parsed
            else (
                icl_examples[0].reasoning
                if icl_examples
                else "No matching ICL exemplars for custom pack."
            )
        ),
        urdu_guidance=(
            icl_parsed.urdu_guidance
            if icl_parsed
            else (icl_examples[0].urdu_guidance if icl_examples else "")
        ),
        prompt_tokens=max(0, a1["prompt_tokens"] - b1["prompt_tokens"]),
        output_tokens=max(0, a1["output_tokens"] - b1["output_tokens"]),
        cache_hit=icl_prov.startswith("cache:"),
        icl_examples=icl_examples,
    )

    # Column 3: Full 3-Tier Neuro-Symbolic (Tier-1 + Hybrid RAG + Dynamic ICL)
    b2 = model_router.token_tracker.snapshot()
    t2 = time.perf_counter()
    synth_turn = TranscriptTurn(
        turn_id="eval_turn",
        speaker=speaker,
        role_label=pack.speaker_roles.get(speaker, speaker),
        text=query,
        redacted_text=query,
        created_at_ms=int(time.time() * 1000),
    )
    empty_ev: list[EvidenceDocument] = []
    t1_out = run_tier1_verification(pack, [synth_turn], empty_ev)
    rag_res = await rag.search(pack=pack, query=query, top_k=3)
    cit_text = "\n".join(f"- {c.section}: {c.excerpt[:200]}" for c in rag_res.citations)

    full_prov = "offline_deterministic"
    if rag_res.requires_human_review and not t1_out.alerts:
        full_answer = (
            f"Abstained & Escalated to HITL: RAG score {rag_res.top_score:.2f} < "
            f"{rag_res.threshold:.2f} threshold."
        )
        full_ur = "تصدیق ناکافی ہے — انسانی نظرثانی (HITL) کے لیے بھیجا گیا۔"
    else:
        full_parsed, full_prov = await model_router.generate_structured(
            f"Industry: {pack.name}\nTier-1 Alerts: {[a.title for a in t1_out.alerts]}\n"
            f"{icl_block}\n\nVerified Manual Citations:\n{cit_text}\n\nQuery: {query}",
            _CompareGenOutput,
            tier="fast",
        )
        if full_parsed:
            full_answer = full_parsed.answer
            full_ur = full_parsed.urdu_guidance
        else:
            top_cit = rag_res.citations[0].excerpt[:220] if rag_res.citations else ""
            full_answer = (
                f"Tier-1 alerts={len(t1_out.alerts)} (hard_veto={t1_out.hard_veto_active}). "
                f"Grounded citation: {top_cit}"
            )
            full_ur = (
                t1_out.alerts[0].follow_up_ur
                if t1_out.alerts and t1_out.alerts[0].follow_up_ur
                else (icl_examples[0].urdu_guidance if icl_examples else "")
            )

    a2 = model_router.token_tracker.snapshot()
    full_ms = max(1, int((time.perf_counter() - t2) * 1000))
    full_col = StrategyColumnResult(
        strategy="3. ICL + Hybrid RAG + Tier-1 Hard Gates",
        latency_ms=full_ms,
        answer=full_answer,
        urdu_guidance=full_ur,
        confidence=rag_res.top_score,
        hard_veto=t1_out.hard_veto_active,
        requires_human_review=rag_res.requires_human_review,
        prompt_tokens=max(0, a2["prompt_tokens"] - b2["prompt_tokens"]),
        output_tokens=max(0, a2["output_tokens"] - b2["output_tokens"]),
        cache_hit=full_prov.startswith("cache:"),
        icl_examples=icl_examples,
        citations=rag_res.citations,
        alerts=[f"{a.rule_code}: {a.title}" for a in t1_out.alerts],
    )

    return StrategyCompareResponse(
        pack_id=pack.pack_id,
        query=query,
        columns=[zs_col, icl_col, full_col],
    )
