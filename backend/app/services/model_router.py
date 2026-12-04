from __future__ import annotations

import asyncio
import hashlib
import logging
import math
import re
import time
from collections.abc import Callable
from typing import Any, TypeVar

import httpx
from google import genai
from google.genai import types
from pydantic import BaseModel

from app.config import Settings
from app.services.token_tracker import TokenLedger

logger = logging.getLogger(__name__)

T = TypeVar("T", bound=BaseModel)


def _local_hash_embedding(text: str, dim: int = 768) -> list[float]:
    """Deterministic offline 768-dim token + char-trigram vector when no cloud key is active."""
    vec = [0.0] * dim
    normalized = text.lower()
    tokens = re.findall(r"[a-z0-9\u0600-\u06ff]+", normalized)
    if not tokens:
        return vec

    features: list[tuple[str, float]] = []
    for tok in tokens:
        features.append((f"w:{tok}", 2.0))
        if len(tok) >= 3:
            for i in range(len(tok) - 2):
                features.append((f"c:{tok[i:i+3]}", 0.6))

    for feat, weight in features:
        digest = hashlib.blake2b(feat.encode("utf-8"), digest_size=8).digest()
        h_int = int.from_bytes(digest, "little")
        idx = h_int % dim
        sign = 1.0 if ((h_int >> 63) & 1) == 0 else -1.0
        vec[idx] += sign * weight

    norm = math.sqrt(sum(x * x for x in vec))
    if norm > 0.0:
        vec = [x / norm for x in vec]
    return vec


