from __future__ import annotations

from pathlib import Path

from httpx import ASGITransport, AsyncClient

from app.config import Settings
from app.main import create_app


async def test_end_to_end_api_packs_session_contradiction_and_audit(tmp_path: Path) -> None:
    settings = Settings(_env_file=None, local_data_dir=str(tmp_path))
    app = create_app(settings_override=settings)

    async with app.router.lifespan_context(app):
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            health = await client.get("/healthz")
            assert health.status_code == 200
            assert health.json()["status"] == "ok"

            ready = await client.get("/readyz")
            assert ready.status_code == 200
            assert ready.json()["storage"]["pack_count"] == 4

            brand = await client.get("/api/brand")
            assert brand.status_code == 200
            assert "name" in brand.json()

            packs_resp = await client.get("/api/packs/")
            assert packs_resp.status_code == 200
            pack_ids = {p["pack_id"] for p in packs_resp.json()}
            assert pack_ids == {"healthcare-pk", "banking-sbp", "field-ops", "legal-civic"}

            # Live Pack Studio: create Pack #5 + ingest custom policy + search RAG
            custom_resp = await client.post(
                "/api/packs/",
                json={
                    "pack_id": "custom-logistics",
                    "name": "Cold-Chain Logistics Audit",
                    "industry": "Logistics",
                    "speaker_roles": {"S1": "Dispatcher", "S2": "Driver"},
                },
            )
            assert custom_resp.status_code == 201

            pol_resp = await client.post(
                "/api/packs/custom-logistics/policies",
                json={
                    "doc_id": "cold_chain_sop",
                    "title": "Cold Chain SOP",
                    "content": "# Cold Chain Rule\nVaccine containers must stay between 2C and 8C at all times.",
                },
            )
            assert pol_resp.status_code == 200
            assert pol_resp.json()["chunks_indexed"] >= 1

            rag_resp = await client.post(
                "/api/packs/custom-logistics/rag/search",
                json={"query": "Vaccine container 2C 8C temperature", "top_k": 2},
            )
            assert rag_resp.status_code == 200
            assert rag_resp.json()["citations"][0]["doc_id"] == "cold_chain_sop"

            # Full Banking SBP Session Flow + Spoken vs Document Contradiction + seq catchup + SHA-256 verify
            sess_resp = await client.post(
                "/api/sessions/",
                json={"pack_id": "banking-sbp", "language": "ur", "operator_name": "Ayesha"},
            )
            assert sess_resp.status_code == 201
            session_id = sess_resp.json()["session_id"]

            turn_resp = await client.post(
                f"/api/sessions/{session_id}/turns",
                json={
                    "speaker": "S1",
                    "text": "Zero processing fee hai aur CNIC 35202-1234567-1 par 18 percent markup hai.",
                    "start_ms": 1200,
                    "end_ms": 4800,
                },
            )
            assert turn_resp.status_code == 200
            assert "[REDACTED_CNIC]" in turn_resp.json()["turns"][0]["redacted_text"]

            ev_resp = await client.post(
                f"/api/sessions/{session_id}/evidence",
                json={
                    "doc_type": "bank_fee_schedule",
                    "title": "Official Fee Schedule",
                    "extracted_fields": {"processing_fee_pct": 3.5, "apr_pct": 24.0},
                    "raw_text": "Processing fee 3.5%, APR 24%",
                },
            )
            assert ev_resp.status_code == 200
            ev_data = ev_resp.json()
            assert ev_data["hard_veto_active"] is True
            assert ev_data["status"] == "hard_veto"
            assert any(
                a["rule_code"] == "SPOKEN_VS_DOC_PROCESSING_FEE_PCT" for a in ev_data["alerts"]
            )

            # Reconnect catch-up feed using after_seq=1
            events_resp = await client.get(f"/api/sessions/{session_id}/events?after_seq=1")
            assert events_resp.status_code == 200
            seqs = [e["seq"] for e in events_resp.json()]
            assert seqs[0] == 2
            assert seqs == list(range(2, seqs[-1] + 1))

            # Supervisor HITL review + SHA-256 Audit Verification
            hr_resp = await client.post(
                f"/api/sessions/{session_id}/human-review",
                json={
                    "reviewer": "Branch Compliance Manager",
                    "decision": "confirmed_veto",
                    "notes": "Blocked until fee schedule discrepancy resolved.",
                },
            )
            assert hr_resp.status_code == 200
            assert hr_resp.json()["status"] == "hard_veto"

            verify_resp = await client.get(f"/api/sessions/{session_id}/audit/verify")
            assert verify_resp.status_code == 200
            verify_data = verify_resp.json()
            assert verify_data["valid"] is True
            assert verify_data["event_count"] >= 4
