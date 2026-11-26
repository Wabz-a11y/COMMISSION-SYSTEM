# Dejury — Advocates Complaints Commission (ACC) Digital Evidence & Justice Registry

**Dejury** is an end-to-end, dual-portal digital justice and case management platform built for the **Advocates Complaints Commission (ACC)** under the **Office of the Attorney General & Department of Justice, Republic of Kenya**, grounded in **Section 53(1) of the Advocates Act (Cap 16 Laws of Kenya)**.

---

## Problem Statement

Citizens seeking redress for professional misconduct by advocates (such as withheld client payouts, failure to account, overcharging, professional negligence, or dishonored undertakings) and the Advocates Complaints Commission face several systemic bottlenecks:

1. **Manual, Paper-Heavy Intake & Growing Backlog**: Physical submission of the Official ACC Help Form and supporting paper exhibits slows down initial triage, legal classification, and file assignment.
2. **Opaque Case Tracking for Citizens**: Complainants lack real-time visibility into where their case sits across the 5 statutory stages (Intake → Preliminary Assessment → ADR Routing / 21-Day Advocate Response → Investigation / Tribunal → Resolution & Restitution).
3. **Fragmented Evidence & Verification**: Sworn affidavits, fee agreements, bank/M-Pesa receipts, and demand letters are difficult to organize, verify, and share securely between complainants and State Counsel.
4. **Delayed Early ADR Diversion**: Quantifiable fee disputes and delayed accounting matters that could be resolved within weeks through Early Alternative Dispute Resolution (ADR) often stall in formal investigation queues.
5. **Limited Visibility into Advocate Standing & Repeat Patterns**: Citizens and desk officers need a fast way to verify an advocate's Law Society of Kenya (LSK) practising status and surface repeat-offender patterns early.

---

## The Solution

**Dejury** digitizes the entire complaint lifecycle into **two independent, synchronized portals** powered by a **single Python Django + MongoDB REST API** and **Juri**, a live-data conversational & voice AI legal assistant:

- **Citizen Portal (`frontend/`)**: Enables Kenyan citizens to complete the Official ACC Help Form digitally, upload PDF/image/video digital evidence, verify advocate standing, receive live multi-channel progress updates, track 5-stage animated case progress, and consult **Juri (Chat & Voice)** for real-time guidance.
- **ACC Commission Portal (`commission/`)**: Provides State Counsel, ADR Mediators, and Commissioners with authenticated access (Sign In & Staff Registration with input validation) to triage incoming cases, inspect sworn particulars & exhibits, upload official orders/summons, advance statutory stages (`1–5`), record Early ADR settlements and verified client restitution (KES), manage the LSK Advocate Registry, review an immutable cross-portal audit trail, and draft statutory 21-day Show Cause notices using **Juri Counsel Copilot**.
- **Shared Django + MongoDB Backend (`backend/`)**: Centralizes persistence (`backend/api/database.py`), file exhibit storage/serving, JWT authentication, analytics, audit logging, and server-side AI/Voice brokering so zero API keys or database credentials ever touch the client browsers.

---

## Repository Structure & Tech Stack

```text
LAWSYSTEM/
├── frontend/       # Citizen Portal — React 18, TypeScript, Vite (Deploy to Vercel)
├── commission/     # ACC Commission Console — React 18, TypeScript, Vite (Deploy to Vercel)
├── backend/        # Shared REST API — Python Django, ASGI/Uvicorn, PyMongo (Deploy to Render)
│   ├── acc_backend/    # Django project settings, ASGI/WSGI, root URLs
│   ├── api/            # database.py, views.py, urls.py, auth_utils.py, agent_service.py, seed_data.py
│   ├── manage.py
│   ├── requirements.txt
│   └── .env.example
├── render.yaml     # Render Blueprint for backend deployment
├── .gitignore      # Excludes .env secrets, node_modules, dist, caches, and runtime stores
└── README.md
```

| Layer | Technology |
| :--- | :--- |
| **Citizen & Commission Frontends** | React 18, TypeScript, Vite 4, `@elevenlabs/react` (WebRTC voice), Custom Official ACC Design System |
| **Shared Backend API** | Python 3.11+, Django 4.2, `django-cors-headers`, Uvicorn (ASGI), `httpx` |
| **Database** | MongoDB Atlas (`pymongo` + `dnspython`) via `backend/api/database.py` (dual DB: `acc_dejury` & `acc_dejury_commission`) |
| **AI & Voice Agent (Server-Side)** | Juri Live-Data Agent (Gemini API grounding + ElevenLabs signed WebRTC voice sessions brokered exclusively on the backend) |
| **Authentication & Security** | PBKDF2-HMAC-SHA256 password hashing, HS256 JWT tokens, client + server input validation, strict secret isolation in `backend/.env` |

---

## Key Features

### Citizen Portal (`frontend/`)
- **Digital Official ACC Help Form**: Structured multi-step submission capturing complainant particulars, respondent advocate details, legal matter, financial claim, remedies sought, and digital declaration.
- **Digital Evidence Upload & Viewing**: Upload and inspect PDF affidavits, receipts, images, and recordings persisted via `/api/complaints/upload` and `/api/media/<id>`.
- **Live 5-Stage Progress Tracker**: Spaced submission cards with animated current-stage indicators and a full case detail modal with timeline history.
- **Advocate Verification Directory**: Search live LSK/ACC advocate standing managed by the Commission.
- **Unified Juri Chat & Voice Assistant**: Seamless in-modal switching between text chat (with collapsible left history drawer) and audio-reactive voice conversation grounded on live database records.

