from __future__ import annotations

import asyncio
import json
import logging
import re
import time
from collections.abc import Awaitable, Callable
from typing import Any

from fastapi import WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field

from app.schemas.pack import IndustryPack
from app.schemas.session import SessionIntelligenceReport, SessionRecord, TranscriptTurnCreate
from app.services.model_router import ModelRouter
from app.services.ws_hub import SessionBroadcastHub

logger = logging.getLogger(__name__)

_SAFETY_BYPASS_TERMS = frozenset(
    {
        "stop",
        "otp",
        "pin",
        "cvv",
        "allergy",
        "rash",
        "pain",
        "help",
        "psi",
        "loto",
        "bleed",
        "fever",
        "rok",
        "band",
    }
)
_SENTENCE_END_CHARS = (".", "?", "!", "؟", "۔")


def _clean_alpha_chars(text: str) -> str:
    return re.sub(r"[\s.,?!؟۔'\"()\[\]\-:;]+", "", text)


def is_hallucination_loop(text: str) -> bool:
    """Detect repetitive ASR silence hallucinations such as 'ایکس ایکس ایکس...'."""
    stripped = text.strip()
    if not stripped:
        return False
    tokens = [_clean_alpha_chars(w).lower() for w in stripped.split()]
    tokens = [t for t in tokens if t]
    if len(tokens) < 2:
        return False
    for idx in range(2, len(tokens)):
        if tokens[idx] == tokens[idx - 1] == tokens[idx - 2]:
            return True
    unique_tokens = set(tokens)
    if len(tokens) >= 4 and (len(unique_tokens) / len(tokens)) <= 0.35:
        return True
    if len(unique_tokens) == 1 and tokens[0] not in _SAFETY_BYPASS_TERMS:
        return True
    return False


def is_phantom_blip(text: str) -> bool:
    """Drop isolated 1-word silence hallucinations (e.g. 'سے', 'دی') unless safety-critical."""
    stripped = text.strip()
    if not stripped:
        return True
    if is_hallucination_loop(stripped):
        return True
    letters = _clean_alpha_chars(stripped)
    if not letters:
        return True
    words = [w for w in stripped.split() if w]
    lower = stripped.lower()
    if any(term in lower for term in _SAFETY_BYPASS_TERMS):
        return False
    return len(words) < 2 and len(letters) < 5


