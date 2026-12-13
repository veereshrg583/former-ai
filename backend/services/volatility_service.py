"""Price volatility, model comparison, and imported-dataset forecasting engine."""

from __future__ import annotations

import csv
import math
from pathlib import Path
from typing import Any

from services.dataset_service import get_dataset_records, get_synthetic_records

ML_DIR = Path(__file__).resolve().parent.parent / "ML_MODULE"
CLEAN_CSV = ML_DIR / "datasets" / "processed" / "clean.csv"
METRICS_CSV = ML_DIR / "model_metrics.csv"


def _load_bundled_series(commodity: str, market: str) -> list[dict[str, Any]]:
    if not CLEAN_CSV.exists():
        return []
    rows: list[dict[str, Any]] = []
    with CLEAN_CSV.open(newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r.get("Commodity") == commodity and r.get("Market") == market:
                arr_raw = (r.get("Arrival_Quantity") or "").strip()
                rows.append(
                    {
                        "date": r["Date"],
                        "modal_price": float(r["Modal_Price"]),
                        "arrivals_q": float(arr_raw) if arr_raw else None,
                    }
                )
    rows.sort(key=lambda x: x["date"])
    return rows


def compute_volatility(
    commodity: str,
    market: str,
    window: int = 7,
    dataset_id: str = "bundled",
) -> dict[str, Any]:
    if dataset_id == "bundled":
        series = _load_bundled_series(commodity, market)
    elif dataset_id == "synthetic":
        raw, _ = get_synthetic_records(commodity=commodity, market=market, impute=True)
        series = [
            {"date": r["date"], "modal_price": r["modal_price_inr_per_q"], "arrivals_q": r["arrivals_q"]}
            for r in raw
        ]
    else:
        raw = get_dataset_records(dataset_id, commodity=commodity, market=market)
        series = [
            {"date": r["date"], "modal_price": r["modal_price_inr_per_q"], "arrivals_q": r["arrivals_q"]}
            for r in raw
        ]

    if len(series) < 2:
        raise ValueError(f"Insufficient observations for volatility ({len(series)} rows).")

    returns: list[float] = []
    daily_points: list[dict[str, Any]] = []
    for idx, pt in enumerate(series):
        pct_change = 0.0
        if idx > 0 and series[idx - 1]["modal_price"] > 0:
            pct_change = ((pt["modal_price"] - series[idx - 1]["modal_price"]) / series[idx - 1]["modal_price"]) * 100.0
            returns.append(pct_change)
        window_slice = [s["modal_price"] for s in series[max(0, idx - window + 1) : idx + 1]]
        w_mean = sum(window_slice) / len(window_slice)
        w_var = sum((x - w_mean) ** 2 for x in window_slice) / len(window_slice)
        daily_points.append(
            {
                "date": pt["date"],
                "modal_price": round(pt["modal_price"], 2),
                "daily_pct_change": round(pct_change, 2),
                "rolling_mean": round(w_mean, 2),
                "rolling_std": round(math.sqrt(w_var), 2),
            }
        )

    recent_returns = returns[-window:] if len(returns) >= window else returns
    r_mean = sum(recent_returns) / len(recent_returns) if recent_returns else 0.0
    r_var = (
        sum((x - r_mean) ** 2 for x in recent_returns) / len(recent_returns)
        if recent_returns
        else 0.0
    )
    volatility_pct = math.sqrt(r_var)

    largest_drop = min(returns) if returns else 0.0
    first_w = daily_points[-min(len(daily_points), window)]["modal_price"]
    last_p = daily_points[-1]["modal_price"]
    trend = "Stable"
    if first_w > 0:
        net_move = ((last_p - first_w) / first_w) * 100.0
        if net_move > 2.0:
            trend = "Rising"
        elif net_move < -2.0:
            trend = "Falling"

    # Explicit thresholds on 7-day daily return standard deviation
    if volatility_pct < 3.0:
        level = "Low volatility"
    elif volatility_pct <= 7.0:
        level = "Moderate volatility"
    else:
        level = "High volatility"

    return {
        "commodity": commodity,
        "market": market,
        "dataset_id": dataset_id,
        "window_days": window,
        "observations": len(series),
        "as_of": series[-1]["date"],
        "seven_day_volatility_pct": round(volatility_pct, 2),
        "volatility_level": level,
        "largest_observed_drop_pct": round(largest_drop, 2),
        "price_trend": trend,
        "thresholds_note": "Low < 3% daily return std dev; Moderate 3%-7%; High > 7%. Historical volatility only, not a predicted crash.",
        "series": daily_points[-30:],
    }


def get_model_comparison() -> list[dict[str, Any]]:
    if not METRICS_CSV.exists():
        return []
    rows = list(csv.DictReader(METRICS_CSV.open(newline="", encoding="utf-8")))
    naive_map: dict[tuple[str, str], tuple[float, float]] = {}
    for r in rows:
        if r["model"] == "Naive":
            naive_map[(r["commodity"], r["market"])] = (float(r["MAE"]), float(r["RMSE"]))

    best_mae_by_pair: dict[tuple[str, str], float] = {}
    for r in rows:
        key = (r["commodity"], r["market"])
        mae = float(r["MAE"])
        if key not in best_mae_by_pair or mae < best_mae_by_pair[key]:
            best_mae_by_pair[key] = mae

    enriched: list[dict[str, Any]] = []
    for r in rows:
        key = (r["commodity"], r["market"])
        mae = float(r["MAE"])
        rmse = float(r["RMSE"])
        naive_mae, naive_rmse = naive_map.get(key, (mae, rmse))
        if naive_mae > 0:
            improvement_pct = ((naive_mae - mae) / naive_mae) * 100.0
        else:
            improvement_pct = 0.0
        enriched.append(
            {
                "commodity": r["commodity"],
                "market": r["market"],
                "model": r["model"],
                "horizon_days": 7,
                "training_cutoff": "2024-12-31",
                "evaluation_period": "Sep-Dec 2024 expanding-window",
                "N": int(r["N"]),
                "MAE": round(mae, 2),
                "RMSE": round(rmse, 2),
                "naive_MAE": round(naive_mae, 2),
                "naive_RMSE": round(naive_rmse, 2),
                "improvement_pct": round(improvement_pct, 2),
                "is_best": abs(mae - best_mae_by_pair.get(key, mae)) < 1e-6,
            }
        )
    return enriched


def _arima_110(prices: list[float], days: int) -> list[float]:
    """ARIMA(1,1,0) without drift, estimated by conditional least squares."""
    diff = [b - a for a, b in zip(prices, prices[1:])]
    denominator = math.fsum(x*x for x in diff[:-1])
    numerator = math.fsum(a*b for a, b in zip(diff, diff[1:]))
    # Constrain the AR coefficient to keep the differenced process stable.
    phi = max(-0.999, min(0.999, numerator / denominator)) if denominator else 0.0
    level, change = prices[-1], diff[-1]
    result = []
    for _ in range(days):
        change *= phi
        level += change
        result.append(level)
    return result


def _lag_forest(prices: list[float], days: int) -> list[float]:
    """Bootstrap CART regression trees with random feature subsets at each split."""
    from random import Random

    rng = Random(42)
    # Bound training cost for large CSVs. Each row ends with its target.
    samples = [tuple(prices[i-7:i+1]) for i in range(7, len(prices))]

    def grow(rows, depth):
        n = len(rows)
        total = math.fsum(row[7] for row in rows)
        mean = total / n
        if depth >= 9 or n < 4:
            return mean
        best_gain, split = 0.0, None
        for feature in rng.sample(range(7), 3):
            ordered = sorted(rows, key=lambda row: row[feature])
            left_sum = 0.0
            for i, row in enumerate(ordered[:-1], 1):
                left_sum += row[7]
                if i < 2 or n-i < 2 or row[feature] == ordered[i][feature]:
                    continue
                # Reduction in squared error for a split after sorted row i.
                gain = (left_sum - i*mean)**2 * n / (i*(n-i))
                if gain > best_gain:
                    best_gain = gain
                    split = (feature, row[feature])
        if split is None:
            return mean
        feature, threshold = split
        left, right = [], []
        for row in rows:
            (left if row[feature] <= threshold else right).append(row)
        return feature, threshold, grow(left, depth+1), grow(right, depth+1)

    def predict(tree, features):
        while isinstance(tree, tuple):
            index, threshold, left, right = tree
            tree = left if features[index] <= threshold else right
        return tree

    trees = [grow(rng.choices(samples, k=min(512, len(samples))), 0) for _ in range(64)]
    window = prices[-7:]
    result = []
    for _ in range(days):
        value = math.fsum(predict(tree, window) for tree in trees) / len(trees)
        result.append(value)
        window = window[1:] + [value]
    return result


def _imported_prices(history, days, model):
    from services.forecasting_service import _predict_from_history

    if model not in ("ARIMA", "RandomForest"):
        return _predict_from_history(history, days, model)
    prices = [row["modal_price"] for row in history]
    estimator = _arima_110 if model == "ARIMA" else _lag_forest
    try:
        values = estimator(prices, days)
    except (ArithmeticError, ValueError) as exc:
        raise ValueError(f"{model} could not fit this price history.") from exc
    if not all(math.isfinite(v) and v > 0 for v in values):
        raise ValueError(f"{model} produced invalid prices for this series.")
    return [round(float(v), 2) for v in values]


def forecast_imported_dataset(
    dataset_id: str, commodity: str, market: str, days: int = 7, model: str = "MA7"
) -> dict[str, Any]:
    from datetime import date, timedelta
    from statistics import median
    from services.forecasting_service import _calc_metrics

    if not 1 <= days <= 14:
        raise ValueError("Choose 1 to 14 days.")
    records = get_dataset_records(dataset_id, commodity=commodity, market=market)
    # Multiple varieties may be reported for one market on the same date.
    daily = {}
    for row in records:
        daily.setdefault(row["date"], []).append(row["modal_price_inr_per_q"])
    history = [{"date": dt, "modal_price": median(daily[dt])} for dt in sorted(daily)]
    if len(history) < 8:
        raise ValueError(f"Need 8 distinct price dates for {commodity} in {market}. Found {len(history)}.")
    prices = _imported_prices(history, days, model)
    cutoff = date.fromisoformat(history[-1]["date"])
    result = {
        "dataset_id": dataset_id, "commodity": commodity, "market": market, "model": model,
        "as_of": cutoff.isoformat(), "unit": "INR/quintal",
        "dates": [(cutoff + timedelta(days=i)).isoformat() for i in range(1, days + 1)],
        "predicted_prices": prices, "interval95": None, "historical": False,
        "uses_arrivals": False, "evaluation": None,
        "uncertainty_status": "No calibrated interval for imported prices",
        "disclaimer": "Modeled from uploaded daily median prices. Missing dates are skipped.",
    }
    if model == "ARIMA":
        result["disclaimer"] += " Python ARIMA(1,1,0), conditional least squares without drift."
    elif model == "RandomForest":
        result["disclaimer"] += " Python random forest, 64 regression trees with seven lagged prices."
    start = (cutoff - timedelta(days=13)).isoformat()
    train = [r for r in history if r["date"] < start]
    test = [r for r in history if r["date"] >= start]
    if len(train) < 8 and len(history) > 8:
        train, test = history[:8], history[8:]
    if len(train) >= 8:
        n = (cutoff - date.fromisoformat(train[-1]["date"])).days
        if n > 14:
            return result
        predicted = _imported_prices(train, n, model)
        actual = [r["modal_price"] for r in test]
        matched = [predicted[n-1-(cutoff-date.fromisoformat(r["date"])).days] for r in test]
        scores = _calc_metrics(actual, matched)
        naive = _calc_metrics(actual, [train[-1]["modal_price"]] * len(test))
        base = naive["MAE"]
        result["evaluation"] = {
            **scores, "N": len(test), "naive_MAE": base, "naive_RMSE": naive["RMSE"],
            "improvement_pct": round(100*(base-scores["MAE"])/base, 2) if base else None,
        }
    return result
