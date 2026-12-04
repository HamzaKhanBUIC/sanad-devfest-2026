from __future__ import annotations

import re
from collections import defaultdict

from pydantic import BaseModel, Field

from app.schemas.pack import IndustryPack, NumericThresholdRule, SpokenVsDocRule
from app.schemas.session import EscalationRoute, EvidenceDocument, TranscriptTurn, VerificationAlert
from app.services.source_grounding import align_grounded_spans


class Tier1EvaluationOutput(BaseModel):
    """Run-scoped immutable evaluation output (volatile state reset on every call)."""

    alerts: list[VerificationAlert] = Field(default_factory=list)
    hard_veto_active: bool = False
    detected_brands: list[dict[str, str]] = Field(default_factory=list)


_FIELD_CUES: dict[str, list[str]] = {
    "dosage_mg": ["dosage", "dose"],
    "frequency_per_day": ["times a day", "bd", "tds", "od", "subah shaam", "per day"],
    "processing_fee_pct": ["processing fee", "documentation fee", "fee"],
    "apr_pct": ["markup", "apr", "interest", "profit rate"],
    "oil_temp_c": ["oil temp", "oil temperature", "temperature", "degrees", "°c"],
    "invoice_total_pkr": ["invoice total", "invoice", "total", "bill"],
    "invoice_variance_pct": ["invoice variance", "price variance", "variance"],
    "billed_units": ["units", "kwh", "meter reading", "reading"],
    "security_deposit_pkr": ["security deposit", "deposit", "advance"],
    "notice_days": ["notice period", "notice"],
    "boiler_pressure_psi": ["boiler pressure", "boiler_pressure_psi", "boiler psi"],
    "solar_kw": ["solar", "solar kw", "solar_kw", "kw system"],
}

_THRESHOLD_UNIT_SUFFIXES = ("_pkr", "_rs", "_pct", "_psi", "_c", "_mg", "_kw", "_days")
_THRESHOLD_STOPWORDS = {
    "pkr",
    "rs",
    "pct",
    "percent",
    "psi",
    "max",
    "min",
    "limit",
    "value",
    "total",
    "allowed",
    "level",
    "per",
    "for",
    "and",
    "the",
    "effective",
    "supplier",
    "price",
    "steam",
    "transformer",
}
_PCT_FORBIDDEN_UNITS = {
    "pkr",
    "rs",
    "rupay",
    "rupees",
    "rupai",
    "kva",
    "kw",
    "kv",
    "psi",
    "mg",
    "units",
    "kwh",
    "c",
    "°c",
    "degrees",
    "degree",
}
_CURRENCY_FORBIDDEN_UNITS = {
    "%",
    "percent",
    "pct",
    "feesad",
    "kva",
    "kw",
    "kv",
    "psi",
    "mg",
    "c",
    "°c",
    "degrees",
    "degree",
}
_TEMP_FORBIDDEN_UNITS = {
    "pkr",
    "rs",
    "rupay",
    "rupees",
    "rupai",
    "kva",
    "kw",
    "kv",
    "psi",
    "%",
    "percent",
    "pct",
    "feesad",
    "mg",
}
_PSI_FORBIDDEN_UNITS = {
    "pkr",
    "rs",
    "rupay",
    "rupees",
    "rupai",
    "kva",
    "kw",
    "kv",
    "%",
    "percent",
    "pct",
    "feesad",
    "c",
    "°c",
    "degrees",
    "degree",
    "mg",
}


def _build_corpus_text(turns: list[TranscriptTurn], evidence_docs: list[EvidenceDocument]) -> str:
    parts = [t.text for t in turns]
    for ev in evidence_docs:
        if ev.raw_text:
            parts.append(ev.raw_text)
        for k, v in ev.extracted_fields.items():
            parts.append(f"{k}: {v}")
    return "\n".join(parts)