class UtteranceCoalescer:
    """Coalesce rapid Speechmatics RT fragments into complete speaker utterances."""

    def __init__(
        self,
        *,
        on_partial_async: Callable[[str, str], Awaitable[None]],
        on_final_async: Callable[[TranscriptTurnCreate], Awaitable[None]],
        flush_delay_sec: float = 1.35,
    ) -> None:
        self._on_partial_async = on_partial_async
        self._on_final_async = on_final_async
        self._flush_delay_sec = flush_delay_sec
        self._state_lock = asyncio.Lock()
        self._emit_lock = asyncio.Lock()
        self._speaker: str | None = None
        self._parts: list[str] = []
        self._start_ms = 0
        self._end_ms = 0
        self._flush_task: asyncio.Task[None] | None = None

    def _cancel_timer_locked(self) -> None:
        if self._flush_task is not None:
            self._flush_task.cancel()
            self._flush_task = None

    def _arm_timer_locked(self) -> None:
        self._cancel_timer_locked()
        task = asyncio.create_task(self._timer_flush())
        self._flush_task = task

    async def _timer_flush(self) -> None:
        try:
            await asyncio.sleep(self._flush_delay_sec)
            await self.flush_all()
        except asyncio.CancelledError:
            return

    def _pop_turn_locked(self) -> TranscriptTurnCreate | None:
        self._cancel_timer_locked()
        if not self._parts or not self._speaker:
            self._speaker = None
            self._parts = []
            self._start_ms = 0
            self._end_ms = 0
            return None
        combined = " ".join(self._parts).strip()
        turn = TranscriptTurnCreate(
            speaker=self._speaker,
            text=combined,
            start_ms=self._start_ms,
            end_ms=self._end_ms,
        )
        self._speaker = None
        self._parts = []
        self._start_ms = 0
        self._end_ms = 0
        return turn

    async def push_partial(self, text: str, speaker: str) -> None:
        clean = text.strip()
        if not clean or is_hallucination_loop(clean):
            return
        async with self._state_lock:
            if self._parts and self._speaker:
                self._arm_timer_locked()
                preview = " ".join([*self._parts, clean]).strip()
                preview_speaker = self._speaker
            else:
                preview = clean
                preview_speaker = speaker
        if is_hallucination_loop(preview):
            return
        await self._on_partial_async(preview, preview_speaker)

    async def push_final(self, turn: TranscriptTurnCreate) -> None:
        chunk = turn.text.strip()
        if not chunk or is_hallucination_loop(chunk):
            return
        pre_turn: TranscriptTurnCreate | None = None
        post_turn: TranscriptTurnCreate | None = None
        preview_text = ""
        preview_speaker = turn.speaker

        async with self._state_lock:
            if self._speaker and self._parts and turn.speaker != self._speaker:
                pre_turn = self._pop_turn_locked()

            if not self._parts:
                self._speaker = turn.speaker
                self._start_ms = turn.start_ms
                self._end_ms = turn.end_ms
                self._parts = [chunk]
            else:
                if self._parts[-1] != chunk:
                    self._parts.append(chunk)
                self._end_ms = max(self._end_ms, turn.end_ms)

            combined = " ".join(self._parts).strip()
            word_count = len([w for w in combined.split() if w])
            if combined.endswith(_SENTENCE_END_CHARS) and (
                word_count >= 2 or len(_clean_alpha_chars(combined)) >= 12
            ):
                post_turn = self._pop_turn_locked()
            else:
                preview_text = combined
                preview_speaker = self._speaker or turn.speaker
                self._arm_timer_locked()

        async with self._emit_lock:
            if pre_turn is not None and not is_phantom_blip(pre_turn.text):
                await self._on_final_async(pre_turn)
            if post_turn is not None and not is_phantom_blip(post_turn.text):
                await self._on_final_async(post_turn)

        if post_turn is None and preview_text:
            await self._on_partial_async(preview_text, preview_speaker)

    async def flush_all(self) -> None:
        async with self._state_lock:
            turn = self._pop_turn_locked()
        if turn is not None and not is_phantom_blip(turn.text):
            async with self._emit_lock:
                await self._on_final_async(turn)


class _SentimentOutput(BaseModel):
    overall_sentiment: str = "neutral"
    stress_score: float = Field(default=0.25, ge=0.0, le=1.0)
    topics: list[str] = Field(default_factory=list)
    summary_en: str = ""
    summary_ur: str = ""


