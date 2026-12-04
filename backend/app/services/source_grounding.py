from __future__ import annotations

import re

from app.schemas.session import EvidenceDocument, SourceSpan, TranscriptTurn


def align_grounded_spans(
    *,
    turns: list[TranscriptTurn],
    evidence_docs: list[EvidenceDocument],
    terms_with_classes: list[tuple[str, str]],
) -> list[SourceSpan]:
    """LangExtract-style deterministic post-processing alignment returning exact char offsets.

    Any entity string that does not match inside the actual turn or evidence text yields no span
    (analogous to LangExtract's ``char_interval is None`` filter for ungrounded hallucinations).
    """
    spans: list[SourceSpan] = []
    seen: set[tuple[str, str, int, int]] = set()

    for raw_term, entity_class in terms_with_classes:
        term = raw_term.strip()
        if not term or len(term) < 2:
            continue
        pattern = re.compile(rf"(?<!\w){re.escape(term)}(?!\w)", re.IGNORECASE)

        for t in turns:
            text = t.redacted_text or t.text
            for m in pattern.finditer(text):
                key = ("turn", t.turn_id, m.start(), m.end())
                if key in seen:
                    continue
                seen.add(key)
                spans.append(
                    SourceSpan(
                        source_type="turn",
                        source_id=t.turn_id,
                        entity_class=entity_class,
                        text=text[m.start() : m.end()],
                        char_start=m.start(),
                        char_end=m.end(),
                    )
                )

        for ev in evidence_docs:
            text = ev.raw_text or ""
            if not text:
                continue
            for m in pattern.finditer(text):
                key = ("evidence", ev.evidence_id, m.start(), m.end())
                if key in seen:
                    continue
                seen.add(key)
                spans.append(
                    SourceSpan(
                        source_type="evidence",
                        source_id=ev.evidence_id,
                        entity_class=entity_class,
                        text=text[m.start() : m.end()],
                        char_start=m.start(),
                        char_end=m.end(),
                    )
                )

    return spans
