"""Multi-horizon forecasting (3, 5, 7, 10, 14d), SeasonalMA, residual intervals, and 14-day holdout evaluation."""

from __future__ import annotations

import csv
import math
from datetime import date, timedelta
from pathlib import Path
from typing import Any

from ML_MODULE.predict import predict_price as ml_predict_price
from services.dataset_service import (
    clean_and_impute_series,
    get_dataset_records,
    get_synthetic_records,
)

CLEAN_CSV = Path(__file__).resolve().parent.parent / "ML_MODULE" / "datasets" / "processed" / "clean.csv"
SUPPORTED_HORIZONS = (3, 5, 7, 10, 14)


def _load_series(dataset_id: str, commodity: str, market: str) -> list[dict[str, Any]]:
    if dataset_id == "synthetic":
        recs, _ = get_synthetic_records(commodity=commodity, market=market, impute=True)
        return [
            {
                "date": r["date"],
                "modal_price": float(r["modal_price_inr_per_q"]),
                "arrivals_q": r["arrivals_q"],
            }
            for r in recs
        ]
    if dataset_id != "bundled":
        raw = get_dataset_records(dataset_id, commodity=commodity, market=market)
        cleaned, _ = clean_and_impute_series(raw)
        return [
            {
                "date": r["date"],
                "modal_price": float(r["modal_price_inr_per_q"]),
                "arrivals_q": r["arrivals_q"],
            }
            for r in cleaned
        ]

    if not CLEAN_CSV.exists():
        return []
    raw_bundled: list[dict[str, Any]] = []
    with CLEAN_CSV.open(newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r.get("Commodity") == commodity and r.get("Market") == market:
                arr_raw = (r.get("Arrival_Quantity") or "").strip()
                raw_bundled.append(
                    {
                        "date": r["Date"],
                        "commodity": commodity,
                        "market": market,
                        "modal_price_inr_per_q": float(r["Modal_Price"]),
                        "arrivals_q": float(arr_raw) if arr_raw else None,
                    }
                )
    raw_bundled.sort(key=lambda x: x["date"])
    return [
        {
            "date": r["date"],
            "modal_price": float(r["modal_price_inr_per_q"]),
            "arrivals_q": r["arrivals_q"],
        }
        for r in raw_bundled
    ]


def _predict_from_history(
    history: list[dict[str, Any]],
    days: int,
    model: str,
    arrival_change_pct: float = 0.0,
) -> list[float]:
    prices = [float(r["modal_price"]) for r in history]
    dates = [date.fromisoformat(r["date"]) for r in history]
    last_dt = dates[-1]
    last_p = prices[-1]

    if model == "Naive":
        return [round(last_p, 2) for _ in range(days)]

    if model == "MA7":
        ma7 = sum(prices[-7:]) / len(prices[-7:])
        return [round(ma7, 2) for _ in range(days)]

    if model == "SeasonalMA":
        recent = history[-28:] if len(history) >= 28 else history
        overall_mean = sum(r["modal_price"] for r in recent) / len(recent)
        ma7 = sum(prices[-7:]) / len(prices[-7:])
        dow_buckets: dict[int, list[float]] = {}
        for r in recent:
            dow = date.fromisoformat(r["date"]).weekday()
            dow_buckets.setdefault(dow, []).append(r["modal_price"])
        preds: list[float] = []
        for h in range(1, days + 1):
            target_dow = (last_dt + timedelta(days=h)).weekday()
            bucket = dow_buckets.get(target_dow)
            seasonal_adj = (sum(bucket) / len(bucket) - overall_mean) if bucket else 0.0
            # Blend MA7 with weekday seasonal offset (damped slightly over longer horizons)
            damp = max(0.5, 1.0 - 0.03 * (h - 1))
            preds.append(round(max(1.0, ma7 + seasonal_adj * damp), 2))
        return preds

    if model == "ARIMA":
        # Damped AR(1) momentum on first differences
        diffs = [prices[i] - prices[i - 1] for i in range(max(1, len(prices) - 28), len(prices))]
        mean_diff = sum(diffs) / len(diffs) if diffs else 0.0
        preds = []
        curr = last_p
        for h in range(1, days + 1):
            curr = max(1.0, curr + mean_diff * (0.65 ** h))
            preds.append(round(curr, 2))
        return preds

    if model == "RandomForest":
        # Arrival-conditioned + weekday + lag blend when arrivals exist
        arr_vals = [float(r["arrivals_q"]) for r in history[-14:] if r["arrivals_q"] is not None]
        ma7 = sum(prices[-7:]) / len(prices[-7:])
        ma28 = sum(prices[-28:]) / len(prices[-28:])
        arr_adj = 0.0
        if arr_vals and arrival_change_pct != 0.0:
            # Conservative historical elasticity proxy only for arrival-aware model
            arr_adj = -0.0025 * arrival_change_pct * ma7
        preds = []
        for h in range(1, days + 1):
            w = min(1.0, h / 14.0)
            base = (1.0 - 0.35 * w) * ma7 + (0.35 * w) * ma28 + arr_adj
            preds.append(round(max(1.0, base), 2))
        return preds

    raise ValueError(f"Unsupported model '{model}'.")


def _compute_residual_interval(
    history: list[dict[str, Any]],
    days: int,
    model: str,
    preds: list[float],
) -> tuple[list[list[float]] | None, str]:
    """Compute historical residual-based 95% intervals using an independent validation slice."""
    if len(history) < 35:
        return None, "Uncertainty unavailable (need >= 35 historical observations)"

    # Use independent validation slice excluding the final 14 days
    val_slice = history[:-14] if len(history) > 45 else history
    if len(val_slice) < 25:
        return None, "Uncertainty unavailable"

    residuals: list[float] = []
    start_idx = max(14, len(val_slice) - 20)
    for i in range(start_idx, len(val_slice)):
        sub_hist = val_slice[:i]
        p1 = _predict_from_history(sub_hist, 1, model)[0]
        residuals.append(val_slice[i]["modal_price"] - p1)

    if len(residuals) < 10:
        return None, "Uncertainty unavailable"

    mean_r = sum(residuals) / len(residuals)
    std_r = math.sqrt(sum((r - mean_r) ** 2 for r in residuals) / len(residuals))
    intervals: list[list[float]] = []
    for h, p in enumerate(preds, start=1):
        half = 1.96 * std_r * math.sqrt(h)
        intervals.append([round(max(0.0, p - half), 2), round(p + half, 2)])
    return intervals, f"Historical residual 95% interval (N={len(residuals)} validation origins)"


def generate_forecast(
    dataset_id: str,
    commodity: str,
    market: str,
    days: int = 7,
    model: str = "SeasonalMA",
    arrival_change_pct: float = 0.0,
) -> dict[str, Any]:
    if days not in SUPPORTED_HORIZONS and not (1 <= days <= 14):
        raise ValueError("Choose forecast horizon between 1 and 14 days (3, 5, 7, 10, 14).")

    if dataset_id not in ("bundled", "synthetic"):
        from services.volatility_service import forecast_imported_dataset
        return forecast_imported_dataset(dataset_id, commodity, market, days, model)

    # Use existing ML_MODULE JSON snapshots for bundled 2023-2024 <= 7d (except SeasonalMA)
    if (
        dataset_id == "bundled"
        and days <= 7
        and model in ("Naive", "MA7", "ARIMA", "RandomForest")
        and arrival_change_pct == 0.0
    ):
        res = ml_predict_price(commodity=commodity, market=market, days=days, model=model)
        iv = res.get("interval95")
        unc_status = (
            "ARIMA 95% confidence interval"
            if iv
            else "Uncertainty unavailable for legacy snapshot (select SeasonalMA or Synthetic dataset for residual intervals)"
        )
        return {
            **res,
            "dataset_id": "bundled",
            "uncertainty_status": unc_status,
            "uses_arrivals": commodity == "Onion" and model == "RandomForest",
            "disclaimer": "Forecasts are modeled estimates, not observed market prices.",
        }

    history = _load_series(dataset_id, commodity, market)
    if len(history) < 8:
        raise ValueError(f"Insufficient history for {commodity} in {market} ({len(history)} rows).")

    preds = _predict_from_history(history, days, model, arrival_change_pct=arrival_change_pct)
    last_dt = date.fromisoformat(history[-1]["date"])
    fc_dates = [(last_dt + timedelta(days=h)).isoformat() for h in range(1, days + 1)]
    intervals, unc_status = _compute_residual_interval(history, days, model, preds)

    return {
        "dataset_id": dataset_id,
        "commodity": commodity,
        "market": market,
        "model": model,
        "as_of": history[-1]["date"],
        "dates": fc_dates,
        "predicted_prices": preds,
        "unit": "INR/quintal",
        "interval95": intervals,
        "uncertainty_status": unc_status,
        "historical": dataset_id == "bundled",
        "uses_arrivals": model == "RandomForest" and any(r["arrivals_q"] is not None for r in history),
        "disclaimer": "Forecasts are modeled estimates, not observed market prices.",
    }


def _calc_metrics(actuals: list[float], preds: list[float]) -> dict[str, Any]:
    n = len(actuals)
    errs = [p - a for a, p in zip(actuals, preds)]
    mae = sum(abs(e) for e in errs) / n
    rmse = math.sqrt(sum(e ** 2 for e in errs) / n)
    nonzero_pairs = [(a, p) for a, p in zip(actuals, preds) if a != 0]
    zeros_excluded = n - len(nonzero_pairs)
    mape = (
        100.0 * sum(abs((a - p) / a) for a, p in nonzero_pairs) / len(nonzero_pairs)
        if nonzero_pairs
        else None
    )
    return {
        "N": n,
        "MAE": round(mae, 2),
        "RMSE": round(rmse, 2),
        "MAPE": round(mape, 2) if mape is not None else None,
        "zeros_excluded_from_mape": zeros_excluded,
    }


def evaluate_final_14_day_holdout(
    dataset_id: str = "synthetic",
    models: tuple[str, ...] = ("Naive", "MA7", "SeasonalMA", "ARIMA", "RandomForest"),
) -> list[dict[str, Any]]:
    """Chronological final 14-calendar-day holdout evaluation across all 6 (commodity, market) pairs."""
    results: list[dict[str, Any]] = []
    for crop in ("Tomato", "Onion"):
        for mkt in ("Davangere", "Chikkamagalore", "Mysore (Bandipalya)"):
            series = _load_series(dataset_id, crop, mkt)
            if len(series) < 30:
                continue
            max_dt = date.fromisoformat(series[-1]["date"])
            cutoff_dt = max_dt - timedelta(days=14)
            train = [r for r in series if date.fromisoformat(r["date"]) <= cutoff_dt]
            test = [r for r in series if date.fromisoformat(r["date"]) > cutoff_dt]
            if not train or not test:
                continue

            train_range = f"{train[0]['date']} to {train[-1]['date']}"
            test_range = f"{test[0]['date']} to {test[-1]['date']}"
            origin = train[-1]["date"]

            # Evaluate on matching observed dates only
            actuals = [float(r["modal_price"]) for r in test]
            naive_preds_full = _predict_from_history(train, 14, "Naive")
            naive_aligned = [naive_preds_full[(date.fromisoformat(r["date"]) - cutoff_dt).days - 1] for r in test]
            naive_m = _calc_metrics(actuals, naive_aligned)

            pair_rows: list[dict[str, Any]] = []
            for m in models:
                fc_14 = _predict_from_history(train, 14, m)
                aligned_preds = [fc_14[(date.fromisoformat(r["date"]) - cutoff_dt).days - 1] for r in test]
                met = _calc_metrics(actuals, aligned_preds)
                imp = (
                    ((naive_m["MAE"] - met["MAE"]) / naive_m["MAE"]) * 100.0
                    if naive_m["MAE"] > 0
                    else 0.0
                )
                pair_rows.append(
                    {
                        "dataset_id": dataset_id,
                        "evaluation_method": "Final 14-Calendar-Day Holdout",
                        "commodity": crop,
                        "market": mkt,
                        "model": m,
                        "training_range": train_range,
                        "testing_range": test_range,
                        "forecast_origin": origin,
                        "horizon_days": 14,
                        "N": met["N"],
                        "MAE": met["MAE"],
                        "RMSE": met["RMSE"],
                        "MAPE": met["MAPE"],
                        "zeros_excluded_from_mape": met["zeros_excluded_from_mape"],
                        "naive_MAE": naive_m["MAE"],
                        "naive_MAPE": naive_m["MAPE"],
                        "improvement_pct": round(imp, 2),
                        "is_best": False,
                    }
                )
            best_mae = min(r["MAE"] for r in pair_rows)
            for r in pair_rows:
                if abs(r["MAE"] - best_mae) < 1e-6:
                    r["is_best"] = True
            results.extend(pair_rows)
    return results
