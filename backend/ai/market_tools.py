"""Deterministic agricultural market calculation tools & allowlist navigation."""

from __future__ import annotations

import csv
from pathlib import Path
from typing import Any

from services.dataset_service import get_dataset_records, get_synthetic_records
from services.forecasting_service import generate_forecast
from services.supply_demand_service import analyze_market_balance, load_market_config

try:
    from ML_MODULE.predict import predict_price as _ml_predict_price
except Exception:
    _ml_predict_price = None

CLEAN_CSV = Path(__file__).resolve().parent.parent / "ML_MODULE" / "datasets" / "processed" / "clean.csv"

MARKETS: list[str] = ["Davangere", "Chikkamagalore", "Mysore (Bandipalya)"]
COMMODITIES: list[str] = ["Tomato", "Onion"]
NAV_PAGES: list[str] = [
    "overview",
    "data-management",
    "price-forecasting",
    "supply-demand",
    "market-recommendation",
    "what-if",
]

MARKET_ALIASES: dict[str, str] = {
    "davangere": "Davangere",
    "davanagere": "Davangere",
    "chikkamagalore": "Chikkamagalore",
    "chikkamagaluru": "Chikkamagalore",
    "chikmagalur": "Chikkamagalore",
    "mysore (bandipalya)": "Mysore (Bandipalya)",
    "mysorebandipalya": "Mysore (Bandipalya)",
    "mysurubandipalya": "Mysore (Bandipalya)",
    "mysuru (bandipalya)": "Mysore (Bandipalya)",
    "mysuru": "Mysore (Bandipalya)",
    "mysore": "Mysore (Bandipalya)",
}


def normalize_market(market: str) -> str | None:
    """Normalize market aliases to exact backend identifiers.
    Never maps Bengaluru to Chikkamagalore."""
    key = market.strip().lower()
    if key in ("bengaluru", "bangalore"):
        return None
    return MARKET_ALIASES.get(key)


EXPECTED_ARRIVALS_Q: dict[str, dict[str, float]] = {
    "Tomato": {"Davangere": 1200, "Chikkamagalore": 950, "Mysore (Bandipalya)": 1000},
    "Onion": {"Davangere": 1250, "Chikkamagalore": 980, "Mysore (Bandipalya)": 1050},
}

BASE_DEMAND_Q = 1000.0
OPENING_STOCK_Q = 100.0
TARGET_CLOSING_STOCK_Q = 100.0

# Symmetric approximate road distances in km indexed by MARKETS order
DISTANCE_MATRIX_KM: list[list[float]] = [
    [0, 155, 310],
    [155, 0, 175],
    [310, 175, 0],
]