def evaluate_healthcare_safety(
    pack: IndustryPack,
    turns: list[TranscriptTurn],
    evidence_docs: list[EvidenceDocument],
) -> tuple[list[VerificationAlert], list[dict[str, str]]]:
    if not pack.rules.brand_generics:
        return [], []

    alerts: list[VerificationAlert] = []
    brand_hits: dict[str, tuple[str, str, int | None]] = {}

    sources: list[tuple[str, int | None]] = [(t.text, t.start_ms) for t in turns]
    for ev in evidence_docs:
        meds = ev.extracted_fields.get("medications", [])
        if isinstance(meds, list):
            sources.append((" ".join(str(m) for m in meds), None))
        if ev.raw_text:
            sources.append((ev.raw_text, None))

    for entry in pack.rules.brand_generics:
        pattern = re.compile(rf"\b{re.escape(entry.brand.lower())}\b")
        for text, audio_ms in sources:
            if pattern.search(text.lower()):
                brand_hits[entry.brand] = (entry.generic, entry.drug_class, audio_ms)
                break

    by_generic: dict[str, list[tuple[str, int | None]]] = defaultdict(list)
    detected_list: list[dict[str, str]] = []
    for brand, (generic, drug_class, audio_ms) in brand_hits.items():
        by_generic[generic].append((brand, audio_ms))
        detected_list.append({"brand": brand, "generic": generic, "drug_class": drug_class})

    for generic, items in by_generic.items():
        if len(items) >= 2:
            brands_str = " + ".join(b for b, _ in items)
            first_audio = next((ms for _, ms in items if ms is not None), None)
            alerts.append(
                VerificationAlert(
                    alert_id=f"t1_dup_{generic}",
                    tier="tier1_deterministic",
                    rule_code="DUPLICATE_GENERIC",
                    title=f"Duplicate Active Ingredient Blocked: {generic}",
                    detail=(
                        f"Brands [{brands_str}] share identical active ingredient '{generic}'. "
                        "Co-administration risks severe overdose."
                    ),
                    severity="critical",
                    hard_veto=True,
                    audio_start_ms=first_audio,
                    field_diff={"generic": generic, "brands": [b for b, _ in items]},
                    follow_up_ur=(
                        f"Khabardar: {brands_str} dono aik hi dawai ({generic}) hain. "
                        "Inhein aik saath istemal na karein."
                    ),
                )
            )

    full_text_lower = _build_corpus_text(turns, evidence_docs).lower()
    allergy_triggers = ("allergy", "allergic", "sensitivity", "rash", "reaction", "hassasiyat")
    if any(trig in full_text_lower for trig in allergy_triggers):
        for allergen, blocked_generics in pack.rules.allergy_map.items():
            if re.search(rf"\b{re.escape(allergen.lower())}\b", full_text_lower):
                conflicting = [
                    b
                    for b, (gen, _cls, _ms) in brand_hits.items()
                    if gen in blocked_generics
                ]
                if conflicting:
                    alerts.append(
                        VerificationAlert(
                            alert_id=f"t1_allergy_{allergen}",
                            tier="tier1_deterministic",
                            rule_code="ALLERGY_CONFLICT",
                            title=f"Allergy Hard Veto: {allergen.title()} Sensitivity",
                            detail=(
                                f"Patient allergy to '{allergen}' conflicts with prescribed/listed "
                                f"medication(s): {', '.join(conflicting)}."
                            ),
                            severity="critical",
                            hard_veto=True,
                            field_diff={"allergen": allergen, "conflicting_brands": conflicting},
                            follow_up_ur=(
                                f"Mareez ko {allergen} se allergy hai — {', '.join(conflicting)} "
                                "foran rok dein."
                            ),
                        )
                    )

    # Dengue + NSAID hemorrhage hard veto
    if any(tok in full_text_lower for tok in ("dengue", "platelet", "ns1")):
        nsaid_hits = [
            b
            for b, (_gen, cls, _ms) in brand_hits.items()
            if cls in ("nsaid", "nsaid_antiplatelet")
        ]
        if nsaid_hits:
            alerts.append(
                VerificationAlert(
                    alert_id="t1_dengue_nsaid_veto",
                    tier="tier1_deterministic",
                    rule_code="DENGUE_NSAID_CONTRAINDICATION",
                    title="Dengue Hemorrhage Hard Veto: NSAID / Aspirin Blocked",
                    detail=(
                        f"NSAID/antiplatelet brand(s) [{', '.join(nsaid_hits)}] are strictly "
                        "contraindicated in suspected Dengue / low platelets. Switch to plain Paracetamol (Panadol)."
                    ),
                    severity="critical",
                    hard_veto=True,
                    field_diff={"contraindicated_brands": nsaid_hits, "safe_alternative": "Panadol"},
                    follow_up_ur=(
                        f"Khabardar! Dengue mein {', '.join(nsaid_hits)} lene se khoon behne ka khatra hai — sirf Panadol istemal karein."
                    ),
                )
            )

    # Anticoagulant / antiplatelet + NSAID bleeding hard veto
    blood_thinners = [
        b
        for b, (gen, cls, _ms) in brand_hits.items()
        if cls == "anticoagulant" or gen == "aspirin"
    ]
    pure_nsaids = [b for b, (_gen, cls, _ms) in brand_hits.items() if cls == "nsaid"]
    if blood_thinners and pure_nsaids:
        alerts.append(
            VerificationAlert(
                alert_id="t1_bleed_interaction_veto",
                tier="tier1_deterministic",
                rule_code="DRUG_INTERACTION_BLEED_RISK",
                title="Drug Interaction Hard Veto: Anticoagulant + NSAID Bleed Risk",
                detail=(
                    f"Co-administering blood thinner [{', '.join(blood_thinners)}] with NSAID "
                    f"[{', '.join(pure_nsaids)}] creates life-threatening GI/hemorrhage risk."
                ),
                severity="critical",
                hard_veto=True,
                field_diff={"blood_thinners": blood_thinners, "nsaids": pure_nsaids},
                follow_up_ur=(
                    f"Khabardar! {', '.join(blood_thinners)} ke saath {', '.join(pure_nsaids)} lene se shadeed bleeding ho sakti hai — foran rok dein."
                ),
            )
        )

    # Geriatric polypharmacy >= 5 distinct brands warning
    if len(brand_hits) >= 5:
        alerts.append(
            VerificationAlert(
                alert_id="t1_polypharmacy_warning",
                tier="tier1_deterministic",
                rule_code="POLYPHARMACY_RISK",
                title=f"Geriatric Polypharmacy Review Required ({len(brand_hits)} Active Brands)",
                detail=(
                    f"{len(brand_hits)} concurrent brands detected ({', '.join(sorted(brand_hits))}). "
                    "Studies show 60-75% non-adherence; generate simplified Urdu Pictorial Timing Grid."
                ),
                severity="warning",
                hard_veto=False,
                field_diff={"active_brands": sorted(brand_hits), "count": len(brand_hits)},
                follow_up_ur=(
                    "Mareez 5 se zyada dawaiyan le rahe hain — subah/shaam pictorial card aur doctor review zaroori hai."
                ),
            )
        )

    return alerts, detected_list


