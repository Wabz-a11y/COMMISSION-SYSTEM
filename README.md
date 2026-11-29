# Dejury — Advocates Complaints Commission (ACC) Digital Complaints & Case Management Platform

**Dejury** is a dual-portal digital justice platform built for the **Advocates Complaints Commission (ACC)**, a statutory department within the **Office of the Attorney General & Department of Justice, Republic of Kenya**, established in 1989 under **Section 53 of the Advocates Act (Cap. 16, Laws of Kenya)**.

It digitizes the full lifecycle of a complaint of professional misconduct against an advocate — from online lodging and evidence upload, through Registry, Review & Investigation, In-House ADR (IHADR) and Tribunal Prosecution — and assists both citizens and State Counsel with two cooperating AI agents, **Juri Citizen** and **Juri Counsel**.

> [!IMPORTANT]
> This repository is an **MVP**. The AI agents currently call a **cloud LLM API (Google Gemini)** for convenience and speed of delivery. For production use with real complainant data, we **strongly recommend switching to a locally hosted model** (see [Data Privacy & AI Model Hosting](#8-data-privacy--ai-model-hosting-recommendation)). The platform already supports this through configuration.

---

## Table of Contents

1. [Problem Statement](#1-problem-statement)
2. [Solution Statement](#2-solution-statement)
3. [System Architecture](#3-system-architecture)
4. [AI Agents & Models](#4-ai-agents--models)
5. [Key Features](#5-key-features)
6. [Security Implementation](#6-security-implementation)
7. [Data Privacy & Data Retention](#7-data-privacy--data-retention)
8. [Data Privacy & AI Model Hosting Recommendation](#8-data-privacy--ai-model-hosting-recommendation)
9. [Known Limitations & Hardening Roadmap](#9-known-limitations--hardening-roadmap)
10. [Repository Structure & Tech Stack](#10-repository-structure--tech-stack)
11. [Core REST API Endpoints](#11-core-rest-api-endpoints)
12. [Local Development Quickstart](#12-local-development-quickstart)
13. [Production Deployment](#13-production-deployment)

---

## 1. Problem Statement

Kenyan citizens who suffer professional misconduct by advocates — such as withheld client funds (insurance payouts, conveyancing proceeds, estate funds), failure to account, failure to render services, withheld title deeds or files, dishonoured undertakings, or overcharging — depend on the ACC for redress. Both citizens and the Commission face systemic barriers:

### 1.1 Barriers faced by citizens
| Problem | Impact |
| :--- | :--- |
| **Paper-based, Nairobi-centric intake** | Complainants must download, print, fill and physically deliver or post the ACC Help Form with copies of evidence to the single Head Office (Co-operative Bank House, Nairobi). Citizens in the other 46 counties incur travel cost and delay. |
| **Opaque case progress** | After lodging, complainants have little visibility into whether their file has been opened, is under inquiry, is in mediation, or has been prosecuted. Follow-up is by phone or physical visit. |
| **Limited legal literacy** | Many complainants do not know what falls within ACC's mandate (vs. JSC, IPOA, or the Courts), what evidence to attach, or the Service Charter timelines — leading to inadmissible or incomplete complaints. |
| **No easy way to verify an advocate** | Citizens cannot quickly confirm an advocate's practising status on the Law Society of Kenya (LSK) roll before engaging them or when filing. |
| **Language barriers** | Guidance is predominantly in English, while a large share of complainants are more comfortable in Kiswahili. |

### 1.2 Barriers faced by the Commission
| Problem | Impact |
| :--- | :--- |
| **Manual registry & file opening** | Re-keying paper forms, scanning exhibits and opening files consumes Registry capacity and strains the **7-day** file-opening target. |
| **Slow triage & mandate screening** | State Counsel manually read every complaint to determine admissibility and priority, straining the **30-day** preliminary inquiry target. |
| **Missed early ADR opportunities** | Quantifiable fee and withheld-funds disputes that could settle through IHADR within **90 days** often wait in the general investigation queue. |
| **Fragmented evidence & records** | Exhibits, correspondence, settlement agreements and Tribunal orders are scattered across paper files, email and spreadsheets. |
| **Poor visibility of patterns** | Repeat-offender advocates, high-value fiduciary claims, case ageing and county-level demand are hard to surface without consolidated data. |
| **Weak audit trail** | Manual processes make it difficult to demonstrate who did what, when — important for accountability and Data Protection Act compliance. |

---

## 2. Solution Statement

Dejury replaces the paper-based workflow with **two synchronized web portals**, a **single secure backend API**, and a **privacy-aware AI agent layer**:

- **Citizen Portal (`frontend/`)** — any Kenyan can register, verify their email (link) and phone (SMS OTP), and lodge the **official ACC Help Form online** in guided, validated steps, attaching PDF/PNG copies of evidence. Citizens verify advocates against the **live LSK roll**, track their case across the **5 statutory stages** in real time, receive In-App/Email/SMS notifications, withdraw (abandon) a case with a reason, and consult **Juri Citizen** in English or Kiswahili by chat or voice. Public pages explain ACC's background, Service Charter, mandate & limits, FAQs and contacts using official `acc.go.ke` content.
- **Commission Portal (`commission/`)** — authenticated, role-based console for Registry officers, State Counsel, IHADR mediators and Commissioners to triage the docket, register walk-in/email intake, advance stages, record settlements and restitution, issue Certificates of Good Standing, manage the advocate registry, view analytics (case ageing, workload, county map) and review the audit trail — assisted by **Juri Counsel**.
- **Backend (`backend/`)** — a Django REST API over MongoDB that centralizes authentication, per-user data isolation, evidence storage, notifications, analytics, audit logging and **all AI/LLM brokering**, so no API keys or database credentials ever reach the browser.

**Outcomes targeted:** nationwide free access without travel, faster file opening and triage against Service Charter timelines, earlier IHADR diversion, transparent case tracking, better evidence handling, and an auditable, privacy-respecting record.

---

## 3. System Architecture

```mermaid
flowchart LR
    subgraph Clients["Browsers"]
        CP["Citizen Portal - React/Vite"]
        CMP["Commission Portal - React/Vite"]
    end

    subgraph Backend["Django REST API - backend/"]
        AUTH["Auth & Session Isolation - JWT, OTP, email link"]
        API["Complaints, Advocates, Certificates, Notifications, Analytics"]
        GR["AI Guardrails - injection filter, PII redaction, output filter"]
        AG["Juri Citizen + Juri Counsel agents"]
        A2A["A2A Message Bus"]
        RAG["RAG over official ACC knowledge"]
        ROUTER["Privacy-aware Model Router"]
        NOTIF["Notification Dispatcher & Outbox"]
    end

    subgraph Data["Data Stores"]
        PDB[("MongoDB acc_dejury - citizens, complaints, media, notifications")]
        CDB[("MongoDB acc_dejury_commission - staff, roles, audit logs, A2A")]
    end

    subgraph Models["LLM Providers"]
        LOCAL["Local model - Ollama / OpenAI-compatible server (recommended)"]
        GEM["Cloud Gemini API (MVP default)"]
    end

    subgraph External["External Services"]
        LSK["LSK Advocate Roll"]
        EMAIL["email-api - FastAPI + Gmail SMTP"]
        SMS["TalkSasa Bulk SMS"]
        VOICE["ElevenLabs Voice (signed sessions)"]
    end

    CP -->|HTTPS + Bearer JWT| AUTH
    CMP -->|HTTPS + Bearer JWT| AUTH
    AUTH --> API
    API --> PDB
    API --> CDB
    API --> AG
    AG --> GR
    AG <--> A2A
    AG --> RAG
    GR --> ROUTER
    ROUTER --> LOCAL
    ROUTER -->|PII-redacted prompts| GEM
    API --> LSK
    API --> NOTIF
    NOTIF --> EMAIL
    NOTIF --> SMS
    API --> VOICE
```

### 3.1 Components
| Component | Responsibility |
| :--- | :--- |
| **Citizen Portal** (`frontend/`) | Public info pages (Home, About ACC, Service Charter, Mandate & Limits, FAQs, Contact), registration & verification, multi-step complaint form, My Complaints, advocate verification, profile, notifications, Juri Citizen chat/voice. |
| **Commission Portal** (`commission/`) | Overview KPIs, Cases Docket, IHADR Desk, Certificates of Good Standing, Advocate Registry admin, Reports & Analytics (Kenya county map), Team & Roles, Audit Logs, Juri Counsel copilot. |
| **API layer** (`backend/api/`) | REST endpoints, auth utilities, MongoDB access (`database.py`), LSK lookup (`lsk_service.py`), agent orchestration (`agent_service.py`). |
| **Agent layer** (`backend/agent/`) | `juri_citizen.py`, `juri_counsel.py`, `guardrails.py`, `rag.py`, `a2a_bus.py`, `llm_client.py`, tools (`complaint_scanner`, `docket_analytics`, `rag_and_lsk_tools`, `mcp_registry`) and the knowledge base in `agent/context/`. |
| **Model integration** (`backend/models_integration/`) | `router.py` (privacy-aware routing), `local_provider.py` (Ollama / OpenAI-compatible local servers), `gemini_provider.py` (cloud), `config.py`. |
| **Services** (`backend/services/`) | `notification_dispatcher.py`, `delivery_queue.py`, `email_service.py`, `sms_service.py`. |
| **Email microservice** (`email-api/`) | Standalone FastAPI service that sends transactional email (verification links, password resets, case updates) via Gmail SMTP, authenticated by a shared secret. |

### 3.2 Complaint lifecycle (aligned to the ACC Service Charter)
| Stage | Division | Service Charter target |
| :--- | :--- | :--- |
| 1. Registry & File Opening | Registry & Support Services | 7 days |
| 2. Review & Preliminary Inquiry | Review & Investigation (R&I) | 30 days |
| 3. IHADR Mediation | In-House Alternative Dispute Resolution | Within 90 days |
| 4. Tribunal Prosecution | Prosecution | Continuous |
| 5. Ruling, Compliance & Closure | Prosecution / Registry | Continuous |

A complainant may **abandon** a case at any stage before closure by giving a reason; the case is closed, flagged `Abandoned by Complainant` on the Commission docket, and further edits are locked.

### 3.3 Storage modes
- **MongoDB Atlas** (primary): two databases — `acc_dejury` (citizen-facing data) and `acc_dejury_commission` (staff, roles, audit logs, A2A messages).
- **Local JSON fallback** (`backend/data_store/`): used automatically when MongoDB is unreachable, for local development only.

---

## 4. AI Agents & Models

### 4.1 The two agents
| Agent | Audience | What it does |
| :--- | :--- | :--- |
| **Juri Citizen** | Citizens (Citizen Portal) | Answers procedural questions in English or Kiswahili (chat & voice), explains mandate and Service Charter, suggests required evidence, and on submission **scans the complaint and attachments** (admissibility, extracted entities, priority score, outside-mandate detection). Sees **only the signed-in citizen's own records**. |
| **Juri Counsel** | Commission staff | Independently verifies Juri Citizen's intake brief, ranks the docket by priority, detects repeat-offender advocates and misconduct patterns, analyses workload, and drafts documents (e.g. Show Cause notices) for **human review**. |

The agents exchange structured briefs, re-scan requests and escalation alerts over the **A2A bus** (`agent/a2a_bus.py`, persisted to the `a2a_messages` collection). **Agents advise; humans decide** — no stage change, ruling, settlement or sanction is executed by an agent.

### 4.2 Retrieval-Augmented Generation (RAG)
- Knowledge base: `backend/agent/context/` — official ACC profile (background, vision/mission, divisions, Commissioners, Service Charter, contacts), FAQs, and Advocates Act limits — sourced from `acc.go.ke`.
- Retrieval: TF-IDF cosine similarity (optional Sentence-Transformers upgrade), fully local; no data is sent to an embedding API.
- Tools: knowledge-base search, live LSK advocate lookup, complaint scanner, docket analytics, registered through a lightweight MCP-style tool registry.

### 4.3 Model providers & routing
`backend/models_integration/router.py` chooses a provider per request based on `LLM_PROVIDER`:

| `LLM_PROVIDER` | Behaviour |
| :--- | :--- |
| `gemini` | Cloud Gemini API only. Prompts are **PII-redacted** before leaving the server. |
| `auto` *(default)* | If the request contains PII and `PRIVACY_FORCE_LOCAL_FOR_PII=true`, try a local model first; otherwise / if unavailable, use Gemini with PII redaction. |
| `local` | Local models only (Ollama, then OpenAI-compatible server). **Never sends data to the cloud.** |
| `ollama` | Force a local Ollama server (e.g. `llama3.1:8b`). |
| `local_api` | Force an OpenAI-compatible local server (LM Studio, vLLM, llama.cpp server). |

> [!NOTE]
> **Current MVP setup:** the deployed MVP uses the **Gemini API** (`GEMINI_MODEL`, with a fallback model pool) because no GPU-backed local inference host is provisioned. Voice uses **ElevenLabs** via short-lived signed sessions brokered by the backend.

---

## 5. Key Features

### Citizen Portal
- Public pages with official ACC information; responsive layout with mobile menu.
- Registration with verification via **either email link or phone SMS OTP**; verification enforced even for existing sessions.
- Guided Official ACC Help Form with sequential step validation, auto-filled from the citizen's profile, required advocate details (name/firm, phone, email).
- Evidence upload restricted to **PDF and PNG**, max **5 MB per file**, **10 files per complaint**.
- Real-time 5-stage case tracking, case abandonment with reason, counted badges for complaints and unread notifications.
- Live LSK advocate verification; editable profile (email and phone locked after verification).
- Juri Citizen chat & voice (EN / SW).

### Commission Portal
- Staff authentication with **role-based permissions** (overview, cases, team, etc.); main-admin controls team & roles.
- Cases Docket with search/filter, walk-in/email intake registration, stage progression, abandoned-case indicators.
- IHADR desk, Certificates of Good Standing (with live LSK check, duplicate prevention and multi-channel notifications), advocate registry admin.
- Reports & analytics with Kenya county map; immutable audit log; Juri Counsel copilot.

---

## 6. Security Implementation

### 6.1 Authentication & sessions
| Control | Implementation |
| :--- | :--- |
| Password hashing | PBKDF2-HMAC-SHA256, 120,000 iterations (`api/auth_utils.py`). |
| Session tokens | HS256 JWT signed with `COMMISSION_JWT_SECRET`, default expiry **24 h** (`COMMISSION_TOKEN_EXPIRE_HOURS`); signature checked with constant-time comparison; `portal` claim separates citizen and staff tokens. |
| Email verification | 32-byte `secrets.token_urlsafe` link token, stored **only as SHA-256 hash**, expires in **1 hour**, removed after use. |
| Phone verification | 6-digit OTP from `secrets` (CSPRNG), stored **only as SHA-256 hash**, expires in **15 minutes**, removed after use. |
| Password reset | Single-use token stored as SHA-256 hash, expires in **1 hour**; previous reset tokens deleted on new request and after use. Response does not reveal whether an email exists. |
| Verification gate | Unverified accounts cannot access the portal; existing sessions are re-checked via `/api/citizen/auth/me`. |

### 6.2 Authorization & data isolation
- Every complaint, certificate and notification carries an owner (`ownerUserId` / `recipientUserId`); citizen requests are filtered server-side to the authenticated user's own records — no cross-user leakage.
- Drafts stored in the browser are namespaced per user ID and cleared on logout / account switch.
- Commission endpoints check staff JWTs and role permissions; abandoned cases are locked against further edits.

### 6.3 Input & upload validation
- Client **and** server validation of all form fields.
- Uploads: extension **and** magic-byte checks (`%PDF-`, PNG signature), 5 MB/file, 10 files/complaint, 25 MB request cap (`DATA_UPLOAD_MAX_MEMORY_SIZE`).

### 6.4 AI guardrails (`backend/agent/guardrails.py`)
| Threat | Mitigation |
| :--- | :--- |
| Prompt injection / jailbreak | Pattern-based blocking of instruction overrides, system-prompt extraction, role hijacking, special tokens; 4,000-character input cap. |
| NoSQL / credential probing | Blocks Mongo operators (`$where`, `$ne`, `$regex`…) and requests to dump passwords, JWTs or keys. |
| Indirect injection / data poisoning | Complaint text and attachment previews are sanitized (invisible Unicode, fake `system:` markers, special tokens stripped) and truncated before entering prompts. |
| PII leaving the server | Emails, Kenyan phone numbers and ID/passport numbers are **redacted** before any cloud LLM call; local models receive unredacted context only on-premise. |
| Secret / prompt leakage | Output filter removes API keys, JWTs, Mongo URIs, password-hash references and internal prompt headers; hides infrastructure terms on the citizen portal. |

### 6.5 Secrets & infrastructure
- All secrets (MongoDB URI, JWT secret, Gemini, ElevenLabs, TalkSasa, email-api secret) live only in server-side `.env` files, which are git-ignored; frontends only know `VITE_API_URL`.
- CORS restricted to configured origins (`ALLOWED_ORIGINS`).
- The email microservice requires a shared secret header; SMTP credentials never touch the main backend or browsers.
- Commission actions and cross-portal events are written to an **audit log** (`audit_logs`).

---

## 7. Data Privacy & Data Retention

The platform is designed around the **Kenya Data Protection Act, 2019** principles: lawful purpose, data minimisation, purpose limitation, storage limitation, integrity & confidentiality, and data-subject rights.

### 7.1 What we collect and why
| Data | Purpose |
| :--- | :--- |
| Name, email, phone, national ID, county, language | Identify the complainant, verify the account, communicate case progress (ACC Help Form requirements). |
| Complaint particulars & advocate details | Investigate and process the complaint under Section 53 of the Advocates Act. |
| Evidence files (PDF/PNG copies) | Support the complaint; originals are never requested. |
| Notifications & delivery logs | Inform complainants and staff; confirm delivery. |
| Staff accounts & audit logs | Access control and accountability. |
| AI interactions | Answer questions and produce briefs; prompts sent to cloud providers are PII-redacted. |

### 7.2 Data-subject rights supported
- **Access** — citizens see all their complaints, notifications and profile.
- **Rectification** — profile particulars are editable (verified email/phone are locked to protect account integrity).
- **Withdrawal** — complainants can abandon a case with a reason.
- **Notification control** — users can delete/clear notifications and choose delivery channels.

### 7.3 Retention — implemented today
| Data | Retention |
| :--- | :--- |
| Phone OTP hash | 15 minutes, deleted after successful verification |
| Email-verification token hash | 1 hour, deleted after use |
| Password-reset token hash | 1 hour, single-use, purged on new request/use |
| Session JWT | 24 hours (configurable) |
| LSK API access token (server cache) | 10 minutes, in memory |
| Notifications | Until deleted/cleared by the user |
| Browser drafts | Per-user local storage; cleared on logout |

### 7.4 Retention — recommended policy for production
> [!WARNING]
> Automated purging of complaints, evidence and logs is **not yet implemented**. The schedule below is a recommended baseline and must be confirmed against the ACC's records-management obligations and guidance from the Office of the Data Protection Commissioner (ODPC) before go-live.

| Data | Recommended retention |
| :--- | :--- |
| Closed / abandoned complaint records & evidence | Retain per the ACC / State Law Office records-retention schedule, then archive or securely delete. |
| Unverified accounts | Delete after 30 days without verification. |
| Inactive citizen accounts with no open cases | Notify, then delete or anonymise after a defined inactivity period. |
| AI chat history & A2A messages | Short operational window (e.g. 90 days), then delete or anonymise. |
| Notification outbox / delivery logs | e.g. 12 months. |
| Audit logs | Retain for the accountability period required by ACC policy; protect against modification. |

Implementation path: MongoDB TTL indexes for ephemeral collections plus a scheduled archival/purge job for case data.

---

## 8. Data Privacy & AI Model Hosting Recommendation

### 8.1 Current MVP: cloud LLM API
For the MVP we use the **Google Gemini API** because it needs no GPU infrastructure and lets us iterate quickly. To limit exposure:
- Prompts are **PII-redacted** (emails, phone numbers, ID/passport numbers, secrets) before leaving our server.
- Untrusted text is sanitized and truncated; only the minimum context needed is sent.
- API keys stay on the server.

However, even with redaction, **complaint narratives may still contain sensitive personal or third-party information** (names, financial amounts, case details, health or family circumstances) that regex redaction cannot reliably detect. Using a third-party cloud API also means data is processed outside the Commission's infrastructure and possibly outside Kenya, which raises **cross-border transfer** obligations under Sections 48–50 of the Data Protection Act.

### 8.2 Recommendation: locally hosted model for production
We **recommend running the AI agents on a locally hosted open-weight model** inside ACC / Government (e.g. ICT Authority or a Kenyan government data centre) infrastructure:

| Benefit | Why it matters |
| :--- | :--- |
| **Zero external data egress** | Complaint narratives, evidence text and identities never leave Commission-controlled infrastructure. |
| **Data sovereignty** | Processing stays in Kenya, simplifying DPA compliance and avoiding cross-border transfer safeguards. |
| **No third-party retention** | No reliance on a vendor's logging, abuse-monitoring or retention policies. |
| **Predictable cost & availability** | No per-token billing or vendor rate limits; works on an internal network. |

**How to switch (no code changes required):**
```env
# backend/.env
LLM_PROVIDER=local                 # never call the cloud
OLLAMA_BASE_URL=http://<internal-host>:11434
OLLAMA_MODEL=llama3.1:8b           # or another open-weight model
# or an OpenAI-compatible server (vLLM / LM Studio / llama.cpp):
# LLM_PROVIDER=local_api
# LOCAL_API_BASE_URL=http://<internal-host>:8001/v1
# LOCAL_API_MODEL=<model-name>
```

Suggested rollout:
1. **Pilot** with `LLM_PROVIDER=auto` + `PRIVACY_FORCE_LOCAL_FOR_PII=true`, so any request containing PII is served locally.
2. **Production** with `LLM_PROVIDER=local` once the local host is sized and evaluated (Kiswahili quality, latency, accuracy on ACC tasks).
3. Remove `GEMINI_API_KEY` from the production environment to guarantee no cloud fallback.
4. Similarly, consider a self-hosted speech stack (STT/TTS) to replace the cloud voice provider for voice interactions.

---

## 9. Known Limitations & Hardening Roadmap

The following items should be addressed before handling real complainant data in production:

| Area | Current state | Recommended action |
| :--- | :--- | :--- |
| AI model hosting | Cloud Gemini API (MVP) | Move to locally hosted model (Section 8). |
| Password salt | Single static application salt | Per-user random salt (or Argon2id / Django password hashers). |
| Unauthenticated complaint listing | `GET /api/complaints` without a citizen token returns the full docket (used by the Commission portal) | Require a valid **staff JWT with `cases` permission** for unscoped listing. |
| Evidence URLs | `/api/media/<id>` served by unguessable ID, without auth check; files stored base64 in MongoDB | Require owner/staff authorization, use signed short-lived URLs, move to encrypted object storage (GridFS or S3-compatible). |
| Rate limiting | Not enforced | Throttle login, OTP, resend, password-reset and AI endpoints; lock accounts after repeated failures. |
| Encryption at rest | Relies on MongoDB Atlas storage encryption | Add field-level encryption for national ID, phone and evidence. |
| Host / transport hardening | `ALLOWED_HOSTS=['*']` | Restrict hosts; enable HSTS, secure cookies and security headers. |
| Retention automation | Manual | TTL indexes and scheduled purge/archival jobs (Section 7.4). |
| Malware scanning | Type/size checks only | Antivirus scan of uploads before storage. |
| Local JSON fallback | Plaintext files in `backend/data_store/` | Disable in production. |

---

## 10. Repository Structure & Tech Stack

```text
LAWSYSTEM/
├── frontend/              # Citizen Portal — React 18, TypeScript, Vite
├── commission/            # Commission Portal — React 18, TypeScript, Vite, Leaflet
├── backend/               # Shared REST API — Django 4.2, Uvicorn (ASGI), PyMongo
│   ├── acc_backend/       # Settings, ASGI/WSGI, root URLs
│   ├── api/               # Views, URLs, auth, database, LSK service, agent service
│   ├── agent/             # Juri Citizen, Juri Counsel, guardrails, RAG, A2A bus, tools, context/
│   ├── models_integration/# Privacy-aware router, Gemini & local providers
│   ├── services/          # Notification dispatcher, email, SMS, delivery queue
│   └── data_store/        # Local JSON fallback (development only)
├── email-api/             # Standalone FastAPI email microservice (Gmail SMTP)
├── render.yaml            # Render blueprint for the backend
└── README.md
```

| Layer | Technology |
| :--- | :--- |
| Frontends | React 18, TypeScript, Vite 4, lucide-react, Leaflet (Google Maps tiles), `@elevenlabs/react` |
| Backend | Python 3.11+, Django 4.2, django-cors-headers, Uvicorn, httpx |
| Database | MongoDB Atlas (`acc_dejury`, `acc_dejury_commission`) |
| AI | Juri Citizen & Juri Counsel; Gemini API (MVP) or local Ollama / OpenAI-compatible models; TF-IDF RAG |
| Notifications | In-App, Email (email-api + Gmail SMTP), SMS (TalkSasa) |
| Voice | ElevenLabs signed WebRTC sessions (server-brokered) |

---

## 11. Core REST API Endpoints

| Method & Path | Description |
| :--- | :--- |
| `GET /api/health` | Health check & storage mode |
| `POST /api/citizen/auth/register` | Register citizen; sends email link + phone OTP |
| `POST /api/citizen/auth/verify-email-link` | Verify email via link token |
| `POST /api/citizen/auth/verify` | Verify phone OTP |
| `POST /api/citizen/auth/resend-otp` | Resend email link and/or OTP |
| `POST /api/citizen/auth/login` | Citizen login (JWT) |
| `GET /api/citizen/auth/me` | Current citizen & verification state |
| `POST /api/citizen/auth/password-reset/request` · `/confirm` | Password reset flow |
| `GET, POST /api/complaints` | List own complaints (citizen) / docket (staff); submit complaint |
| `GET, PATCH /api/complaints/<case_id>` | Retrieve / update a complaint |
| `POST /api/complaints/<case_id>/abandon` | Abandon a case with a reason |
| `POST /api/complaints/upload` | Upload PDF/PNG evidence |
| `GET /api/media/<media_id>` | Stream evidence file |
| `GET, POST /api/advocates` · `PATCH /api/advocates/<id>` | Advocate registry |
| `GET, POST /api/certificates` | Certificates of Good Standing |
| `GET /api/notifications` (+ read / clear / delete) | Notifications |
| `GET, PUT /api/profile` | Citizen profile & notification preferences |
| `POST /api/commission/auth/register` · `/login` · `GET /me` | Staff authentication |
| `GET /api/commission/analytics` | Docket KPIs, stage distribution, audit logs |
| `POST /api/agent/chat` | Juri Citizen / Juri Counsel chat |
| `POST /api/agent/triage` | Agent complaint triage |
| `GET /api/agent/voice-session` | Signed voice session |

---

## 12. Local Development Quickstart

**Prerequisites:** Python 3.11+, Node.js 18+, a MongoDB Atlas URI (optional — falls back to local JSON), optionally [Ollama](https://ollama.com) for a local model.

### 12.1 Environment
- `backend/.env` — copy from `backend/.env.example` and set `DJANGO_SECRET_KEY`, `MONGODB_URL`, `COMMISSION_JWT_SECRET`, `ALLOWED_ORIGINS`, model settings (`LLM_PROVIDER`, `GEMINI_API_KEY` or `OLLAMA_*`), `EMAIL_API_URL`/`EMAIL_API_SECRET`, `TALKSASA_*`, `ELEVENLABS_*`.
- `email-api/.env` — `EMAIL_API_SECRET`, `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `FRONTEND_URL`, `COMMISSION_URL`.
- `frontend/.env` and `commission/.env` — `VITE_API_URL=http://localhost:8000/api`.

### 12.2 Run
```powershell
# Terminal 1 — backend (http://localhost:8000)
cd backend
pip install -r requirements.txt
uvicorn acc_backend.asgi:application --host 0.0.0.0 --port 8000 --reload

# Terminal 2 — Citizen Portal (http://localhost:5173)
cd frontend
npm install
npm run dev

# Terminal 3 — Commission Portal (http://localhost:5174)
cd commission
npm install
npm run dev

# Optional — local model for private AI
ollama pull llama3.1:8b
ollama serve
```

---

## 13. Production Deployment

- **Backend (Render):** root `backend`, build `pip install -r requirements.txt`, start `uvicorn acc_backend.asgi:application --host 0.0.0.0 --port $PORT`; set all environment variables in the dashboard with `ALLOWED_ORIGINS` set to the two portal URLs and `DEBUG=False`.
- **Citizen & Commission Portals (Vercel):** two projects with root `frontend` and `commission`, each with `VITE_API_URL=https://<backend-host>/api`.
- **Email API (Vercel):** root `email-api`, with its environment variables.
- **Recommended for production:** host the backend and a local LLM inside government/ACC infrastructure and set `LLM_PROVIDER=local` (Section 8), and complete the hardening items in Section 9.

---

*Official ACC information (background, vision & mission, divisions, Commissioners, Service Charter, mandate and contacts) is sourced from [acc.go.ke](https://acc.go.ke/).*
