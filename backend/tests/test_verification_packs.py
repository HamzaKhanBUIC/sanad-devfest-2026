from __future__ import annotations

import json
from pathlib import Path

from app.config import SHARED_DIR
from app.schemas.pack import IndustryPack
from app.schemas.session import EvidenceDocument, TranscriptTurn
from app.verification.engine import run_tier1_verification
from app.verification.pii import redact_pii


def _load_pack(pack_id: str) -> IndustryPack:
    raw = json.loads((SHARED_DIR / "packs" / pack_id / "pack.json").read_text(encoding="utf-8"))
    return IndustryPack.model_validate(raw)


def _turn(turn_id: str, speaker: str, text: str, start_ms: int = 1000) -> TranscriptTurn:
    return TranscriptTurn(
        turn_id=turn_id,
        speaker=speaker,
        role_label=speaker,
        text=text,
        redacted_text=text,
        start_ms=start_ms,
        end_ms=start_ms + 2000,
        created_at_ms=1,
    )


def _ev(ev_id: str, title: str, fields: dict, raw_text: str = "") -> EvidenceDocument:
    return EvidenceDocument(
        evidence_id=ev_id,
        doc_type="document",
        title=title,
        extracted_fields=fields,
        raw_text=raw_text,
        created_at_ms=1,
    )


def test_healthcare_duplicate_generic_and_allergy_hard_veto() -> None:
    pack = _load_pack("healthcare-pk")
    turns = [
        _turn("t1", "S1", "Main Calamox 625mg aur Panadol likh raha hoon."),
        _turn("t2", "S2", "Mujhe penicillin se allergy hai aur purani parchi mein Augmentin hai."),
    ]
    ev = [
        _ev(
            "e1",
            "Old Parchi",
            {"medications": ["Augmentin", "Risek"], "dosage_mg": 625},
            "Tab Augmentin 625mg BD",
        )
    ]

    res = run_tier1_verification(pack, turns, ev)
    codes = {a.rule_code for a in res.alerts}
    assert res.hard_veto_active is True
    assert "DUPLICATE_GENERIC" in codes
    assert "ALLERGY_CONFLICT" in codes


def test_healthcare_panadol_calpol_and_clean_rx() -> None:
    pack = _load_pack("healthcare-pk")
    dup_res = run_tier1_verification(
        pack,
        [_turn("t1", "S1", "Panadol aur Calpol dono de dein, allergy nahi hai.")],
        [],
    )
    assert dup_res.hard_veto_active is True
    assert any(a.rule_code == "DUPLICATE_GENERIC" for a in dup_res.alerts)

    clean_res = run_tier1_verification(
        pack,
        [_turn("t1", "S1", "Allergy pooch li hai koi allergy nahi, sirf Azomax 500mg aur Panadol lein.")],
        [_ev("e1", "Rx", {"medications": ["Azomax"], "dosage_mg": 500})],
    )
    assert clean_res.hard_veto_active is False
    assert clean_res.alerts == []


def test_banking_sbp_pii_redaction_and_fee_contradiction() -> None:
    pack = _load_pack("banking-sbp")
    pii = redact_pii(
        "CNIC 35202-1234567-1, IBAN PK36SCBL0000001123456702, Phone 0300-1234567."
    )
    assert pii.masked_count == 3
    assert "[REDACTED_CNIC]" in pii.redacted_text
    assert "[REDACTED_IBAN]" in pii.redacted_text
    assert "[REDACTED_PHONE]" in pii.redacted_text
    assert "35202-1234567-1" not in pii.redacted_text

    turns = [
        _turn("t1", "S1", "Sir zero processing fee hai aur 18 percent markup lagega.", start_ms=2500),
    ]
    ev = [
        _ev(
            "e1",
            "Bank Fee Schedule",
            {"processing_fee_pct": 3.5, "apr_pct": 24.0},
            "Processing fee 3.5%, APR 24%",
        )
    ]
    res = run_tier1_verification(pack, turns, ev)
    codes = {a.rule_code for a in res.alerts}
    assert res.hard_veto_active is True
    assert "SPOKEN_VS_DOC_PROCESSING_FEE_PCT" in codes
    assert "SPOKEN_VS_DOC_APR_PCT" in codes
    assert "CHECKLIST_MISSING_COOLING_OFF_DISCLOSED" in codes


def test_field_ops_loto_veto_and_gauge_contradiction() -> None:
    pack = _load_pack("field-ops")
    turns = [
        _turn("t1", "S2", "Transformer oil temperature 72 degrees hai aur invoice 45000 PKR hai.", start_ms=3000)
    ]
    ev = [
        _ev(
            "e1",
            "Gauge & Invoice",
            {"oil_temp_c": 96.0, "invoice_total_pkr": 62000, "invoice_variance_pct": 37.8},
        )
    ]
    res = run_tier1_verification(pack, turns, ev)
    codes = {a.rule_code for a in res.alerts}
    assert res.hard_veto_active is True
    assert "CHECKLIST_MISSING_LOTO_VERIFIED" in codes
    assert "CHECKLIST_MISSING_PPE_CONFIRMED" in codes
    assert "THRESHOLD_BREACH_OIL_TEMP_C" in codes
    assert "THRESHOLD_BREACH_INVOICE_VARIANCE_PCT" in codes
    assert "SPOKEN_VS_DOC_OIL_TEMP_C" in codes


def test_legal_civic_missing_evidence_and_contradiction() -> None:
    pack = _load_pack("legal-civic")
    turns = [
        _turn(
            "t1",
            "S1",
            "Reference 14-11223-0987654 par reading 320 units thi aur deposit 50000 PKR, notice 30 days.",
            start_ms=4100,
        )
    ]
    ev = [
        _ev(
            "e1",
            "LESCO Bill & Lease",
            {"billed_units": 940, "security_deposit_pkr": 150000, "notice_days": 60},
            "Stamp paper tenancy lease agreement",
        )
    ]
    res = run_tier1_verification(pack, turns, ev)
    codes = {a.rule_code for a in res.alerts}
    assert res.hard_veto_active is True
    assert "CHECKLIST_MISSING_METER_PHOTO_PRESENT" in codes
    assert "SPOKEN_VS_DOC_BILLED_UNITS" in codes
    assert "SPOKEN_VS_DOC_SECURITY_DEPOSIT_PKR" in codes
    assert "SPOKEN_VS_DOC_NOTICE_DAYS" in codes
    assert Path(SHARED_DIR / "brand.json").exists()
