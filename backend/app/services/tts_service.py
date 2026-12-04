from __future__ import annotations

import io
import wave

from google.genai import types

from app.services.model_router import ModelRouter


def _ensure_wav_bytes(raw_audio: bytes, sample_rate: int = 24000) -> bytes:
    if raw_audio.startswith(b"RIFF"):
        return raw_audio
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(raw_audio)
    return buf.getvalue()


async def synthesize_urdu_speech(
    text: str,
    model_router: ModelRouter,
    *,
    voice_name: str = "Kore",
) -> tuple[bytes | None, str]:
    """Generate audio via Gemini-TTS when available, otherwise signal client speech fallback."""
    if not text.strip():
        return None, "client_speech_synthesis"

    config = types.GenerateContentConfig(
        response_modalities=["AUDIO"],
        speech_config=types.SpeechConfig(
            voice_config=types.VoiceConfig(
                prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name=voice_name)
            )
        ),
    )

    for _label, key_idx, client in model_router._iter_clients():
        try:
            response = await client.aio.models.generate_content(
                model="gemini-2.5-flash-preview-tts",
                contents=text,
                config=config,
            )
            candidates = getattr(response, "candidates", None) or []
            for cand in candidates:
                content = getattr(cand, "content", None)
                parts = getattr(content, "parts", None) or []
                for part in parts:
                    inline = getattr(part, "inline_data", None)
                    if inline and getattr(inline, "data", None):
                        wav_bytes = _ensure_wav_bytes(bytes(inline.data))
                        return wav_bytes, "gemini_tts"
        except Exception as exc:
            if key_idx is not None and model_router._is_retryable_error(exc):
                model_router._trip_key(key_idx)
            continue

    return None, "client_speech_synthesis"
