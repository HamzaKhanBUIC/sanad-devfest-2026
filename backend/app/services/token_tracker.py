from __future__ import annotations

import hashlib
import json
from collections import OrderedDict
from typing import Any

# USD per 1M tokens (2026 Gemini Developer API reference rates)
_PRICING_PER_1M: dict[str, tuple[float, float]] = {
    "gemini-2.5-flash": (0.30, 2.50),
    "gemini-2.5-pro": (1.25, 10.00),
    "gemini-embedding-001": (0.15, 0.0),
    "gemini-2.5-flash-preview-tts": (0.50, 10.00),
    "local-hash-768": (0.0, 0.0),
    "offline_deterministic": (0.0, 0.0),
}


class TokenLedger:
    """Bounded LRU semantic cache + live token/latency/cost telemetry tracker."""

    def __init__(self, *, max_cache_entries: int = 256) -> None:
        self._max_cache_entries = max_cache_entries
        self._cache: OrderedDict[str, tuple[Any, int, int]] = OrderedDict()
        self.calls: int = 0
        self.cache_hits: int = 0
        self.deterministic_bypasses: int = 0
        self.prompt_tokens: int = 0
        self.output_tokens: int = 0
        self.cached_tokens: int = 0
        self.estimated_tokens_saved: int = 0
        self.estimated_cost_usd: float = 0.0
        self._latency_sum_ms: float = 0.0
        self.by_model: dict[str, dict[str, Any]] = {}

    @staticmethod
    def make_cache_key(*parts: Any) -> str:
        payload = json.dumps(parts, sort_keys=True, ensure_ascii=False, default=str)
        return hashlib.sha256(payload.encode("utf-8")).hexdigest()

    def cache_get(self, key: str, *, model: str) -> Any | None:
        entry = self._cache.get(key)
        if entry is None:
            return None
        self._cache.move_to_end(key)
        val, est_in, est_out = entry
        self.cache_hits += 1
        self.estimated_tokens_saved += est_in + est_out
        bucket = self.by_model.setdefault(
            model,
            {"calls": 0, "cache_hits": 0, "prompt_tokens": 0, "output_tokens": 0},
        )
        bucket["cache_hits"] += 1
        return val

    def cache_set(
        self,
        key: str,
        value: Any,
        *,
        est_prompt_tokens: int,
        est_output_tokens: int,
    ) -> None:
        self._cache[key] = (value, max(1, est_prompt_tokens), max(0, est_output_tokens))
        self._cache.move_to_end(key)
        while len(self._cache) > self._max_cache_entries:
            self._cache.popitem(last=False)

    def record_call(
        self,
        *,
        model: str,
        prompt_tokens: int,
        output_tokens: int,
        cached_tokens: int = 0,
        latency_ms: float = 0.0,
    ) -> None:
        self.calls += 1
        self.prompt_tokens += max(0, prompt_tokens)
        self.output_tokens += max(0, output_tokens)
        self.cached_tokens += max(0, cached_tokens)
        self._latency_sum_ms += max(0.0, latency_ms)

        in_rate, out_rate = _PRICING_PER_1M.get(model, (0.30, 2.50))
        billable_in = max(0, prompt_tokens - cached_tokens)
        cost = (
            (billable_in * in_rate)
            + (cached_tokens * in_rate * 0.1)
            + (output_tokens * out_rate)
        ) / 1_000_000.0
        self.estimated_cost_usd += cost

        bucket = self.by_model.setdefault(
            model,
            {"calls": 0, "cache_hits": 0, "prompt_tokens": 0, "output_tokens": 0},
        )
        bucket["calls"] += 1
        bucket["prompt_tokens"] += max(0, prompt_tokens)
        bucket["output_tokens"] += max(0, output_tokens)

    def record_deterministic_bypass(self, *, estimated_tokens: int = 550) -> None:
        self.deterministic_bypasses += 1
        self.estimated_tokens_saved += max(0, estimated_tokens)

    def snapshot(self) -> dict[str, Any]:
        avg_latency = (
            round(self._latency_sum_ms / self.calls, 1) if self.calls > 0 else 0.0
        )
        return {
            "calls": self.calls,
            "cache_hits": self.cache_hits,
            "cache_entries": len(self._cache),
            "deterministic_bypasses": self.deterministic_bypasses,
            "prompt_tokens": self.prompt_tokens,
            "output_tokens": self.output_tokens,
            "total_tokens": self.prompt_tokens + self.output_tokens,
            "cached_tokens": self.cached_tokens,
            "estimated_tokens_saved": self.estimated_tokens_saved,
            "estimated_cost_usd": round(self.estimated_cost_usd, 6),
            "avg_latency_ms": avg_latency,
            "by_model": self.by_model,
        }
