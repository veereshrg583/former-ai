# AgriPulse AI — Complete Technical Audit Report

**Project:** AgriPulse AI (HackIgnite 1.0 — PS02)  
**Audit Type:** Full-Stack Integration, Testing & Repository Audit  
**Audit Date:** 2026-12-12  
**Branch:** `agripulse-fullstack-integration`  
**Overall Integration Verdict:** **B. PARTIALLY INTEGRATED (ML Forecasting & AI/RAG Backends Connected; Live Mandi & Gemini Pending Keys)**

> **Update:** Following the initial read-only audit, P0/P1 integration fixes were applied: `backend/api.py` now includes `CORSMiddleware`, `backend/start.py` defaults to port `8001` (resolving the port `8000` collision), `frontend/vite.config.ts` proxies `/api/ai` (`8000`) and `/api/ml` (`8001`), `frontend/src/services/marketApiService.ts` connects `PriceForecastingPage.tsx` and `OverviewPage.tsx` to `/predict`, `/metrics`, and `/market-prices` with safe market normalization and demo fallback, and root `run.py` / `Start_AgriPulse.cmd` / `.gitignore` / `README.md` were added.

---

## 1. Executive Summary

AgriPulse AI currently consists of **three distinct subsystems** across two top-level directories (`frontend/` and `backend/`), with a **second FastAPI backend nested inside `frontend/backend/`**:

1. **React + Vite + TypeScript Frontend (`frontend/src/`):** A polished, responsive, glassmorphism UI with Framer Motion animations, floating dock navigation, interactive Recharts visualizations, local Papa Parse CSV validation, and a draggable Gemini + RAG AI assistant. However, **all dashboard market prices, forecasts, supply-demand balances, and market recommendations are driven by hardcoded demo constants in `frontend/src/data/demoData.ts`**, not by the ML backend.
2. **Nested AI/RAG FastAPI Backend (`frontend/backend/`):** A dedicated FastAPI service (`/api/ai/health`, `/api/ai/rag/reindex`, `/api/ai/chat/stream`) using `google-genai` and an in-memory cosine-similarity RAG store over 3 Markdown knowledge files (`9` chunks). The frontend (`frontend/src/services/assistantService.ts`) is actively wired to this service on `http://localhost:8000`. Currently `GEMINI_API_KEY` is not configured, so it honestly falls back to deterministic demo tool calculations + local hashed embeddings.
3. **Root ML & AGMARKNET FastAPI Backend (`backend/`):** A separate FastAPI service (`backend/api.py` + `backend/mandi_api.py`, launched via `backend/start.py` on port `8000`) serving historical 2023–2024 ML forecasts for Jan 1–7, 2025 (`/health`, `/predict`, `/metrics`, `/tomato-pilot`, `/scenario`, `/market-prices`). **The frontend makes zero HTTP calls to any of these endpoints**, `backend/api.py` has **no CORS middleware** (blocking browser cross-origin requests), and its market names (`Davangere`, `Chikkamagalore`, `Mysore (Bandipalya)`) differ from the frontend's (`Davanagere`, `Bengaluru`, `Mysuru`) — including a **different physical market** (`Chikkamagalore` vs `Bengaluru`).

---

## 2. Complete Project Structure

### Directory & File Classification

