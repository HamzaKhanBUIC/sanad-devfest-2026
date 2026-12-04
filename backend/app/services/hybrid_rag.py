from __future__ import annotations

import hashlib
import io
import math
import re
from collections import Counter

from pypdf import PdfReader

from app.config import Settings
from app.schemas.pack import IndustryPack, PolicyIngestResponse
from app.schemas.session import RagChunkRecord, RagCitation, RagSearchResult
from app.services.model_router import ModelRouter
from app.storage.base import StorageRepository


def extract_pdf_text(pdf_bytes: bytes) -> str:
    """Synchronous PDF text extractor intended for starlette run_in_threadpool."""
    reader = PdfReader(io.BytesIO(pdf_bytes))
    pages = [page.extract_text() or "" for page in reader.pages]
    return "\n\n".join(p.strip() for p in pages if p.strip())


def _tokenize(text: str) -> list[str]:
    return re.findall(r"[a-z0-9\u0600-\u06ff]+", text.lower())


def chunk_markdown_document(
    *,
    pack_id: str,
    doc_id: str,
    title: str,
    content: str,
    max_chars: int = 900,
) -> list[tuple[str, str]]:
    """Structure-aware chunker preserving Markdown headings (prevents P02 boundary splits)."""
    lines = content.splitlines()
    sections: list[tuple[str, list[str]]] = []
    current_heading = title
    current_lines: list[str] = []

    for line in lines:
        heading_match = re.match(r"^(#{1,3})\s+(.+)$", line.strip())
        if heading_match:
            if current_lines and any(ln.strip() for ln in current_lines):
                sections.append((current_heading, current_lines))
            current_heading = heading_match.group(2).strip()
            current_lines = [line]
        else:
            current_lines.append(line)

    if current_lines and any(ln.strip() for ln in current_lines):
        sections.append((current_heading, current_lines))

    chunks: list[tuple[str, str]] = []
    for section_title, sec_lines in sections:
        body = "\n".join(sec_lines).strip()
        if not body:
            continue
        if len(body) <= max_chars:
            chunks.append((section_title, body))
            continue

        paragraphs = [p.strip() for p in body.split("\n\n") if p.strip()]
        buf = ""
        for para in paragraphs:
            if not buf:
                buf = para
            elif len(buf) + 2 + len(para) <= max_chars:
                buf = f"{buf}\n\n{para}"
            else:
                chunks.append((section_title, buf))
                buf = f"[{section_title}]\n{para}"
        if buf:
            chunks.append((section_title, buf))

    return chunks


