"""CSV ingestion, cleaning, unit standardization, and isolated SQLite storage."""

from __future__ import annotations

import csv
import io
import json
import math
import re
import sqlite3
import uuid
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

from data_generator import OUT_CSV as SYNTHETIC_CSV, OUT_META as SYNTHETIC_META, generate_synthetic_dataset

DB_PATH = Path(__file__).resolve().parent.parent / "data" / "imported_datasets.db"

HEADER_ALIASES: dict[str, str] = {
    "date": "date",
    "arrival_date": "date",
    "arrivaldate": "date",
    "report_date": "date",
    "reported_date": "date",
    "commodity": "commodity",
    "commodity_name": "commodity",
    "crop": "commodity",
    "crop_name": "commodity",
    "market": "market",
    "market_name": "market",
    "mandi": "market",
    "mandi_name": "market",
    "apmc": "market",
    "modal_price": "modal_price",
    "modal_price_rs_per_q": "modal_price",
    "modal_price_inr_per_q": "modal_price",
    "price": "modal_price",
    "arrivals": "arrivals",
    "arrival_quantity": "arrivals",
    "arrivals_q": "arrivals",
    "arrival_qty": "arrivals",
    "quantity": "arrivals",
    "min_price": "min_price",
    "max_price": "max_price",
    "variety": "variety",
    "grade": "grade",
    "district": "district",
    "state": "state",
    "price_unit": "price_unit",
    "arrival_unit": "arrival_unit",
}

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
    "bengaluru": "Bengaluru",
    "bangalore": "Bengaluru",
}

DATE_FORMATS = ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%Y/%m/%d", "%m/%d/%Y")