| Path | Role | Active Status | Notes |
|---|---|---|---|
| `frontend/src/main.tsx`, `App.tsx` | Frontend entry point & root state | **Active** | Manages page, commodity, market, horizon, simulation, CSV state |
| `frontend/src/pages/*.tsx` (6 files) | Dashboard pages | **Active** | Overview, Data Management, Price Forecasting, Supply-Demand, Market Recommendation, What-If |
| `frontend/src/data/demoData.ts` | Hardcoded demo dataset | **Active** | Drives all dashboard KPIs, charts, and calculations |
| `frontend/src/utils/marketCalculations.ts`, `csvParser.ts`, `formatters.ts` | Frontend math, CSV validation, INR formatting | **Active** | Deterministic client-side logic |
| `frontend/src/services/assistantService.ts` | AI backend HTTP/SSE client | **Active** | Connects to `VITE_AI_BACKEND_URL` or `http://localhost:8000` |
| `frontend/src/context/AssistantContext.tsx`, `hooks/*.ts` | Assistant & dashboard state | **Active** | `useAssistant.ts`, `useDashboardContext.ts`, `useDraggable.ts` |
| `frontend/src/components/**` | UI, charts, motion, brand, dock, assistant | **Active** | Recharts, Framer Motion, Liquid Glass CSS |
| `frontend/backend/main.py` | AI/RAG FastAPI app | **Active (AI)** | Port 8000; CORS enabled for `localhost:5173` |
| `frontend/backend/ai/*.py` (9 files) | Gemini, RAG, embeddings, vector store, tools | **Active (AI)** | `routes.py`, `gemini_service.py`, `rag_service.py`, `market_tools.py`, etc. |
| `frontend/backend/knowledge/*.md` (3 files) | RAG knowledge base | **Active (AI)** | `agripulse_overview.md`, `farmer_advisory_faq.md`, `market_records_karnataka.md` |
| `frontend/backend/tests/test_ai_backend.py` | AI backend unit tests | **Active (Test)** | 7 unit tests (all pass) |
| `backend/start.py` | Root ML/Mandi server launcher | **Active (ML)** | Runs `mandi_api:app` on `127.0.0.1:8000` (collides with `frontend/backend`) |
| `backend/api.py` | Root ML FastAPI routes | **Active (ML)** | `/health`, `/predict`, `/tomato-pilot`, `/metrics`, `/scenario` |
| `backend/mandi_api.py` | Extends `api.py` with AGMARKNET live feed | **Active (ML)** | Adds `/market-prices` via `api.data.gov.in` |
| `backend/check_mandi.py` | Near-exact duplicate of `mandi_api.py` | **Duplicate / Unused** | Lines 1–105 duplicate `mandi_api.py` |
| `backend/ML_MODULE/predict.py` | Inference wrapper | **Active (ML)** | Reads precomputed JSONs in `ML_MODULE/models/*.json` |
| `backend/ML_MODULE/train.py`, `evaluate.py`, `feature_engineering.py`, `preprocessing.py` | Offline training & backtesting pipeline | **Offline / Dev** | Not invoked at runtime by `api.py` |
| `backend/ML_MODULE/models/*.json`, `arima/*.pkl`, `random_forest/*.joblib` | Precomputed forecasts & serialized models | **JSON Active / PKL Unused** | `predict.py` reads `.json` only; `.pkl`/`.joblib` unused at runtime |
| `backend/ML_MODULE/datasets/processed/clean.csv` | Processed 2023–2024 dataset | **Offline / Dev** | 2,634 rows (`2023-01-01` to `2024-12-31`) |
| `backend/ml_delivery/*` | PS02 packaged delivery bundle | **Duplicate / Delivery** | `trained_model.pkl`, `historical_prices.csv`, `feature_columns.json`, `model_metrics.json` |
| `backend/tomato.py`, `tomato_nov.csv`, `tomato_forecast.csv`, `tomato_metrics.json`, `tomato_rf.joblib`, `tomato_test.csv` | Nov 2026 Tomato pilot scripts & outputs | **Partially Active** | `/tomato-pilot` reads `tomato_forecast.csv` & `tomato_metrics.json` |
| `backend/compare.py`, `actual_week.csv`, `January_comparison.csv`, `demo.py`, `pack.py`, `test_api.py`, `scenario.json` | Evaluation, packaging, and test scripts | **Offline / Test** | `test_api.py` tests `api.py` |

### Architecture Summary

```text
[Browser: React + Vite (port 5173)]
   ├── Dashboard Pages (Overview, Forecast, Supply-Demand, Markets, What-If)
   │      └── Reads 100% from local demoData.ts + marketCalculations.ts (NO backend calls)
   ├── Data Management Page
   │      └── Local Papa Parse in browser memory (NO upload)
   └── Floating AI Assistant (assistantService.ts)
          └── HTTP/SSE ──► [frontend/backend/main.py (port 8000)]
                              ├── /api/ai/health
                              ├── /api/ai/rag/reindex
                              └── /api/ai/chat/stream (Gemini + LocalVectorStore + demo market_tools.py)

[DISCONNECTED] [backend/start.py -> mandi_api:app (also defaults to port 8000)]
   ├── /health, /predict, /metrics, /tomato-pilot, /scenario (reads precomputed JSON/CSV)
   └── /market-prices (queries api.data.gov.in if DATA_GOV_API_KEY is set)
```

---

## 3. Technology Stack

- **Frontend (`frontend/package.json`):** React `18.3.1`, TypeScript `~5.6.2`, Vite `6.0.5` (with `vite-plugin-singlefile` `2.0.3`), Tailwind CSS `^4.0.0`, Framer Motion `^15.0.2`, Recharts `^2.15.0`, Lucide React `^0.469.0`, Papa Parse `^5.4.1`, `@fontsource/inter` & `@fontsource/poppins`. Note: `axios` `^1.7.9` is listed in `dependencies` but **never imported anywhere**.
- **AI Backend (`frontend/backend/requirements.txt`):** FastAPI `>=0.115.0`, Uvicorn `>=0.32.0`, `google-genai >=1.0.0`, Pydantic `>=2.9.0`, `python-dotenv >=1.0.1`, NumPy `>=2.1.0`.
- **Root ML/Mandi Backend (`backend/api_requirements.txt`, `backend/requirements.txt`):** FastAPI `>=0.115,<1`, Uvicorn `>=0.30`, `httpx >=0.27,<0.29`; offline ML training stack pinned for Python 3.12 (`joblib==1.5.3`, `numpy==2.3.5`, `pandas==2.2.3`, `scikit-learn==1.8.0`, `scipy==1.17.0`, `statsmodels==0.14.6`).

---

## 4. Frontend Audit

