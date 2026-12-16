# AgriPulse AI 2.0 — HackIgnite 1.0 (PS02)

AgriPulse AI 2.0 is a real-time **Farmer–Buyer agricultural marketplace** and **market intelligence platform** featuring dual-role accounts (Farmer, Buyer, and Admin), location-based matching, real-time WebSocket notifications, competitive offers ranked by net proceeds or total purchase cost, private negotiation chat, bilateral deal confirmation with inventory tracking, historical ML price forecasting, live/cached AGMARKNET mandi prices, and a role-aware multilingual AI assistant (English, Kannada, Hindi).

## Key Documentation
- [PROJECT_A_TO_Z_README.md](PROJECT_A_TO_Z_README.md) — Beginner-friendly A–Z guide, demo script & 50 Judge Q&As
- [FINAL_PROJECT_AUDIT_REPORT.md](FINAL_PROJECT_AUDIT_REPORT.md) — Final Phase 12 audit & go/no-go assessment
- [PRODUCTION_READINESS_CHECKLIST.md](PRODUCTION_READINESS_CHECKLIST.md) & [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md)
- [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) & [BACKUP_AND_RESTORE_GUIDE.md](BACKUP_AND_RESTORE_GUIDE.md)

## Technology Stack

- **Frontend (`frontend/`):** React 18, TypeScript, Vite 6, Tailwind CSS 4, Framer Motion 15, Recharts, Papa Parse, Lucide Icons
- **ML & AGMARKNET Backend (`backend/`):** Python, FastAPI, Uvicorn, HTTPX, Scikit-Learn, Statsmodels, Pandas, Joblib
- **AI & RAG Backend (`frontend/backend/`):** Python, FastAPI, Google Gen AI SDK (`google-genai`), Pydantic, Local Cosine-Similarity Vector Store

## Repository Structure

```text
.
├── frontend/                   # React + Vite + TypeScript dashboard
│   └── src/                    # Pages, components, Axios services, hooks, utils
├── backend/                    # Unified FastAPI Backend (ML + AGMARKNET + Gemini + RAG, port 8000)
│   ├── main.py                 # Unified FastAPI entry point + /historical
│   ├── api.py                  # /health, /predict, /metrics, /tomato-pilot, /scenario + CORS
│   ├── mandi_api.py            # /market-prices (AGMARKNET via data.gov.in)
│   ├── ai/                     # Gemini + RAG + deterministic tools (/api/ai/*)
│   ├── knowledge/              # RAG Markdown knowledge base
│   ├── ML_MODULE/              # Training, evaluation, precomputed Jan 2025 JSONs, models
│   ├── ml_delivery/            # Standalone PS02 delivery artifacts
│   └── tests/                  # AI & unified integration test suites
├── run.py                      # Unified launcher for Frontend (5173) + Unified Backend (8000)
├── Start_AgriPulse.cmd         # One-click Windows launcher
├── .env.example                # Environment variable template (no secrets)
├── .gitignore                  # Excludes node_modules, .env, venv, dist, __pycache__
└── AGRIPULSE_IMPLEMENTATION_REPORT.md
```

## Installation

### 1. Frontend
```bash
cd frontend
npm install
```

### 2. Backends (Python 3.12+ recommended)
```bash
# ML & AGMARKNET API runtime
pip install -r backend/api_requirements.txt

# AI & RAG API runtime
pip install -r frontend/backend/requirements.txt

# Optional: Offline ML retraining dependencies (Python 3.12)
pip install -r backend/requirements.txt
```

## Environment Variable Setup

Copy `.env.example` values as needed (never commit real keys):
- `frontend/backend/.env`:
  - `GEMINI_API_KEY` — Google Gemini API key (optional; falls back to deterministic tools + local RAG when unset)
  - `GEMINI_MODEL` — defaults to `gemini-2.5-flash`
  - `GEMINI_EMBEDDING_MODEL` — defaults to `text-embedding-004`
  - `ALLOWED_ORIGINS` — defaults to `http://localhost:5173,http://127.0.0.1:5173`
- `backend/` shell environment:
  - `DATA_GOV_API_KEY` — `data.gov.in` AGMARKNET API key (optional; `/market-prices` returns `503` when unset)
  - `ML_BACKEND_PORT` — defaults to `8001`

## ML Model Information

- **Dataset:** `backend/ML_MODULE/datasets/processed/clean.csv` (2,634 rows, `2023-01-01` to `2024-12-31`) for **Tomato** and **Onion** across **Davangere**, **Chikkamagalore**, and **Mysore (Bandipalya)**.
- **Models:** `ARIMA(1,1,0)`, `RandomForest`, `MA7`, `Naive`.
- **Arrivals:** Arrival quantity features are used only for **Onion + RandomForest** (`uses_arrivals: true`).
- **Inference:** `/predict` serves precomputed 7-day historical forecasts (`2025-01-01` to `2025-01-07`, `as_of: 2024-12-31`).

## API Documentation

### ML & AGMARKNET Backend (`http://127.0.0.1:8001/docs`)
- `GET /health` — Service status & supported markets
- `GET /predict?commodity=Onion&market=Davangere&days=7&model=ARIMA` — Historical 1–7 day forecast
- `GET /metrics` — Expanding-window backtest MAE/RMSE across 24 `(commodity, market, model)` pairs
- `GET /tomato-pilot` — Nov 2026 Tomato pilot forecast & metrics
- `POST /scenario` — Supply-demand shock & net revenue scenario comparison
- `GET /market-prices?commodity=Tomato` — Live AGMARKNET modal prices (requires `DATA_GOV_API_KEY`)

### AI & RAG Backend (`http://127.0.0.1:8000/docs`)
- `GET /api/ai/health` — Gemini & RAG readiness
- `POST /api/ai/rag/reindex` — Re-index `frontend/backend/knowledge/*.md`
- `POST /api/ai/chat/stream` — SSE streaming chat grounded in dashboard context + RAG

## Local Startup Commands

### Unified Launcher (Recommended)
```bash
python run.py
```
Or double-click `Start_AgriPulse.cmd` on Windows.

### Manual Terminals
```bash
# Terminal 1 — Unified Backend (Port 8000)
cd backend && python -m uvicorn main:app --host 127.0.0.1 --port 8000

# Terminal 2 — Frontend (Port 5173)
cd frontend && npm run dev -- --port 5173
```

## Testing Instructions

```bash
# Backend ML, AI & unified integration tests
cd backend && python test_api.py && python -m unittest tests/test_ai_backend.py tests/test_unified_integration.py -v

# Frontend TypeScript & production build
cd frontend && npm run typecheck && npm run build
```

## Known Limitations

- **Market Coverage:** The 2023–2024 ML backend supports `Davangere`, `Mysore (Bandipalya)`, and `Chikkamagalore`. When `Bengaluru` is selected in the frontend, it is **not** conflated with `Chikkamagalore` and gracefully falls back to illustrative demo data.
- **API Keys:** Without `GEMINI_API_KEY` and `DATA_GOV_API_KEY`, the AI assistant uses deterministic local tools + RAG and `/market-prices` returns `503` (handled gracefully by the frontend).
- **Weather:** Weather data integration is not implemented.