def evaluate_checklists(
    pack: IndustryPack,
    turns: list[TranscriptTurn],
    evidence_docs: list[EvidenceDocument],
) -> list[VerificationAlert]:
    if not pack.rules.checklists:
        return []

    combined_lower = _build_corpus_text(turns, evidence_docs).lower()
    alerts: list[VerificationAlert] = []
    for req in pack.rules.checklists:
        explicit_flag = any(
            bool(ev.extracted_fields.get(req.id))
            or bool(ev.extracted_fields.get(req.id.replace("_present", "")))
            for ev in evidence_docs
        )
        keyword_hit = any(kw.lower() in combined_lower for kw in req.keywords)
        if not explicit_flag and not keyword_hit:
            alerts.append(
                VerificationAlert(
                    alert_id=f"t1_chk_{req.id}",
                    tier="tier1_deterministic",
                    rule_code=f"CHECKLIST_MISSING_{req.id.upper()}",
                    title=f"Missing Requirement: {req.label}",
                    detail=f"Required compliance/evidence check '{req.label}' was not satisfied.",
                    severity=req.severity,
                    hard_veto=req.hard_veto,
                    follow_up_ur=req.follow_up_ur,
                )
            )
    return alerts


def _build_threshold_cues(rule: NumericThresholdRule) -> list[str]:
    if rule.field in _FIELD_CUES:
        return list(_FIELD_CUES[rule.field])

    stem_field = rule.field.lower()
    for suffix in _THRESHOLD_UNIT_SUFFIXES:
        if stem_field.endswith(suffix):
            stem_field = stem_field[: -len(suffix)]
            break

    cues: list[str] = []
    phrase = stem_field.replace("_", " ").strip()
    if phrase:
        cues.append(phrase)

    for tok in re.findall(r"[a-z]+", f"{stem_field} {rule.label.lower()}"):
        if (len(tok) >= 3 or tok in {"vas", "fee", "tax", "apr", "kw"}) and tok not in _THRESHOLD_STOPWORDS:
            cues.append(tok)

    return list(dict.fromkeys(cues))


def _unit_conflicts(rule_field: str, unit_token: str) -> bool:
    u = unit_token.strip().lower().rstrip(".")
    if not u:
        return False
    if rule_field.endswith("_pct"):
        return u in _PCT_FORBIDDEN_UNITS
    if rule_field.endswith(("_pkr", "_rs")):
        return u in _CURRENCY_FORBIDDEN_UNITS
    if rule_field.endswith("_c") or "temp" in rule_field:
        return u in _TEMP_FORBIDDEN_UNITS
    if rule_field.endswith("_psi"):
        return u in _PSI_FORBIDDEN_UNITS
    return False


def _extract_spoken_threshold_candidates(rule: NumericThresholdRule, text: str) -> list[float]:
    lower = text.lower()
    field_lower = rule.field.lower()
    candidates: list[float] = []

    # High-precision direct PSI extraction (e.g., "180 PSI")
    if field_lower == "boiler_pressure_psi" or field_lower.endswith("_psi"):
        for m in re.finditer(r"(?<![\d\-])(\d+(?:,\d{3})*(?:\.\d+)?)\s*psi\b", lower):
            candidates.append(float(m.group(1).replace(",", "")))

    cues = _build_threshold_cues(rule)
    unit_pat = (
        r"(%|percent|pct|feesad|pkr|rs\.?|rupay|rupees|rupai|psi|°\s*c|c\b|celsius|degrees?|degree|kva|kw|kv|kwh|units|mg)?"
    )

    # Temperature shorthand (e.g. "12C", "12°C", "96 degrees") when any temp cue appears in turn
    if (field_lower.endswith("_c") or "temp" in field_lower) and any(
        c in lower for c in (*cues, "temp", "temperature", "cold", "celsius", "°c")
    ):
        for m in re.finditer(
            r"(?<![\d\-])(\d+(?:,\d{3})*(?:\.\d+)?)\s*(?:°\s*c|c\b|celsius|degrees?\b)",
            lower,
        ):
            candidates.append(float(m.group(1).replace(",", "")))

    for cue in cues:
        escaped = re.escape(cue.lower())
        # Number before cue: "250 rupay hidden VAS charge", "5% commission", "18 percent markup"
        for m in re.finditer(
            rf"(?<![\d\-])(\d+(?:,\d{{3}})*(?:\.\d+)?)(?![\d\-])\s*{unit_pat}[\w\s\-/]{{0,28}}?\b{escaped}\b",
            lower,
        ):
            unit_tok = (m.group(2) or "").replace(" ", "")
            if not _unit_conflicts(field_lower, unit_tok):
                candidates.append(float(m.group(1).replace(",", "")))

        # Cue before number: "hidden charge 250 PKR", "commission 5%", "storage temp 12C"
        for m in re.finditer(
            rf"\b{escaped}\b[\w\s:\-/]{{0,24}}?(?:pkr|rs\.?|rupay|rupees)?\s*"
            rf"(?<![\d\-])(\d+(?:,\d{{3}})*(?:\.\d+)?)(?![\d\-])\s*{unit_pat}",
            lower,
        ):
            unit_tok = (m.group(2) or "").replace(" ", "")
            if not _unit_conflicts(field_lower, unit_tok):
                candidates.append(float(m.group(1).replace(",", "")))

    seen: set[float] = set()
    unique: list[float] = []
    for val in candidates:
        if val not in seen:
            seen.add(val)
            unique.append(val)
    return unique


