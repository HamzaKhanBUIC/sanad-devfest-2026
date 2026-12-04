from __future__ import annotations

import json
import re
from typing import Any

from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from app.schemas.pack import IndustryPack
from app.services.hybrid_rag import extract_pdf_text
from app.services.model_router import ModelRouter


class VlmExtractedEvidence(BaseModel):
    doc_type: str = "document"
    title: str = "Uploaded Evidence"
    raw_text: str = ""
    medications: list[str] = Field(default_factory=list)
    dosage_mg: float | None = None
    frequency_per_day: float | None = None
    processing_fee_pct: float | None = None
    apr_pct: float | None = None
    oil_temp_c: float | None = None
    invoice_total_pkr: float | None = None
    invoice_variance_pct: float | None = None
    billed_units: float | None = None
    security_deposit_pkr: float | None = None
    notice_days: float | None = None
    reference_number: str | None = None
    serial_number: str | None = None
    extra_notes: str = ""


def _deterministic_extract_fields(text: str, pack: IndustryPack) -> dict[str, Any]:
    fields: dict[str, Any] = {}
    lower = text.lower()

    # Medications from pack brand list
    meds: list[str] = []
    for bg in pack.rules.brand_generics:
        if re.search(rf"\b{re.escape(bg.brand.lower())}\b", lower):
            meds.append(bg.brand)
    if meds:
        fields["medications"] = meds

    patterns: list[tuple[str, str]] = [
        ("dosage_mg", r"(\d+(?:\.\d+)?)\s*mg\b"),
        ("processing_fee_pct", r"processing\s*fee[^\d]{0,16}(\d+(?:\.\d+)?)\s*%"),
        ("apr_pct", r"(?:apr|markup)[^\d]{0,16}(\d+(?:\.\d+)?)\s*%"),
        ("oil_temp_c", r"(?:oil\s*temp(?:erature)?|temp)[^\d]{0,16}(\d+(?:\.\d+)?)\s*(?:°?c|deg)"),
        ("invoice_total_pkr", r"(?:invoice|total)[^\d]{0,18}(?:pkr|rs\.?)?\s*(\d+(?:,\d{3})*(?:\.\d+)?)"),
        ("invoice_variance_pct", r"variance[^\d+-]{0,10}[+-]?(\d+(?:\.\d+)?)\s*%"),
        ("billed_units", r"(?:billed\s*units|units)[^\d]{0,12}(\d+(?:\.\d+)?)\s*(?:kwh|units)?"),
        ("security_deposit_pkr", r"security\s*deposit[^\d]{0,18}(?:pkr|rs\.?)?\s*(\d+(?:,\d{3})*(?:\.\d+)?)"),
        ("notice_days", r"notice(?:\s*period)?[^\d]{0,12}(\d+)\s*days"),
    ]
    for key, pat in patterns:
        m = re.search(pat, lower)
        if m:
            fields[key] = float(m.group(1).replace(",", ""))

    ref_m = re.search(r"\b\d{2}-\d{5}-\d{7}\b", text)
    if ref_m:
        fields["reference_number"] = ref_m.group(0)

    return fields


async def extract_evidence_from_upload(
    *,
    file_bytes: bytes,
    filename: str,
    content_type: str,
    pack: IndustryPack,
    model_router: ModelRouter,
) -> tuple[str, str, dict[str, Any], str, str]:
    """Extract structured evidence fields via Gemini VLM or deterministic PDF/text parser."""
    lower_name = filename.lower()
    is_pdf = lower_name.endswith(".pdf") or content_type == "application/pdf"
    is_image = content_type.startswith("image/") or lower_name.endswith(
        (".png", ".jpg", ".jpeg", ".webp")
    )

    if is_image:
        prompt = (
            f"You are extracting structured verification fields for industry pack '{pack.name}' "
            f"({pack.pack_id}). Carefully transcribe all visible handwritten or printed Urdu/English "
            "text into raw_text and populate all matching numeric/medication/reference fields accurately. "
            "Never guess missing numbers; leave unknown fields null."
        )
        vlm_res, provider = await model_router.extract_document_vlm(
            image_bytes=file_bytes,
            mime_type=content_type if content_type.startswith("image/") else "image/jpeg",
            prompt=prompt,
            schema=VlmExtractedEvidence,
        )
        if vlm_res is not None:
            dump = vlm_res.model_dump(exclude_none=True)
            doc_type = dump.pop("doc_type", "uploaded_image")
            title = dump.pop("title", filename)
            raw_text = dump.pop("raw_text", "")
            dump.pop("extra_notes", None)
            fields = {k: v for k, v in dump.items() if v != [] and v != ""}
            return doc_type, title, fields, raw_text, f"gemini_vlm:{provider}"

        # Offline image fallback: inspect filename / UTF-8 metadata hints cleanly
        return (
            "uploaded_image",
            filename,
            {},
            f"Image uploaded ({filename}, {len(file_bytes)} bytes). Set Gemini/Vertex key for live VLM OCR.",
            "offline_image_stub",
        )

    if is_pdf:
        text = await run_in_threadpool(extract_pdf_text, file_bytes)
    else:
        text = file_bytes.decode("utf-8", errors="replace")

    if text.strip().startswith("{"):
        try:
            parsed_json = json.loads(text)
            if isinstance(parsed_json, dict):
                return (
                    str(parsed_json.get("doc_type", "json_evidence")),
                    str(parsed_json.get("title", filename)),
                    dict(parsed_json.get("extracted_fields", parsed_json)),
                    str(parsed_json.get("raw_text", text)),
                    "json_structured",
                )
        except json.JSONDecodeError:
            pass

    parsed_struct, provider = await model_router.generate_structured(
        prompt=(
            f"Extract structured verification fields for pack '{pack.name}' from:\n\n{text[:4000]}"
        ),
        schema=VlmExtractedEvidence,
        tier="fast",
    )
    if parsed_struct is not None:
        dump = parsed_struct.model_dump(exclude_none=True)
        doc_type = dump.pop("doc_type", "uploaded_document")
        title = dump.pop("title", filename)
        dump.pop("raw_text", None)
        dump.pop("extra_notes", None)
        fields = {k: v for k, v in dump.items() if v != [] and v != ""}
        return doc_type, title, fields, text, f"gemini_structured:{provider}"

    det_fields = _deterministic_extract_fields(text, pack)
    return (
        "pdf_document" if is_pdf else "text_document",
        filename,
        det_fields,
        text,
        "deterministic_parser",
    )
