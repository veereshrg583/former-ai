# AgriPulse AI — System Architecture

## 1. High-Level System Architecture

```mermaid
flowchart LR
    User["Farmer / Analyst Browser (port 5173)"] --> React["React + TypeScript + Vite SPA"]
    React -->|"Axios / Fetch + Vite Proxy"| FastAPI["Unified FastAPI Backend (port 8000)"]
    FastAPI --> ML["ML_MODULE (Precomputed Jan 2025 JSONs & clean.csv)"]
    FastAPI --> DS["SQLite Dataset Store (backend/data/imported_datasets.db)"]
    FastAPI --> SD["Storage-Aware Supply-Demand & Redistribution Engine"]
    FastAPI --> RAG["AI & RAG Service (LocalVectorStore + market_tools.py)"]
    FastAPI -.->|"Optional (DATA_GOV_API_KEY)"| AGMARKNET["data.gov.in AGMARKNET API"]
    RAG -.->|"Optional (GEMINI_API_KEY)"| Gemini["Google Gemini API"]
```

## 2. CSV Ingestion & Normalization Pipeline

```mermaid
flowchart TD
    CSV["Uploaded CSV (UTF-8 BOM / Quoted)"] --> Parse["Header Alias & Unit Mapping"]
    Parse --> Clean["Trim, Capitalize, Market Aliases, Date ISO (YYYY-MM-DD)"]
    Clean --> Validate["Reject Invalid Dates, Negative/NaN Prices & Arrivals"]
    Validate --> Dedup["Deduplicate & Flag 3-Sigma Outliers (Preserved)"]
    Dedup --> SQLite["Store in SQLite (imported_datasets.db)"]
    SQLite --> Analytics["Feed Historical Charts, Volatility & Naive/MA7 Forecasting"]
```

## 3. Machine Learning & Volatility Pipeline

```mermaid
flowchart LR
    Data["clean.csv (2023-01-01 to 2024-12-31)"] --> Split["Chronological Expanding-Window Backtest"]
    Split --> Models["Naive | MA7 | ARIMA(1,1,0) | RandomForest"]
    Models --> Eval["MAE, RMSE & Improvement % vs Naive"]
    Data --> Vol["7-Day Return Std Dev Volatility Engine"]
```

## 4. Storage-Aware Supply-Demand & Market Recommendation Workflow

```mermaid
flowchart TD
    Inputs["Arrivals (A), Demand (D), Free Storage (C)"] --> Gap["Raw Gap = A - D"]
    Gap --> Store["Storable Surplus = max(0, min(Raw Gap, C))"]
    Gap --> Excess["Excess Beyond Capacity = max(0, A - D - C)"]
    Gap --> Short["Shortage = max(0, D - A)"]
    Fc["Forecast Price (₹/q) × Qty (q)"] --> Gross["Gross Revenue"]
    Trans["Transport (₹/t-km × km × t OR Direct ₹/q)"] --> Net["Net Revenue = Gross - Transport"]
    Gross --> Net
```

## 5. AI & RAG Architecture

```mermaid
sequenceDiagram
    participant UI as FloatingAssistant
    participant API as /api/ai/chat/stream
    participant RAG as RagService (9 Chunks)
    participant Tools as market_tools.py + ML_MODULE
    participant LLM as Gemini (if configured)
    UI->>API: message + dashboard_context
    API->>RAG: Retrieve top-3 citations
    API->>Tools: Compute forecast, balance & net revenue
    alt GEMINI_API_KEY set
        API->>LLM: Grounded prompt stream
        LLM-->>UI: SSE tokens + citations
    else Key unset
        API-->>UI: Honest deterministic + ML fallback
    end
```