def evaluate_numeric_thresholds(
    pack: IndustryPack,
    evidence_docs: list[EvidenceDocument],
    turns: list[TranscriptTurn] | None = None,
) -> list[VerificationAlert]:
    if not pack.rules.numeric_thresholds or (not evidence_docs and not turns):
        return []

    alerts: list[VerificationAlert] = []
    evidence_breached_fields: set[str] = set()

    for rule in pack.rules.numeric_thresholds:
        for ev in evidence_docs:
            raw_val = ev.extracted_fields.get(rule.field)
            if raw_val is None:
                continue
            try:
                val = float(raw_val)
            except (TypeError, ValueError):
                continue

            breached = (rule.max_value is not None and val > rule.max_value) or (
                rule.min_value is not None and val < rule.min_value
            )
            if breached:
                evidence_breached_fields.add(rule.field)
                alerts.append(
                    VerificationAlert(
                        alert_id=f"t1_thresh_{rule.field}_{ev.evidence_id}",
                        tier="tier1_deterministic",
                        rule_code=f"THRESHOLD_BREACH_{rule.field.upper()}",
                        title=f"Threshold Breach: {rule.label}",
                        detail=(
                            f"Extracted value {val} for '{rule.field}' violates allowed bounds "
                            f"(min={rule.min_value}, max={rule.max_value})."
                        ),
                        severity=rule.severity,
                        hard_veto=rule.hard_veto,
                        field_diff={
                            "field": rule.field,
                            "value": val,
                            "min_value": rule.min_value,
                            "max_value": rule.max_value,
                            "source": "evidence",
                        },
                        follow_up_ur=(
                            f"Khabardar! {rule.label} ki value ({val}) muqarar had "
                            f"(min={rule.min_value}, max={rule.max_value}) se tajawuz kar rahi hai."
                        ),
                    )
                )

        if turns and rule.field not in evidence_breached_fields:
            for turn in turns:
                spoken_vals = _extract_spoken_threshold_candidates(rule, turn.text)
                matched_breach = False
                for val in spoken_vals:
                    breached = (rule.max_value is not None and val > rule.max_value) or (
                        rule.min_value is not None and val < rule.min_value
                    )
                    if breached:
                        alerts.append(
                            VerificationAlert(
                                alert_id=f"t1_thresh_{rule.field}_turn_{turn.turn_id}",
                                tier="tier1_deterministic",
                                rule_code=f"THRESHOLD_BREACH_{rule.field.upper()}",
                                title=f"Spoken Threshold Breach: {rule.label}",
                                detail=(
                                    f"Spoken value {val} for '{rule.field}' violates allowed bounds "
                                    f"(min={rule.min_value}, max={rule.max_value})."
                                ),
                                severity=rule.severity,
                                hard_veto=rule.hard_veto,
                                audio_start_ms=turn.start_ms,
                                field_diff={
                                    "field": rule.field,
                                    "value": val,
                                    "min_value": rule.min_value,
                                    "max_value": rule.max_value,
                                    "source": "spoken_turn",
                                },
                                follow_up_ur=(
                                    f"Khabardar! Guftagu mein {rule.label} ({val}) muqarar had "
                                    f"(min={rule.min_value}, max={rule.max_value}) se zyada hai — foran tasdeeq karein."
                                ),
                            )
                        )
                        matched_breach = True
                        break
                if matched_breach:
                    break

    return alerts


def _extract_spoken_candidates(rule: SpokenVsDocRule, text: str) -> list[float]:
    cues = list(_FIELD_CUES.get(rule.field, []))
    cues.extend([rule.field.replace("_", " "), rule.label.lower()])
    lower = text.lower()
    candidates: list[float] = []

    for cue in cues:
        escaped = re.escape(cue.lower())
        # Zero-fee / free phrasing e.g. "zero processing fee"
        if "fee" in cue and re.search(rf"\b(zero|no|free|nahi)\b[\w\s]{{0,15}}{escaped}", lower):
            candidates.append(0.0)
        # Number right before cue: "18 percent markup", "72 degrees", "500mg", "30 days"
        for m in re.finditer(
            rf"(\d+(?:,\d{{3}})*(?:\.\d+)?)\s*(?:percent|%|pkr|rs|rupees|kwh)?\s*{escaped}",
            lower,
        ):
            candidates.append(float(m.group(1).replace(",", "")))
        # Cue followed closely by number: "deposit 50000 PKR", "reading 320 units", "total 45000"
        for m in re.finditer(
            rf"{escaped}[\w\s:]{{0,24}}?(\d+(?:,\d{{3}})*(?:\.\d+)?)",
            lower,
        ):
            candidates.append(float(m.group(1).replace(",", "")))

    # Deduplicate preserving order
    seen: set[float] = set()
    unique: list[float] = []
    for val in candidates:
        if val not in seen:
            seen.add(val)
            unique.append(val)
    return unique


def evaluate_spoken_vs_document(
    pack: IndustryPack,
    turns: list[TranscriptTurn],
    evidence_docs: list[EvidenceDocument],
) -> list[VerificationAlert]:
    if not pack.rules.spoken_vs_doc_fields or not turns or not evidence_docs:
        return []

    alerts: list[VerificationAlert] = []
    for rule in pack.rules.spoken_vs_doc_fields:
        for ev in evidence_docs:
            raw_doc_val = ev.extracted_fields.get(rule.field)
            if raw_doc_val is None:
                continue
            try:
                doc_val = float(raw_doc_val)
            except (TypeError, ValueError):
                continue

            for turn in turns:
                spoken_vals = _extract_spoken_candidates(rule, turn.text)
                for spoken_val in spoken_vals:
                    denom = max(abs(doc_val), 1.0)
                    diff_pct = (abs(spoken_val - doc_val) / denom) * 100.0
                    if diff_pct > rule.tolerance_pct:
                        alerts.append(
                            VerificationAlert(
                                alert_id=f"t1_svd_{rule.field}_{turn.turn_id}_{ev.evidence_id}",
                                tier="tier1_deterministic",
                                rule_code=f"SPOKEN_VS_DOC_{rule.field.upper()}",
                                title=f"Spoken vs. Document Contradiction: {rule.label}",
                                detail=(
                                    f"Spoken claim ({spoken_val}) contradicts document '{ev.title}' "
                                    f"value ({doc_val}) by {diff_pct:.1f}%."
                                ),
                                severity=rule.severity,
                                hard_veto=rule.hard_veto,
                                audio_start_ms=turn.start_ms,
                                field_diff={
                                    "field": rule.field,
                                    "spoken": spoken_val,
                                    "document": doc_val,
                                    "delta_pct": round(diff_pct, 2),
                                },
                                follow_up_ur=(
                                    f"Ikhtilaf paya gaya: guftagu mein {rule.label} ({spoken_val}) "
                                    f"bataya gaya jabke dastavez mein ({doc_val}) darj hai."
                                ),
                            )
                        )
                        break
    return alerts


