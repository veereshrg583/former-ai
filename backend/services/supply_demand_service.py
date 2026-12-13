"""Storage-aware supply-demand mismatch engine with configurable thresholds and 7 distinct alerts."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

MARKET_CONFIG_PATH = Path(__file__).resolve().parent.parent / "config" / "market_config.json"


def load_market_config() -> dict[str, Any]:
    return json.loads(MARKET_CONFIG_PATH.read_text(encoding="utf-8"))


def analyze_market_balance(
    market: str,
    arrivals_q: float,
    demand_q: float,
    free_storage_q: float,
    opening_stock_q: float = 0.0,
    target_closing_stock_q: float = 0.0,
    use_advanced_stock: bool = False,
    shortage_alert_pct: float | None = None,
    occupied_storage_q: float | None = None,
    total_storage_q: float | None = None,
    acute_shortage_ratio: float | None = None,
    excess_supply_ratio: float | None = None,
    high_utilization_pct: float | None = None,
) -> dict[str, Any]:
    if arrivals_q < 0 or demand_q < 0 or free_storage_q < 0 or opening_stock_q < 0 or target_closing_stock_q < 0:
        raise ValueError("Quantities and storage capacity cannot be negative.")

    cfg = load_market_config()
    th = cfg.get("thresholds", {})
    m_cfg = cfg.get("market_parameters", {}).get(market, {})

    acute_ratio_th = acute_shortage_ratio if acute_shortage_ratio is not None else float(th.get("acute_shortage_ratio", 0.7))
    excess_ratio_th = excess_supply_ratio if excess_supply_ratio is not None else float(th.get("excess_supply_ratio", 1.3))
    high_util_th = high_utilization_pct if high_utilization_pct is not None else float(th.get("high_storage_utilization_pct", 80.0))
    shortage_pct_th = shortage_alert_pct if shortage_alert_pct is not None else float(th.get("shortage_alert_pct", 10.0))

    occ_q = occupied_storage_q if occupied_storage_q is not None else float(m_cfg.get("occupied_storage_q", 0.0))
    tot_q = total_storage_q if total_storage_q is not None else float(m_cfg.get("total_storage_capacity_q", occ_q + free_storage_q))

    if use_advanced_stock:
        available_supply = arrivals_q + opening_stock_q
        net_requirement = demand_q + target_closing_stock_q
        raw_gap = available_supply - net_requirement
        denom = net_requirement
    else:
        available_supply = arrivals_q
        net_requirement = demand_q
        raw_gap = arrivals_q - demand_q
        denom = demand_q

    supply_ratio: float | None = round(available_supply / denom, 3) if denom > 0 else None
    storable_surplus = max(0.0, min(raw_gap, free_storage_q))
    excess_beyond_capacity = max(0.0, raw_gap - free_storage_q)
    shortage = max(0.0, -raw_gap)

    mismatch_pct: float | None = (
        round((raw_gap / denom) * 100.0, 2) if denom > 0 else None
    )

    if tot_q > 0:
        current_util_pct = round(min(100.0, (occ_q / tot_q) * 100.0), 2)
        projected_util_pct = round(min(100.0, ((occ_q + storable_surplus) / tot_q) * 100.0), 2)
    else:
        current_util_pct = 0.0
        projected_util_pct = 100.0 if raw_gap > 0 else 0.0

    free_util_pct = round(min(100.0, (storable_surplus / free_storage_q) * 100.0), 2) if free_storage_q > 0 else (100.0 if raw_gap > 0 else 0.0)
    remaining_free_capacity_q = round(max(0.0, free_storage_q - storable_surplus), 2)

    if shortage > 0:
        status = "Shortage"
    elif abs(raw_gap) < 1e-9:
        status = "Balanced"
    elif excess_beyond_capacity > 0:
        status = "Excess Beyond Storage Capacity"
    else:
        status = "Surplus Within Storage Capacity"

    # 7 distinct explainable rule-based alerts
    alerts: list[dict[str, str]] = []
    if supply_ratio is not None and supply_ratio < acute_ratio_th:
        alerts.append({
            "type": "Acute shortage",
            "severity": "danger",
            "rule": f"Arrival-to-demand ratio is {supply_ratio:.2f}, below the configured acute shortage threshold of {acute_ratio_th:.2f}.",
        })
    elif shortage > 0:
        alerts.append({
            "type": "Moderate shortage",
            "severity": "warning",
            "rule": f"Supply falls short of demand by {round(shortage, 1)} q (ratio {supply_ratio:.2f} >= {acute_ratio_th:.2f})." if supply_ratio is not None else f"Shortage of {round(shortage, 1)} q.",
        })
    elif abs(raw_gap) < 1e-9:
        alerts.append({
            "type": "Balanced market",
            "severity": "info",
            "rule": f"Supply matches demand ({round(available_supply, 1)} q = {round(net_requirement, 1)} q).",
        })
    elif excess_beyond_capacity == 0:
        alerts.append({
            "type": "Manageable surplus",
            "severity": "info",
            "rule": f"Surplus of {round(raw_gap, 1)} q fits within free storage capacity ({round(free_storage_q, 1)} q).",
        })

    if supply_ratio is not None and supply_ratio > excess_ratio_th:
        alerts.append({
            "type": "Excess supply risk",
            "severity": "warning",
            "rule": f"Arrival-to-demand ratio is {supply_ratio:.2f}, exceeding the configured threshold of {excess_ratio_th:.2f}.",
        })

    if projected_util_pct >= high_util_th:
        alerts.append({
            "type": "High storage utilization",
            "severity": "warning",
            "rule": f"Projected storage utilization is {projected_util_pct:.1f}%, exceeding the {high_util_th:.0f}% threshold.",
        })

    # Independent uncovered excess alert so capacity problems stay visible even if ratio <= 1.3
    if excess_beyond_capacity > 0:
        alerts.append({
            "type": "Potential wastage risk",
            "severity": "danger",
            "rule": f"Uncovered excess of {round(excess_beyond_capacity, 1)} q exceeds free storage ({round(free_storage_q, 1)} q) and cannot be absorbed.",
        })

    shortage_risk = "High" if (mismatch_pct is not None and mismatch_pct <= -shortage_pct_th) else ("Moderate" if shortage > 0 else "Low")
    wastage_risk = "High" if excess_beyond_capacity > 0 else ("Low" if storable_surplus > 0 else "None")
    price_pressure = "Downward pressure risk" if excess_beyond_capacity > 0 else ("Upward pressure risk" if shortage > 0 else "Neutral")

    explanation = " ".join(a["rule"] for a in alerts[:2]) or "Market balance evaluated."

    return {
        "market": market,
        "arrivals_q": round(arrivals_q, 2),
        "demand_q": round(demand_q, 2),
        "free_storage_q": round(free_storage_q, 2),
        "occupied_storage_q": round(occ_q, 2),
        "total_storage_q": round(tot_q, 2),
        "opening_stock_q": round(opening_stock_q, 2),
        "target_closing_stock_q": round(target_closing_stock_q, 2),
        "available_supply_q": round(available_supply, 2),
        "net_requirement_q": round(net_requirement, 2),
        "supply_ratio": supply_ratio,
        "raw_gap_q": round(raw_gap, 2),
        "storable_surplus_q": round(storable_surplus, 2),
        "excess_beyond_capacity_q": round(excess_beyond_capacity, 2),
        "shortage_q": round(shortage, 2),
        "mismatch_pct": mismatch_pct,
        "storage_utilization_pct": free_util_pct,
        "current_storage_utilization_pct": current_util_pct,
        "projected_storage_utilization_pct": projected_util_pct,
        "remaining_free_capacity_q": remaining_free_capacity_q,
        "status": status,
        "alerts": alerts,
        "shortage_risk": shortage_risk,
        "wastage_risk": wastage_risk,
        "price_pressure": price_pressure,
        "explanation": explanation,
    }


def plan_redistribution(
    balances: list[dict[str, Any]],
    distances_km: dict[str, dict[str, float]],
    rate_per_tonne_km: float = 4.0,
    max_budget_rs: float | None = None,
) -> dict[str, Any]:
    """Greedy lowest-transport-cost heuristic pairing excess markets with shortage markets."""
    surpluses = [
        {"market": b["market"], "avail": float(b["excess_beyond_capacity_q"] or b["storable_surplus_q"])}
        for b in balances
        if (b["excess_beyond_capacity_q"] > 0 or b["raw_gap_q"] > 0)
    ]
    deficits = [
        {"market": b["market"], "need": float(b["shortage_q"])}
        for b in balances
        if b["shortage_q"] > 0
    ]

    pairs: list[tuple[float, dict[str, Any], dict[str, Any]]] = []
    for s in surpluses:
        for d in deficits:
            dist = distances_km.get(s["market"], {}).get(d["market"], 200.0)
            cost_per_q = (dist * rate_per_tonne_km) / 10.0
            pairs.append((cost_per_q, s, d))
    pairs.sort(key=lambda x: x[0])

    transfers: list[dict[str, Any]] = []
    remaining_budget = max_budget_rs if max_budget_rs is not None else float("inf")

    for cost_per_q, s, d in pairs:
        if s["avail"] <= 0 or d["need"] <= 0:
            continue
        qty = min(s["avail"], d["need"])
        if cost_per_q > 0 and remaining_budget < float("inf"):
            qty = min(qty, remaining_budget / cost_per_q)
        if qty <= 0.01:
            continue
        est_cost = qty * cost_per_q
        s["avail"] -= qty
        d["need"] -= qty
        remaining_budget -= est_cost
        transfers.append(
            {
                "source_market": s["market"],
                "destination_market": d["market"],
                "suggested_quantity_q": round(qty, 2),
                "transport_cost_per_q": round(cost_per_q, 2),
                "estimated_transport_cost_rs": round(est_cost, 2),
                "remaining_source_excess_q": round(s["avail"], 2),
                "remaining_destination_shortage_q": round(d["need"], 2),
            }
        )

    return {
        "mode": "Simulated Heuristic (Lowest Transport Cost First)",
        "transfers": transfers,
        "note": "Simulated recommendation only; no dispatch or transport is initiated.",
    }
