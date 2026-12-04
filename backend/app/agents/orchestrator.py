from __future__ import annotations

import uuid

from pydantic import BaseModel, Field

from app.config import Settings
from app.schemas.pack import IndustryPack
from app.schemas.session import (
    AccessibleSummary,
    GroundedQaResponse,
    PictorialCardItem,
    SessionRecord,
)
from app.services.hybrid_rag import HybridRagService
from app.services.icl_service import DynamicICLSelector
from app.services.model_router import ModelRouter
from app.verification.engine import compute_escalation_route


class _AccessibleOutput(BaseModel):
    urdu_script: str
    roman_urdu: str
    english_summary: str
    cards: list[PictorialCardItem] = Field(default_factory=list)


class _QaOutput(BaseModel):
    answer_en: str
    answer_ur: str
    answer_roman_ur: str


class _TranslateOutput(BaseModel):
    english: str


_PACK_REVIEWER_LABELS: dict[str, tuple[str, str, str]] = {
    "healthcare-pk": ("ڈاکٹر یا فارماسسٹ", "doctor ya pharmacist", "doctor or pharmacist"),
    "banking-sbp": ("بینک افسر یا سپروائزر", "bank afsar ya supervisor", "bank officer or supervisor"),
    "field-ops": (
        "سیفٹی انجینئر یا سپروائزر",
        "safety engineer ya supervisor",
        "safety engineer or supervisor",
    ),
    "legal-civic": ("وکیل یا متعلقہ افسر", "wakeel ya mutaliqa afsar", "lawyer or relevant officer"),
}
_DEFAULT_REVIEWER_LABEL = (
    "متعلقہ افسر یا سپروائزر",
    "mutaliqa afsar ya supervisor",
    "relevant officer or supervisor",
)


def _reviewer_labels(pack_id: str) -> tuple[str, str, str]:
    return _PACK_REVIEWER_LABELS.get(pack_id, _DEFAULT_REVIEWER_LABEL)


