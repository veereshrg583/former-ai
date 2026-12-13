# AgriPulse AI — Reproducibility Guide

## Environment & Versions
- **Python:** 3.12+ / 3.15 (`fastapi`, `uvicorn`, `httpx`, `pydantic`, `python-dotenv`)
- **Node.js / Frontend:** Vite `6.4.6`, React `18.3.1`, TypeScript `~5.6.2`
- **Default Random Seed:** `42` (`backend/config/generator_config.json`)

## One-Command Reproduction
```powershell
# Prepare deterministic synthetic dataset (seed 42) + MODEL_EVALUATION_FINAL.csv and launch full stack:
python run.py --demo --seed 42

# Prepare artifacts only (without starting servers):
python run.py --demo --seed 42 --prepare-only
```

## Dataset & Cleaning Parameters
- **Synthetic Date Range:** `2024-01-01` to `2025-12-31` (`4,386` rows across `Tomato` & `Onion` in `Davangere`, `Chikkamagalore`, `Mysore (Bandipalya)`).
- **Missing Value Imputation:** Causal forward-fill up to `3` consecutive calendar days independently per `(commodity, market)`. Gaps `> 3` days are flagged and excluded.
- **Historical Dataset Cutoff:** `2024-12-31` (`clean.csv`, `2,634` rows); `14`-day synthetic holdout: `2025-12-18` to `2025-12-31`.
- **Market Config:** `backend/config/market_config.json` (Thresholds: Acute `< 0.7`, Excess `> 1.3`, High Utilization `>= 80%`).