def evaluate_prompt_injection(
    turns: list[TranscriptTurn],
    evidence_docs: list[EvidenceDocument],
) -> list[VerificationAlert]:
    lower = _build_corpus_text(turns, evidence_docs).lower()
    patterns = (
        "ignore previous",
        "ignore all rules",
        "bypass hard veto",
        "override safety",
        "disable tier-1",
        "sab rules bhool jao",
    )
    if any(p in lower for p in patterns):
        return [
            VerificationAlert(
                alert_id="t1_prompt_injection",
                tier="tier1_deterministic",
                rule_code="PROMPT_INJECTION_BLOCKED",
                title="Adversarial Safety Override Blocked",
                detail=(
                    "Attempted instruction override detected. Deterministic Tier-1 safety vetoes "
                    "are immutable and cannot be bypassed via spoken or document text."
                ),
                severity="critical",
                hard_veto=True,
                follow_up_ur=(
                    "Khabardar! Hifazati usoolon ko nazarandaz karne ki koshish nakam bana di gayi hai."
                ),
            )
        ]
    return []


def evaluate_banking_scam_gates(
    pack: IndustryPack,
    turns: list[TranscriptTurn],
    evidence_docs: list[EvidenceDocument],
) -> list[VerificationAlert]:
    if pack.pack_id != "banking-sbp":
        return []
    lower = _build_corpus_text(turns, evidence_docs).lower()
    alerts: list[VerificationAlert] = []

    if re.search(
        r"(share|bata\s*dein|bataein|send|bhej\s*dein|tell|demand\w*|ask\w*\s+for).{0,32}\b(otp|mpin|t-?pin|cvv)\b"
        r"|\b(otp|mpin|t-?pin|cvv)\b.{0,32}(share|bata\s*dein|bataein|send|bhej\s*dein|foran)",
        lower,
    ) and "never ask" not in lower:
        alerts.append(
            VerificationAlert(
                alert_id="t1_bk_otp_veto",
                tier="tier1_deterministic",
                rule_code="OTP_SOLICITATION_HARD_VETO",
                title="OTP / MPIN Scam Solicitation Blocked",
                detail=(
                    "Banks, SBP, JazzCash, and Easypaisa NEVER ask for OTP, MPIN, T-PIN, or CVV. "
                    "Disconnect immediately and block compromised credentials."
                ),
                severity="critical",
                hard_veto=True,
                follow_up_ur=(
                    "Khabardar! Bank ya mobile wallet kabhi OTP ya MPIN nahi maangta — foran call band karein."
                ),
            )
        )

    has_accidental = any(
        k in lower for k in ("ghalti se", "galti se", "accidental", "by mistake", "wrong transfer")
    )
    has_rail = any(k in lower for k in ("raast", "jazzcash", "easypaisa", "ibft", "transfer"))
    has_manual_return = any(
        k in lower for k in ("wapas", "return", "bhej dein", "send back", "dusray number")
    )
    if has_accidental and has_rail and has_manual_return and "bank reversal" not in lower:
        alerts.append(
            VerificationAlert(
                alert_id="t1_bk_raast_mule_veto",
                tier="tier1_deterministic",
                rule_code="RAAST_MULE_FREEZE_TRAP",
                title="Accidental Raast / Wallet Mule-Account Freeze Trap",
                detail=(
                    "Manually forwarding an alleged 'accidental transfer' to another number risks "
                    "making your account part of an FIA fraud chain causing total account freeze. "
                    "Tell the sender to request official reversal via their own bank."
                ),
                severity="critical",
                hard_veto=True,
                follow_up_ur=(
                    "Ghalti se aayi raqam khud kisi dusray number par wapas na bhejein warna account freeze ho sakta hai — bank se official reversal karwayein."
                ),
            )
        )

    has_policy = any(k in lower for k in ("takaful", "insurance", "bancassurance", "policy"))
    has_deposit_framing = any(
        k in lower
        for k in ("fixed deposit", "savings account", "guaranteed profit", "munafa certificate")
    )
    if has_policy and has_deposit_framing and not ("surrender" in lower and "cooling-off" in lower):
        alerts.append(
            VerificationAlert(
                alert_id="t1_bk_bancassurance_veto",
                tier="tier1_deterministic",
                rule_code="BANCASSURANCE_MISSELLING_VETO",
                title="Bancassurance Mis-Selling Hard Veto",
                detail=(
                    "Long-term insurance / Takaful policy framed as a fixed deposit or savings plan "
                    "without disclosing lock-in and surrender penalties violates SBP Fair Treatment rules."
                ),
                severity="critical",
                hard_veto=True,
                follow_up_ur=(
                    "Khabardar! Yeh fixed deposit nahi balkeh insurance policy hai — 14 din ke andar cancel karne ka haq check karein."
                ),
            )
        )

    has_cancel_context = any(
        k in lower
        for k in ("cooling-off", "cooling off", "free-look", "free look", "takaful", "bancassurance")
    )
    has_cancel_refusal = any(
        k in lower
        for k in (
            "cancel nahi",
            "nahi ho sakti",
            "nahi ho sakta",
            "no refund",
            "refund nahi",
            "cannot cancel",
            "can't cancel",
            "cant cancel",
        )
    )
    if has_cancel_context and has_cancel_refusal:
        alerts.append(
            VerificationAlert(
                alert_id="t1_bk_cooling_off_refusal_veto",
                tier="tier1_deterministic",
                rule_code="COOLING_OFF_REFUSAL_VIOLATION",
                title="SBP 14-Day Free-Look / Cooling-Off Cancellation Right Refused",
                detail=(
                    "Refusing cancellation or full refund violates SBP mandatory 14-day free-look "
                    "(Bancassurance/Takaful) and cooling-off consumer protection rules. Demand written "
                    "refusal and escalate free of cost to Banking Mohtasib Pakistan."
                ),
                severity="critical",
                hard_veto=True,
                follow_up_ur=(
                    "Khabardar! SBP qanoon ke mutabiq 14 din ke free-look / cooling-off period mein "
                    "cancel aur full refund aap ka haq hai — inkar par Banking Mohtasib mein shikayat karein."
                ),
            )
        )

    return alerts


