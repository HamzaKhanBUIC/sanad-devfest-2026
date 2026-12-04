from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, File, Form, HTTPException, Path, Response, UploadFile, status
from starlette.concurrency import run_in_threadpool

from app.config import SHARED_DIR
from app.deps import RagServiceDep, StorageDep
from app.schemas.pack import (
    IndustryPack,
    PackCreateRequest,
    PackSummary,
    PolicyIngestRequest,
    PolicyIngestResponse,
    RagSearchRequest,
)
from app.schemas.session import RagSearchResult
from app.services.hybrid_rag import extract_pdf_text

router = APIRouter(prefix="/api/packs", tags=["packs"])


def _to_summary(pack: IndustryPack) -> PackSummary:
    rule_count = (
        len(pack.rules.brand_generics)
        + len(pack.rules.checklists)
        + len(pack.rules.numeric_thresholds)
        + len(pack.rules.spoken_vs_doc_fields)
    )
    return PackSummary(
        pack_id=pack.pack_id,
        name=pack.name,
        short_name=pack.short_name or pack.name,
        industry=pack.industry,
        description=pack.description,
        language_default=pack.language_default,
        speaker_roles=pack.speaker_roles,
        is_custom=pack.is_custom,
        vocab_count=len(pack.additional_vocab),
        rule_count=rule_count,
    )


@router.get("/")
async def list_packs(storage: StorageDep) -> list[PackSummary]:
    packs = await storage.list_packs()
    return [_to_summary(p) for p in packs]


@router.get("/{pack_id}")
async def get_pack(
    pack_id: Annotated[str, Path(min_length=2)],
    storage: StorageDep,
) -> IndustryPack:
    pack = await storage.get_pack(pack_id)
    if not pack:
        raise HTTPException(status_code=404, detail=f"Pack '{pack_id}' not found.")
    return pack


@router.post("/", status_code=status.HTTP_201_CREATED)
async def create_pack(
    body: PackCreateRequest,
    storage: StorageDep,
) -> IndustryPack:
    existing = await storage.get_pack(body.pack_id)
    if existing:
        raise HTTPException(
            status_code=409,
            detail=f"Pack '{body.pack_id}' already exists.",
        )
    pack = IndustryPack(
        pack_id=body.pack_id,
        name=body.name,
        short_name=body.short_name or body.name,
        industry=body.industry,
        description=body.description,
        language_default=body.language_default,
        speaker_roles=body.speaker_roles,
        dense_weight=body.dense_weight,
        sparse_weight=body.sparse_weight,
        pii_redaction_enabled=body.pii_redaction_enabled,
        is_custom=True,
        additional_vocab=body.additional_vocab,
        rules=body.rules,
    )
    await storage.upsert_pack(pack)
    return pack


@router.post("/{pack_id}/policies")
async def ingest_policy_text(
    pack_id: Annotated[str, Path(min_length=2)],
    body: PolicyIngestRequest,
    storage: StorageDep,
    rag: RagServiceDep,
) -> PolicyIngestResponse:
    pack = await storage.get_pack(pack_id)
    if not pack:
        raise HTTPException(status_code=404, detail=f"Pack '{pack_id}' not found.")
    return await rag.ingest_document(
        pack_id=pack_id,
        doc_id=body.doc_id,
        title=body.title,
        content=body.content,
    )


@router.post("/{pack_id}/policies/upload")
async def upload_policy_file(
    pack_id: Annotated[str, Path(min_length=2)],
    doc_id: Annotated[str, Form(min_length=2)],
    title: Annotated[str, Form(min_length=2)],
    file: Annotated[UploadFile, File()],
    storage: StorageDep,
    rag: RagServiceDep,
) -> PolicyIngestResponse:
    pack = await storage.get_pack(pack_id)
    if not pack:
        raise HTTPException(status_code=404, detail=f"Pack '{pack_id}' not found.")
    raw_bytes = await file.read()
    filename = (file.filename or "").lower()
    if filename.endswith(".pdf") or file.content_type == "application/pdf":
        text = await run_in_threadpool(extract_pdf_text, raw_bytes)
    else:
        text = raw_bytes.decode("utf-8", errors="replace")
    if len(text.strip()) < 10:
        raise HTTPException(status_code=400, detail="Uploaded policy file contained no readable text.")
    return await rag.ingest_document(
        pack_id=pack_id,
        doc_id=doc_id,
        title=title,
        content=text,
    )


@router.post("/{pack_id}/rag/search")
async def search_pack_rag(
    pack_id: Annotated[str, Path(min_length=2)],
    body: RagSearchRequest,
    storage: StorageDep,
    rag: RagServiceDep,
) -> RagSearchResult:
    pack = await storage.get_pack(pack_id)
    if not pack:
        raise HTTPException(status_code=404, detail=f"Pack '{pack_id}' not found.")
    return await rag.search(pack=pack, query=body.query, top_k=body.top_k)


@router.get("/{pack_id}/sample-image")
async def get_pack_sample_image(
    pack_id: Annotated[str, Path(min_length=2)],
) -> Response:
    sample_path = SHARED_DIR / "samples" / f"{pack_id}.png"
    if not sample_path.exists():
        raise HTTPException(status_code=404, detail=f"No sample image for pack '{pack_id}'.")
    return Response(content=sample_path.read_bytes(), media_type="image/png")
