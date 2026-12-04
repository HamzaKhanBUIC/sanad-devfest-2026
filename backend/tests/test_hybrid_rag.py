from __future__ import annotations

from pathlib import Path

from app.config import Settings
from app.services.hybrid_rag import HybridRagService, chunk_markdown_document
from app.services.model_router import ModelRouter
from app.services.pack_loader import load_compiled_packs
from app.storage.local_sqlite import LocalSQLiteRepository


def test_structure_aware_chunking_preserves_headers() -> None:
    doc = (
        "# Title\n\n"
        "## Section Alpha\n"
        "Augmentin and Calamox contain identical amoxicillin clavulanate.\n\n"
        "## Section Beta\n"
        "Never exceed 4000mg paracetamol daily."
    )
    chunks = chunk_markdown_document(
        pack_id="healthcare-pk", doc_id="g1", title="Guide", content=doc, max_chars=250
    )
    assert len(chunks) >= 2
    assert any(sec == "Section Alpha" and "Augmentin" in txt for sec, txt in chunks)
    assert any(sec == "Section Beta" and "4000mg" in txt for sec, txt in chunks)


async def test_hybrid_rag_pack_isolation_idempotency_and_hitl(tmp_path: Path) -> None:
    settings = Settings(_env_file=None, local_data_dir=str(tmp_path), rag_confidence_threshold=0.72)
    storage = LocalSQLiteRepository(data_dir=tmp_path)
    await storage.init()
    try:
        router = ModelRouter(settings)
        rag = HybridRagService(storage=storage, router=router, settings=settings)
        await load_compiled_packs(settings=settings, storage=storage, rag=rag)

        # Idempotent re-ingest must skip re-embedding when content_sha256 matches
        hc_corpus = (
            Path(settings.shared_packs_dir)
            / "healthcare-pk"
            / "corpus"
            / "drap_opd_guidelines.md"
        ).read_text(encoding="utf-8")
        reingest = await rag.ingest_document(
            pack_id="healthcare-pk",
            doc_id="drap_opd_guidelines",
            title="Healthcare OPD: Drap Opd Guidelines",
            content=hc_corpus,
        )
        assert reingest.skipped_unchanged is True

        # Pack isolation: healthcare search must NEVER return banking chunks
        hc_pack = await storage.get_pack("healthcare-pk")
        assert hc_pack is not None
        res_in_domain = await rag.search(
            pack=hc_pack,
            query="Augmentin Calamox amoxicillin duplicate penicillin allergy",
            top_k=3,
        )
        assert len(res_in_domain.citations) > 0
        assert all(c.chunk_id.startswith("healthcare-pk:") for c in res_in_domain.citations)
        assert res_in_domain.top_score >= 0.72
        assert res_in_domain.requires_human_review is False

        # Off-topic query below confidence threshold triggers HITL
        res_off_topic = await rag.search(
            pack=hc_pack,
            query="quantum spacecraft propulsion warp core calibration",
            top_k=3,
        )
        assert res_off_topic.top_score < 0.72
        assert res_off_topic.requires_human_review is True
    finally:
        await storage.close()