class HybridRagService:
    """Metadata-filtered Hybrid Dense+BM25 RAG with SHA-256 idempotency and HITL threshold."""

    def __init__(
        self,
        storage: StorageRepository,
        router: ModelRouter,
        settings: Settings,
    ) -> None:
        self.storage = storage
        self.router = router
        self.settings = settings

    async def ingest_document(
        self,
        *,
        pack_id: str,
        doc_id: str,
        title: str,
        content: str,
    ) -> PolicyIngestResponse:
        doc_sha256 = hashlib.sha256(content.encode("utf-8")).hexdigest()
        existing = [c for c in await self.storage.list_chunks(pack_id) if c.doc_id == doc_id]
        expected_model = (
            self.settings.embedding_model
            if (self.settings.google_cloud_project or self.settings.gemini_key_pool)
            else "local-hash-768"
        )
        if existing and all(
            c.content_sha256 == doc_sha256
            and c.embedding_version == self.settings.embedding_version
            and c.embedding_model == expected_model
            for c in existing
        ):
            return PolicyIngestResponse(
                pack_id=pack_id,
                doc_id=doc_id,
                title=title,
                content_sha256=doc_sha256,
                chunks_indexed=len(existing),
                skipped_unchanged=True,
                embedding_model=existing[0].embedding_model,
                embedding_version=existing[0].embedding_version,
            )

        raw_chunks = chunk_markdown_document(
            pack_id=pack_id, doc_id=doc_id, title=title, content=content
        )
        texts = [f"{title} | {sec}\n{txt}" for sec, txt in raw_chunks]
        vectors, model_used = await self.router.embed_texts(texts, task_type="RETRIEVAL_DOCUMENT")

        records: list[RagChunkRecord] = []
        for idx, ((sec, txt), vec) in enumerate(zip(raw_chunks, vectors, strict=True)):
            records.append(
                RagChunkRecord(
                    chunk_id=f"{pack_id}:{doc_id}:{idx}",
                    pack_id=pack_id,
                    doc_id=doc_id,
                    title=title,
                    section=sec,
                    chunk_index=idx,
                    text=txt,
                    content_sha256=doc_sha256,
                    embedding_model=model_used,
                    embedding_version=self.settings.embedding_version,
                    embedding=vec,
                )
            )

        await self.storage.upsert_chunks(pack_id, doc_id, records)
        return PolicyIngestResponse(
            pack_id=pack_id,
            doc_id=doc_id,
            title=title,
            content_sha256=doc_sha256,
            chunks_indexed=len(records),
            skipped_unchanged=False,
            embedding_model=model_used,
            embedding_version=self.settings.embedding_version,
        )

    async def search(
        self,
        *,
        pack: IndustryPack,
        query: str,
        top_k: int = 4,
    ) -> RagSearchResult:
        all_pack_chunks = [
            c
            for c in await self.storage.list_chunks(pack.pack_id)
            if c.embedding_version == self.settings.embedding_version
        ]
        if not all_pack_chunks:
            return RagSearchResult(
                pack_id=pack.pack_id,
                query=query,
                citations=[],
                top_score=0.0,
                threshold=self.settings.rag_confidence_threshold,
                requires_human_review=True,
            )

        query_vecs, _ = await self.router.embed_texts([query], task_type="RETRIEVAL_QUERY")
        query_vec = query_vecs[0]

        dense_hits = await self.storage.vector_search(pack.pack_id, query_vec, limit=15)
        dense_map = {h.chunk.chunk_id: h.dense_score for h in dense_hits}

        sparse_map = self._compute_bm25_scores(query, all_pack_chunks)

        # Merge candidate pool (top dense + top sparse within this pack_id only)
        sparse_top_ids = sorted(sparse_map, key=lambda cid: sparse_map[cid], reverse=True)[:15]
        candidate_ids = list(dict.fromkeys([*dense_map.keys(), *sparse_top_ids]))
        chunk_by_id = {c.chunk_id: c for c in all_pack_chunks}

        scored_citations: list[RagCitation] = []
        for cid in candidate_ids:
            chunk = chunk_by_id.get(cid)
            if not chunk:
                continue
            d_score = dense_map.get(cid, 0.0)
            s_score = sparse_map.get(cid, 0.0)
            # Calibrate sparse-projection cosine for local-hash-768 vs neural dense embeddings
            if chunk.embedding_model == "local-hash-768":
                d_norm = min(1.0, max(0.0, d_score / 0.55))
            else:
                d_norm = min(1.0, max(0.0, (d_score - 0.20) / 0.65))
            fused = (pack.dense_weight * d_norm) + (pack.sparse_weight * s_score)
            if d_score >= 0.25 and s_score >= 0.50:
                fused = min(1.0, fused + 0.08)
            scored_citations.append(
                RagCitation(
                    chunk_id=chunk.chunk_id,
                    doc_id=chunk.doc_id,
                    title=chunk.title,
                    section=chunk.section,
                    excerpt=chunk.text[:360],
                    dense_score=round(d_score, 4),
                    sparse_score=round(s_score, 4),
                    fused_score=round(fused, 4),
                    embedding_model=chunk.embedding_model,
                    embedding_version=chunk.embedding_version,
                )
            )

        scored_citations.sort(key=lambda c: c.fused_score, reverse=True)
        selected = scored_citations[:top_k]
        top_score = selected[0].fused_score if selected else 0.0
        return RagSearchResult(
            pack_id=pack.pack_id,
            query=query,
            citations=selected,
            top_score=top_score,
            threshold=self.settings.rag_confidence_threshold,
            requires_human_review=top_score < self.settings.rag_confidence_threshold,
        )

    @staticmethod
    def _compute_bm25_scores(query: str, chunks: list[RagChunkRecord]) -> dict[str, float]:
        stop_words = {
            "the",
            "is",
            "are",
            "was",
            "were",
            "for",
            "and",
            "or",
            "of",
            "to",
            "in",
            "a",
            "an",
            "ki",
            "ke",
            "ka",
            "ko",
            "se",
            "mein",
            "hai",
            "hain",
        }
        q_tokens = [t for t in _tokenize(query) if t not in stop_words and len(t) > 1]
        if not q_tokens:
            q_tokens = _tokenize(query)
        if not q_tokens:
            return {}

        doc_tokens: dict[str, Counter[str]] = {}
        doc_lens: dict[str, int] = {}
        df: Counter[str] = Counter()

        for chunk in chunks:
            toks = _tokenize(f"{chunk.title} {chunk.section} {chunk.text}")
            counts = Counter(toks)
            doc_tokens[chunk.chunk_id] = counts
            doc_lens[chunk.chunk_id] = len(toks) or 1
            for t in set(q_tokens):
                if counts[t] > 0:
                    df[t] += 1

        n_docs = len(chunks)
        avg_dl = sum(doc_lens.values()) / max(1, n_docs)
        k1 = 1.5
        b = 0.75

        matched_terms = [t for t in set(q_tokens) if df[t] > 0]
        if not matched_terms:
            return {}

        idf_map: dict[str, float] = {}
        term_caps: list[float] = []
        for t in matched_terms:
            idf = math.log((n_docs - df[t] + 0.5) / (df[t] + 0.5) + 1.0)
            idf_map[t] = idf
            term_caps.append(idf * (k1 + 1.0) / (k1 * (1.0 - b + b * 0.5) + 1.0))

        # Cap normalization denominator to top-4 matched terms so verbose OCR/transcript
        # queries containing unindexed noise words still surface genuine policy hits.
        term_caps.sort(reverse=True)
        max_possible = sum(term_caps[:4])
        if max_possible <= 0.0:
            return {}

        scores: dict[str, float] = {}
        for cid, counts in doc_tokens.items():
            dl = doc_lens[cid]
            raw = 0.0
            for t in matched_terms:
                tf = counts[t]
                if tf == 0:
                    continue
                denom = tf + k1 * (1.0 - b + b * (dl / avg_dl))
                raw += idf_map[t] * (tf * (k1 + 1.0)) / denom
            scores[cid] = max(0.0, min(1.0, raw / max_possible))
        return scores