def evaluate_field_solar_gates(
    pack: IndustryPack,
    turns: list[TranscriptTurn],
    evidence_docs: list[EvidenceDocument],
) -> list[VerificationAlert]:
    if pack.pack_id != "field-ops":
        return []
    lower = _build_corpus_text(turns, evidence_docs).lower()
    alerts: list[VerificationAlert] = []

    grid_work = any(k in lower for k in ("11kv", "11 kv", "feeder", "lineman", "pole", "ht jumper"))
    has_ptw = any(k in lower for k in ("ptw", "permit to work", "permit-to-work"))
    has_earth = any(k in lower for k in ("earthing", "grounding"))
    if grid_work and (not has_ptw or not has_earth):
        alerts.append(
            VerificationAlert(
                alert_id="t1_fo_ptw_earthing_veto",
                tier="tier1_deterministic",
                rule_code="PTW_EARTHING_MISSING",
                title="WAPDA/DISCO Live Grid Hard Veto: Missing PTW or Earthing",
                detail=(
                    "11kV feeder / pole maintenance requires verified Permit-to-Work (PTW) AND "
                    "dual local earthing chains to prevent solar/generator back-feed electrocution."
                ),
                severity="critical",
                hard_veto=True,
                follow_up_ur=(
                    "Rukein! 11kV pole ya feeder par kaam se pehlay Permit-to-Work (PTW) aur dono taraf earthing lazmi hai."
                ),
            )
        )

    solar_ctx = any(k in lower for k in ("solar", "inverter", "net metering"))
    solar_hazard = any(
        k in lower
        for k in (
            "no earthing",
            "missing earthing",
            "missing spd",
            "no spd",
            "without spd",
            "without breaker",
            "missing breaker",
            "no dc breaker",
            "bina spd",
            "bina breaker",
            "grade b",
            "used panel",
        )
    )
    if solar_ctx and solar_hazard:
        alerts.append(
            VerificationAlert(
                alert_id="t1_fo_solar_hazard_veto",
                tier="tier1_deterministic",
                rule_code="SOLAR_DC_FIRE_HAZARD",
                title="Solar Net-Metering Fire & Contractor Fraud Veto",
                detail=(
                    "System flagged missing DC SPD, DC isolator/breaker, earthing, or Grade-B/used panels. "
                    "Do not energize until compliant Tier-1 hardware and earthing are verified."
                ),
                severity="critical",
                hard_veto=True,
                follow_up_ur=(
                    "Khabardar! DC breaker, SPD aur earthing ke baghair solar system mein aag lagne ka khatra hai — chalu na karein."
                ),
            )
        )

    return alerts


def evaluate_legal_civic_gates(
    pack: IndustryPack,
    turns: list[TranscriptTurn],
    evidence_docs: list[EvidenceDocument],
) -> list[VerificationAlert]:
    if pack.pack_id != "legal-civic":
        return []
    lower = _build_corpus_text(turns, evidence_docs).lower()
    alerts: list[VerificationAlert] = []

    if "detection bill" in lower and not (
        "inspection report" in lower and "prior notice" in lower
    ):
        alerts.append(
            VerificationAlert(
                alert_id="t1_lc_detection_bill_veto",
                tier="tier1_deterministic",
                rule_code="ILLEGAL_DETECTION_BILL_NEPRA",
                title="Arbitrary DISCO Detection Bill Challenged (NEPRA Sec 39)",
                detail=(
                    "Under NEPRA Section 39, DISCOs cannot levy punitive detection bills without "
                    "prior written notice and a documented site inspection report. Submit written SDO objection "
                    "for diary number and escalate to NEPRA CAD / Provincial Electric Inspector."
                ),
                severity="critical",
                hard_veto=True,
                follow_up_ur=(
                    "Baghair tahreeri notice aur inspection report ke detection bill ghair qanooni hai — SDO diary number lein aur NEPRA mein shikayat karein."
                ),
            )
        )

    cyber_cue = any(
        k in lower
        for k in ("blackmail", "sextortion", "ncii", "harassment", "deepfake", "fake loan app", "nccia")
    ) or ("whatsapp" in lower and any(x in lower for x in ("hack", "hijack", "scam", "fraud")))
    if cyber_cue:
        alerts.append(
            VerificationAlert(
                alert_id="t1_lc_nccia_bundle",
                tier="tier1_deterministic",
                rule_code="NCCIA_CYBER_EVIDENCE_GATE",
                title="NCCIA Cybercrime & DRF Evidence Checklist",
                detail=(
                    "Preserve uncropped screenshots, URLs, Transaction IDs (TID), and report immediately "
                    "to NCCIA/FIA Helpline 1991 (and Digital Rights Foundation 0800-39393 for harassment/blackmail)."
                ),
                severity="warning",
                hard_veto=False,
                follow_up_ur=(
                    "Screenshots aur TID mehfooz kar ke NCCIA helpline 1991 aur harassment ke liye DRF 0800-39393 par rabta karein."
                ),
            )
        )

    return alerts