- **Overview Dashboard (`frontend/src/pages/OverviewPage.tsx`):** Displays `DEMO_RECORDS_COUNT` (`2450`), current modal price, 7-day predicted price, market status, trend chart, market comparison chart, supply-demand chart, best route card, alerts, and recent sample prices. **100% sourced from `demoData.ts` and `marketCalculations.ts`.**
- **Data Management (`frontend/src/pages/DataManagementPage.tsx`, `frontend/src/utils/csvParser.ts`):** Client-side Papa Parse validation (5 MB max, checks `.csv` extension, empty file, quote errors, blank/duplicate headers, consistent row width, missing cells, duplicate rows). Includes "Preview sample.csv" and "Download sample.csv". Intentionally local-only; optionally shares summary metadata with AI Assistant via `shareCsvWithAi` checkbox.
- **Price Forecasting (`frontend/src/pages/PriceForecastingPage.tsx`):** Shows `SAMPLE_MAE_RS_PER_Q` (`48`) and `SAMPLE_RMSE_RS_PER_Q` (`63`), horizon selector (`3`, `5`, `7` days), `PriceTrendChart`, and daily cards. Explicitly states: *"Fixed sample offsets are added to the selected modal price... No trained ML model runs in this frontend-only demo."* **No ML model selector** (ARIMA/RF/MA7/Naive) exists in the UI.
- **Supply-Demand Intelligence (`frontend/src/pages/SupplyDemandPage.tsx`):** Computes `Available Supply`, `Net Market Requirement`, `Mismatch`, `Mismatch %`, and `Status` locally from `EXPECTED_ARRIVALS_Q`, `BASE_DEMAND_Q` (`1000`), `OPENING_STOCK_Q` (`100`), `TARGET_CLOSING_STOCK_Q` (`100`).
- **Market Recommendation (`frontend/src/pages/MarketRecommendationPage.tsx`):** Ranks `Davanagere`, `Bengaluru`, `Mysuru` by net revenue using `MODAL_PRICES` and fictional `DISTANCE_MATRIX_KM` (`[0, 265, 310]`, etc.). User controls quantity (quintals) and transport rate (`₹/tonne-km`).
- **What-If Simulation (`frontend/src/pages/WhatIfSimulationPage.tsx`):** Presets A (`+30%` arrivals), B (`+20%` demand), C (`+30% / +20%`), Reset, and independent sliders (`-50%` to `+100%`). Explicitly states *"This simulation does not predict prices."*
- **Crop & Market Selection, Search, Notifications (`frontend/src/components/layout/Header.tsx`):** Crop (`Tomato`, `Onion`) and Market (`Davanagere`, `Bengaluru`, `Mysuru`) selectors, local token search over the 6 `(commodity, market, price)` combinations, and contextual alerts derived by `getContextualAlerts()`.
- **Weather Information:** **Not implemented.** Only mentioned in a disclaimer string in `PriceForecastingPage.tsx:182`.
- **Government Market Prices:** **Not implemented in frontend.** `DemoBadge` (`frontend/src/components/common/DemoBadge.tsx`) explicitly displays `"DEMO DATA – Not Live Government Market Data"`.
- **AI Chatbot (`frontend/src/components/assistant/*`, `hooks/useAssistant.ts`, `services/assistantService.ts`):** Draggable launcher, animated SVG logo (`AnimatedLogo.tsx`), SSE streaming via `fetch` to `http://localhost:8000/api/ai/chat/stream`, health check to `/api/ai/health`, allowlist navigation commands, and explicit offline fallback card when port 8000 is unreachable.
- **UI/UX & Animations:** Uses Framer Motion (`MotionPrimitives.tsx`), Liquid Glass CSS (`.glass-light`, `.glass-warm` in `index.css`), `AgriPulseDock.tsx` floating dock, `MobileNav.tsx`, `Sidebar.tsx`, and `prefers-reduced-motion` support.
- **Mock/Random/TODO Search:** Zero `Math.random()`, zero `TODO`/`FIXME` comments, no fake loading spinners. Demo data is explicitly labeled as illustrative.

---

## 5. Backend Audit

### A. Root ML & AGMARKNET Backend (`backend/`)
- **Framework & Startup:** FastAPI (`backend/api.py` extended by `backend/mandi_api.py`), started via `python start.py` or `uvicorn mandi_api:app --port 8000`.
- **CORS:** **Missing.** No `CORSMiddleware` is configured in `api.py` or `mandi_api.py`. Browser `OPTIONS` preflight returns `405 Method Not Allowed`.
- **Inference:** `predict_price()` in `backend/ML_MODULE/predict.py` reads precomputed JSON files (`ML_MODULE/models/{commodity}_{markets[market]}.json`), **not** live ML inference.
- **Environment Variables:** `DATA_GOV_API_KEY` (read in `mandi_api.py:72`). Currently unset; `/market-prices` returns `503`.

### B. Nested AI/RAG Backend (`frontend/backend/`)
- **Framework & Startup:** FastAPI (`frontend/backend/main.py`), started via `uvicorn main:app --port 8000`.
- **CORS:** Configured via `ALLOWED_ORIGINS` env var (defaults to `http://localhost:5173,http://127.0.0.1:5173`), allowing `GET`, `POST`.
- **Rate Limiting:** In-memory per-IP bucket (`30` requests / `60s`) in `ai/routes.py:24-35`.
- **Environment Variables:** `GEMINI_API_KEY`, `GEMINI_MODEL` (`gemini-2.5-flash`), `GEMINI_EMBEDDING_MODEL` (`text-embedding-004`), `ALLOWED_ORIGINS`. `.env` does not exist; `GEMINI_API_KEY` is unset.

---

## 6. Complete API Inventory

