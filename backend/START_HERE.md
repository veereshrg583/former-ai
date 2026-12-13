# HackIgnite PS02 | Local backend
Extract ZIP. In this folder run

    python -m pip install -r api_requirements.txt
    python test_api.py
    python -m uvicorn api:app --port 8000

Open http://127.0.0.1:8000/docs for interactive tests. No retraining required. The API reads generated snapshots. No network data calls. GET /health lists exact labels. GET /predict?commodity=Onion&market=Davangere&days=7&model=RandomForest returns stored prices. GET /metrics gives rolling test scores. POST /scenario accepts the included scenario.json as an example; first result has highest forecast net revenue under full sale. Inputs are assumptions. No estimated causal effect of supply on price. Use only trusted pickle files.

## Two separate historical windows
1. ml_delivery contains the requested five files. Main six pairs use 2023–24 and forecast January 1–7, 2025. Only Onion RandomForest has arrivals. See README.md for sources and limitations. Backtest model comparison is distinct from January_comparison.csv. 
2. GET /tomato-pilot exposes a separate pooled forest from the supplied November 2026 Karnataka AGMARKNET Tomato report, 615 daily records across 34 markets. Original tonnes converted to quintals. Market labels are the report labels, not a verified crosswalk. Predictors include reported price, arrivals, seven-report means, weekday, horizon and market. Trained through Nov 20 for evaluation on Nov 21–27 where targets exist, then refit through Nov 26 for demo Nov 27–Dec 3. Never use the refit to score the earlier test. Only 17 targets across three markets. Naive had lower MAE than the forest. No long-term Tomato arrival claim. Do not combine these dates with January forecasts.

## Rebuild from prepared CSVs (Python 3.12)
    python -m pip install -r requirements.txt
    python -c "from ML_MODULE.train import run; run()"
    python compare.py
    python pack.py
    python tomato.py
    python test_api.py

Restart the API after rebuilding. Do not mix releases. Existing external frontend integration and live data are outside this package.