### ACC Commission Portal (`commission/`)
- **Staff Authentication**: Clean Sign In & Register interface with real-time input validation, password strength checks, and password visibility toggles.
- **Command Overview**: Real-time KPIs (active/critical docket, client restitution recovered vs. claimed, repeat-offender alerts), 5-stage pipeline distribution, priority action queue, and live cross-portal activity feed.
- **Master Complaints Docket**: Search and filter by case reference, complainant, advocate, LSK number, stage, or priority; open any record in the Counsel Action Modal to advance stages, assign counsel, attach official ACC orders, and notify the citizen in real time.
- **Early ADR & Restitution Desk**: Dedicated mediation queue with one-click full settlement and restitution recording.
- **LSK Advocate Registry Admin**: Register new advocates, update practising statuses (`Valid 2026`, `Under ACC Investigation`, `Suspended`, `Inactive / Expired`), and toggle repeat-offender watchlists synced live to the Citizen Portal.
- **Immutable Audit Trail**: Filterable chronological record of all Citizen and Commission actions.

---

## Core REST API Endpoints (`backend/`)

| Method & Path | Description |
| :--- | :--- |
| `GET /api/health` | Backend health check & live collection counts |
| `GET, POST /api/complaints` | List all complaints or submit a new citizen complaint |
| `POST /api/complaints/upload` | Upload PDF/image/video digital exhibits |
| `GET, PATCH, PUT /api/complaints/<case_id>` | Retrieve or update a complaint (stage, ruling, counsel, restitution, exhibits) |
| `GET /api/media/<media_id>` | Stream persisted digital exhibits |
| `GET, POST /api/advocates` | List or register advocates in the LSK/ACC registry |
| `PATCH /api/advocates/<adv_id>` | Update advocate practising status & watchlist flags |
| `GET /api/notifications` | Fetch citizen notifications (plus mark-read, clear, test endpoints) |
| `GET, PUT /api/profile` | Read or update citizen profile & notification preferences |
| `POST /api/commission/auth/register` | Register a new Commission staff account (returns JWT) |
| `POST /api/commission/auth/login` | Authenticate Commission staff (returns JWT) |
| `GET /api/commission/auth/me` | Validate Bearer JWT and return active staff profile |
| `GET /api/commission/analytics` | Live docket KPIs, stage distribution, and audit logs |
| `POST /api/agent/chat` | Live-data Juri AI Chat (Citizen & State Counsel modes) |
| `POST /api/agent/triage` | Automated Juri NLP complaint classification & ADR triage |
| `GET /api/agent/voice-session` | Server-side ElevenLabs signed voice session broker |

---

## Local Development Quickstart

### Prerequisites
- **Python 3.11+**
- **Node.js 18+** & **npm**
- **MongoDB Atlas URI** (configured in `backend/.env`)

### 1. Configure Environment Variables
- **Backend** (`backend/.env` — see `backend/.env.example`):
  ```env
  DJANGO_SECRET_KEY=your-secret-key
  DJANGO_DEBUG=True
  MONGODB_URL=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/?appName=Cluster0
  MONGODB_DB=acc_dejury
  COMMISSION_DB_NAME=acc_dejury_commission
  COMMISSION_JWT_SECRET=your-jwt-secret
  ELEVENLABS_AGENT_ID=your-elevenlabs-agent-id
  ELEVENLABS_API_KEY=your-elevenlabs-api-key
  GEMINI_API_KEY=your-gemini-api-key
  ALLOWED_ORIGINS=http://localhost:5173,http://localhost:5174
  ```
- **Citizen Portal** (`frontend/.env`) & **Commission Portal** (`commission/.env`):
  ```env
  VITE_API_URL=http://localhost:8000/api
  ```

### 2. Start All Three Services (3 Terminals)

**Terminal 1 — Shared Django Backend (`http://localhost:8000`)**
```powershell
cd backend
pip install -r requirements.txt
uvicorn acc_backend.asgi:application --host 0.0.0.0 --port 8000 --reload
```

**Terminal 2 — Citizen Portal (`http://localhost:5173`)**
```powershell
cd frontend
npm install
npm run dev
```

**Terminal 3 — ACC Commission Portal (`http://localhost:5174`)**
```powershell
cd commission
npm install
npm run dev
```

> **First-Time Commission Access:** Open `http://localhost:5174`, switch to the **Register** tab, and create your Commission Staff account.

---

## Production Deployment Guide

### Deploy `backend/` on Render
1. Connect this repository to **Render** (Blueprint via `render.yaml` or Web Service with **Root Directory** = `backend`).
2. **Build Command**: `pip install -r requirements.txt`
3. **Start Command**: `uvicorn acc_backend.asgi:application --host 0.0.0.0 --port $PORT`
4. Set environment variables in the Render dashboard (`MONGODB_URL`, `MONGODB_DB`, `COMMISSION_DB_NAME`, `DJANGO_SECRET_KEY`, `COMMISSION_JWT_SECRET`, `ELEVENLABS_AGENT_ID`, `ELEVENLABS_API_KEY`, `GEMINI_API_KEY`, and `ALLOWED_ORIGINS` pointing to your two Vercel URLs).

### Deploy `frontend/` & `commission/` Independently on Vercel
1. **Citizen Portal**: Import the repository in Vercel → set **Root Directory** to `frontend` → set `VITE_API_URL=https://<your-render-service>.onrender.com/api`.
2. **Commission Portal**: Import the repository in Vercel as a second project → set **Root Directory** to `commission` → set `VITE_API_URL=https://<your-render-service>.onrender.com/api`.