| Endpoint | Method | Backend | Parameters / Body | Example Response / Observed Behavior | Test Status | Frontend Usage |
|---|---|---|---|---|---|---|
| `/health` | `GET` | `backend/api.py` | None | `{"status":"ok","historical":true,"markets":["Davangere","Chikkamagalore","Mysore (Bandipalya)"]}` | **200 OK** | Unused |
| `/predict` | `GET` | `backend/api.py` | `commodity`, `market`, `days` (1–7), `model` (`ARIMA`, `RandomForest`, `MA7`, `Naive`) | `{"commodity":"Onion","market":"Davangere","model":"RandomForest","as_of":"2024-12-31","dates":[...],"predicted_prices":[...],"uses_arrivals":true}` | **200 OK** (422 for `Bengaluru` or `days=8`) | Unused |
| `/metrics` | `GET` | `backend/api.py` | None | Array of 24 metric records (`commodity`, `market`, `model`, `N`, `MAE`, `RMSE`) | **200 OK** | Unused |
| `/tomato-pilot` | `GET` | `backend/api.py` | None | `{"historical":true,"as_of":"2026-11-26","unit":"INR/quintal","metrics":{...},"rows":[21 rows]}` | **200 OK** | Unused |
| `/scenario` | `POST` | `backend/api.py` | `Case` JSON (`commodity`, `day`, `quantity`, `model`, `inputs` for all 3 markets) | `{"historical":true,"assumptions":"...","baseline":[...],"scenario":[...]}` | **200 OK** | Unused |
| `/market-prices` | `GET` | `backend/mandi_api.py` | `commodity` (`Tomato` or `Onion`) | `503 {"detail":"Set DATA_GOV_API_KEY in the server terminal"}` when key unset | **503** (key unset) | Unused |
| `/api/replay` | `GET` | *None* | — | `404 Not Found` | **404** (Not Implemented) | Unused |
| `/api/compare` | `POST` | *None* | — | `404 Not Found` | **404** (Not Implemented) | Unused |
| `/api/weather` | `GET` | *None* | — | `404 Not Found` | **404** (Not Implemented) | Unused |
| `/api/ai/health` | `GET` | `frontend/backend/ai/routes.py` | None | `{"status":"ok","gemini_connected":false,"rag_ready":true,"indexed_chunks":9,"model":null,"message":"..."}` | **200 OK** | Used (`useAssistant.ts`) |
| `/api/ai/rag/reindex` | `POST` | `frontend/backend/ai/routes.py` | None | `{"status":"reindexed","indexed_chunks":9}` | **200 OK** | Unused by UI |
| `/api/ai/chat/stream` | `POST` | `frontend/backend/ai/routes.py` | `ChatRequest` (`message`, `language`, `history`, `dashboard_context`) | SSE stream (`citations`, optional `actions`, `meta`, `token`, `done`) | **200 OK** | Used (`assistantService.ts`) |

---

## 7. Frontend-Backend Integration Matrix

| Feature | Frontend File | Backend Endpoint | Current Data Source | Connection Status | Evidence | Required Fix |
|---|---|---|---|---|---|---|
| Overview KPIs & Charts | `OverviewPage.tsx` | `/predict`, `/market-prices` | `demoData.ts` | **MOCK DATA** | Imports `MODAL_PRICES`, `DEMO_RECORDS_COUNT` | Wire to ML/Mandi API or unified BFF |
| Price Forecasting | `PriceForecastingPage.tsx` | `/predict`, `/metrics` | `demoData.ts` (`FORECAST_OFFSETS`) | **MOCK DATA** | No `fetch`; displays fixed offsets + sample MAE `48` | Fetch `/predict` & `/metrics`, add model selector |
| Supply-Demand Intelligence | `SupplyDemandPage.tsx` | None (local) | `demoData.ts` + `marketCalculations.ts` | **FRONTEND ONLY BY DESIGN** | Pure client-side balance math; matches `ai/market_tools.py` | Keep or back with live arrivals if available |
| Market Recommendation | `MarketRecommendationPage.tsx` | None (or `/scenario`) | `demoData.ts` (`MODAL_PRICES`, `DISTANCE_MATRIX_KM`) | **MOCK DATA** | Fictional distance matrix & demo prices | Feed live/predicted prices into ranking |
| What-If Simulation | `WhatIfSimulationPage.tsx` | `/scenario` | `marketCalculations.ts` | **NOT CONNECTED** | Runs locally; `/scenario` in `backend/api.py` uses different schema | Align schema & optionally connect `/scenario` |
| CSV Upload & Validation | `DataManagementPage.tsx` | None | Browser `File` + Papa Parse | **FRONTEND ONLY BY DESIGN** | Intentionally local-only for privacy | No fix needed unless server persistence wanted |
| Live Gov Market Prices | `Header.tsx`, `DemoBadge.tsx` | `/market-prices` | Hardcoded `MODAL_PRICES` | **NOT CONNECTED** | `mandi_api.py` has `/market-prices`, frontend never calls it | Add frontend service + `DATA_GOV_API_KEY` |
| Weather Information | `PriceForecastingPage.tsx:182` | `/api/weather` (missing) | Not implemented | **NOT IMPLEMENTED** | Only mentioned as excluded factor | Implement weather API if required |
| Replay / Compare Endpoints | — | `/api/replay`, `/api/compare` | Not implemented | **NOT IMPLEMENTED** | Both return `404` on both backends | Implement if required by spec |
| AI Chatbot & RAG | `FloatingAssistant.tsx`, `useAssistant.ts` | `/api/ai/health`, `/api/ai/chat/stream` | `frontend/backend` SSE + fallback | **PARTIALLY CONNECTED** | `fetch` to port 8000 works; `GEMINI_API_KEY` unset | Set `GEMINI_API_KEY` in `frontend/backend/.env` |
| Tomato Pilot | — | `/tomato-pilot` | `tomato_forecast.csv` | **BACKEND ONLY** | Works on `backend/api.py`, no UI consumer | Optional UI tab or remove |

