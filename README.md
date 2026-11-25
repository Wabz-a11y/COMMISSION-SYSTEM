# Dejury — Advocates Complaints Commission (ACC) Digital Evidence & Justice Registry

End-to-end multi-portal legal accountability platform for the **Advocates Complaints Commission (Republic of Kenya, Office of the Attorney General & Department of Justice)**.

---

## Architecture Overview

The repository is structured into **three independent services** sharing a single **Python Django + MongoDB** REST API:

```text
LAWSYSTEM/
├── frontend/       # Citizen / User Portal (React 18 + TypeScript + Vite — Deploy to Vercel)
├── commission/     # ACC Staff & Commissioners Portal (React 18 + TypeScript + Vite — Deploy to Vercel)
├── backend/        # Shared Python Django + MongoDB REST API & Juri AI Agent Broker (Deploy to Render)
└── render.yaml     # Render Blueprint for deploying the Django ASGI backend
```

### Key Architectural Highlights
- **Shared MongoDB Atlas Persistence (`pymongo`)**: Uses `MONGODB_DB=acc_dejury` (complaints, LSK advocates registry, citizen notifications, digital evidence media) and `COMMISSION_DB_NAME=acc_dejury_commission` (commission staff accounts & immutable cross-portal audit logs), with automatic resilient JSON fallback if offline.
- **Zero Secrets in Frontends**: All ElevenLabs & AI credentials (`ELEVENLABS_AGENT_ID`, `ELEVENLABS_API_KEY`, `GEMINI_API_KEY`) and `MONGODB_URL` live exclusively in `backend/.env`. Both `frontend/` and `commission/` only consume `VITE_API_URL`.
- **End-to-End Real-Time Sync**:
  - Citizens file complaints, attach PDF/Image/Video exhibits (`/api/complaints/upload`), verify LSK advocate standing, and track 5-stage progress in `frontend/`.
  - State Counsel & Commissioners sign in to `commission/`, review sworn ACC Help Form particulars & exhibits, advance statutory stages (`0–4`), record ADR settlements/restitution, update LSK practising statuses, and push instant notifications back to the citizen portal.
  - Both portals connect to the server-side **Juri AI Agent** (`/api/agent/chat`, `/api/agent/triage`, `/api/agent/voice-session`) for legal triage, Section 53(3A) 21-day Show Cause drafting, and ElevenLabs WebRTC voice sessions.

---

## Local Development Quickstart

### 1. Start the Shared Django + MongoDB Backend (`:8000`)
```powershell
cd backend
pip install -r requirements.txt
uvicorn acc_backend.asgi:application --host 0.0.0.0 --port 8000 --reload
```
*(Or `python manage.py runserver 0.0.0.0:8000`)*

### 2. Start the Citizen Portal (`:5173`)
```powershell
cd frontend
npm install
npm run dev
```

### 3. Start the ACC Commission Portal (`:5174`)
```powershell
cd commission
npm install
npm run dev
```

### Default Commission Staff Accounts (`commission/` Login)
| Role | Email | Passcode |
| :--- | :--- | :--- |
| Deputy Chief State Counsel | `counsel@ag.go.ke` | `acc2026` |
| Commission Chairperson | `chairperson@ag.go.ke` | `acc2026` |
| Senior ADR Mediation Counsel | `adr@ag.go.ke` | `acc2026` |

---

## Deployment Guide

### Deploy `backend/` on Render
1. Connect your GitHub repository to **Render** (Blueprint via `render.yaml` or Web Service with **Root Directory** = `backend`).
2. Build Command: `pip install -r requirements.txt`
3. Start Command: `uvicorn acc_backend.asgi:application --host 0.0.0.0 --port $PORT`
4. Configure Environment Variables on Render:
   - `MONGODB_URL`
   - `MONGODB_DB=acc_dejury`
   - `COMMISSION_DB_NAME=acc_dejury_commission`
   - `DJANGO_SECRET_KEY`
   - `ELEVENLABS_AGENT_ID`
   - `ELEVENLABS_API_KEY`
   - `GEMINI_API_KEY`
   - `ALLOWED_ORIGINS=https://your-citizen-app.vercel.app,https://your-commission-app.vercel.app`

### Deploy `frontend/` and `commission/` Independently on Vercel
1. **Citizen Portal**: Import repo in Vercel → set **Root Directory** to `frontend` → set `VITE_API_URL=https://<your-render-backend>.onrender.com/api`.
2. **Commission Portal**: Import repo in Vercel as a second project → set **Root Directory** to `commission` → set `VITE_API_URL=https://<your-render-backend>.onrender.com/api`.
