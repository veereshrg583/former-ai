"""Live government AGMARKNET market board service (data.gov.in resource 9ef84268-d588-465a-a308-a864a43d0070)."""

from __future__ import annotations

import csv
import os
import re
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import httpx

from services.market_cache import MarketCache
from services.market_history import get_latest_cached_snapshots, upsert_and_enrich_changes

CLEAN_CSV = Path(__file__).resolve().parent.parent / "ML_MODULE" / "datasets" / "processed" / "clean.csv"

RESOURCE_URL = "https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070"
DEFAULT_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AgriPulse/1.0",
    "Accept": "application/json",
}
IST = timezone(timedelta(hours=5, minutes=30))

PRIORITY_MARKETS = [
    "Davanagere",
    "Davangere",
    "Hubballi",
    "Hubli",
    "Haveri",
    "Hangal",
    "Bengaluru",
    "Bangalore",
    "Mysuru",
    "Mysore",
    "Chikkamagaluru",
    "Chikkamagalore",
    "Belagavi",
    "Belgaum",
    "Dharwad",
    "Shivamogga",
    "Shimoga",
]

PRIORITY_COMMODITIES = [
    "Tomato", "Onion", "Potato", "Maize", "Paddy", "Wheat", "Cotton",
    "Groundnut", "Chilli", "Garlic", "Ginger", "Banana", "Coconut",
    "Arecanut", "Green Gram", "Bengal Gram", "Turmeric", "Cabbage",
    "Carrot", "Brinjal",
]

CATEGORY_MAP: dict[str, str] = {
    "tomato": "Vegetables",
    "onion": "Vegetables",
    "potato": "Vegetables",
    "cabbage": "Vegetables",
    "carrot": "Vegetables",
    "brinjal": "Vegetables",
    "banana": "Fruits",
    "coconut": "Fruits",
    "maize": "Grains",
    "paddy": "Grains",
    "wheat": "Grains",
    "cotton": "Grains",
    "groundnut": "Pulses",
    "green gram": "Pulses",
    "bengal gram": "Pulses",
    "chilli": "Spices",
    "garlic": "Spices",
    "ginger": "Spices",
    "turmeric": "Spices",
    "arecanut": "Spices",
}

_CACHE = MarketCache(fresh_ttl_sec=900.0, stale_ttl_sec=86400.0)


class LiveFeedError(Exception):
    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.status_code = status_code


