"""SQLite historical snapshot persistence and real price-change calculation for live mandi prices."""

from __future__ import annotations

import sqlite3
from pathlib import Path
from typing import Any

DB_PATH = Path(__file__).resolve().parent.parent / "data" / "live_mandi_history.db"


def _init_db() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS mandi_price_snapshots (
            state TEXT NOT NULL,
            district TEXT NOT NULL,
            market TEXT NOT NULL,
            commodity TEXT NOT NULL,
            variety TEXT NOT NULL,
            grade TEXT NOT NULL,
            unit TEXT NOT NULL,
            report_date TEXT NOT NULL,
            min_price REAL,
            max_price REAL,
            modal_price REAL NOT NULL,
            fetched_at TEXT NOT NULL,
            PRIMARY KEY (state, market, commodity, variety, grade, unit, report_date)
        )
        """
    )
    conn.commit()
    return conn


def upsert_and_enrich_changes(
    records: list[dict[str, Any]],
    fetched_at: str,
) -> list[dict[str, Any]]:
    """Persist fetched snapshots and compute Price Change vs previous available date for identical key."""
    if not records:
        return []
    conn = _init_db()
    enriched: list[dict[str, Any]] = []
    try:
        conn.executemany(
            """
            INSERT OR REPLACE INTO mandi_price_snapshots (
                state, district, market, commodity, variety, grade, unit,
                report_date, min_price, max_price, modal_price, fetched_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (
                    r.get("state", "Karnataka"),
                    r.get("district") or "",
                    r["market"],
                    r["commodity"],
                    r.get("variety") or "Standard",
                    r.get("grade") or "FAQ",
                    r.get("unit", "INR/quintal"),
                    r["report_date"],
                    r.get("min_price"),
                    r.get("max_price"),
                    float(r["modal_price"]),
                    fetched_at,
                )
                for r in records
            ],
        )
        conn.commit()

        for r in records:
            prev = conn.execute(
                """
                SELECT modal_price, report_date
                FROM mandi_price_snapshots
                WHERE state = ? AND market = ? AND commodity = ?
                  AND variety = ? AND grade = ? AND unit = ?
                  AND report_date < ?
                ORDER BY report_date DESC
                LIMIT 1
                """,
                (
                    r.get("state", "Karnataka"),
                    r["market"],
                    r["commodity"],
                    r.get("variety") or "Standard",
                    r.get("grade") or "FAQ",
                    r.get("unit", "INR/quintal"),
                    r["report_date"],
                ),
            ).fetchone()

            modal = float(r["modal_price"])
            if prev and prev["modal_price"] is not None:
                prev_p = float(prev["modal_price"])
                delta = round(modal - prev_p, 2)
                pct = round(((modal - prev_p) / prev_p) * 100.0, 2) if prev_p > 0 else None
                prev_date = prev["report_date"]
            else:
                delta = None
                pct = None
                prev_date = None

            enriched.append(
                {
                    **r,
                    "previous_modal_price": float(prev["modal_price"]) if prev else None,
                    "previous_report_date": prev_date,
                    "price_change": delta,
                    "price_change_pct": pct,
                }
            )
    finally:
        conn.close()
    return enriched


def get_snapshot_history(
    commodity: str,
    market: str,
    variety: str = "Standard",
    grade: str = "FAQ",
    state: str = "Karnataka",
    limit: int = 30,
) -> list[dict[str, Any]]:
    if not DB_PATH.exists():
        return []
    conn = _init_db()
    try:
        rows = conn.execute(
            """
            SELECT report_date, min_price, max_price, modal_price, fetched_at
            FROM mandi_price_snapshots
            WHERE state = ? AND market = ? AND commodity = ? AND variety = ? AND grade = ?
            ORDER BY report_date ASC
            LIMIT ?
            """,
            (state, market, commodity, variety, grade, limit),
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def get_latest_cached_snapshots(
    state: str = "Karnataka",
    limit: int = 200,
) -> tuple[list[dict[str, Any]], str | None]:
    """Return latest previously fetched government snapshots stored in SQLite."""
    if not DB_PATH.exists():
        return [], None
    conn = _init_db()
    try:
        rows = conn.execute(
            """
            SELECT state, district, market, commodity, variety, grade, unit,
                   report_date, min_price, max_price, modal_price, fetched_at
            FROM mandi_price_snapshots
            WHERE state = ?
            ORDER BY report_date DESC, fetched_at DESC
            LIMIT 1000
            """,
            (state,),
        ).fetchall()
        if not rows:
            return [], None

        latest_map: dict[tuple[str, str, str, str], dict[str, Any]] = {}
        latest_fetched: str | None = None
        for r in rows:
            d = dict(r)
            if latest_fetched is None or d["fetched_at"] > latest_fetched:
                latest_fetched = d["fetched_at"]
            k = (d["market"], d["commodity"], d["variety"], d["grade"])
            if k not in latest_map:
                latest_map[k] = {
                    **d,
                    "category": "Other",
                    "source": "Cached AGMARKNET Reports (SQLite)",
                }

        deduped = list(latest_map.values())[:limit]
        enriched = upsert_and_enrich_changes(deduped, latest_fetched or "")
        return enriched, latest_fetched
    finally:
        conn.close()
