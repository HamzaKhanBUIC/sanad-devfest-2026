from __future__ import annotations

import json
import re
from pathlib import Path

from pydantic import BaseModel, Field


class IclExample(BaseModel):
    id: str
    tags: list[str] = Field(default_factory=list)
    input: str
    reasoning: str
    urdu_guidance: str
    action_status: str = "verified"


def _tokens(text: str) -> set[str]:
    return set(re.findall(r"[a-z0-9\u0600-\u06ff]+", text.lower()))


class DynamicICLSelector:
    """Selects top-k relevant Pakistani code-switched few-shot exemplars per turn/query."""

    def __init__(self, shared_packs_dir: Path) -> None:
        self.shared_packs_dir = shared_packs_dir
        self._by_pack: dict[str, list[IclExample]] = {}
        self.reload()

    def reload(self) -> None:
        self._by_pack.clear()
        if not self.shared_packs_dir.exists():
            return
        for folder in sorted(self.shared_packs_dir.iterdir()):
            if not folder.is_dir():
                continue
            icl_file = folder / "icl_examples.json"
            if not icl_file.exists():
                continue
            raw = json.loads(icl_file.read_text(encoding="utf-8"))
            self._by_pack[folder.name] = [IclExample.model_validate(item) for item in raw]

    def pack_counts(self) -> dict[str, int]:
        return {k: len(v) for k, v in self._by_pack.items()}

    def select_examples(self, pack_id: str, query: str, k: int = 2) -> list[IclExample]:
        pool = self._by_pack.get(pack_id, [])
        if not pool:
            return []
        q_toks = _tokens(query)
        if not q_toks:
            return pool[:k]

        scored: list[tuple[float, IclExample]] = []
        for ex in pool:
            ex_toks = _tokens(f"{ex.input} {ex.reasoning}")
            tag_toks = {t.lower() for t in ex.tags}
            overlap = len(q_toks & ex_toks)
            tag_hits = sum(1 for t in tag_toks if t in query.lower())
            score = (overlap / max(1, len(q_toks))) + (0.65 * tag_hits)
            scored.append((score, ex))

        scored.sort(key=lambda pair: pair[0], reverse=True)
        return [ex for _, ex in scored[:k]]

    @staticmethod
    def format_prompt_block(examples: list[IclExample]) -> str:
        if not examples:
            return ""
        lines = ["Dynamic In-Context Few-Shot Examples (follow same rigor and bilingual style):"]
        for i, ex in enumerate(examples, start=1):
            lines.append(
                f"Example {i} [{ex.action_status}]: Input='{ex.input}' -> "
                f"Reasoning='{ex.reasoning}' | Urdu='{ex.urdu_guidance}'"
            )
        return "\n".join(lines)