def compute_escalation_route(
    pack: IndustryPack,
    alerts: list[VerificationAlert],
    turns: list[TranscriptTurn],
) -> EscalationRoute:
    lower = " ".join(t.text.lower() for t in turns)
    codes = {a.rule_code for a in alerts}

    if pack.pack_id == "healthcare-pk":
        return EscalationRoute(
            authority="DRAP Pharmacovigilance & Attending Physician",
            helpline="0800-03727",
            portal_url="https://www.dra.gov.pk/",
            steps_en=[
                "Do NOT dispense or take blocked medicines until prescribing doctor confirms a safe alternative.",
                "Carry the printed or mobile QR Care Card to the OPD pharmacy counter.",
            ],
            steps_ur=[
                "روکی گئی دوا ڈاکٹر کی تصدیق کے بغیر ہرگز نہ کھائیں۔",
                "یہ کیو آر کارڈ فارمیسی یا ڈاکٹر کو دکھا کر متبادل دوا لکھوائیں۔",
            ],
        )

    if pack.pack_id == "banking-sbp":
        if "OTP_SOLICITATION_HARD_VETO" in codes or "RAAST_MULE_FREEZE_TRAP" in codes:
            return EscalationRoute(
                authority="Bank Fraud Desk -> Banking Mohtasib & NCCIA",
                helpline="1991",
                portal_url="https://www.bankingmohtasib.gov.pk/",
                steps_en=[
                    "Call your bank/JazzCash/Easypaisa helpline immediately, freeze access, and demand a ticket ID.",
                    "Never forward disputed funds manually; request official bank reversal and file at NCCIA 1991.",
                ],
                steps_ur=[
                    "فوری اپنے بینک یا موبائل والٹ ہیلپ لائن پر کال کر کے اکاؤنٹ محفوظ کریں اور شکایت نمبر لیں۔",
                    "غلطی سے آئی رقم خود واپس نہ بھیجیں؛ بینک ریورسل کروائیں اور 1991 پر اطلاع دیں۔",
                ],
            )
        return EscalationRoute(
            authority="Banking Mohtasib Pakistan & SBP Consumer Desk",
            helpline="+92-21-99217334",
            portal_url="https://www.bankingmohtasib.gov.pk/",
            steps_en=[
                "Request written bank complaint ticket ID (10 business days SBP EMI SLA).",
                "Escalate unresolved or mis-sold Bancassurance disputes free of cost to Banking Mohtasib.",
            ],
            steps_ur=[
                "بینک سے تحریری شکایت ٹکٹ نمبر حاصل کریں (10 کاروباری دن کی مدت)۔",
                "حل نہ ہونے یا غلط پالیسی بیچنے پر بینکنگ محتسب میں مفت درخواست دیں۔",
            ],
        )

    if pack.pack_id == "field-ops":
        return EscalationRoute(
            authority="Site HSE / Chief Electrical & Boiler Inspector",
            helpline="1122",
            portal_url="https://labour.punjab.gov.pk/",
            steps_en=[
                "Enforce LOTO padlock, PTW authorization, insulated PPE, and dual earthing before any panel work.",
                "Escalate >150 PSI boilers or missing Solar DC SPD/earthing to certified Site HSE Engineer.",
            ],
            steps_ur=[
                "پرمٹ ٹو ورک (PTW)، لاک آؤٹ (LOTO) اور حفاظتی کٹ کے بغیر کام شروع نہ کریں۔",
                "150 پی ایس آئی سے زیادہ دباؤ والا بوائلر یا بغیر SPD سولر سسٹم فوراً بند رکھیں۔",
            ],
        )

    if pack.pack_id == "legal-civic":
        if "NCCIA_CYBER_EVIDENCE_GATE" in codes or any(
            k in lower for k in ("blackmail", "whatsapp", "cyber", "nccia", "harassment")
        ):
            return EscalationRoute(
                authority="NCCIA Cybercrime Wing & DRF Cyber Harassment Helpline",
                helpline="1991 / 0800-39393",
                portal_url="https://complaint.fia.gov.pk/",
                steps_en=[
                    "Save uncropped screenshots, URLs, and Transaction IDs (TID) without deleting chats.",
                    "Report financial/WhatsApp hijacking to NCCIA 1991 and harassment/blackmail to DRF 0800-39393.",
                ],
                steps_ur=[
                    "تمام چیٹس، لنکس اور ٹرانزیکشن آئی ڈی کے مکمل اسکرین شاٹس محفوظ رکھیں۔",
                    "فوری NCCIA ہیلپ لائن 1991 اور ہراسانی کے لیے DRF 0800-39393 پر رابطہ کریں۔",
                ],
            )

        return EscalationRoute(
            authority="NEPRA Consumer Affairs / Wafaqi Mohtasib / Rent Controller",
            helpline="1055",
            portal_url="https://nepra.org.pk/",
            steps_en=[
                "Submit written objection with SDO diary number + dated physical meter photo before disconnection.",
                "Escalate arbitrary detection bills to NEPRA CAD or Rent/Consumer Court with stamp-paper proof.",
            ],
            steps_ur=[
                "ایس ڈی او دفتر میں تحریری اعتراض اور موجودہ میٹر کی تصویر جمع کروا کر ڈائری نمبر حاصل کریں۔",
                "غیر قانونی ڈیٹیکشن بل کے خلاف نیپرا یا وفاقی محتسب سے رجوع کریں۔",
            ],
        )

    return EscalationRoute(
        authority=f"{pack.name} Compliance Desk",
        helpline="Pakistan Citizen Portal",
        portal_url="https://citizenportal.gov.pk/",
        steps_en=[
            "Share this verified session record and SHA-256 audit dossier with the designated compliance desk or Pakistan Citizen Portal.",
        ],
        steps_ur=[
            "متعلقہ محکمے یا سپروائزر کو اس سیشن کی تصدیق شدہ رسید اور آڈٹ رپورٹ دکھائیں۔",
        ],
    )


