from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


def test_phase2_replay_all_packs_ws_upload_qa_tts_and_pdf(tmp_path: Path) -> None:
    settings = Settings(_env_file=None, local_data_dir=str(tmp_path))
    app = create_app(settings_override=settings)

    with TestClient(app) as client:
        # 1. Interactive Replay across all 4 compiled Industry Packs
        for pack_id in ("healthcare-pk", "banking-sbp", "field-ops", "legal-civic"):
            s_resp = client.post("/api/sessions/", json={"pack_id": pack_id, "language": "ur"})
            assert s_resp.status_code == 201
            sid = s_resp.json()["session_id"]

            r_resp = client.post(f"/api/sessions/{sid}/replay")
            assert r_resp.status_code == 200
            data = r_resp.json()
            assert data["hard_veto_active"] is True
            assert data["accessible_summary"] is not None
            assert len(data["accessible_summary"]["cards"]) >= 3
            assert len(data["agent_trace"]) >= 2

            # Intelligence & PDF verification on replayed session
            intel = client.post(f"/api/sessions/{sid}/intelligence")
            assert intel.status_code == 200
            assert intel.json()["overall_sentiment"] in {"urgent", "negative", "neutral", "positive"}

            pdf = client.get(f"/api/sessions/{sid}/dossier.pdf")
            assert pdf.status_code == 200
            assert pdf.headers["content-type"] == "application/pdf"
            assert pdf.content.startswith(b"%PDF-")

        # 2. WebSocket events catch-up + live push + multipart evidence upload + QA + TTS
        s2 = client.post("/api/sessions/", json={"pack_id": "healthcare-pk", "language": "ur"})
        sid2 = s2.json()["session_id"]

        with client.websocket_connect(f"/ws/sessions/{sid2}/events?after_seq=0") as ws:
            first_ev = ws.receive_json()
            assert first_ev["seq"] == 1
            assert first_ev["event_type"] == "session_started"

            # Upload text prescription evidence via multipart /evidence/upload
            up = client.post(
                f"/api/sessions/{sid2}/evidence/upload",
                files={"file": ("parchi.txt", b"Rx: Tab Augmentin 625mg BD", "text/plain")},
            )
            assert up.status_code == 200
            assert up.json()["evidence"][0]["extracted_fields"]["dosage_mg"] == 625.0

            live_ev = ws.receive_json()
            assert live_ev["seq"] == 2
            assert live_ev["event_type"] == "evidence_ingested"

        # Stream a turn via /ws/sessions/{id}/audio JSON text_turn fallback
        with client.websocket_connect(f"/ws/sessions/{sid2}/audio") as audio_ws:
            status_msg = audio_ws.receive_json()
            assert status_msg["event_type"] == "rt_status"
            audio_ws.send_json(
                {
                    "type": "text_turn",
                    "speaker": "S1",
                    "text": "Calamox 625mg aur penicillin allergy check kar li.",
                    "start_ms": 500,
                    "end_ms": 2500,
                }
            )
            ack = audio_ws.receive_json()
            assert ack["event_type"] == "turn_processed"

        sess_after = client.get(f"/api/sessions/{sid2}").json()
        assert len(sess_after["turns"]) == 1
        assert sess_after["hard_veto_active"] is True

        # Grounded Q&A (in-domain vs off-topic abstention)
        qa_ok = client.post(
            f"/api/sessions/{sid2}/qa",
            json={"question": "Why are Augmentin and Calamox blocked for penicillin allergy?"},
        )
        assert qa_ok.status_code == 200
        assert qa_ok.json()["grounded"] is True

        qa_off = client.post(
            f"/api/sessions/{sid2}/qa",
            json={"question": "What is the orbital velocity of Saturn rings?"},
        )
        assert qa_off.status_code == 200
        assert qa_off.json()["requires_human_review"] is True

        # Accessibility + TTS fallback
        acc = client.post(f"/api/sessions/{sid2}/accessibility")
        assert acc.status_code == 200
        tts = client.post(f"/api/sessions/{sid2}/tts", json={"text": ""})
        assert tts.status_code == 200
        assert tts.json()["mode"] == "client_speech_synthesis"