---

## 8. Market Name & Data Compatibility

| Frontend Label (`demoData.ts:3`) | Root Backend Label (`ML_MODULE/markets.json`) | `mandi_api.py` Alias Normalization (`mandi_api.py:13-15`) | Compatibility |
|---|---|---|---|
| `Davanagere` | `Davangere` | `davanagere` → `Davangere`, `davangere` → `Davangere` | **Spelling mismatch** (`a` extra in frontend). `GET /predict?market=Davanagere` fails with `422`. |
| `Mysuru` | `Mysore (Bandipalya)` | `mysurubandipalya` → `Mysore (Bandipalya)` (note: plain `mysuru` is NOT mapped!) | **Label mismatch.** `GET /predict?market=Mysuru` fails with `422`. |
| `Bengaluru` | *(Not in `markets.json`)* | *(Not in `aliases`)* | **Missing market.** `backend/` has `Chikkamagalore` instead of `Bengaluru`. |
| *(Not in frontend)* | `Chikkamagalore` | `chikkamagaluru`, `chikmagalur`, `chikkamagalore` → `Chikkamagalore` | **Different physical market** (~240 km from Bengaluru). **Must NOT map Bengaluru ↔ Chikkamagalore.** |

- **Commodities:** Both frontend and backend support `Tomato` and `Onion` only. Any other selection returns `422` on `/predict` and `/market-prices`.
- **Safe Normalization Strategy:** Normalize `Davanagere` ↔ `Davangere` and `Mysuru` ↔ `Mysore (Bandipalya)` via an explicit canonical market dictionary; keep `Bengaluru` and `Chikkamagalore` strictly separate, and either train/add `Bengaluru` models to `backend/` or display `Chikkamagalore` in the frontend when using the `2023–2024` ML backend.

---

## 9. Machine Learning Evaluation

- **Models Implemented (`backend/ML_MODULE/train.py`):** `Naive`, `MA7`, `ARIMA(1,1,0)`, `RandomForestRegressor` (`n_estimators=40, min_samples_leaf=3`).
- **Dataset (`backend/ML_MODULE/datasets/processed/clean.csv`):** `2,634` rows covering `2023-01-01` to `2024-12-31` for `Onion` and `Tomato` across `Davangere`, `Chikkamagalore`, `Mysore (Bandipalya)`.
- **Arrivals Usage:** `Arrival_Quantity` is present **only for Onion** (`1,206` non-empty rows) and **0 rows for Tomato**. Thus, only `Onion` + `RandomForest` uses arrival features (`uses_arrivals=True` in `api.py:15`).
- **Precomputed Snapshots vs Live Inference:** `predict.py` **does not load `.pkl`/`.joblib` or run inference**; it slices precomputed 7-day JSON files (`2025-01-01` to `2025-01-07`, `as_of: 2024-12-31`). New market data does **not** update predictions automatically.
- **Backtest & January Comparison Results (Observed):**
  - Expanding-window backtest (`ML_MODULE/model_metrics.csv`, 508 rows, Sep–Dec 2024): e.g., `Onion / Davangere` MAE: `MA7` `79.22`, `ARIMA` `86.36`, `Naive` `86.36`, `RandomForest` `98.34`; `Tomato / Davangere` MAE: `Naive` `314.29`, `ARIMA` `326.74`, `MA7` `517.69`, `RandomForest` `546.32`.
  - Separate Jan 1–7, 2025 comparison (`January_comparison.csv`, N=28 per model): `Naive` MAE `135.82`, `ARIMA` `145.78`, `RandomForest` `248.95`, `MA7` `256.44`.
  - Tomato Nov 2026 Pilot (`tomato_metrics.json`, N=17): `Naive` MAE `250.00`, `MA7` `397.90`, `RandomForest` `502.69`.
  - **Key Finding:** Simple baselines (`Naive`, `MA7`, `ARIMA`) outperform `RandomForest` on most evaluated pairs. Frontend does **not** display any of these ML outputs or metrics (shows illustrative `MAE=48`, `RMSE=63`).

---

## 10. Government Data Integration

- **Implementation (`backend/mandi_api.py`):** Queries `https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070` (AGMARKNET) filtered by `state=Karnataka` and `commodity` (`Tomato`/`Onion`).
- **Credential Status:** Requires `DATA_GOV_API_KEY`. Not configured in environment; live `/market-prices` returned `503`. Live upstream response is **UNVERIFIED**.
- **Caching & Staleness:** In-memory lock-protected cache (`900s` fresh TTL, `86400s` stale fallback window with `fallback: true`), `reported_today` boolean per record.
- **Limitations:** Does not update ML predictions, is not connected to the frontend, and `mandi_api.py` is duplicated in `check_mandi.py`.

---

## 11. Gemini and RAG Integration