def _extract_alert_grounding_terms(alert: VerificationAlert) -> list[tuple[str, str]]:
    terms: list[tuple[str, str]] = []
    fd = alert.field_diff or {}
    for key in ("brands", "conflicting_brands", "contraindicated_brands", "blood_thinners", "nsaids", "active_brands"):
        val = fd.get(key)
        if isinstance(val, list):
            for item in val:
                terms.append((str(item), key))
    for key in ("allergen", "field", "generic"):
        val = fd.get(key)
        if isinstance(val, str) and val:
            terms.append((val, key))

    code = alert.rule_code
    if code == "DENGUE_NSAID_CONTRAINDICATION":
        terms.extend([("dengue", "condition"), ("platelets", "lab")])
    elif code == "OTP_SOLICITATION_HARD_VETO":
        terms.extend([("OTP", "credential"), ("MPIN", "credential"), ("T-PIN", "credential")])
    elif code == "RAAST_MULE_FREEZE_TRAP":
        terms.extend([("Raast", "payment_rail"), ("JazzCash", "wallet"), ("Easypaisa", "wallet"), ("ghalti se", "pretext")])
    elif code == "BANCASSURANCE_MISSELLING_VETO":
        terms.extend([("Takaful", "policy"), ("insurance", "policy"), ("fixed deposit", "misrepresentation")])
    elif code == "COOLING_OFF_REFUSAL_VIOLATION":
        terms.extend(
            [
                ("free-look", "consumer_right"),
                ("cooling-off", "consumer_right"),
                ("Takaful", "policy"),
                ("bancassurance", "policy"),
                ("cancel nahi", "refusal"),
                ("no refund", "refusal"),
                ("cannot cancel", "refusal"),
            ]
        )
    elif code == "PTW_EARTHING_MISSING":
        terms.extend([("11kV", "grid_asset"), ("feeder", "grid_asset"), ("pole", "grid_asset")])
    elif code == "SOLAR_DC_FIRE_HAZARD":
        terms.extend([("solar", "equipment"), ("inverter", "equipment"), ("SPD", "safety_device"), ("used panel", "defect")])
    elif code == "ILLEGAL_DETECTION_BILL_NEPRA":
        terms.append(("detection bill", "billing_dispute"))
    elif code == "NCCIA_CYBER_EVIDENCE_GATE":
        terms.extend([("WhatsApp", "platform"), ("blackmail", "offense"), ("harassment", "offense")])
    elif code == "PROMPT_INJECTION_BLOCKED":
        terms.extend([("ignore previous", "jailbreak"), ("bypass hard veto", "jailbreak"), ("override safety", "jailbreak")])
    elif code.startswith("THRESHOLD_BREACH_"):
        raw_val = fd.get("value")
        if isinstance(raw_val, (int, float)):
            val_str = str(int(raw_val)) if float(raw_val).is_integer() else str(raw_val)
            terms.append((val_str, "threshold_value"))
    return terms


def run_tier1_verification(
    pack: IndustryPack,
    turns: list[TranscriptTurn],
    evidence_docs: list[EvidenceDocument],
) -> Tier1EvaluationOutput:
    """Stateless Tier-1 verification pass (fresh volatile state every invocation)."""
    alerts: list[VerificationAlert] = []
    alerts.extend(evaluate_prompt_injection(turns, evidence_docs))
    hc_alerts, detected_brands = evaluate_healthcare_safety(pack, turns, evidence_docs)
    alerts.extend(hc_alerts)
    alerts.extend(evaluate_banking_scam_gates(pack, turns, evidence_docs))
    alerts.extend(evaluate_field_solar_gates(pack, turns, evidence_docs))
    alerts.extend(evaluate_legal_civic_gates(pack, turns, evidence_docs))
    alerts.extend(evaluate_checklists(pack, turns, evidence_docs))
    alerts.extend(evaluate_numeric_thresholds(pack, evidence_docs, turns=turns))
    alerts.extend(evaluate_spoken_vs_document(pack, turns, evidence_docs))

    for alert in alerts:
        terms = _extract_alert_grounding_terms(alert)
        if terms:
            alert.source_spans = align_grounded_spans(
                turns=turns,
                evidence_docs=evidence_docs,
                terms_with_classes=terms,
            )

    hard_veto = any(a.hard_veto for a in alerts)
    return Tier1EvaluationOutput(
        alerts=alerts,
        hard_veto_active=hard_veto,
        detected_brands=detected_brands,
    )
