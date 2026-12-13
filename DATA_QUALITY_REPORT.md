# AgriPulse AI — Data Quality & Imputation Report

## 1. Synthetic Dataset (`backend/data/synthetic_agricultural_data.csv`, Seed `42`)
- **Date Range:** `2024-01-01` to `2025-12-31` (`4,386` raw rows across 6 `(commodity, market)` pairs)
- **Missing Values:** `125` raw missing cells (`2.85%`)
- **Outliers Flagged:** `35` documented outliers (`is_outlier = 1`, preserved, not deleted)
- **Imputation Policy:** Causal forward-fill for `<= 3` consecutive calendar days per `(commodity, market)` with explicit `price_imputed` / `arrivals_imputed` flags; gaps `> 3` days are excluded and listed in `exclusion_reasons`.

## 2. Bundled Historical Dataset (`backend/ML_MODULE/datasets/processed/clean.csv`)
- **Date Range:** `2023-01-01` to `2024-12-31` (`2,634` rows)
- **Arrivals Coverage:** `1,206` non-empty Onion rows; `0` Tomato arrival rows (missing arrivals preserved as `None`, never zero-filled).

## 3. User-Uploaded CSV Pipeline (`backend/services/dataset_service.py`)
- **Standardization:** `tonnes × 10 → quintals`, `kg ÷ 100 → quintals`, `₹/kg × 100 → ₹/quintal`, `₹/tonne ÷ 10 → ₹/quintal`, ISO `YYYY-MM-DD` dates, UTF-8 BOM stripped, duplicates removed, negative/non-finite values rejected.