- **Gemini SDK (`frontend/backend/ai/gemini_service.py`):** Uses official `google-genai` (`client.models.generate_content_stream`). `GEMINI_API_KEY` is **not configured**, so Gemini generation is currently **not operational** and returns an honest fallback message with deterministic tool numbers.
- **RAG Pipeline (`frontend/backend/ai/`):** `document_loader.py` chunks `frontend/backend/knowledge/*.md` (`9` chunks), `embeddings.py` uses `text-embedding-004` when `GEMINI_API_KEY` is set or falls back to deterministic 128-dim `local-hashed` trigram+word embeddings, and `vector_store.py` performs in-memory cosine similarity search.
- **Context & Privacy:** Receives `dashboard_context` (page, commodity, market, horizon, simulation, and `csvSummary` only if user checks `shareCsvWithAi`). Includes prompt-injection sanitization (`rag_service.py:9-16`).

---

## 12. Mathematical Validation

- **Frontend (`marketCalculations.ts`) & AI Backend (`ai/market_tools.py`):**
  - `Available Supply = Expected Arrivals + Opening Stock (100 q)` — **Verified & identical** in both.
  - `Net Requirement = Estimated Demand (1000 q) + Target Closing Stock (100 q)` — **Verified & identical**.
  - `Mismatch = Available Supply - Net Requirement`; `Mismatch % = (Mismatch / Net Requirement) * 100` — **Verified & identical**.
  - `Gross Revenue = Price * Quantity`; `Tonnes = Quantity / 10`; `Transport Cost = Distance * Rate * Tonnes`; `Net Revenue = Gross - Transport` — **Verified & identical**.
  - **Scenarios A/B/C (Tomato, Davanagere, base arrivals=1200, supply=1300, req=1100):** Baseline `+200 q` (`+18.18%`, Surplus); A (`+30%` arrivals) `+560 q`; B (`+20%` demand) `0 q` (Balanced); C (`+30% / +20%`) `+360 q`. All mathematically exact; prices do not change during simulation (explicitly disclosed).
- **Inconsistency with Root Backend (`backend/api.py` `/scenario`):**
  - `/scenario` uses `free_storage` instead of `opening_stock`/`target_closing_stock`, uses `excess = max(0, supply - demand - free_storage)`, subtracts flat `transport` (`INR/q`) per quintal instead of `distance * rate * tonnes`, and uses Jan 2025 forecast prices instead of `2450`/`1900` demo prices.

---

## 13. Data Flow Architecture

Currently, there are **two parallel, disconnected data flows**:
1. **Dashboard Flow:** `User Interaction → React State (App.tsx) → marketCalculations.ts + demoData.ts → Recharts / MetricCards`. Zero network calls.
2. **AI Assistant Flow:** `User Message → useAssistant.ts → assistantService.ts → POST /api/ai/chat/stream (port 8000) → RagService + market_tools.py (+ Gemini if key set) → SSE Stream → React State`.

---

## 14. Runtime, Browser & Network Test Results

| Check | Command / Target | Outcome | Details |
|---|---|---|---|
| Root Backend Unit Tests | `python test_api.py` (`backend/`) | **PASS** | All assertions on `/predict`, `/metrics`, `/tomato-pilot`, `/health`, `/scenario` passed |
| AI Backend Unit Tests | `python -m unittest tests/test_ai_backend.py -v` (`frontend/backend/`) | **PASS (7/7)** | `0.034s`; math, RAG, allowlist, missing-key honesty verified |
| TypeScript Check | `npm.cmd run typecheck` (`frontend/`) | **PASS (0 errors)** | `tsc --noEmit` exited `0` |
| Production Build | `npm.cmd run build` (`frontend/`) | **PASS** | `vite-plugin-singlefile` built `dist/index.html` (`4,601.37 kB`, gzip `2,965.33 kB`) in `6.27s` |
| Unified Launcher (`run.py`) | `python run.py` (`8000`, `8001`, `5173`) | **PASS** | All 3 services started simultaneously without port collision |
| Live ML CORS & Proxy | `OPTIONS/GET 127.0.0.1:8001/predict` & `localhost:5173/api/ml/predict` | **PASS** | `200 OK`, `ACAO=http://localhost:5173`, Vite proxy verified |
| Live AI CORS & Proxy | `GET 127.0.0.1:8000/api/ai/health` & `localhost:5173/api/ai/health` | **PASS** | `200 OK`, `rag_ready: true`, `indexed_chunks: 9` |
| Live Browser (Chrome DevTools) | `http://localhost:5173` | **UNVERIFIED (Blocked)** | Chrome DevTools MCP failed: `Could not find DevToolsActivePort` |

---

## 15. Errors, Missing Features & Priorities