def _init_db() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS datasets (
            dataset_id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            created_at TEXT NOT NULL,
            total_rows INTEGER NOT NULL,
            accepted_rows INTEGER NOT NULL,
            rejected_rows INTEGER NOT NULL,
            missing_values INTEGER NOT NULL,
            duplicate_rows INTEGER NOT NULL,
            unit_conversions INTEGER NOT NULL,
            outlier_count INTEGER NOT NULL,
            markets_json TEXT NOT NULL,
            commodities_json TEXT NOT NULL,
            earliest_date TEXT,
            latest_date TEXT,
            issues_json TEXT NOT NULL
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS dataset_records (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            dataset_id TEXT NOT NULL,
            date TEXT NOT NULL,
            commodity TEXT NOT NULL,
            market TEXT NOT NULL,
            modal_price_inr_per_q REAL NOT NULL,
            arrivals_q REAL,
            variety TEXT,
            grade TEXT,
            is_outlier INTEGER NOT NULL DEFAULT 0,
            FOREIGN KEY (dataset_id) REFERENCES datasets(dataset_id) ON DELETE CASCADE
        )
        """
    )
    cols = {r[1] for r in conn.execute("PRAGMA table_info(datasets)").fetchall()}
    if "owner_user_id" not in cols:
        conn.execute("ALTER TABLE datasets ADD COLUMN owner_user_id TEXT")
    conn.commit()
    return conn


def _norm_header(h: str) -> str:
    return re.sub(r"[^a-z0-9_]", "", h.strip().lower().replace(" ", "_").replace("-", "_"))


def _norm_market(raw: str) -> str:
    cleaned = re.sub(r"\s+", " ", raw.strip())
    cleaned_no_apmc = re.sub(r"\s*apmc$", "", cleaned, flags=re.IGNORECASE).strip()
    key = cleaned_no_apmc.lower()
    if key in MARKET_ALIASES:
        return MARKET_ALIASES[key]
    compact = re.sub(r"[^a-z0-9]", "", key)
    if compact in MARKET_ALIASES:
        return MARKET_ALIASES[compact]
    return cleaned_no_apmc.title()


def _norm_commodity(raw: str) -> str:
    return re.sub(r"\s+", " ", raw.strip()).title()


def _parse_date(raw: str) -> str | None:
    s = raw.strip()
    if not s:
        return None
    for fmt in DATE_FORMATS:
        try:
            return datetime.strptime(s, fmt).date().isoformat()
        except ValueError:
            continue
    return None


def _convert_price(val: float, unit: str) -> tuple[float, bool]:
    u = unit.strip().lower()
    if u in ("kg", "per_kg", "inr/kg", "rs/kg"):
        return round(val * 100.0, 4), True
    if u in ("tonne", "tonnes", "t", "per_tonne", "inr/tonne", "rs/tonne"):
        return round(val / 10.0, 4), True
    return round(val, 4), False


def _convert_arrivals(val: float, unit: str) -> tuple[float, bool]:
    u = unit.strip().lower()
    if u in ("t", "tonne", "tonnes", "mt"):
        return round(val * 10.0, 4), True
    if u in ("kg", "kgs", "kilogram", "kilograms"):
        return round(val / 100.0, 4), True
    return round(val, 4), False


def ingest_csv_text(
    csv_text: str,
    file_name: str,
    price_unit: str = "quintal",
    arrival_unit: str = "quintal",
    column_mapping: dict[str, str] | None = None,
    owner_user_id: str | None = None,
) -> dict[str, Any]:
    # Strip UTF-8 BOM if present
    cleaned_text = csv_text.lstrip("\ufeff").strip()
    if not cleaned_text:
        raise ValueError("Uploaded CSV file is empty.")

    reader = csv.reader(io.StringIO(cleaned_text))
    raw_rows = [row for row in reader if any(cell.strip() for cell in row)]
    if len(raw_rows) < 2:
        raise ValueError("CSV must include a header row and at least one data row.")

    raw_headers = [h.strip() for h in raw_rows[0]]
    if any(h == "" for h in raw_headers):
        raise ValueError("Blank column header detected.")

    mapped_indices: dict[str, int] = {}
    user_map = column_mapping or {}
    for idx, h in enumerate(raw_headers):
        target = user_map.get(h) or HEADER_ALIASES.get(_norm_header(h))
        if target and target not in mapped_indices:
            mapped_indices[target] = idx

    required = {"date", "commodity", "market", "modal_price"}
    missing_cols = sorted(required - set(mapped_indices.keys()))
    if missing_cols:
        raise ValueError(
            f"Missing required columns: {', '.join(missing_cols)}. Map your columns and retry."
        )

    accepted: list[dict[str, Any]] = []
    rejected_reasons: list[dict[str, Any]] = []
    seen_keys: set[tuple[str, str, str, float | None, float | None]] = set()
    duplicate_rows = 0
    missing_values = 0
    unit_conversions = 0

    for row_num, row in enumerate(raw_rows[1:], start=2):
        if len(row) != len(raw_headers):
            rejected_reasons.append(
                {"row": row_num, "reason": f"Expected {len(raw_headers)} columns, got {len(row)}"}
            )
            continue

        def cell(field: str) -> str:
            i = mapped_indices.get(field)
            return row[i].strip() if i is not None and i < len(row) else ""

        dt = _parse_date(cell("date"))
        if not dt:
            rejected_reasons.append({"row": row_num, "reason": f"Invalid date '{cell('date')}'"})
            continue

        comm = _norm_commodity(cell("commodity"))
        mkt = _norm_market(cell("market"))
        if not comm or not mkt:
            rejected_reasons.append({"row": row_num, "reason": "Missing commodity or market"})
            continue

        raw_price_str = cell("modal_price").replace(",", "")
        norm_price = None
        if cell("modal_price"):
            try:
                raw_price = float(raw_price_str)
            except ValueError:
                rejected_reasons.append({"row": row_num, "reason": f"Invalid modal price '{cell('modal_price')}'"})
                continue

            if not math.isfinite(raw_price) or raw_price <= 0:
                rejected_reasons.append({"row": row_num, "reason": f"Price must be > 0 (got {raw_price})"})
                continue

            row_price_unit = cell("price_unit") or price_unit
            norm_price, p_conv = _convert_price(raw_price, row_price_unit)
            if p_conv:
                unit_conversions += 1

        raw_arr_str = cell("arrivals").replace(",", "")
        arrivals_q: float | None = None
        if raw_arr_str == "":
            missing_values += 1
        else:
            try:
                raw_arr = float(raw_arr_str)
            except ValueError:
                rejected_reasons.append({"row": row_num, "reason": f"Invalid arrival quantity '{raw_arr_str}'"})
                continue
            if not math.isfinite(raw_arr) or raw_arr < 0:
                rejected_reasons.append({"row": row_num, "reason": f"Arrival quantity cannot be negative (got {raw_arr})"})
                continue
            row_arr_unit = cell("arrival_unit") or arrival_unit
            arrivals_q, a_conv = _convert_arrivals(raw_arr, row_arr_unit)
            if a_conv:
                unit_conversions += 1

        dedup_key = (dt, comm, mkt, norm_price, arrivals_q)
        if dedup_key in seen_keys:
            duplicate_rows += 1
            continue
        seen_keys.add(dedup_key)

        accepted.append(
            {
                "date": dt,
                "_line": row_num,
                "commodity": comm,
                "market": mkt,
                "modal_price_inr_per_q": norm_price,
                "arrivals_q": arrivals_q,
                "variety": cell("variety") or None,
                "grade": cell("grade") or None,
                "is_outlier": 0,
            }
        )

    # Impute only blank prices from an earlier observed price in the same series.
    # Arrival blanks remain unknown, including when no arrivals column exists.
    prior = {}
    imputed_prices = 0
    validated = []
    for rec in sorted(accepted, key=lambda r: r["date"]):
        key = (rec["commodity"], rec["market"], rec["variety"], rec["grade"])
        day = date.fromisoformat(rec["date"])
        if rec["modal_price_inr_per_q"] is None:
            previous = prior.get(key)
            if not previous or not 1 <= (day - previous[0]).days <= 3:
                rejected_reasons.append({"row": rec["_line"], "reason": "No prior observed price within 3 days"})
                continue
            rec["modal_price_inr_per_q"] = previous[1]
            imputed_prices += 1
        else:
            prior[key] = (day, rec["modal_price_inr_per_q"])
        rec.pop("_line")
        validated.append(rec)
    accepted = validated
    if not accepted:
        raise ValueError("No valid rows remained after cleaning and validation.")

    # Flag statistical outliers per commodity without deleting them
    by_comm: dict[str, list[float]] = {}
    for rec in accepted:
        by_comm.setdefault(rec["commodity"], []).append(rec["modal_price_inr_per_q"])

    outlier_count = 0
    for comm, vals in by_comm.items():
        if len(vals) >= 4:
            mean = sum(vals) / len(vals)
            var = sum((v - mean) ** 2 for v in vals) / len(vals)
            std = math.sqrt(var)
            if std > 0:
                for rec in accepted:
                    if rec["commodity"] == comm and abs(rec["modal_price_inr_per_q"] - mean) > 3 * std:
                        rec["is_outlier"] = 1
                        outlier_count += 1

    accepted.sort(key=lambda r: (r["date"], r["commodity"], r["market"]))
    markets = sorted({r["market"] for r in accepted})
    commodities = sorted({r["commodity"] for r in accepted})
    dates = [r["date"] for r in accepted]
    earliest_date, latest_date = min(dates), max(dates)

    dataset_id = f"ds-{uuid.uuid4().hex[:10]}"
    created_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    total_rows = len(raw_rows) - 1
    rejected_rows = len(rejected_reasons)

    conn = _init_db()
    try:
        conn.execute(
            """
            INSERT INTO datasets (
                dataset_id, name, created_at, total_rows, accepted_rows,
                rejected_rows, missing_values, duplicate_rows, unit_conversions,
                outlier_count, markets_json, commodities_json, earliest_date,
                latest_date, issues_json, owner_user_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                dataset_id,
                file_name,
                created_at,
                total_rows,
                len(accepted),
                rejected_rows,
                missing_values,
                duplicate_rows,
                unit_conversions,
                outlier_count,
                json.dumps(markets),
                json.dumps(commodities),
                earliest_date,
                latest_date,
                json.dumps(rejected_reasons[:25]),
                owner_user_id,
            ),
        )
        conn.executemany(
            """
            INSERT INTO dataset_records (
                dataset_id, date, commodity, market, modal_price_inr_per_q,
                arrivals_q, variety, grade, is_outlier
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    dataset_id,
                    r["date"],
                    r["commodity"],
                    r["market"],
                    r["modal_price_inr_per_q"],
                    r["arrivals_q"],
                    r["variety"],
                    r["grade"],
                    r["is_outlier"],
                )
                for r in accepted
            ],
        )
        conn.commit()
    finally:
        conn.close()

    return {
        "dataset_id": dataset_id,
        "name": file_name,
        "created_at": created_at,
        "total_rows": total_rows,
        "accepted_rows": len(accepted),
        "rejected_rows": rejected_rows,
        "imputed_prices": imputed_prices,
        "missing_values": missing_values,
        "duplicate_rows": duplicate_rows,
        "unit_conversions": unit_conversions,
        "outlier_count": outlier_count,
        "markets": markets,
        "commodities": commodities,
        "earliest_date": earliest_date,
        "latest_date": latest_date,
        "rejected_samples": rejected_reasons[:25],
        "preview": accepted[:15],
    }


def list_datasets(owner_user_id: str | None = None) -> list[dict[str, Any]]:
    conn = _init_db()
    try:
        if owner_user_id is not None:
            rows = conn.execute(
                "SELECT * FROM datasets WHERE owner_user_id = ? ORDER BY created_at DESC",
                (owner_user_id,),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM datasets ORDER BY created_at DESC"
            ).fetchall()
        return [
            {
                "dataset_id": r["dataset_id"],
                "name": r["name"],
                "created_at": r["created_at"],
                "total_rows": r["total_rows"],
                "accepted_rows": r["accepted_rows"],
                "rejected_rows": r["rejected_rows"],
                "missing_values": r["missing_values"],
                "duplicate_rows": r["duplicate_rows"],
                "unit_conversions": r["unit_conversions"],
                "outlier_count": r["outlier_count"],
                "markets": json.loads(r["markets_json"]),
                "commodities": json.loads(r["commodities_json"]),
                "earliest_date": r["earliest_date"],
                "latest_date": r["latest_date"],
            }
            for r in rows
        ]
    finally:
        conn.close()


def get_dataset_records(
    dataset_id: str,
    commodity: str | None = None,
    market: str | None = None,
    owner_user_id: str | None = None,
) -> list[dict[str, Any]]:
    conn = _init_db()
    try:
        if owner_user_id is not None:
            own = conn.execute(
                "SELECT owner_user_id FROM datasets WHERE dataset_id = ?",
                (dataset_id,),
            ).fetchone()
            if not own or own["owner_user_id"] != owner_user_id:
                return []
        query = "SELECT date, commodity, market, modal_price_inr_per_q, arrivals_q, variety, grade, is_outlier FROM dataset_records WHERE dataset_id = ?"
        params: list[Any] = [dataset_id]
        if commodity:
            query += " AND commodity = ?"
            params.append(commodity)
        if market:
            query += " AND market = ?"
            params.append(market)
        query += " ORDER BY date ASC"
        rows = conn.execute(query, params).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def delete_dataset(dataset_id: str, owner_user_id: str | None = None) -> bool:
    conn = _init_db()
    try:
        if owner_user_id is not None:
            cur = conn.execute(
                "DELETE FROM datasets WHERE dataset_id = ? AND owner_user_id = ?",
                (dataset_id, owner_user_id),
            )
        else:
            cur = conn.execute("DELETE FROM datasets WHERE dataset_id = ?", (dataset_id,))
        if cur.rowcount > 0:
            conn.execute("DELETE FROM dataset_records WHERE dataset_id = ?", (dataset_id,))
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()


def export_dataset_csv(dataset_id: str, owner_user_id: str | None = None) -> str:
    records = get_dataset_records(dataset_id, owner_user_id=owner_user_id)
    if not records:
        raise ValueError("Dataset not found or empty.")
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["date", "commodity", "market", "modal_price_inr_per_q", "arrivals_q", "variety", "grade", "is_outlier"])
    for r in records:
        writer.writerow([
            r["date"],
            r["commodity"],
            r["market"],
            r["modal_price_inr_per_q"],
            "" if r["arrivals_q"] is None else r["arrivals_q"],
            r["variety"] or "",
            r["grade"] or "",
            r["is_outlier"],
        ])
    return buf.getvalue()


def clean_and_impute_series(
    rows: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Apply <=3-day causal forward-fill per (commodity, market); flag & exclude >3-day gaps."""
    grouped: dict[tuple[str, str], list[dict[str, Any]]] = {}
    for r in rows:
        grouped.setdefault((r["commodity"], r["market"]), []).append(dict(r))

    cleaned: list[dict[str, Any]] = []
    imputed_count = 0
    excluded_rows = 0
    exclusion_reasons: list[str] = []

    for (comm, mkt), group in sorted(grouped.items()):
        group.sort(key=lambda x: x["date"])
        last_obs_date: date | None = None
        last_obs_price: float | None = None
        last_arr_date: date | None = None
        last_arr_val: float | None = None

        for rec in group:
            dt = date.fromisoformat(rec["date"])
            raw_p = rec.get("modal_price_inr_per_q")
            raw_a = rec.get("arrivals_q")
            p_imputed = False
            a_imputed = False

            if raw_p is not None and raw_p != "":
                price_val: float | None = float(raw_p)
                last_obs_date = dt
                last_obs_price = price_val
            else:
                if last_obs_date is not None and last_obs_price is not None and (dt - last_obs_date).days <= 3:
                    price_val = last_obs_price
                    p_imputed = True
                    imputed_count += 1
                else:
                    excluded_rows += 1
                    exclusion_reasons.append(f"{comm}/{mkt} {rec['date']}: price gap > 3 days or no prior observation")
                    continue

            if raw_a is not None and raw_a != "":
                arr_val: float | None = float(raw_a)
                last_arr_date = dt
                last_arr_val = arr_val
            else:
                if last_arr_date is not None and last_arr_val is not None and (dt - last_arr_date).days <= 3:
                    arr_val = last_arr_val
                    a_imputed = True
                    imputed_count += 1
                else:
                    arr_val = None

            cleaned.append(
                {
                    **rec,
                    "modal_price_inr_per_q": price_val,
                    "arrivals_q": arr_val,
                    "price_imputed": p_imputed,
                    "arrivals_imputed": a_imputed,
                }
            )

    return cleaned, {
        "original_rows": len(rows),
        "accepted_rows": len(cleaned),
        "imputed_values": imputed_count,
        "excluded_rows": excluded_rows,
        "exclusion_reasons": exclusion_reasons[:25],
    }


def get_synthetic_records(
    commodity: str | None = None,
    market: str | None = None,
    seed: int | None = None,
    impute: bool = True,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    if seed is not None or not SYNTHETIC_CSV.exists():
        generate_synthetic_dataset(seed=seed, write_files=True)

    raw_rows: list[dict[str, Any]] = []
    with SYNTHETIC_CSV.open(newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if commodity and r["commodity"] != commodity:
                continue
            if market and r["market"] != market:
                continue
            p_str = (r.get("modal_price") or "").strip()
            a_str = (r.get("arrival_quantity") or "").strip()
            raw_rows.append(
                {
                    "date": r["date"],
                    "commodity": r["commodity"],
                    "market": r["market"],
                    "modal_price_inr_per_q": float(p_str) if p_str != "" else None,
                    "arrivals_q": float(a_str) if a_str != "" else None,
                    "is_outlier": int(r.get("is_outlier") or 0),
                }
            )

    meta = json.loads(SYNTHETIC_META.read_text(encoding="utf-8")) if SYNTHETIC_META.exists() else {}
    if not impute:
        return raw_rows, meta
    cleaned, q_report = clean_and_impute_series(raw_rows)
    return cleaned, {**meta, **q_report}

