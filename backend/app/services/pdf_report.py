from __future__ import annotations

import io
import json
import re
from datetime import UTC, datetime
from xml.sax.saxutils import escape as xml_escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.config import BrandConfig
from app.schemas.pack import IndustryPack
from app.schemas.session import AuditEvent, AuditVerifyResult, SessionRecord
from app.verification.engine import compute_escalation_route

_ARABIC_SCRIPT_RE = re.compile(r"[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]+")


def _pdf_safe_text(text: str, *, fallback_en: str = "") -> str:
    """Escape XML entities and replace Arabic-script runs unsupported by PDF Helvetica."""
    raw = text or ""
    if _ARABIC_SCRIPT_RE.search(raw):
        cleaned = _ARABIC_SCRIPT_RE.sub("", raw)
        cleaned = re.sub(r"\s{2,}", " ", cleaned).strip(" —-:|,")
        if fallback_en.strip():
            raw = f"{fallback_en.strip()} [Urdu script preserved in Web/Citizen Portal]"
        elif cleaned:
            raw = f"{cleaned} [Urdu script preserved in Web/Citizen Portal]"
        else:
            raw = "[Urdu script preserved in Web/Citizen Portal]"
    return xml_escape(raw)


def generate_audit_dossier_pdf(
    brand: BrandConfig,
    session: SessionRecord,
    pack: IndustryPack,
    audit_verify: AuditVerifyResult,
    events: list[AuditEvent],
) -> bytes:
    """Render a tamper-evident SHA-256 Verification Certificate PDF (run in threadpool)."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        rightMargin=36,
        leftMargin=36,
        topMargin=36,
        bottomMargin=36,
        title=f"{brand.name} Verification Dossier - {session.session_id}",
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "SanadTitle",
        parent=styles["Heading1"],
        fontSize=17,
        textColor=colors.HexColor("#0F172A"),
        spaceAfter=6,
    )
    h2_style = ParagraphStyle(
        "SanadH2",
        parent=styles["Heading2"],
        fontSize=12,
        textColor=colors.HexColor("#1E293B"),
        spaceBefore=12,
        spaceAfter=4,
    )
    body_style = ParagraphStyle(
        "SanadBody",
        parent=styles["Normal"],
        fontSize=9.5,
        leading=13,
        textColor=colors.HexColor("#1E293B"),
    )
    mono_style = ParagraphStyle(
        "SanadMono",
        parent=styles["Code"],
        fontSize=8,
        leading=10,
        textColor=colors.HexColor("#334155"),
    )

    story: list = []
    story.append(
        Paragraph(
            f"{brand.name} — Tamper-Evident Verification Dossier",
            title_style,
        )
    )
    generated_at = datetime.now(UTC).strftime("%Y-%m-%d %H:%M:%S UTC")
    story.append(
        Paragraph(
            f"<b>Industry Pack:</b> {pack.name} ({pack.pack_id}) | "
            f"<b>Session ID:</b> {session.session_id} | "
            f"<b>Status:</b> {session.status.upper()}<br/>"
            f"<b>Operator:</b> {session.operator_name} | "
            f"<b>Language:</b> {session.language} | "
            f"<b>Generated:</b> {generated_at}",
            body_style,
        )
    )
    story.append(Spacer(1, 10))

    seal_color = "#10B981" if audit_verify.valid else "#EF4444"
    seal_text = "CHAIN VERIFIED (INTACT)" if audit_verify.valid else "CHAIN TAMPERED"
    seal_table = Table(
        [
            [
                Paragraph(
                    f"<b>SHA-256 Audit Seal:</b> <font color='{seal_color}'>{seal_text}</font> "
                    f"({audit_verify.event_count} events)<br/>"
                    f"<b>Head Hash:</b> <font face='Courier'>{audit_verify.head_hash}</font>",
                    body_style,
                )
            ]
        ],
        colWidths=[520],
    )
    seal_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#F8FAFC")),
                ("BOX", (0, 0), (-1, -1), 1, colors.HexColor("#CBD5E1")),
                ("PADDING", (0, 0), (-1, -1), 8),
            ]
        )
    )
    story.append(seal_table)

    story.append(Paragraph("1. Diarized & PII-Redacted Transcript", h2_style))
    if not session.turns:
        story.append(Paragraph("No transcript turns recorded.", body_style))
    else:
        for t in session.turns:
            safe_turn = _pdf_safe_text(t.redacted_text, fallback_en=t.translated_en or "")
            story.append(
                Paragraph(
                    f"<b>[{xml_escape(t.speaker)} · {xml_escape(t.role_label)}] ({t.start_ms}ms–{t.end_ms}ms):</b> "
                    f"{safe_turn}",
                    body_style,
                )
            )
            story.append(Spacer(1, 3))

    story.append(Paragraph("2. Multimodal Evidence Documents", h2_style))
    if not session.evidence:
        story.append(Paragraph("No evidence documents uploaded.", body_style))
    else:
        for ev in session.evidence:
            fields_json = _pdf_safe_text(json.dumps(ev.extracted_fields, ensure_ascii=False))
            story.append(
                Paragraph(
                    f"<b>{_pdf_safe_text(ev.title)}</b> ({xml_escape(ev.doc_type)}): {fields_json}",
                    body_style,
                )
            )
            story.append(Spacer(1, 3))

    story.append(Paragraph("3. 3-Tier Verification Alerts & Contradictions", h2_style))
    if not session.alerts:
        story.append(Paragraph("Zero compliance or contradiction alerts triggered.", body_style))
    else:
        for alert in session.alerts:
            veto_tag = " [HARD VETO]" if alert.hard_veto else ""
            story.append(
                Paragraph(
                    f"<b>[{xml_escape(alert.severity.upper())}{veto_tag}] {_pdf_safe_text(alert.title)}</b> "
                    f"({xml_escape(alert.rule_code)}): {_pdf_safe_text(alert.detail)}",
                    body_style,
                )
            )
            story.append(Spacer(1, 3))

    story.append(Paragraph("4. Grounded Hybrid RAG Citations", h2_style))
    if not session.rag_citations:
        story.append(Paragraph("No RAG citations attached.", body_style))
    else:
        for cit in session.rag_citations:
            story.append(
                Paragraph(
                    f"<b>{_pdf_safe_text(cit.title)} — {_pdf_safe_text(cit.section)}</b> (score={cit.fused_score:.2f}): "
                    f"{_pdf_safe_text(cit.excerpt[:200])}",
                    body_style,
                )
            )
            story.append(Spacer(1, 3))

    story.append(Paragraph("5. Official Authority Escalation & Filing Path", h2_style))
    esc = (
        session.accessible_summary.escalation
        if session.accessible_summary and session.accessible_summary.escalation
        else compute_escalation_route(pack, session.alerts, session.turns)
    )
    story.append(
        Paragraph(
            f"<b>Authority:</b> {esc.authority} | <b>Helpline:</b> {esc.helpline} | "
            f"<b>Portal:</b> {esc.portal_url}<br/>"
            + "<br/>".join(f"• {st}" for st in esc.steps_en),
            body_style,
        )
    )

    story.append(Paragraph("6. Cryptographic Audit Ledger Tail", h2_style))
    for ev in events[-10:]:
        story.append(
            Paragraph(
                f"seq={ev.seq} | {ev.event_type} | hash={ev.event_hash[:24]}... | prev={ev.prev_hash[:16]}...",
                mono_style,
            )
        )

    doc.build(story)
    return buf.getvalue()