class ModelRouter:
    """Zero-crash router: Vertex AI -> Rotating Gemini Key Pool -> OpenAI-compatible fallback."""

    def __init__(
        self,
        settings: Settings,
        *,
        cooldown_seconds: float = 60.0,
        gemini_client_factory: Callable[..., Any] | None = None,
        token_tracker: TokenLedger | None = None,
    ) -> None:
        self.settings = settings
        self.cooldown_seconds = cooldown_seconds
        self._client_factory = gemini_client_factory or genai.Client
        self.token_tracker = token_tracker or TokenLedger()
        self._keys = settings.gemini_key_pool
        self._cooldown_until: dict[int, float] = {}
        self._vertex_unavailable_models: set[str] = set()
        self._rr_index = 0
        self._last_embedding_model = (
            settings.embedding_model
            if (settings.google_cloud_project or self._keys)
            else "local-hash-768"
        )

    def _is_key_healthy(self, idx: int) -> bool:
        until = self._cooldown_until.get(idx, 0.0)
        return time.monotonic() >= until

    def _trip_key(self, idx: int) -> None:
        self._cooldown_until[idx] = time.monotonic() + self.cooldown_seconds

    def status(self) -> dict[str, Any]:
        healthy_keys = sum(1 for i in range(len(self._keys)) if self._is_key_healthy(i))
        vertex_ready = bool(self.settings.google_cloud_project)
        fallback_ready = bool(
            self.settings.fallback_openai_base_url and self.settings.fallback_openai_api_key
        )
        if vertex_ready:
            active_tier = "vertex_ai"
        elif healthy_keys > 0:
            active_tier = "gemini_key_pool"
        elif fallback_ready:
            active_tier = "openai_compatible_fallback"
        else:
            active_tier = "offline_deterministic"

        return {
            "active_tier": active_tier,
            "vertex_configured": vertex_ready,
            "healthy_gemini_keys": healthy_keys,
            "total_gemini_keys": len(self._keys),
            "fallback_configured": fallback_ready,
            "embedding_backend": self._last_embedding_model,
            "token_telemetry": self.token_tracker.snapshot(),
        }

    def _iter_clients(self) -> list[tuple[str, int | None, Any]]:
        clients: list[tuple[str, int | None, Any]] = []
        if self.settings.google_cloud_project:
            clients.append(
                (
                    "vertex_ai",
                    None,
                    self._client_factory(
                        vertexai=True,
                        project=self.settings.google_cloud_project,
                        location=self.settings.google_cloud_location,
                    ),
                )
            )
        if self._keys:
            n = len(self._keys)
            start = self._rr_index % n
            for offset in range(n):
                idx = (start + offset) % n
                if self._is_key_healthy(idx):
                    kwargs: dict[str, Any] = {
                        "api_key": self._keys[idx],
                        "vertexai": False,
                    }
                    if self._client_factory is genai.Client:
                        kwargs["http_options"] = types.HttpOptions(api_version="v1beta")
                    clients.append(
                        (f"gemini_key_#{idx + 1}", idx, self._client_factory(**kwargs))
                    )
            self._rr_index = (start + 1) % n
        return clients

    @staticmethod
    def _models_for_tier(tier: str) -> tuple[str, ...]:
        if tier == "deep":
            return ("gemini-2.5-pro", "gemini-2.5-flash")
        return ("gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.5-pro")

    @staticmethod
    def _is_quota_error(exc: Exception) -> bool:
        msg = str(exc).lower()
        return any(token in msg for token in ("429", "resource_exhausted", "quota", "rate limit"))

    @staticmethod
    def _is_transient_unavailable(exc: Exception) -> bool:
        msg = str(exc).lower()
        return any(token in msg for token in ("503", "unavailable"))

    @staticmethod
    def _is_not_found_error(exc: Exception) -> bool:
        msg = str(exc).lower()
        return any(token in msg for token in ("404", "not_found", "not found"))

    @classmethod
    def _is_retryable_error(cls, exc: Exception) -> bool:
        return cls._is_quota_error(exc) or cls._is_transient_unavailable(exc)

    @staticmethod
    def _extract_usage(resp: Any, prompt_str: str, output_str: str) -> tuple[int, int, int]:
        meta = getattr(resp, "usage_metadata", None)
        if meta is not None:
            p_tok = int(getattr(meta, "prompt_token_count", 0) or 0)
            o_tok = int(getattr(meta, "candidates_token_count", 0) or 0)
            c_tok = int(getattr(meta, "cached_content_token_count", 0) or 0)
            if p_tok > 0 or o_tok > 0:
                return p_tok, o_tok, c_tok
        return max(1, len(prompt_str) // 4), max(1, len(output_str) // 4), 0

    async def embed_texts(
        self,
        texts: list[str],
        *,
        task_type: str = "RETRIEVAL_DOCUMENT",
        use_cache: bool = True,
    ) -> tuple[list[list[float]], str]:
        if not texts:
            return [], self._last_embedding_model

        if use_cache and len(texts) <= 4:
            cached_vecs: list[list[float]] = []
            all_hit = True
            for t in texts:
                ck = self.token_tracker.make_cache_key("embed", self.settings.embedding_model, task_type, t)
                hit = self.token_tracker.cache_get(ck, model=self.settings.embedding_model)
                if hit is None:
                    all_hit = False
                    break
                cached_vecs.append(hit)
            if all_hit:
                return cached_vecs, self._last_embedding_model

        t0 = time.perf_counter()
        clients = self._iter_clients()
        embed_model = self.settings.embedding_model
        for client_pos, (label, key_idx, client) in enumerate(clients):
            if label == "vertex_ai" and embed_model in self._vertex_unavailable_models:
                continue
            has_more_clients = client_pos < len(clients) - 1
            for attempt in range(2):
                try:
                    resp = await client.aio.models.embed_content(
                        model=embed_model,
                        contents=texts,
                        config=types.EmbedContentConfig(
                            task_type=task_type,
                            output_dimensionality=768,
                        ),
                    )
                    vectors = [list(e.values) for e in resp.embeddings]
                    self._last_embedding_model = embed_model
                    est_in = sum(max(1, len(t) // 4) for t in texts)
                    self.token_tracker.record_call(
                        model=embed_model,
                        prompt_tokens=est_in,
                        output_tokens=0,
                        latency_ms=(time.perf_counter() - t0) * 1000.0,
                    )
                    if use_cache and len(texts) <= 4:
                        for t, v in zip(texts, vectors, strict=True):
                            ck = self.token_tracker.make_cache_key("embed", embed_model, task_type, t)
                            self.token_tracker.cache_set(
                                ck, v, est_prompt_tokens=max(1, len(t) // 4), est_output_tokens=0
                            )
                    return vectors, embed_model
                except Exception as exc:
                    logger.warning(
                        "ModelRouter embed_texts failed on %s (%s, attempt %d): %s",
                        label,
                        embed_model,
                        attempt + 1,
                        exc,
                    )
                    if label == "vertex_ai" and self._is_not_found_error(exc):
                        self._vertex_unavailable_models.add(embed_model)
                        break
                    is_quota = self._is_quota_error(exc)
                    is_unavail = self._is_transient_unavailable(exc)
                    if is_quota and key_idx is not None and has_more_clients:
                        self._trip_key(key_idx)
                        break
                    if (is_quota or is_unavail) and attempt == 0:
                        await asyncio.sleep(0.5)
                        continue
                    if key_idx is not None and (is_quota or is_unavail):
                        self._trip_key(key_idx)
                    break

        self._last_embedding_model = "local-hash-768"
        return [_local_hash_embedding(t, dim=768) for t in texts], "local-hash-768"

    async def generate_structured(
        self,
        prompt: str,
        schema: type[T],
        *,
        tier: str = "fast",
        system_instruction: str | None = None,
        use_cache: bool = True,
    ) -> tuple[T | None, str]:
        models = self._models_for_tier(tier)
        primary_model = models[0]
        cache_key = self.token_tracker.make_cache_key(
            "structured", primary_model, schema.__name__, system_instruction or "", prompt
        )
        if use_cache:
            cached = self.token_tracker.cache_get(cache_key, model=primary_model)
            if cached is not None:
                return schema.model_validate(cached), f"cache:{primary_model}"

        config = types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=schema,
            temperature=0.1,
            system_instruction=system_instruction,
        )

        t0 = time.perf_counter()
        clients = self._iter_clients()
        for client_pos, (label, key_idx, client) in enumerate(clients):
            has_more_clients = client_pos < len(clients) - 1
            saw_retryable = False
            for model_name in models:
                if label == "vertex_ai" and model_name in self._vertex_unavailable_models:
                    continue
                for attempt in range(2):
                    try:
                        response = await client.aio.models.generate_content(
                            model=model_name,
                            contents=prompt,
                            config=config,
                        )
                        parsed_obj: T | None = None
                        if getattr(response, "parsed", None) is not None:
                            parsed_obj = response.parsed
                        elif getattr(response, "text", None):
                            parsed_obj = schema.model_validate_json(response.text)
                        if parsed_obj is not None:
                            out_str = parsed_obj.model_dump_json()
                            p_tok, o_tok, c_tok = self._extract_usage(response, prompt, out_str)
                            self.token_tracker.record_call(
                                model=model_name,
                                prompt_tokens=p_tok,
                                output_tokens=o_tok,
                                cached_tokens=c_tok,
                                latency_ms=(time.perf_counter() - t0) * 1000.0,
                            )
                            if use_cache:
                                self.token_tracker.cache_set(
                                    cache_key,
                                    parsed_obj.model_dump(),
                                    est_prompt_tokens=p_tok,
                                    est_output_tokens=o_tok,
                                )
                            return parsed_obj, label
                        logger.warning(
                            "ModelRouter generate_structured returned empty payload on %s (%s)",
                            label,
                            model_name,
                        )
                        break
                    except Exception as exc:
                        logger.warning(
                            "ModelRouter generate_structured failed on %s (%s, attempt %d): %s",
                            label,
                            model_name,
                            attempt + 1,
                            exc,
                        )
                        if label == "vertex_ai" and self._is_not_found_error(exc):
                            self._vertex_unavailable_models.add(model_name)
                            break
                        is_quota = self._is_quota_error(exc)
                        is_unavail = self._is_transient_unavailable(exc)
                        if is_quota or is_unavail:
                            saw_retryable = True
                            if key_idx is not None and is_quota and has_more_clients:
                                self._trip_key(key_idx)
                                break
                            if attempt == 0:
                                await asyncio.sleep(0.5)
                                continue
                        break
                if key_idx is not None and not self._is_key_healthy(key_idx):
                    break
            if key_idx is not None and saw_retryable and self._is_key_healthy(key_idx):
                self._trip_key(key_idx)

        if self.settings.fallback_openai_base_url and self.settings.fallback_openai_api_key:
            try:
                parsed = await self._call_openai_compatible_json(prompt, schema, system_instruction)
                self.token_tracker.record_call(
                    model=self.settings.fallback_openai_model,
                    prompt_tokens=max(1, len(prompt) // 4),
                    output_tokens=max(1, len(parsed.model_dump_json()) // 4),
                    latency_ms=(time.perf_counter() - t0) * 1000.0,
                )
                return parsed, "openai_compatible_fallback"
            except Exception as exc:
                logger.warning("ModelRouter OpenAI-compatible fallback failed: %s", exc)

        return None, "offline_deterministic"

    async def generate_text(
        self,
        prompt: str,
        *,
        tier: str = "fast",
        system_instruction: str | None = None,
    ) -> tuple[str | None, str]:
        models = self._models_for_tier(tier)
        config = types.GenerateContentConfig(
            temperature=0.2,
            system_instruction=system_instruction,
        )
        t0 = time.perf_counter()
        clients = self._iter_clients()
        for client_pos, (label, key_idx, client) in enumerate(clients):
            has_more_clients = client_pos < len(clients) - 1
            saw_retryable = False
            for model_name in models:
                if label == "vertex_ai" and model_name in self._vertex_unavailable_models:
                    continue
                for attempt in range(2):
                    try:
                        response = await client.aio.models.generate_content(
                            model=model_name,
                            contents=prompt,
                            config=config,
                        )
                        if getattr(response, "text", None):
                            p_tok, o_tok, c_tok = self._extract_usage(response, prompt, response.text)
                            self.token_tracker.record_call(
                                model=model_name,
                                prompt_tokens=p_tok,
                                output_tokens=o_tok,
                                cached_tokens=c_tok,
                                latency_ms=(time.perf_counter() - t0) * 1000.0,
                            )
                            return response.text, label
                        logger.warning(
                            "ModelRouter generate_text returned empty text on %s (%s)",
                            label,
                            model_name,
                        )
                        break
                    except Exception as exc:
                        logger.warning(
                            "ModelRouter generate_text failed on %s (%s, attempt %d): %s",
                            label,
                            model_name,
                            attempt + 1,
                            exc,
                        )
                        if label == "vertex_ai" and self._is_not_found_error(exc):
                            self._vertex_unavailable_models.add(model_name)
                            break
                        is_quota = self._is_quota_error(exc)
                        is_unavail = self._is_transient_unavailable(exc)
                        if is_quota or is_unavail:
                            saw_retryable = True
                            if key_idx is not None and is_quota and has_more_clients:
                                self._trip_key(key_idx)
                                break
                            if attempt == 0:
                                await asyncio.sleep(0.5)
                                continue
                        break
                if key_idx is not None and not self._is_key_healthy(key_idx):
                    break
            if key_idx is not None and saw_retryable and self._is_key_healthy(key_idx):
                self._trip_key(key_idx)
        return None, "offline_deterministic"

    async def extract_document_vlm(
        self,
        image_bytes: bytes,
        mime_type: str,
        prompt: str,
        schema: type[T],
    ) -> tuple[T | None, str]:
        part = types.Part.from_bytes(
            data=image_bytes,
            mime_type=mime_type,
        )
        config = types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=schema,
            temperature=0.1,
        )
        models = self._models_for_tier("fast")
        t0 = time.perf_counter()
        clients = self._iter_clients()
        for client_pos, (label, key_idx, client) in enumerate(clients):
            has_more_clients = client_pos < len(clients) - 1
            saw_retryable = False
            for vlm_model in models:
                if label == "vertex_ai" and vlm_model in self._vertex_unavailable_models:
                    continue
                for attempt in range(2):
                    try:
                        response = await client.aio.models.generate_content(
                            model=vlm_model,
                            contents=[part, prompt],
                            config=config,
                        )
                        parsed_obj: T | None = None
                        if getattr(response, "parsed", None) is not None:
                            parsed_obj = response.parsed
                        elif getattr(response, "text", None):
                            parsed_obj = schema.model_validate_json(response.text)
                        if parsed_obj is not None:
                            p_tok, o_tok, c_tok = self._extract_usage(
                                response, prompt, parsed_obj.model_dump_json()
                            )
                            self.token_tracker.record_call(
                                model=vlm_model,
                                prompt_tokens=p_tok,
                                output_tokens=o_tok,
                                cached_tokens=c_tok,
                                latency_ms=(time.perf_counter() - t0) * 1000.0,
                            )
                            return parsed_obj, f"{label}:{vlm_model}"
                        logger.warning(
                            "ModelRouter extract_document_vlm returned empty payload on %s (%s)",
                            label,
                            vlm_model,
                        )
                        break
                    except Exception as exc:
                        logger.warning(
                            "ModelRouter extract_document_vlm failed on %s (%s, attempt %d): %s",
                            label,
                            vlm_model,
                            attempt + 1,
                            exc,
                        )
                        if label == "vertex_ai" and self._is_not_found_error(exc):
                            self._vertex_unavailable_models.add(vlm_model)
                            break
                        is_quota = self._is_quota_error(exc)
                        is_unavail = self._is_transient_unavailable(exc)
                        if is_quota or is_unavail:
                            saw_retryable = True
                            if key_idx is not None and is_quota and has_more_clients:
                                self._trip_key(key_idx)
                                break
                            if attempt == 0:
                                await asyncio.sleep(0.5)
                                continue
                        break
                if key_idx is not None and not self._is_key_healthy(key_idx):
                    break
            if key_idx is not None and saw_retryable and self._is_key_healthy(key_idx):
                self._trip_key(key_idx)
        return None, "offline_deterministic"

    async def _call_openai_compatible_json(
        self, prompt: str, schema: type[T], system_instruction: str | None
    ) -> T:
        url = self.settings.fallback_openai_base_url.rstrip("/") + "/chat/completions"
        messages: list[dict[str, str]] = []
        if system_instruction:
            messages.append({"role": "system", "content": system_instruction})
        messages.append(
            {
                "role": "user",
                "content": (
                    f"{prompt}\n\nReturn ONLY valid JSON matching schema: "
                    f"{schema.model_json_schema()}"
                ),
            }
        )
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                url,
                headers={"Authorization": f"Bearer {self.settings.fallback_openai_api_key}"},
                json={
                    "model": self.settings.fallback_openai_model,
                    "messages": messages,
                    "response_format": {"type": "json_object"},
                    "temperature": 0.1,
                },
            )
            resp.raise_for_status()
            content = resp.json()["choices"][0]["message"]["content"]
            return schema.model_validate_json(content)