| ID | Priority | Finding | Location | Impact | Recommended Solution |
|---|---|---|---|---|---|
| F-01 | **P0** | Root ML backend (`backend/`) and AI backend (`frontend/backend/`) both default to **port 8000** | `backend/start.py:12`, `frontend/src/services/assistantService.ts:11` | Cannot run both backends simultaneously without port conflict | Run ML backend on `8001` (or merge routers into one FastAPI app) |
| F-02 | **P0** | Dashboard ignores ML & Mandi backend completely; uses `demoData.ts` | `frontend/src/pages/*.tsx`, `demoData.ts` | Judges see static demo data instead of ML forecasts / AGMARKNET prices | Add `marketApiService.ts` calling `/predict`, `/metrics`, `/market-prices` with graceful fallback |
| F-03 | **P0** | `backend/api.py` has **no CORS middleware** | `backend/api.py:8` | Browser requests from `localhost:5173` to `backend/` will be blocked by CORS | Add `CORSMiddleware` matching `frontend/backend/main.py` |
| F-04 | **P1** | Market name mismatch & missing `Bengaluru` in ML backend | `demoData.ts:3`, `ML_MODULE/markets.json` | `/predict?market=Bengaluru` or `Davanagere` or `Mysuru` returns `422` | Normalize `Davanagere`↔`Davangere`, `Mysuru`↔`Mysore (Bandipalya)`; handle `Bengaluru` vs `Chikkamagalore` |
| F-05 | **P1** | `GEMINI_API_KEY` and `DATA_GOV_API_KEY` not configured | `frontend/backend/.env` (missing), `backend/mandi_api.py:72` | Gemini AI and live AGMARKNET prices are inactive | Configure `.env` keys before demo |
| F-06 | **P1** | `/scenario` math & schema differ from frontend What-If page | `backend/api.py:39-56`, `WhatIfSimulationPage.tsx` | Cannot directly connect What-If page to `/scenario` | Align schema or keep What-If client-side + document |
| F-07 | **P2** | Missing endpoints `/api/replay`, `/api/compare`, `/api/weather` | `backend/api.py` | `404` if external clients expect them | Implement or remove from expectations |
| F-08 | **P2** | Duplicate files (`check_mandi.py` vs `mandi_api.py`; `ml_delivery/` vs `ML_MODULE/`) | `backend/` | Maintenance confusion | Remove or archive `check_mandi.py` |
| F-09 | **P2** | Unused `axios` dependency & large `4.6 MB` singlefile build | `frontend/package.json:15`, `vite.config.ts` | Bloated bundle / unused dep | Remove `axios` if using `fetch` |
| F-10 | **P3** | No model selector (`ARIMA`, `RandomForest`, `MA7`, `Naive`) in `PriceForecastingPage.tsx` | `PriceForecastingPage.tsx` | Cannot showcase multi-model comparison in UI | Add model selector dropdown wired to `/predict` & `/metrics` |

---

## 16. Security & Configuration Findings

- **Secrets:** No `.env` files exist in the workspace; no API keys are hardcoded or exposed in source code.
- **Serialization:** `backend/ML_MODULE/train.py` and `ml_delivery/` use `.pkl` / `.joblib`; `README.md` appropriately warns to unpickle only trusted files. At runtime, `predict.py` only reads `.json`.
- **AI Safety:** `frontend/backend/ai/routes.py` enforces Pydantic length limits, per-IP rate limiting (`30/60s`), allowlisted UI actions, and prompt-injection sanitization (`rag_service.py`).

---

## 17. Transparent Completion Assessment

*Scoring is based strictly on verified requirements observed in source and test runs:*

| Area | Verified / Total Checks | Assessment | Basis |
|---|---|---|---|
| **Frontend UI & Logic** | 10 / 11 | **~91%** | 6 pages, charts, CSV parser, dock, motion, search, alerts, assistant UI all build & pass `tsc`; weather UI absent |
| **AI/RAG Backend (`frontend/backend`)** | 6 / 7 | **~86%** | Health, RAG reindex, SSE stream, 7/7 unit tests pass; `GEMINI_API_KEY` unset |
| **ML/Mandi Backend (`backend`)** | 6 / 8 | **~75%** | `/health`, `/predict`, `/metrics`, `/tomato-pilot`, `/scenario` pass; missing CORS, `DATA_GOV_API_KEY` unset, `/api/*` absent |
| **Frontend ↔ Backend Integration** | 2 / 8 | **~25%** | Only `/api/ai/health` & `/api/ai/chat/stream` connected; all 6 dashboard data flows use `demoData.ts` |
| **Machine Learning** | 4 / 6 | **~67%** | Valid backtesting & precomputed Jan 2025 JSONs; no live inference, Tomato lacks arrivals, baselines beat RF |
| **Government Data (AGMARKNET)** | 1 / 4 | **~25%** | Code & caching implemented in `mandi_api.py`, but unverified without key and disconnected from UI |
| **Overall Hackathon Readiness** | — | **Moderate (Demo-ready UI + AI architecture; needs P0/P1 wiring for full-stack claim)** | UI + local fallback + RAG structure are strong; must not claim live ML or live mandi prices unless wired & keyed |

---

## 18. Recommended Integration Plan

1. **Resolve Port Collision & CORS (P0):** Keep AI backend on `8000` (or `8001`) and run `backend/mandi_api.py` on `8001` (with `CORSMiddleware` added to `backend/api.py`), or mount `backend/api.py` routes into a single FastAPI server.
2. **Add Frontend ML/Mandi Service with Fallback (P0):** Create `frontend/src/services/marketApiService.ts` to fetch `/predict`, `/metrics`, and `/market-prices`, falling back cleanly to `demoData.ts` with an explicit `"DEMO FALLBACK"` badge if offline.
3. **Normalize Market Labels (P1):** Map `Davanagere` → `Davangere` and `Mysuru` → `Mysore (Bandipalya)` in the API client; handle `Bengaluru` vs `Chikkamagalore` honestly without conflating them.
4. **Configure Credentials (P1):** Add `GEMINI_API_KEY` to `frontend/backend/.env` and `DATA_GOV_API_KEY` to the ML/Mandi server environment.

