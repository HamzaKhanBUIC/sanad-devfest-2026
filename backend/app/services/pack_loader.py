from __future__ import annotations

import json

from app.config import Settings
from app.schemas.pack import IndustryPack
from app.services.hybrid_rag import HybridRagService
from app.storage.base import StorageRepository


async def load_compiled_packs(
    settings: Settings,
    storage: StorageRepository,
    rag: HybridRagService,
) -> list[IndustryPack]:
    """Load compiled Industry Packs from shared/packs/* and index corpus into RAG."""
    packs_dir = settings.shared_packs_dir
    loaded: list[IndustryPack] = []
    if not packs_dir.exists():
        return loaded

    for pack_folder in sorted(packs_dir.iterdir()):
        if not pack_folder.is_dir():
            continue
        manifest_path = pack_folder / "pack.json"
        if not manifest_path.exists():
            continue

        raw_data = json.loads(manifest_path.read_text(encoding="utf-8"))
        pack = IndustryPack.model_validate(raw_data)
        await storage.upsert_pack(pack)
        loaded.append(pack)

        corpus_dir = pack_folder / "corpus"
        if corpus_dir.exists():
            for md_file in sorted(corpus_dir.glob("*.md")):
                content = md_file.read_text(encoding="utf-8")
                doc_id = md_file.stem
                title = f"{pack.short_name or pack.name}: {doc_id.replace('_', ' ').title()}"
                await rag.ingest_document(
                    pack_id=pack.pack_id,
                    doc_id=doc_id,
                    title=title,
                    content=content,
                )

    return loaded