async def analyze_session_intelligence(
    session: SessionRecord,
    pack: IndustryPack,
    model_router: ModelRouter,
) -> SessionIntelligenceReport:
    """Speechmatics-aware intelligence router: English-safe sentiment + Gemini Urdu sentiment."""
    pii_count = sum(t.pii_masked_count for t in session.turns)
    transcript_block = "\n".join(
        f"[{t.role_label}] {t.redacted_text}" for t in session.turns
    )
    if not transcript_block.strip():
        return SessionIntelligenceReport(
            session_id=session.session_id,
            overall_sentiment="neutral",
            stress_score=0.0,
            topics=[pack.industry],
            summary_en="No spoken turns recorded yet.",
            summary_ur="Abhi tak koi guftagu record nahi hui.",
            sentiment_engine="empty_session",
            pii_redacted_count=0,
        )

    prompt = (
        f"Analyze this {pack.name} ({session.language}) session transcript.\n"
        f"Alerts active: {[a.title for a in session.alerts]}\n"
        "Return overall_sentiment ('positive'|'neutral'|'negative'|'urgent'), stress_score (0..1), "
        "up to 4 concise topics, summary_en, and clear summary_ur in Roman Urdu/Urdu.\n\n"
        f"Transcript:\n{transcript_block}"
    )
    parsed, provider = await model_router.generate_structured(
        prompt,
        _SentimentOutput,
        tier="fast",
    )
    if parsed is not None:
        sentiment = parsed.overall_sentiment.lower()
        if sentiment not in {"positive", "neutral", "negative", "urgent"}:
            sentiment = "neutral"
        return SessionIntelligenceReport(
            session_id=session.session_id,
            overall_sentiment=sentiment,  # type: ignore[arg-type]
            stress_score=parsed.stress_score,
            topics=parsed.topics[:4] or [pack.industry],
            summary_en=parsed.summary_en,
            summary_ur=parsed.summary_ur,
            sentiment_engine=f"gemini_multilingual:{provider}",
            pii_redacted_count=pii_count,
        )

    # Deterministic multilingual fallback (never sends Urdu to Speechmatics Sentiment API)
    lower = transcript_block.lower()
    urgent_cues = ("allergy", "rash", "bukhar", "overbilling", "fraud", "veto", "96", "alarm")
    neg_cues = ("zyada", "galat", "problem", "issue", "missing", "penalty", "mushkil")
    has_hard_veto = session.hard_veto_active
    if has_hard_veto or any(c in lower for c in urgent_cues):
        sentiment = "urgent"
        stress = 0.82 if has_hard_veto else 0.64
    elif any(c in lower for c in neg_cues) or session.alerts:
        sentiment = "negative"
        stress = 0.55
    else:
        sentiment = "positive"
        stress = 0.18

    topics = [pack.short_name or pack.name]
    for alert in session.alerts[:3]:
        topics.append(alert.rule_code.replace("_", " ").title())

    return SessionIntelligenceReport(
        session_id=session.session_id,
        overall_sentiment=sentiment,
        stress_score=stress,
        topics=list(dict.fromkeys(topics))[:4],
        summary_en=(
            f"Captured {len(session.turns)} diarized turns under {pack.name} with "
            f"{len(session.alerts)} verification alert(s) and {pii_count} PII mask(s)."
        ),
        summary_ur=(
            f"{pack.short_name or pack.name} session mein {len(session.turns)} guftagu ke hissay "
            f"aur {len(session.alerts)} safety/compliance alerts record hue."
        ),
        sentiment_engine="urdu_safe_deterministic_router",
        pii_redacted_count=pii_count,
    )


def _extract_speaker_and_results(parsed: Any) -> tuple[str, list[Any]]:
    results = getattr(parsed, "results", None) or []
    speaker = "S1"
    if results:
        first_alt = (getattr(results[0], "alternatives", None) or [None])[0]
        if first_alt and getattr(first_alt, "speaker", None):
            speaker = str(first_alt.speaker)
    return speaker, results


def register_speechmatics_callbacks(
    *,
    sm_client: Any,
    loop: asyncio.AbstractEventLoop,
    pending_tasks: set[asyncio.Task[Any]],
    on_partial_async: Callable[[str, str], Awaitable[None]],
    on_final_async: Callable[[TranscriptTurnCreate], Awaitable[None]],
    is_closing: Callable[[], bool],
) -> tuple[Callable[[dict[str, Any]], None], Callable[[dict[str, Any]], None]]:
    """Register synchronous Speechmatics RT callbacks (required by speechmatics-rt>=1.3)."""
    from speechmatics.rt import ServerMessageType, TranscriptResult

    def _on_task_done(task: asyncio.Task[Any]) -> None:
        pending_tasks.discard(task)
        if not task.cancelled():
            exc = task.exception()
            if exc is not None:
                logger.warning("Speechmatics RT callback task failed: %s", exc)

    def _spawn(coro: Awaitable[Any]) -> None:
        if is_closing():
            if hasattr(coro, "close"):
                coro.close()  # type: ignore[union-attr]
            return
        task = asyncio.create_task(coro)
        pending_tasks.add(task)
        task.add_done_callback(_on_task_done)

    def _schedule(coro: Awaitable[Any]) -> None:
        if is_closing() or loop.is_closed():
            if hasattr(coro, "close"):
                coro.close()  # type: ignore[union-attr]
            return
        try:
            loop.call_soon_threadsafe(_spawn, coro)
        except RuntimeError:
            if hasattr(coro, "close"):
                coro.close()  # type: ignore[union-attr]

    @sm_client.on(ServerMessageType.ADD_PARTIAL_TRANSCRIPT)
    def _on_partial(message: dict[str, Any]) -> None:
        try:
            parsed = TranscriptResult.from_message(message)
            meta = getattr(parsed, "metadata", None)
            text = getattr(meta, "transcript", "") if meta else ""
            clean_text = text.strip()
            if not clean_text:
                return
            speaker, _ = _extract_speaker_and_results(parsed)
            _schedule(on_partial_async(clean_text, speaker))
        except Exception as exc:
            logger.warning("Failed to parse Speechmatics partial transcript: %s", exc)

    @sm_client.on(ServerMessageType.ADD_TRANSCRIPT)
    def _on_final(message: dict[str, Any]) -> None:
        try:
            parsed = TranscriptResult.from_message(message)
            meta = getattr(parsed, "metadata", None)
            text = getattr(meta, "transcript", "") if meta else ""
            clean_text = text.strip()
            if not clean_text:
                return
            speaker, results = _extract_speaker_and_results(parsed)
            start_ms = 0
            end_ms = 0
            if results:
                start_ms = int(float(getattr(results[0], "start_time", 0.0)) * 1000)
                end_ms = int(float(getattr(results[-1], "end_time", 0.0)) * 1000)
            turn = TranscriptTurnCreate(
                speaker=speaker,
                text=clean_text,
                start_ms=start_ms,
                end_ms=end_ms,
            )
            _schedule(on_final_async(turn))
        except Exception as exc:
            logger.warning("Failed to parse Speechmatics final transcript: %s", exc)

    return _on_partial, _on_final