def _norm_key(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", str(s).lower())


def _classify_category(commodity: str) -> str:
    c = commodity.strip().lower()
    for k, cat in CATEGORY_MAP.items():
        if k in c:
            return cat
    return "Other"


def _priority_rank(item: str, priority_list: list[str]) -> int:
    low = item.lower()
    for idx, p in enumerate(priority_list):
        if p.lower() in low:
            return idx
    return len(priority_list) + 1


def _parse_float(raw: Any) -> float | None:
    if raw is None:
        return None
    s = str(raw).replace(",", "").strip()
    if not s:
        return None
    try:
        v = float(s)
        return v if v > 0 else None
    except ValueError:
        return None


def _parse_date(raw: Any) -> str | None:
    s = str(raw or "").strip()
    for fmt in ("%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y"):
        try:
            return datetime.strptime(s, fmt).date().isoformat()
        except ValueError:
            continue
    return None


def _fetch_upstream_pages(
    api_key: str,
    state: str,
    commodity: str | None = None,
    district: str | None = None,
    market: str | None = None,
) -> tuple[str, list[dict[str, Any]]]:
    rows: list[dict[str, Any]] = []
    offset = 0
    max_pages = 5

    for _ in range(max_pages):
        params: dict[str, Any] = {
            "api-key": api_key,
            "format": "json",
            "filters[state]": state,
            "limit": 50,
            "offset": offset,
        }
        if commodity:
            params["filters[commodity]"] = commodity
        if district:
            params["filters[district]"] = district
        if market:
            params["filters[market]"] = market

        last_exc: Exception | None = None
        resp: httpx.Response | None = None
        for attempt in range(3):
            try:
                resp = httpx.get(
                    RESOURCE_URL,
                    params=params,
                    headers=DEFAULT_HEADERS,
                    timeout=60.0,
                )
                if resp.status_code in (429, 500, 502, 503, 504) and attempt < 2:
                    time.sleep(0.8 * (2 ** attempt))
                    continue
                resp.raise_for_status()
                break
            except (httpx.TimeoutException, httpx.ConnectError, httpx.HTTPStatusError) as exc:
                last_exc = exc
                if isinstance(exc, httpx.HTTPStatusError) and exc.response.status_code in (401, 403, 400, 404):
                    raise LiveFeedError(f"Upstream HTTP {exc.response.status_code}: authentication or request error", 502) from None
                if attempt < 2:
                    time.sleep(0.8 * (2 ** attempt))
                    continue
                raise LiveFeedError(f"Upstream AGMARKNET error: {type(exc).__name__}", 502) from None

        if resp is None:
            err_name = type(last_exc).__name__ if last_exc else "UnknownError"
            raise LiveFeedError(f"Failed contacting AGMARKNET: {err_name}", 502)

        try:
            data = resp.json()
        except ValueError:
            raise LiveFeedError("Received non-JSON response from data.gov.in", 502) from None

        records = data.get("records")
        if not isinstance(records, list):
            raise LiveFeedError("Provider returned invalid records payload", 502)

        today_ist = datetime.now(IST).date()
        for rec in records:
            v = {_norm_key(k): x for k, x in rec.items()}
            modal = _parse_float(v.get("modalprice"))
            mkt = str(v.get("market") or "").strip()
            comm = str(v.get("commodity") or "").strip()
            dt = _parse_date(v.get("arrivaldate"))
            if not modal or not mkt or not comm or not dt:
                continue
            if datetime.fromisoformat(dt).date() > today_ist:
                continue
            rows.append(
                {
                    "state": str(v.get("state") or state).strip(),
                    "district": str(v.get("district") or "").strip(),
                    "market": mkt,
                    "commodity": comm,
                    "category": _classify_category(comm),
                    "variety": str(v.get("variety") or "Standard").strip() or "Standard",
                    "grade": str(v.get("grade") or "FAQ").strip() or "FAQ",
                    "min_price": _parse_float(v.get("minprice")),
                    "max_price": _parse_float(v.get("maxprice")),
                    "modal_price": modal,
                    "unit": "INR/quintal",
                    "report_date": dt,
                    "source": "AGMARKNET via data.gov.in",
                }
            )

        offset += len(records)
        total = int(str(data.get("total") or offset).replace(",", "") or offset)
        if not records or offset >= total:
            break

    fetched_at = datetime.now(IST).isoformat(timespec="seconds")
    # Deduplicate to latest report per (market, commodity, variety, grade)
    latest_map: dict[tuple[str, str, str, str], dict[str, Any]] = {}
    for r in rows:
        k = (r["market"], r["commodity"], r["variety"], r["grade"])
        if k not in latest_map or latest_map[k]["report_date"] < r["report_date"]:
            latest_map[k] = r

    deduped = list(latest_map.values())
    deduped.sort(
        key=lambda r: (
            _priority_rank(r["market"], PRIORITY_MARKETS),
            _priority_rank(r["commodity"], PRIORITY_COMMODITIES),
            r["commodity"],
            r["market"],
        )
    )
    enriched = upsert_and_enrich_changes(deduped, fetched_at)
    return fetched_at, enriched


def get_historical_board_fallback(
    commodity: str | None = None,
    market: str | None = None,
    limit: int = 100,
    offset: int = 0,
) -> dict[str, Any]:
    """Return observed historical records from clean.csv (explicitly marked as NOT live)."""
    if not CLEAN_CSV.exists():
        raise LiveFeedError("Historical dataset (clean.csv) not found.", status_code=500)

    grouped: dict[tuple[str, str], list[dict[str, Any]]] = {}
    with CLEAN_CSV.open(newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            c = r.get("Commodity", "").strip()
            m = r.get("Market", "").strip()
            if not c or not m:
                continue
            if commodity and commodity.strip().lower() not in c.lower():
                continue
            if market and market.strip().lower() not in m.lower():
                continue
            grouped.setdefault((c, m), []).append(
                {
                    "date": r["Date"],
                    "price": float(r["Modal_Price"]),
                }
            )

    records: list[dict[str, Any]] = []
    for (c, m), pts in sorted(grouped.items()):
        pts.sort(key=lambda x: x["date"])
        # Include last 3 observed dates per pair (18 rows total) so scrolling & price changes are real
        tail = pts[-4:]
        for idx in range(max(0, len(tail) - 3), len(tail)):
            curr = tail[idx]
            prev = tail[idx - 1] if idx > 0 else None
            delta = round(curr["price"] - prev["price"], 2) if prev else None
            pct = (
                round(((curr["price"] - prev["price"]) / prev["price"]) * 100.0, 2)
                if prev and prev["price"] > 0
                else None
            )
            records.append(
                {
                    "state": "Karnataka",
                    "district": m.split(" ")[0],
                    "market": m,
                    "commodity": c,
                    "category": _classify_category(c),
                    "variety": "Historical Extract",
                    "grade": "FAQ",
                    "min_price": None,
                    "max_price": None,
                    "modal_price": curr["price"],
                    "unit": "INR/quintal",
                    "report_date": curr["date"],
                    "source": "Historical Dataset (clean.csv · Not Live)",
                    "previous_modal_price": prev["price"] if prev else None,
                    "previous_report_date": prev["date"] if prev else None,
                    "price_change": delta,
                    "price_change_pct": pct,
                }
            )

    records.sort(key=lambda r: (r["report_date"], r["commodity"], r["market"]), reverse=True)
    total = len(records)
    sliced = records[offset : offset + limit]
    latest_dt = max((r["report_date"] for r in records), default=None)

    return {
        "source": "Historical Dataset (clean.csv · Not Live)",
        "resource_id": "historical-clean-csv",
        "state": "Karnataka",
        "connection_status": "historical",
        "cached": False,
        "is_live": False,
        "fetched_at": "Historical Archive (2023-2024)",
        "latest_report_date": latest_dt,
        "total_records": total,
        "limit": limit,
        "offset": offset,
        "records": sliced,
    }


def get_live_mandi_board(
    state: str = "Karnataka",
    district: str | None = None,
    market: str | None = None,
    commodity: str | None = None,
    report_date: str | None = None,
    limit: int = 100,
    offset: int = 0,
    force_refresh: bool = False,
    mode: str = "live",
) -> dict[str, Any]:
    if mode == "historical":
        return get_historical_board_fallback(
            commodity=commodity,
            market=market,
            limit=limit,
            offset=offset,
        )

    api_key = os.getenv("DATA_GOV_API_KEY", "").strip()
    if not api_key:
        cached_rows, cached_at = get_latest_cached_snapshots(state=state, limit=limit)
        if cached_rows:
            return {
                "source": "Cached AGMARKNET Reports (SQLite)",
                "resource_id": "9ef84268-d588-465a-a308-a864a43d0070",
                "state": state,
                "connection_status": "cached",
                "cached": True,
                "is_live": False,
                "fetched_at": cached_at or "",
                "latest_report_date": max((r["report_date"] for r in cached_rows), default=None),
                "total_records": len(cached_rows),
                "limit": limit,
                "offset": offset,
                "records": cached_rows[offset : offset + limit],
            }
        raise LiveFeedError("Government market feed is not configured.", status_code=503)

    cache_key = f"{state.lower()}|{commodity or ''}|{district or ''}|{market or ''}"
    try:
        records, fetched_at, is_cached = _CACHE.get_or_fetch(
            cache_key,
            lambda: _fetch_upstream_pages(api_key, state=state, commodity=commodity, district=district, market=market),
            force_refresh=force_refresh,
        )
    except LiveFeedError:
        cached_rows, cached_at = get_latest_cached_snapshots(state=state, limit=limit)
        if cached_rows:
            records, fetched_at, is_cached = cached_rows, (cached_at or ""), True
        else:
            raise

    filtered = records
    if district:
        d_low = district.strip().lower()
        filtered = [r for r in filtered if d_low in r["district"].lower()]
    if market:
        m_low = market.strip().lower()
        filtered = [r for r in filtered if m_low in r["market"].lower()]
    if commodity:
        c_low = commodity.strip().lower()
        filtered = [r for r in filtered if c_low in r["commodity"].lower()]
    if report_date:
        filtered = [r for r in filtered if r["report_date"] == report_date.strip()]

    total_available = len(filtered)
    sliced = filtered[offset : offset + limit]
    latest_report_date = max((r["report_date"] for r in filtered), default=None)

    return {
        "source": "AGMARKNET via data.gov.in",
        "resource_id": "9ef84268-d588-465a-a308-a864a43d0070",
        "state": state,
        "connection_status": "cached" if is_cached else "connected",
        "cached": is_cached,
        "fetched_at": fetched_at,
        "latest_report_date": latest_report_date,
        "total_records": total_available,
        "limit": limit,
        "offset": offset,
        "records": sliced,
    }
