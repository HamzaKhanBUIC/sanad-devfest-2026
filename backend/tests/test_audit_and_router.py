from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace

from pydantic import BaseModel

from app.config import Settings
from app.services.audit_chain import verify_audit_chain
from app.services.model_router import ModelRouter
from app.storage.local_sqlite import LocalSQLiteRepository


async def test_audit_chain_detects_tampering(tmp_path: Path) -> None:
    storage = LocalSQLiteRepository(data_dir=tmp_path)
    await storage.init()
    try:
        await storage.append_event("s1", "session_started", {"pack_id": "healthcare-pk"})
        await storage.append_event("s1", "transcript_turn", {"text": "Calamox 625mg"})
        await storage.append_event("s1", "tier1_alert", {"rule_code": "DUPLICATE_GENERIC"})

        events = await storage.get_events("s1")
        ok = verify_audit_chain("s1", events)
        assert ok.valid is True
        assert ok.event_count == 3

        # Tamper with event #2 payload
        tampered = [e.model_copy(deep=True) for e in events]
        tampered[1].payload["text"] = "Tampered Medication"
        bad = verify_audit_chain("s1", tampered)
        assert bad.valid is False
        assert bad.broken_seq == 2
    finally:
        await storage.close()


class _DemoAnswer(BaseModel):
    answer: str


async def test_model_router_key_pool_failover() -> None:
    calls: list[str] = []

    class _FakeModels:
        def __init__(self, key: str) -> None:
            self.key = key

        async def generate_content(self, **_kwargs):
            calls.append(self.key)
            if self.key == "bad-secret-key-1":
                raise RuntimeError("429 RESOURCE_EXHAUSTED quota exceeded")
            return SimpleNamespace(parsed=_DemoAnswer(answer="ok"), text='{"answer":"ok"}')

    class _FakeClient:
        def __init__(self, api_key: str = "", **_kwargs) -> None:
            self.aio = SimpleNamespace(models=_FakeModels(api_key))

    settings = Settings(gemini_api_keys="bad-secret-key-1,good-secret-key-2")
    router = ModelRouter(settings, cooldown_seconds=120.0, gemini_client_factory=_FakeClient)

    parsed, provider = await router.generate_structured("test prompt", _DemoAnswer)
    assert parsed is not None
    assert parsed.answer == "ok"
    assert provider == "gemini_key_#2"
    assert calls == ["bad-secret-key-1", "good-secret-key-2"]

    status_info = router.status()
    assert status_info["healthy_gemini_keys"] == 1
    assert status_info["total_gemini_keys"] == 2
    assert "bad-secret-key-1" not in str(status_info)
    assert "good-secret-key-2" not in str(status_info)