async def _run_text_fallback_loop(
    websocket: WebSocket,
    on_final_turn: Callable[[TranscriptTurnCreate], Awaitable[None]],
    safe_send_json: Callable[[dict[str, Any]], Awaitable[None]],
) -> None:
    try:
        while True:
            msg = await websocket.receive()
            if msg.get("type") == "websocket.disconnect":
                break
            raw_text = msg.get("text")
            if raw_text:
                if raw_text == "ping":
                    await websocket.send_text("pong")
                    continue
                try:
                    data = json.loads(raw_text)
                except json.JSONDecodeError:
                    continue
                if data.get("type") == "text_turn" and data.get("text"):
                    await on_final_turn(
                        TranscriptTurnCreate(
                            speaker=str(data.get("speaker", "S1")),
                            text=str(data["text"]),
                            start_ms=int(data.get("start_ms", 0)),
                            end_ms=int(data.get("end_ms", 2000)),
                        )
                    )
                    await safe_send_json(
                        {"type": "turn_processed", "event_type": "turn_processed"}
                    )
    except (WebSocketDisconnect, asyncio.CancelledError):
        return


async def run_speechmatics_audio_proxy(
    *,
    websocket: WebSocket,
    session_id: str,
    language: str,
    pack: IndustryPack,
    speechmatics_api_key: str,
    ws_hub: SessionBroadcastHub,
    on_final_turn: Callable[[TranscriptTurnCreate], Awaitable[None]],
) -> None:
    """Bridge client PCM audio (or JSON text turns) into Speechmatics RT & live verification."""
    await websocket.accept()
    explicit_lang = "en" if language == "en" else "ur"  # Never "auto" for Urdu
    ws_open = True

    async def _safe_send_json(payload: dict[str, Any]) -> None:
        nonlocal ws_open
        if not ws_open:
            return
        try:
            await websocket.send_json(payload)
        except (WebSocketDisconnect, RuntimeError):
            ws_open = False

    if not speechmatics_api_key:
        await _safe_send_json(
            {
                "type": "rt_status",
                "event_type": "rt_status",
                "connected": False,
                "status": "text_fallback_ready",
                "language": explicit_lang,
                "message": "SPEECHMATICS_API_KEY not configured; JSON text_turn frames active.",
            }
        )
        await _run_text_fallback_loop(websocket, on_final_turn, _safe_send_json)
        return

    from speechmatics.rt import (
        AsyncClient,
        AudioEncoding,
        AudioFormat,
        TranscriptionConfig,
    )

    vocab_payload = [
        {"content": v.content, **({"sounds_like": v.sounds_like} if v.sounds_like else {})}
        for v in pack.additional_vocab[:1000]
    ]
    conf = TranscriptionConfig(
        model="enhanced",
        language=explicit_lang,
        diarization="speaker",
        max_delay=2.0,
        enable_partials=True,
        audio_filtering_config={"volume_threshold": 3.5},
        transcript_filtering_config={"remove_disfluencies": True},
        additional_vocab=vocab_payload or None,
    )
    audio_format = AudioFormat(
        encoding=AudioEncoding.PCM_S16LE,
        sample_rate=16000,
        chunk_size=1024,
    )

    loop = asyncio.get_running_loop()
    pending_tasks: set[asyncio.Task[Any]] = set()
    closing = False

    async def _handle_partial(text: str, speaker: str) -> None:
        await _safe_send_json(
            {
                "type": "partial_transcript",
                "event_type": "partial_transcript",
                "text": text,
                "speaker": speaker,
                "payload": {"text": text, "speaker": speaker},
            }
        )
        await ws_hub.broadcast_event(
            session_id,
            {
                "seq": 0,
                "session_id": session_id,
                "event_type": "partial_transcript",
                "timestamp_ms": int(time.time() * 1000),
                "payload": {"text": text, "speaker": speaker},
            },
        )

    coalescer = UtteranceCoalescer(
        on_partial_async=_handle_partial,
        on_final_async=on_final_turn,
        flush_delay_sec=1.35,
    )

    try:
        async with AsyncClient(api_key=speechmatics_api_key) as sm_client:
            register_speechmatics_callbacks(
                sm_client=sm_client,
                loop=loop,
                pending_tasks=pending_tasks,
                on_partial_async=coalescer.push_partial,
                on_final_async=coalescer.push_final,
                is_closing=lambda: closing,
            )
            session_started = False
            try:
                await sm_client.start_session(
                    transcription_config=conf,
                    audio_format=audio_format,
                )
                session_started = True
                await _safe_send_json(
                    {
                        "type": "rt_status",
                        "event_type": "rt_status",
                        "connected": True,
                        "status": "speechmatics_connected",
                        "language": explicit_lang,
                        "vocab_count": len(vocab_payload),
                    }
                )
                while True:
                    msg = await websocket.receive()
                    if msg.get("type") == "websocket.disconnect":
                        break
                    if msg.get("bytes"):
                        await sm_client.send_audio(msg["bytes"])
                    elif msg.get("text"):
                        raw_text = msg["text"]
                        if raw_text == "ping":
                            await websocket.send_text("pong")
                            continue
                        try:
                            data = json.loads(raw_text)
                        except json.JSONDecodeError:
                            continue
                        if data.get("type") == "text_turn" and data.get("text"):
                            await on_final_turn(
                                TranscriptTurnCreate(
                                    speaker=str(data.get("speaker", "S1")),
                                    text=str(data["text"]),
                                    start_ms=int(data.get("start_ms", 0)),
                                    end_ms=int(data.get("end_ms", 2000)),
                                )
                            )
                            await _safe_send_json(
                                {"type": "turn_processed", "event_type": "turn_processed"}
                            )
            except (WebSocketDisconnect, asyncio.CancelledError):
                ws_open = False
            finally:
                closing = True
                if session_started:
                    try:
                        await asyncio.wait_for(sm_client.stop_session(), timeout=5.0)
                    except Exception as stop_exc:
                        logger.warning("Speechmatics stop_session warning: %s", stop_exc)
                try:
                    await coalescer.flush_all()
                except Exception as flush_exc:
                    logger.warning("Speechmatics coalescer flush warning: %s", flush_exc)
                if pending_tasks:
                    for task in list(pending_tasks):
                        task.cancel()
                    await asyncio.gather(*list(pending_tasks), return_exceptions=True)
                    pending_tasks.clear()
    except (WebSocketDisconnect, asyncio.CancelledError):
        ws_open = False
    except Exception as exc:
        logger.exception("Speechmatics RT proxy failure for session %s: %s", session_id, exc)
        await _safe_send_json(
            {
                "type": "rt_status",
                "event_type": "rt_status",
                "connected": False,
                "status": "error",
                "language": explicit_lang,
                "error": str(exc),
            }
        )
        await _run_text_fallback_loop(websocket, on_final_turn, _safe_send_json)