def _load_clean_csv_records(commodity: str, market: str) -> list[dict[str, Any]]:
    if not CLEAN_CSV.exists():
        return []
    rows: list[dict[str, Any]] = []
    with CLEAN_CSV.open(newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r.get("Commodity") == commodity and r.get("Market") == market:
                rows.append(
                    {
                        "date": r["Date"],
                        "price_rs_per_q": float(r["Modal_Price"]),
                    }
                )
    rows.sort(key=lambda x: x["date"])
    return rows


def getCurrentMarketPrice(
    commodity: str,
    market: str,
    dataset_id: str = "bundled",
) -> dict[str, Any]:
    if dataset_id == "synthetic":
        norm_m = normalize_market(market)
        if norm_m is None or commodity not in COMMODITIES:
            return {
                "available": False,
                "status": "Data unavailable",
                "commodity": commodity,
                "market": market,
                "modal_price_rs_per_q": None,
                "last_sample_date": None,
                "data_type": "Reproducible Synthetic Dataset",
            }
        recs, meta = get_synthetic_records(commodity=commodity, market=norm_m, impute=True)
        if not recs:
            return {
                "available": False,
                "status": "Data unavailable",
                "commodity": commodity,
                "market": norm_m,
                "modal_price_rs_per_q": None,
                "last_sample_date": None,
                "data_type": "Reproducible Synthetic Dataset",
            }
        last = recs[-1]
        return {
            "available": True,
            "status": "Available",
            "commodity": commodity,
            "market": norm_m,
            "modal_price_rs_per_q": float(last["modal_price_inr_per_q"]),
            "last_sample_date": last["date"],
            "data_type": f"Reproducible Synthetic Dataset (Seed {meta.get('seed', 42)})",
        }

    if dataset_id != "bundled":
        norm_m = normalize_market(market) or market.strip()
        recs = get_dataset_records(dataset_id, commodity=commodity, market=norm_m)
        if not recs:
            return {
                "available": False,
                "status": "Data unavailable",
                "commodity": commodity,
                "market": market,
                "modal_price_rs_per_q": None,
                "last_sample_date": None,
                "data_type": f"Imported Dataset ({dataset_id})",
            }
        last = recs[-1]
        return {
            "available": True,
            "status": "Available",
            "commodity": commodity,
            "market": norm_m,
            "modal_price_rs_per_q": float(last["modal_price_inr_per_q"]),
            "last_sample_date": last["date"],
            "data_type": f"Imported Dataset ({dataset_id})",
        }

    norm_m = normalize_market(market)
    if norm_m is None or commodity not in COMMODITIES:
        return {
            "available": False,
            "status": "Data unavailable",
            "commodity": commodity,
            "market": market,
            "modal_price_rs_per_q": None,
            "last_sample_date": None,
            "data_type": "Historical Dataset (clean.csv)",
        }

    rows = _load_clean_csv_records(commodity, norm_m)
    if not rows:
        return {
            "available": False,
            "status": "Data unavailable",
            "commodity": commodity,
            "market": norm_m,
            "modal_price_rs_per_q": None,
            "last_sample_date": None,
            "data_type": "Historical Dataset (clean.csv)",
        }

    last = rows[-1]
    return {
        "available": True,
        "status": "Available",
        "commodity": commodity,
        "market": norm_m,
        "modal_price_rs_per_q": last["price_rs_per_q"],
        "last_sample_date": last["date"],
        "data_type": "Historical Dataset (clean.csv)",
    }


def getHistoricalPrices(
    commodity: str,
    market: str,
    days: int = 14,
    dataset_id: str = "bundled",
) -> list[dict[str, Any]]:
    if dataset_id != "bundled":
        norm_m = normalize_market(market) or market.strip()
        recs = get_dataset_records(dataset_id, commodity=commodity, market=norm_m)
        return [
            {"date": r["date"], "price_rs_per_q": float(r["modal_price_inr_per_q"])}
            for r in recs[-days:]
        ]

    norm_m = normalize_market(market)
    if norm_m is None or commodity not in COMMODITIES:
        return []
    return _load_clean_csv_records(commodity, norm_m)[-days:]


def getPriceForecast(
    commodity: str,
    market: str,
    horizon_days: int = 7,
    model: str = "ARIMA",
    dataset_id: str = "bundled",
) -> dict[str, Any]:
    h = horizon_days if horizon_days in (3, 5, 7, 10, 14) else 7
    norm_m = normalize_market(market) if dataset_id in ("bundled", "synthetic") else (normalize_market(market) or market.strip())
    if norm_m is None or (dataset_id in ("bundled", "synthetic") and commodity not in COMMODITIES):
        return {
            "available": False,
            "status": "Data unavailable",
            "commodity": commodity,
            "market": market,
            "horizon_days": h,
            "forecast_days": [],
            "note": "Data unavailable: no trained model for this market.",
        }
    try:
        res = generate_forecast(
            dataset_id=dataset_id,
            commodity=commodity,
            market=norm_m,
            days=h,
            model=model,
        )
        prices = res["predicted_prices"]
        base = prices[0] if prices else 0.0
        return {
            "available": True,
            "status": "Available",
            "commodity": commodity,
            "market": norm_m,
            "model": res["model"],
            "as_of": res["as_of"],
            "horizon_days": h,
            "forecast_days": [
                {
                    "date": dt,
                    "predicted_price_rs_per_q": round(p, 2),
                    "delta_rs": round(p - base, 2),
                    "delta_pct": round(((p - base) / base) * 100, 2) if base else 0.0,
                }
                for dt, p in zip(res["dates"], prices)
            ],
            "uncertainty_status": res.get("uncertainty_status"),
            "source": f"{dataset_id} ({res['model']})",
        }
    except ValueError as exc:
        return {
            "available": False,
            "status": "Data unavailable",
            "commodity": commodity,
            "market": norm_m,
            "horizon_days": h,
            "forecast_days": [],
            "note": f"Data unavailable: {exc}",
        }


def getSupplyDemand(
    commodity: str,
    market: str,
    arrivals_delta_pct: float = 0.0,
    demand_delta_pct: float = 0.0,
) -> dict[str, Any]:
    norm_m = normalize_market(market)
    if norm_m is None or commodity not in EXPECTED_ARRIVALS_Q:
        return {
            "available": False,
            "commodity": commodity,
            "market": market,
            "expected_arrivals_q": None,
            "estimated_demand_q": None,
            "opening_stock_q": None,
            "target_closing_stock_q": None,
            "available_supply_q": None,
            "net_requirement_q": None,
            "mismatch_q": None,
            "mismatch_pct": None,
            "status": "Data unavailable",
        }

    base_arrivals = EXPECTED_ARRIVALS_Q[commodity][norm_m]
    arrivals = base_arrivals * (1.0 + arrivals_delta_pct / 100.0)
    demand = BASE_DEMAND_Q * (1.0 + demand_delta_pct / 100.0)
    supply = arrivals + OPENING_STOCK_Q
    req = demand + TARGET_CLOSING_STOCK_Q
    mismatch = supply - req
    mismatch_pct = (100.0 * mismatch / req) if req != 0 else 0.0
    status = "Balanced" if abs(mismatch) < 1e-9 else ("Surplus" if mismatch > 0 else "Shortage")
    return {
        "available": True,
        "commodity": commodity,
        "market": norm_m,
        "expected_arrivals_q": round(arrivals, 2),
        "estimated_demand_q": round(demand, 2),
        "opening_stock_q": OPENING_STOCK_Q,
        "target_closing_stock_q": TARGET_CLOSING_STOCK_Q,
        "available_supply_q": round(supply, 2),
        "net_requirement_q": round(req, 2),
        "mismatch_q": round(mismatch, 2),
        "mismatch_pct": round(mismatch_pct, 2),
        "status": status,
    }


def calculateTransportCost(
    origin: str,
    destination: str,
    quantity_quintals: float = 10.0,
    rate_rs_per_tonne_km: float = 4.0,
) -> dict[str, Any]:
    norm_orig = normalize_market(origin)
    norm_dest = normalize_market(destination)
    if norm_orig is None or norm_dest is None:
        return {
            "available": False,
            "status": "Data unavailable",
            "origin": origin,
            "destination": destination,
            "distance_km": None,
            "tonnes": quantity_quintals / 10.0,
            "transport_cost_rs": None,
        }
    i = MARKETS.index(norm_orig)
    j = MARKETS.index(norm_dest)
    distance_km = DISTANCE_MATRIX_KM[i][j]
    tonnes = quantity_quintals / 10.0
    cost = distance_km * rate_rs_per_tonne_km * tonnes
    return {
        "available": True,
        "status": "Available",
        "origin": norm_orig,
        "destination": norm_dest,
        "distance_km": distance_km,
        "tonnes": tonnes,
        "transport_cost_rs": round(cost, 2),
    }


def calculateNetRevenue(
    commodity: str,
    origin: str,
    destination: str,
    quantity_quintals: float = 10.0,
    rate_rs_per_tonne_km: float = 4.0,
    dataset_id: str = "bundled",
) -> dict[str, Any]:
    cp = getCurrentMarketPrice(commodity, destination, dataset_id=dataset_id)
    t_info = calculateTransportCost(origin, destination, quantity_quintals, rate_rs_per_tonne_km)
    if not cp["available"] or not t_info["available"]:
        return {
            "available": False,
            "status": "Data unavailable",
            "destination": destination,
            "price_rs_per_q": None,
            "distance_km": t_info["distance_km"],
            "gross_revenue_rs": None,
            "transport_cost_rs": t_info["transport_cost_rs"],
            "net_revenue_rs": None,
        }
    price = float(cp["modal_price_rs_per_q"])
    gross = price * quantity_quintals
    net = gross - float(t_info["transport_cost_rs"])
    return {
        "available": True,
        "status": "Available",
        "destination": cp["market"],
        "price_rs_per_q": price,
        "distance_km": t_info["distance_km"],
        "gross_revenue_rs": round(gross, 2),
        "transport_cost_rs": t_info["transport_cost_rs"],
        "net_revenue_rs": round(net, 2),
    }


def compareMarkets(
    commodity: str,
    origin: str,
    quantity_quintals: float = 10.0,
    rate_rs_per_tonne_km: float = 4.0,
    dataset_id: str = "bundled",
) -> list[dict[str, Any]]:
    if normalize_market(origin) is None:
        return []
    rows = [
        calculateNetRevenue(
            commodity,
            origin,
            dest,
            quantity_quintals,
            rate_rs_per_tonne_km,
            dataset_id=dataset_id,
        )
        for dest in MARKETS
    ]
    available_rows = [r for r in rows if r["available"]]
    available_rows.sort(key=lambda r: (-float(r["net_revenue_rs"]), float(r["distance_km"])))
    return available_rows


def runWhatIfSimulation(
    commodity: str,
    market: str,
    arrivals_delta_pct: float = 0.0,
    demand_delta_pct: float = 0.0,
) -> dict[str, Any]:
    return {
        "baseline": getSupplyDemand(commodity, market, 0.0, 0.0),
        "simulated": getSupplyDemand(commodity, market, arrivals_delta_pct, demand_delta_pct),
        "note": "Simulation evaluates supply-demand balance only; it does not predict prices.",
    }


def getDatasetSummary(dashboard_context: dict[str, Any]) -> dict[str, Any]:
    csv_summary = dashboard_context.get("csvSummary")
    if csv_summary:
        return {"uploaded_csv": csv_summary, "bundled_records_count": 2634}
    return {
        "uploaded_csv": None,
        "bundled_records_count": 2634,
        "note": "Using Karnataka 2023-2024 historical dataset (clean.csv).",
    }


def explainCurrentChart(dashboard_context: dict[str, Any]) -> str:
    page = dashboard_context.get("activePage", "overview")
    commodity = dashboard_context.get("commodity", "Tomato")
    market = dashboard_context.get("market", "Davangere")
    horizon = dashboard_context.get("horizonDays", 7)
    norm_m = normalize_market(str(market))
    if norm_m is None:
        return f"Active page '{page}' has {commodity} in {market}, where 2023-2024 ML data is unavailable."
    return (
        f"Active page '{page}' shows {commodity} in {norm_m} with a {horizon}-day "
        "forecast connected at the 2024-12-31 historical cutoff."
    )


def build_allowlist_actions(message: str) -> list[dict[str, Any]]:
    """Controlled allowlist of safe UI navigation commands."""
    q = message.lower()
    actions: list[dict[str, Any]] = []
    if any(w in q for w in ("open", "go to", "show", "switch", "navigate", "set")):
        if "forecast" in q:
            actions.append({"type": "navigate", "payload": {"page": "price-forecasting"}})
        elif "supply" in q or "demand" in q:
            actions.append({"type": "navigate", "payload": {"page": "supply-demand"}})
        elif "compare" in q or "recommendation" in q:
            actions.append({"type": "navigate", "payload": {"page": "market-recommendation"}})
        elif "simulation" in q or "what-if" in q:
            actions.append({"type": "navigate", "payload": {"page": "what-if"}})
        elif "data" in q or "csv" in q:
            actions.append({"type": "navigate", "payload": {"page": "data-management"}})
        elif "overview" in q or "dashboard" in q:
            actions.append({"type": "navigate", "payload": {"page": "overview"}})

        for c in COMMODITIES:
            if c.lower() in q:
                actions.append({"type": "set_commodity", "payload": {"commodity": c}})
                break
        for alias, canonical in MARKET_ALIASES.items():
            if alias in q:
                actions.append({"type": "set_market", "payload": {"market": canonical}})
                break
        if "seven" in q or "7 day" in q or "7-day" in q:
            actions.append({"type": "set_horizon", "payload": {"horizon": 7}})
        elif "five" in q or "5 day" in q or "5-day" in q:
            actions.append({"type": "set_horizon", "payload": {"horizon": 5}})
        elif "three" in q or "3 day" in q or "3-day" in q:
            actions.append({"type": "set_horizon", "payload": {"horizon": 3}})
    return actions