---

## 19. Final Technical Verdict

1. **Are the frontend and backend already connected?** **Partially.** The frontend is connected to `frontend/backend/` (AI/RAG on port 8000), but **completely disconnected** from `backend/` (ML & AGMARKNET).
2. **Which exact features are connected?** Only the AI Chatbot health check (`GET /api/ai/health`) and streaming chat (`POST /api/ai/chat/stream`).
3. **Which features still require integration?** Price Forecasting (`/predict`, `/metrics`), Live Government Market Prices (`/market-prices`), Tomato Pilot (`/tomato-pilot`), What-If / Market Recommendation backend sync (`/scenario`), and Weather (not implemented).
4. **Is the dashboard using actual backend data?** **No.** All KPIs, charts, and tables read from `frontend/src/data/demoData.ts`.
5. **Are ML predictions genuine or precomputed?** **Precomputed historical snapshots.** `backend/ML_MODULE/predict.py` reads static JSON files for Jan 1–7, 2025 (`as_of: 2024-12-31`); the frontend itself uses fixed `FORECAST_OFFSETS` (`[45, 28, 90, 65, 105, 155, 130]`).
6. **Are current government market prices available?** **Not currently.** `mandi_api.py` implements AGMARKNET fetching, but `DATA_GOV_API_KEY` is unset (returns `503`) and the frontend never calls it.
7. **Is Gemini actually operational?** **Not currently.** The `google-genai` integration is implemented in `frontend/backend/ai/gemini_service.py`, but `GEMINI_API_KEY` is not set, so it returns deterministic fallback text.
8. **Is RAG genuinely implemented?** **Yes (lightweight local RAG).** `RagService` chunks 3 Markdown files (`9` chunks) into `LocalVectorStore` using `text-embedding-004` (or `local-hashed` fallback) and retrieves top-k citations.
9. **Are there duplicate or conflicting implementations?** **Yes:** two separate FastAPI backends both targeting port `8000`; `backend/check_mandi.py` duplicates `backend/mandi_api.py`; `backend/ml_delivery/` duplicates `backend/ML_MODULE/` artifacts; `frontend/backend/ai/market_tools.py` duplicates `frontend/src/utils/marketCalculations.ts`.
10. **Which files need modification?** `backend/api.py` (CORS), `backend/start.py` (port), `frontend/src/services/` (new ML/Mandi client), `frontend/src/pages/PriceForecastingPage.tsx` & `OverviewPage.tsx` (consume API), `frontend/backend/.env` (keys).
11. **What should be fixed first?** Fix the port `8000` collision and add `CORSMiddleware` to `backend/api.py`, then wire `/predict` and `/metrics` into `PriceForecastingPage.tsx`.
12. **Is the project ready for a hackathon demonstration?** **Only as a frontend + RAG-architecture demo**, unless P0/P1 integration and API keys are configured. Judges should **not** be told the dashboard currently shows live ML or live mandi prices.
13. **Can the existing frontend design be preserved?** **Yes, 100%.** All pages, Liquid Glass UI, Framer Motion, dock, and draggable assistant can remain intact while swapping data sources.
14. **What is the safest and fastest integration strategy?** Run `backend/mandi_api.py` on port `8001` with CORS enabled, keep `frontend/backend` on port `8000`, add a thin `marketApiService.ts` with automatic fallback to `demoData.ts`, and configure `.env` keys.
15. **What remains unverified?** Live Chrome browser rendering/console/network inspection (blocked by missing `DevToolsActivePort`), live `api.data.gov.in` response (no `DATA_GOV_API_KEY`), and live Gemini streaming output (no `GEMINI_API_KEY`).

### Overall Integration Verdict: **B. PARTIALLY INTEGRATED**

---

### Exact Commands to Run the Existing Project Locally

1. **Start the AI/RAG Backend (Port 8000):**
   ```powershell
   cd "c:\Users\veere\Downloads\finial agri\frontend\backend"
   python -m uvicorn main:app --host 127.0.0.1 --port 8000
   ```
2. **Start the Root ML & AGMARKNET Backend (on Port 8001 to avoid port 8000 collision):**
   ```powershell
   cd "c:\Users\veere\Downloads\finial agri\backend"
   python -m uvicorn mandi_api:app --host 127.0.0.1 --port 8001
   ```
   *(Or use `python start.py` on port `8000` if the AI backend is not running.)*
3. **Start the Frontend Dev Server (Port 5173):**
   ```powershell
   cd "c:\Users\veere\Downloads\finial agri\frontend"
   npm.cmd run dev -- --port 5173
   ```
4. **Run Existing Tests:**
   ```powershell
   cd "c:\Users\veere\Downloads\finial agri\backend"; python test_api.py
   cd "c:\Users\veere\Downloads\finial agri\frontend\backend"; python -m unittest tests/test_ai_backend.py -v
   cd "c:\Users\veere\Downloads\finial agri\frontend"; npm.cmd run typecheck; npm.cmd run build
   ```
