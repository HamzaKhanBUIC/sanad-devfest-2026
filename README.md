# Sanad (سند)

**Hear the slip. Stop the harm.**

Sanad is a counter-to-citizen verification platform. Staff at clinics, banks, and work sites run Sanad at the service desk to cross-check spoken Urdu and English against paper slips, stop dangerous mistakes immediately, and hand the citizen a free verified Urdu Safety Receipt on their phone with no sign in.

| For judges | Link |
|---|---|
| Demo video | [Watch Demo Video (Google Drive, 1080p)](https://drive.google.com/file/d/137nTizJS89VzyTuqVr54HE2RJOL5Nsxh/view?usp=drivesdk) |
| Live app | https://sanad-web-p26tplbrua-uc.a.run.app |
| Try a desk (PIN is 1234) | https://sanad-web-p26tplbrua-uc.a.run.app/portal/healthcare-pk (user: dr.ayesha) |
| Live API health | https://sanad-api-p26tplbrua-uc.a.run.app/readyz |
| Google A2A Agent Card | https://sanad-api-p26tplbrua-uc.a.run.app/.well-known/agent-card.json |

**How the B2B2C model works:** regulated institutions (clinics, pharmacies, banks, plant sites, civic desks) deploy Sanad on their counter desk, and every check automatically generates a free QR-linked Urdu Safety Receipt for the citizen.

**Try it in 30 seconds:** open the live app, press **Run Real Live Check** on the homepage, then **Open Phone Card**.

---

## Demo Video & Live Product Tour

[![Sanad DevFest Pakistan 2026 Demo Video Preview](docs/screenshots/home-hero.png)](https://drive.google.com/file/d/137nTizJS89VzyTuqVr54HE2RJOL5Nsxh/view?usp=drivesdk)

**[Watch Sanad_DevFest2026_Demo.mp4 (2m 14s, 1080p)](https://drive.google.com/file/d/137nTizJS89VzyTuqVr54HE2RJOL5Nsxh/view?usp=drivesdk)**

| Platform Surface | Live Screenshot |
|---|---|
| **Editorial Homepage & Mission** (`/`) | **Interactive Live Check on Homepage** (`Run Real Live Check`) |
| ![Editorial Homepage & Mission](docs/screenshots/home-hero.png) | ![Interactive Live Check on Homepage](docs/screenshots/home-demo-live.png) |
| **Healthcare OPD & DRAP Safety Desk** (`/portal/healthcare-pk`) | **Zero-Literacy Citizen Urdu Phone Card** (`/card/[id]`) |
| ![Healthcare OPD & DRAP Safety Desk](docs/screenshots/portal-healthcare.png) | ![Zero-Literacy Citizen Urdu Phone Card](docs/screenshots/citizen-card.png) |
| **SBP Banking, Fintech & Fraud Desk** (`/portal/banking-sbp`) | **Industrial Field Safety & PTW SCADA Desk** (`/portal/field-ops`) |
| ![SBP Banking, Fintech & Fraud Desk](docs/screenshots/portal-banking.png) | ![Industrial Field Safety & PTW SCADA Desk](docs/screenshots/portal-field.png) |
| **No-Code Sector Pack Studio** (`/studio`) | **Evaluation Lab: 24/24 RAG & Tesla T4 QLoRA** (`/eval`) |
| ![No-Code Sector Pack Studio](docs/screenshots/studio.png) | ![Evaluation Lab: 24/24 RAG & Tesla T4 QLoRA](docs/screenshots/eval.png) |

---

*DevFest Pakistan 2026 Buildathon, Agents of Change. Technical details follow below.*
Sanad turns high-stakes Urdu-English ("Urdish") spoken interactions and physical paper evidence into cryptographically verifiable compliance decisions, regulator-grounded citations, and zero-literacy accessible citizen guidance across web, mobile, and agent-to-agent (A2A) protocols.

---

## Live Deployment (Google Cloud Run, `gdp-event-tnfkxw`)

| Service | Live URL | Purpose |
|---|---|---|
| **Web Platform & Sector Portals** | https://sanad-web-p26tplbrua-uc.a.run.app | Multi-sector institutional desks, Pack Studio (`/studio`), Evaluation Lab (`/eval`), Audit Timeline (`/session/[id]`), and Citizen Care Cards (`/card/[id]`) |
| **FastAPI Backend API** | https://sanad-api-p26tplbrua-uc.a.run.app | Real-time WebSocket proxy, 3-Tier Neuro-Symbolic Verifier, Hybrid RAG, SHA-256 audit ledger, PDF dossier engine, and Urdu TTS |
| **Interactive API Docs (Swagger)** | https://sanad-api-p26tplbrua-uc.a.run.app/docs | OpenAPI 3 specification for all session, pack, RAG, benchmark, and audit endpoints |
| **Readiness & Telemetry Probe** | https://sanad-api-p26tplbrua-uc.a.run.app/readyz | Live Firestore backend status, ModelRouter tier/key health, token telemetry, and Speechmatics readiness |
| **Google A2A v1.0 Agent Card** | https://sanad-api-p26tplbrua-uc.a.run.app/.well-known/agent-card.json | Discoverable Agent-to-Agent v1.0 capability card for external agent interop |

---

## Dynamic Multi-Sector Institutional Portals

Every industry pack compiles into a dedicated institutional desk with sector-specific rules, domain vocabulary, RAG knowledge base, and operator workflow. All portals use demo operator credentials (`username` / `1234`) shown directly on the sign-in screen for rapid judge verification.

| Sector Portal | Direct Live URL | Demo Credentials | Domain & Compliance Scope |
|---|---|---|---|
| **Pakistani OPD & DRAP Clinical Desk** | https://sanad-web-p26tplbrua-uc.a.run.app/portal/healthcare-pk | `dr.ayesha` / `1234` | Brand-to-generic duplicate detection (DRAP), allergy hard vetoes, prescription VLM OCR vs. spoken dosage |
| **SBP Banking, Fintech & Fraud Terminal** | https://sanad-web-p26tplbrua-uc.a.run.app/portal/banking-sbp | `sbp.officer` / `1234` | SBP Schedule of Charges checks, hidden fee contradictions, 7-day cooling-off disclosure, OTP/fraud hard gates |
| **Industrial Field Inspection, Solar & PTW SCADA** | https://sanad-web-p26tplbrua-uc.a.run.app/portal/field-ops | `eng.bilal` / `1234` | Permit-to-Work (PTW) checklists, LOTO & numeric safety thresholds, field meter/slip VLM verification |
| **Civic, NEPRA & NCCIA Statutory Registry** | https://sanad-web-p26tplbrua-uc.a.run.app/portal/legal-civic | `adv.sana` / `1234` | Statutory clause verification, NEPRA billing disputes, NCCIA cybercrime/notice escalation pathways |
| **Agriculture & Mandi Shield** *(Live Custom Pack)* | https://sanad-web-p26tplbrua-uc.a.run.app/portal/agri-mandi | `agri-mandi.ops` / `1234` | Compiled live via Pack Studio (`/studio`) for mandi pricing, commission caps, and seed/fertilizer receipts |
| **PTA Telecom & SIM Shield** *(6th Sector Blueprint)* | https://sanad-web-p26tplbrua-uc.a.run.app/portal/telecom-pta | `telecom-pta.ops` / `1234` | 6th sector blueprint in Pack Studio (`/studio`) for PTA SIM biometric verification, billing disputes, and scam blocks |
| **Citizen Accessibility Care Card** | `https://sanad-web-p26tplbrua-uc.a.run.app/card/[id]` | *Public Citizen Link* | Zero-literacy Urdu/English pictorial cards, `Large Text` toggle, Urdu Gemini-TTS audio, WhatsApp Caregiver Share, Deaf captions, and one-tap Official Helpline `tel:` escalation |

---

## System Architecture

```mermaid
flowchart LR
    A["Bilingual Voice Stream (Speechmatics RT ur/en) + Gemini VLM OCR"] --> B["Deterministic PII Redaction (CNIC / Phone / Account Masking)"]
    B --> C["Tier-1 Deterministic Python Verifier (Hard Veto Gates, Thresholds, Spoken vs. Doc Diff)"]
    C --> D["Tier-2 Pack-Isolated Hybrid RAG (Firestore 768-dim Vector + BM25 RRF + Dynamic ICL)"]
    D --> E["Tier-3 HITL Escalation (< 0.72 Confidence) + Stateless Grounding Critic (Max 2 Loops)"]
    E --> F["SHA-256 Tamper-Evident Audit Chain + Monotonic WebSocket Seq Hub"]
    F --> G["PDF Audit Dossier + Zero-Literacy Urdu Care Card & TTS + Google A2A v1.0"]
```

### Key Architectural Guarantees
- **Bilingual Real-Time Speech (`ur`/`en`):** Built on `speechmatics-rt` with explicit Urdu (`ur`) language pinning (never `language: "auto"` for Urdu) and Urdu-safe sentiment routing through Gemini Flash rather than English-only sentiment APIs.
- **Deterministic Safety First:** Safety and regulatory vetoes never rely on LLM prompts alone. Tier-1 Python evaluators inspect transcripts and VLM-extracted document fields to enforce `hard_veto = True` before synthesis.
- **Strict Pack Isolation:** Hybrid RAG pre-filters by `pack_id` prior to Reciprocal Rank Fusion (RRF), stores `embedding_model`, `embedding_version`, and `content_sha256` on every chunk, and raises `REQUIRES_HUMAN_REVIEW` when confidence drops below `0.72`.
- **Stateless Grounding Critic:** Caps verification loops (`MAX_VERIFICATION_LOOPS = 2`) to guarantee a citizen Care Card can never soften or contradict an active `hard_veto`.
- **Cryptographic Auditability:** Every transcript turn, evidence upload, Tier-1 alert, human review decision, and synthesized summary is chained with SHA-256 (`prev_hash -> event_hash`), stamped with monotonic `seq` for WebSocket reconnect catch-up, and verifiable on demand via `/api/sessions/{id}/audit/verify` and exportable as a signed-chain PDF dossier (`/dossier.pdf`).

---

## Measured Benchmarks

All metrics below are directly measured from the live benchmark harness (`/eval` and `ml-training/`).

### 1. 24-Case Golden RAG & Isolation Benchmark

| Metric | Measured Result |
|---|---|
| **Overall Suite Pass Rate** | **`24 / 24 PASS`** |
| **RAG Recall@3** | **`100%`** |
| **Cross-Pack Isolation Rate** | **`100%`** |
| **Out-of-Domain Abstention Precision** | **`100%`** |
| **Dynamic ICL Exemplars Loaded** | **`25` Urdish few-shot exemplars** |

### 2. Live Google Colab Tesla T4 GPU Fine-Tuning (`QLoRA + rsLoRA`)

Fine-tuned `Qwen/Qwen2.5-3B-Instruct` on `1,520` disjoint Urdu-English compliance rows (`1,200` train / `160` validation / `160` held-out test), updating `1.903%` trainable parameters in `896.6s` on an NVIDIA Tesla T4 GPU.

| Metric (Held-Out `160`-Row Test Set) | Base `Qwen2.5-3B-Instruct` | Fine-Tuned `Sanad-Urdish-QLoRA` | Delta |
|---|---|---|---|
| **Strict JSON Validity** | `74.4%` | **`91.9%`** | **`+17.5 pp`** |
| **Status Accuracy** | `0.0%` | **`78.8%`** | **`+78.8 pp`** |
| **Status Macro-F1** | `0.0%` | **`50.8%`** | **`+50.8 pp`** |
| **Hard-Veto Recall** | `0.0%` | **`72.7%`** | **`+72.7 pp`** *(remaining gap closed deterministically by Tier-1 Python hard gates)* |

**Per-Pack Status Macro-F1 (Fine-Tuned):** `field-ops` `70.7%` | `healthcare-pk` `62.5%` | `banking-sbp` `61.5%` | `legal-civic` `55.4%`

**Adapter & Artifact Backup (Google Drive):** Folder `Sanad-Urdish-QLoRA` (`17boWMmHKvbk1HDqECQcDTLArjg4wPIj8`), reproducible notebook and scripts in `ml-training/Sanad_Urdish_QLoRA_Colab.ipynb` and `ml-training/colab_train_urdish_lora.py`.

---

## Google Cloud Credits & Infrastructure Proof

Deployed and verified live under Google Cloud project **`gdp-event-tnfkxw`** in region **`us-central1`**:

| Google Cloud Service | Resource / Configuration |
|---|---|
| **Cloud Run (Web)** | `sanad-web` (`1Gi` RAM, `1` vCPU, `NEXT_PUBLIC_API_URL` bound to `sanad-api`) |
| **Cloud Run (API)** | `sanad-api` (`2Gi` RAM, `2` vCPU, `--timeout=3600`, `--session-affinity` for live WebSockets, `STORAGE_BACKEND=firestore`) |
| **Cloud Firestore (Native)** | `(default)` database in `us-central1` + composite 768-dim cosine vector index **`CICAgOjXh4EK`** (pre-filtered on `pack_id`) |
| **Cloud Storage (GCS)** | `gs://gdp-event-tnfkxw-sanad-media` (uniform bucket-level access for uploaded evidence & sample scans) |
| **Artifact Registry** | `us-central1-docker.pkg.dev/gdp-event-tnfkxw/sanad` (`sanad-api:latest`, `sanad-web:latest`) |
| **Vertex AI & Gemini API Pool** | Multi-key `ModelRouter` with Vertex AI / Gemini Flash + Embeddings + Gemini-TTS failover and token telemetry |
| **Speechmatics RT** | Real-time bilingual (`ur`/`en`) diarized WebSocket transcription proxy |

### Reproducible 1-Command Cloud Deployment

```powershell
.\deploy_gcp_full.ps1 -ProjectId <PROJECT_ID>
```

This script verifies billing, enables all 7 required GCP APIs, provisions Artifact Registry, Firestore Native + composite vector index, GCS media bucket, IAM bindings, builds and deploys `sanad-api` and `sanad-web` via Cloud Build, updates CORS origins, and validates `/readyz` and `/.well-known/agent-card.json`.

---

## Monorepo Layout

- `backend/`, FastAPI + Google ADK + `google-genai` + Speechmatics RT WebSocket proxy + 3-Tier Verifier + Hybrid Vector/BM25 RAG + SHA-256 Audit Chain + ReportLab PDF Dossier + A2A v1.0 endpoint
- `web/`, Next.js 16 (App Router) Institutional Sector Portals, Pack Studio (`/studio`), Evaluation Lab (`/eval`), Audit Session Viewer (`/session/[id]`), and Citizen Care Card (`/card/[id]`)
- `mobile/`, Expo SDK 55+ (`expo-audio`, `expo-image-picker`, `expo-speech`) Field & Accessibility Companion connected by default to the live Cloud Run backend (`https://sanad-api-p26tplbrua-uc.a.run.app`) with local LAN override, Deaf Large Captions, RTL Urdu Care Card, Official Helpline `tel:` dialer, Sample PNG VLM scan, and SHA-256 chain verifier
- `shared/`, Compiled Pakistani Industry Packs (`healthcare-pk`, `banking-sbp`, `field-ops`, `legal-civic`), sample PNG evidence scans, and brand config (`shared/brand.json`)
- `ml-training/`, Disjoint Urdish dataset generator, QLoRA + rsLoRA training pipeline, and Colab automation scripts
- `docs/screenshots/`, Verified 1080p screenshots captured from the live Cloud Run deployment

---

## Local Development & Verification Gates

### 1. Backend (`backend/`, Python 3.12 + `uv`)
```powershell
Set-Location backend
Copy-Item .env.example .env   # Configure SPEECHMATICS_API_KEY and GEMINI_API_KEYS (offline deterministic mode also works)
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### 2. Web Platform (`web/`, Next.js 16)
```powershell
Set-Location web
npm install
npm run dev
# Opens http://127.0.0.1:3000
```

### 3. Mobile Companion (`mobile/`, Expo SDK 55+)
```powershell
Set-Location mobile
npm install
npx expo start
# Connects directly to https://sanad-api-p26tplbrua-uc.a.run.app by default; override via Connected Server or EXPO_PUBLIC_API_URL
```

### Verification Gates
```powershell
# Backend tests & lint
Set-Location backend; .\.venv\Scripts\python.exe -m pytest -v; .\.venv\Scripts\ruff.exe check app tests

# Web production build
Set-Location web; npm run build

# Mobile TypeScript check
Set-Location mobile; npx tsc --noEmit
```