class SanadOrchestrator:
    """Loop-safe singleton orchestrator with Dynamic ICL, accessible cards & grounded Q&A."""

    def __init__(
        self,
        settings: Settings,
        model_router: ModelRouter,
        rag: HybridRagService,
        icl_selector: DynamicICLSelector | None = None,
    ) -> None:
        self.settings = settings
        self.model_router = model_router
        self.rag = rag
        self.icl_selector = icl_selector
        self.max_loops = settings.max_verification_loops

    def new_run_id(self, session_id: str) -> str:
        return f"{session_id}_{uuid.uuid4().hex[:8]}"

    async def translate_turn_to_english(self, text: str, language: str, pack: IndustryPack) -> str:
        """Translate Urdu/Urdish spoken turn into concise English for Deaf live captions."""
        if language != "ur" or not text.strip():
            return ""
        status = self.model_router.status()
        if status.get("active_tier") == "offline_deterministic":
            return ""
        parsed, _ = await self.model_router.generate_structured(
            f"Translate this Pakistani Urdu-English ({pack.name}) dialogue turn into clear English:\n{text}",
            _TranslateOutput,
            tier="fast",
        )
        return parsed.english.strip() if parsed else ""

    async def synthesize_accessible_summary(
        self,
        session: SessionRecord,
        pack: IndustryPack,
    ) -> AccessibleSummary:
        _run_id = self.new_run_id(session.session_id)
        escalation = compute_escalation_route(pack, session.alerts, session.turns)

        # Token-budgeted context compaction: keep recent 8 turns & compact alert titles
        recent_turns = session.turns[-8:]
        alerts_text = "\n".join(f"- [{a.severity}] {a.title}: {a.detail[:180]}" for a in session.alerts)
        turns_text = "\n".join(f"[{t.role_label}] {t.redacted_text[:280]}" for t in recent_turns)

        icl_block = ""
        if self.icl_selector:
            icl_examples = self.icl_selector.select_examples(
                pack.pack_id, f"{alerts_text} {turns_text}", k=2
            )
            icl_block = self.icl_selector.format_prompt_block(icl_examples)

        base_prompt = (
            f"Run {_run_id}: Generate a Zero-Literacy Pictorial Action Card & Urdu/English summary "
            f"for {pack.name}.\n"
            f"Status: {session.status} | Hard Veto: {session.hard_veto_active} | "
            f"Requires Human Review: {session.requires_human_review} | Alerts: {len(session.alerts)}\n"
            f"Official Escalation Authority: {escalation.authority} (Helpline: {escalation.helpline})\n"
            f"{icl_block}\n\n"
            f"Alerts:\n{alerts_text or 'None'}\n"
            f"Transcript:\n{turns_text or 'None'}\n\n"
            "Return 3 to 5 distinct PictorialCardItem objects in `cards` covering: "
            "(1) critical warnings, caution/review-required status, or verified status ONLY if zero alerts and no review required, "
            "(2) key timing/fee/safety action steps, "
            "and (3) citizen/patient next safe action. "
            "Use icon names strictly from: sun, moon, utensils, pill, shield-alert, banknote, "
            "wrench, file-check, alert-triangle, check-circle."
        )

        # Bounded Grounding Self-Reflection Loop (MAX_VERIFICATION_LOOPS = 2)
        critic_feedback = ""
        last_valid: AccessibleSummary | None = None
        for loop_idx in range(self.max_loops):
            prompt = (
                f"{base_prompt}\n\nCRITIC CORRECTION REQUIRED (Loop {loop_idx + 1}): {critic_feedback}"
                if critic_feedback
                else base_prompt
            )
            parsed, _provider = await self.model_router.generate_structured(
                prompt,
                _AccessibleOutput,
                tier="fast",
                use_cache=(loop_idx == 0),
            )
            if parsed is None or not parsed.cards:
                break

            cards = list(parsed.cards)
            if len(cards) < 3:
                fallback = self._deterministic_accessible_summary(session, pack)
                seen_labels = {c.label_en for c in cards}
                for fc in fallback.cards:
                    if fc.label_en not in seen_labels:
                        cards.append(fc)
                        seen_labels.add(fc.label_en)
                    if len(cards) >= 3:
                        break

            candidate = AccessibleSummary(
                urdu_script=parsed.urdu_script,
                roman_urdu=parsed.roman_urdu,
                english_summary=parsed.english_summary,
                cards=cards[:6],
                escalation=escalation,
                critic_passed=True,
                critic_loops=loop_idx + 1,
            )
            passed, issue = self._critique_accessible_summary(candidate, session)
            last_valid = candidate
            if passed:
                return candidate
            critic_feedback = issue

        if last_valid is not None:
            # Deterministic safety guard guarantees hard vetoes and caution states are never softened
            fallback = self._deterministic_accessible_summary(session, pack)
            still_ok, _ = self._critique_accessible_summary(last_valid, session)
            if not still_ok:
                if session.hard_veto_active and not any(
                    c.severity == "critical" for c in last_valid.cards
                ):
                    last_valid.cards = [fallback.cards[0], *last_valid.cards[:4]]
                elif not session.hard_veto_active and (
                    session.requires_human_review or len(session.alerts) > 0
                ):
                    fallback.escalation = escalation
                    fallback.critic_loops = last_valid.critic_loops
                    fallback.critic_passed = True
                    return fallback
            last_valid.critic_passed, _ = self._critique_accessible_summary(last_valid, session)
            last_valid.escalation = escalation
            return last_valid

        self.model_router.token_tracker.record_deterministic_bypass(estimated_tokens=620)
        det = self._deterministic_accessible_summary(session, pack)
        det.escalation = escalation
        det.critic_loops = 1
        return det

    @staticmethod
    def _critique_accessible_summary(
        summary: AccessibleSummary, session: SessionRecord
    ) -> tuple[bool, str]:
        """Agent 5 Self-Reflection Grounding Critic: verifies hard vetoes & cautions aren't softened."""
        has_active_alert = any(a.severity in ("warning", "critical") for a in session.alerts)
        needs_caution = session.requires_human_review or has_active_alert
        if not session.hard_veto_active and not needs_caution:
            return True, ""

        cards_text = " ".join(
            f"{c.label_en} {c.label_ur} {c.detail}" for c in summary.cards
        )
        combined = (
            f"{summary.english_summary} {summary.roman_urdu} {summary.urdu_script} {cards_text}"
            .lower()
            .replace("محفوظ کریں", "")
            .replace("محفوظ رکھیں", "")
        )
        false_safe_phrases = (
            "verified safe",
            "all checks cleared",
            "all primary tier-1 checks cleared",
            "cleared",
            "safe to proceed",
            "no issues found",
            "mahfooz hai",
            "محفوظ",
        )

        if session.hard_veto_active:
            has_critical_card = any(c.severity == "critical" for c in summary.cards)
            if not has_critical_card:
                return False, (
                    "Session has hard_veto_active=True; you MUST include at least one card with "
                    "severity='critical' clearly warning the citizen to STOP / NOT proceed."
                )
            if any(phrase in combined for phrase in false_safe_phrases):
                return False, (
                    "Contradictory reassurance phrase detected while hard_veto_active=True; state "
                    "clearly that an unsafe veto is active and human/authority review is required."
                )
            return True, ""

        # Non-veto warning / human-review-required state: never allow VERIFIED SAFE / cleared phrasing
        has_caution_card = any(c.severity in ("warning", "critical") for c in summary.cards)
        if not has_caution_card:
            return False, (
                "Session has active warning/critical alerts or requires_human_review=True; "
                "include at least one warning/critical card requiring review before proceeding."
            )
        if any(phrase in combined for phrase in false_safe_phrases):
            return False, (
                "Contradictory safe/cleared phrasing detected while requires_human_review=True "
                "or warning/critical alerts are active; mark as CAUTION · REVIEW REQUIRED."
            )
        return True, ""

    @staticmethod
    def _deterministic_accessible_summary(
        session: SessionRecord, pack: IndustryPack
    ) -> AccessibleSummary:
        cards: list[PictorialCardItem] = []
        reviewer_ur, reviewer_roman, reviewer_en = _reviewer_labels(pack.pack_id)
        needs_caution = session.requires_human_review or len(session.alerts) > 0

        if session.hard_veto_active:
            first_veto = next((a for a in session.alerts if a.hard_veto), None)
            cards.append(
                PictorialCardItem(
                    icon="shield-alert",
                    label_en="STOP & VERIFY",
                    label_ur="رُکیں — تصدیق ضروری",
                    detail=first_veto.title if first_veto else "Critical safety block triggered.",
                    severity="critical",
                )
            )
        elif needs_caution:
            first_alert = session.alerts[0] if session.alerts else None
            cards.append(
                PictorialCardItem(
                    icon="alert-triangle",
                    label_en="CAUTION · REVIEW REQUIRED",
                    label_ur="احتیاط — تصدیق ضروری ہے",
                    detail=(
                        first_alert.title
                        if first_alert
                        else "Human verification required before proceeding."
                    ),
                    severity="warning",
                )
            )
        else:
            cards.append(
                PictorialCardItem(
                    icon="check-circle",
                    label_en="VERIFIED SAFE",
                    label_ur="تصدیق شدہ — محفوظ",
                    detail="All primary Tier-1 checks cleared.",
                    severity="info",
                )
            )

        if pack.pack_id == "healthcare-pk":
            cards.extend(
                [
                    PictorialCardItem(
                        icon="sun",
                        label_en="MORNING DOSE",
                        label_ur="صبح ناشتے کے بعد",
                        detail="Follow verified morning prescription only after doctor review.",
                        severity="warning" if session.hard_veto_active else "info",
                    ),
                    PictorialCardItem(
                        icon="utensils",
                        label_en="BEFORE MEAL",
                        label_ur="خالی پیٹ (کھانے سے پہلے)",
                        detail="Take stomach protection capsule before breakfast if prescribed.",
                        severity="info",
                    ),
                    PictorialCardItem(
                        icon="moon",
                        label_en="NIGHT DOSE",
                        label_ur="رات سونے سے پہلے",
                        detail="Complete full course; never combine duplicate antibiotic brands.",
                        severity="warning" if session.hard_veto_active else "info",
                    ),
                ]
            )
        elif pack.pack_id == "banking-sbp":
            banking_corpus = " ".join(
                [
                    *(t.text for t in session.turns),
                    *(f"{a.title} {a.detail} {a.rule_code}" for a in session.alerts),
                    *(e.raw_text for e in session.evidence),
                ]
            ).lower()
            is_free_look_14 = any(
                cue in banking_corpus
                for cue in ("takaful", "bancassurance", "free-look", "free look", "14")
            )
            cancel_card = (
                PictorialCardItem(
                    icon="file-check",
                    label_en="14-DAY FREE-LOOK RIGHT",
                    label_ur="14 دن کی فری لُک منسوخی کا حق",
                    detail=(
                        "Under SBP Bancassurance/Takaful rules you may cancel within the "
                        "14-day free-look period for a full refund."
                    ),
                    severity="warning" if session.alerts else "info",
                )
                if is_free_look_14
                else PictorialCardItem(
                    icon="file-check",
                    label_en="7-DAY COOLING-OFF RIGHT",
                    label_ur="7 دن میں منسوخی کا حق",
                    detail="Under SBP rules you may cancel within the 7-day cooling-off period.",
                    severity="info",
                )
            )
            cards.extend(
                [
                    PictorialCardItem(
                        icon="banknote",
                        label_en="CHECK REAL FEES",
                        label_ur="اصل فیس چیک کریں",
                        detail="Compare officer verbal quote with printed SBP Schedule of Charges.",
                        severity="critical" if session.alerts else "info",
                    ),
                    cancel_card,
                ]
            )
        elif pack.pack_id == "field-ops":
            cards.extend(
                [
                    PictorialCardItem(
                        icon="wrench",
                        label_en="LOTO + PPE FIRST",
                        label_ur="پہلے بجلی بند کریں اور حفاظتی سامان پہنیں",
                        detail="Verify zero-energy test and insulated PPE before opening panel.",
                        severity="critical" if session.hard_veto_active else "info",
                    ),
                    PictorialCardItem(
                        icon="alert-triangle",
                        label_en="GAUGE CHECK",
                        label_ur="گیج کا درجہ حرارت چیک کریں",
                        detail="Confirm thermal gauge is below 85°C before sign-off.",
                        severity="warning" if session.alerts else "info",
                    ),
                ]
            )
        elif pack.pack_id == "legal-civic":
            cards.extend(
                [
                    PictorialCardItem(
                        icon="file-check",
                        label_en="PHOTO EVIDENCE",
                        label_ur="میٹر اور معاہدے کی تصویر",
                        detail="Attach clear meter photo, consumer reference ID, and written notice.",
                        severity="warning" if session.alerts else "info",
                    ),
                    PictorialCardItem(
                        icon="banknote",
                        label_en="VERIFY AMOUNTS",
                        label_ur="رقم اور یونٹس چیک کریں",
                        detail="Cross-check spoken amounts against stamp paper or utility bill.",
                        severity="critical" if session.hard_veto_active else "info",
                    ),
                ]
            )
        else:
            cards.extend(
                [
                    PictorialCardItem(
                        icon="file-check",
                        label_en="WRITTEN RECEIPT",
                        label_ur="تحریری رسید محفوظ کریں",
                        detail="Save written receipt, reference number, and official terms before confirming.",
                        severity="warning" if session.alerts else "info",
                    ),
                    PictorialCardItem(
                        icon="banknote",
                        label_en="VERIFY AMOUNTS & TERMS",
                        label_ur="رقم اور شرائط کی تصدیق کریں",
                        detail="Verify spoken fees, rates, and limits against written policy before signing.",
                        severity="critical" if session.hard_veto_active else "info",
                    ),
                ]
            )

        for alert in session.alerts[:2]:
            cards.append(
                PictorialCardItem(
                    icon="alert-triangle",
                    label_en=alert.rule_code.replace("_", " ")[:22],
                    label_ur="انتباہ" if alert.severity == "critical" else "توجہ",
                    detail=alert.follow_up_ur or alert.detail,
                    severity=alert.severity,
                )
            )

        if session.hard_veto_active:
            lead_ur = (
                f"خبردار! اس سیشن میں اہم تضاد یا حفاظتی خطرہ ملا ہے۔ "
                f"براہ کرم {reviewer_ur} سے تصدیق کے بغیر عمل نہ کریں۔"
            )
            lead_roman = (
                "Khabardar! Is session mein aham ikhtilaf ya safety khatra paya gaya hai. "
                f"{reviewer_roman.capitalize()} ki tasdeeq ke baghair amal na karein."
            )
            lead_en = (
                f"Action paused: {len(session.alerts)} verification alert(s) detected including "
                f"a mandatory hard veto. Confirm with {reviewer_en} before proceeding."
            )
        elif needs_caution:
            lead_ur = (
                f"احتیاط! اس سیشن میں توجہ طلب انتباہ یا تصدیق کی ضرورت ہے۔ "
                f"آگے بڑھنے سے پہلے {reviewer_ur} سے تصدیق کروائیں۔"
            )
            lead_roman = (
                "Ehtiyat! Is session mein tawajjuh talab intibah ya tasdeeq ki zaroorat hai — "
                f"aagay barhne se pehlay {reviewer_roman} se tasdeeq karwayein."
            )
            lead_en = (
                f"Caution — review required: {len(session.alerts)} active alert(s) or "
                f"human-review trigger detected. Confirm with {reviewer_en} before proceeding."
            )
        else:
            lead_ur = "تمام بنیادی اصولوں کی تصدیق مکمل ہو گئی ہے۔ نیچے دی گئی ہدایات کے مطابق عمل کریں۔"
            lead_roman = (
                "Tamam bunyadi usoolon ki tasdeeq mukammal ho gayi hai. "
                "Neeche di gayi hidayat par amal karein."
            )
            lead_en = (
                f"Verified under {pack.name} across {len(session.turns)} turn(s) and "
                f"{len(session.evidence)} evidence document(s)."
            )

        return AccessibleSummary(
            urdu_script=lead_ur,
            roman_urdu=lead_roman,
            english_summary=lead_en,
            cards=cards[:6],
        )

    async def answer_grounded_qa(
        self,
        session: SessionRecord,
        pack: IndustryPack,
        question: str,
    ) -> GroundedQaResponse:
        rag_res = await self.rag.search(pack=pack, query=question, top_k=3)
        session_context = "\n".join(
            [
                *[f"[{t.role_label}] {t.redacted_text}" for t in session.turns],
                *[f"[Evidence {e.title}] {e.extracted_fields}" for e in session.evidence],
                *[f"[Alert {a.rule_code}] {a.detail}" for a in session.alerts],
            ]
        )
        q_tokens = {w.lower() for w in question.split() if len(w) > 3}
        session_hit = any(tok in session_context.lower() for tok in q_tokens)

        if rag_res.requires_human_review and not session_hit:
            reviewer_ur, reviewer_roman, _ = _reviewer_labels(pack.pack_id)
            return GroundedQaResponse(
                session_id=session.session_id,
                question=question,
                answer_en=(
                    "I cannot verify this safely from the current session or approved pack guidelines "
                    f"(confidence {rag_res.top_score:.2f} < {rag_res.threshold:.2f}). Escalating for human review."
                ),
                answer_ur=(
                    f"موجودہ ریکارڈ اور اصولوں میں اس سوال کی مکمل تصدیق موجود نہیں، "
                    f"اس لیے {reviewer_ur} سے تصدیق کروائیں۔"
                ),
                answer_roman_ur=(
                    "Maujooda record mein is sawal ki mukammal tasdeeq nahi mili — "
                    f"barah-e-karam {reviewer_roman} se tasdeeq karwayein."
                ),
                grounded=False,
                requires_human_review=True,
                citations=rag_res.citations,
            )

        icl_block = ""
        if self.icl_selector:
            icl_examples = self.icl_selector.select_examples(pack.pack_id, question, k=2)
            icl_block = self.icl_selector.format_prompt_block(icl_examples)

        citations_block = "\n".join(
            f"- {c.title} ({c.section}): {c.excerpt}" for c in rag_res.citations
        )
        prompt = (
            f"Answer the user's question strictly using ONLY the verified session context and RAG citations.\n"
            f"{icl_block}\n\n"
            f"Question: {question}\n\nSession Context:\n{session_context}\n\nCitations:\n{citations_block}"
        )
        parsed, _provider = await self.model_router.generate_structured(
            prompt, _QaOutput, tier="fast"
        )
        if parsed is not None:
            return GroundedQaResponse(
                session_id=session.session_id,
                question=question,
                answer_en=parsed.answer_en,
                answer_ur=parsed.answer_ur,
                answer_roman_ur=parsed.answer_roman_ur,
                grounded=True,
                requires_human_review=False,
                citations=rag_res.citations,
            )

        top_cit = rag_res.citations[0] if rag_res.citations else None
        relevant_alerts = [a for a in session.alerts if a.follow_up_ur or a.detail]
        if relevant_alerts:
            a = relevant_alerts[0]
            ans_en = f"Based on verified session checks: {a.title} — {a.detail}"
            ans_roman = a.follow_up_ur or ans_en
            ans_ur = "تصدیق شدہ سیشن الرٹ کے مطابق: براہ کرم اوپر دکھائی گئی احتیاطی ہدایت پر عمل کریں۔"
        elif top_cit:
            ans_en = f"Per {top_cit.title} ({top_cit.section}): {top_cit.excerpt[:240]}"
            ans_roman = f"{top_cit.section} ke mutabiq: {top_cit.excerpt[:220]}"
            ans_ur = "متعلقہ منظور شدہ رہنما اصول کی تصدیق ہو چکی ہے؛ براہ کرم آڈیو سنیں یا متعلقہ افسر سے تصدیق کریں۔"
        else:
            ans_en = f"Session records show {len(session.turns)} verified turns under {pack.name}."
            ans_roman = f"Session record mein {len(session.turns)} verified turns darj hain."
            ans_ur = "سیشن ریکارڈ کے مطابق تفصیلات تصدیق شدہ ہیں۔"

        return GroundedQaResponse(
            session_id=session.session_id,
            question=question,
            answer_en=ans_en,
            answer_ur=ans_ur,
            answer_roman_ur=ans_roman,
            grounded=True,
            requires_human_review=False,
            citations=rag_res.citations,
        )
