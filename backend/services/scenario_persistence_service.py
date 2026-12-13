"""SQLite persistence for reproducible What-If scenarios."""

from __future__ import annotations

import json
import sqlite3
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

DB_PATH = Path(__file__).resolve().parent.parent / "data" / "saved_scenarios.db"


def _init_db() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH))
    conn.row_factory = sqlite3.Row
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS saved_scenarios (
            scenario_id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            dataset_id TEXT NOT NULL,
            dataset_version TEXT NOT NULL,
            seed INTEGER NOT NULL,
            commodity TEXT NOT NULL,
            market TEXT NOT NULL,
            forecast_model TEXT NOT NULL,
            forecast_date TEXT NOT NULL,
            arrival_change_pct REAL NOT NULL,
            demand_change_pct REAL NOT NULL,
            storage_settings_json TEXT NOT NULL,
            transport_settings_json TEXT NOT NULL,
            original_values_json TEXT NOT NULL,
            simulated_outputs_json TEXT NOT NULL,
            created_at TEXT NOT NULL
        )
        """
    )
    conn.commit()
    return conn


def save_scenario(payload: dict[str, Any]) -> dict[str, Any]:
    scenario_id = payload.get("scenario_id") or f"scn-{uuid.uuid4().hex[:8]}"
    created_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    conn = _init_db()
    try:
        conn.execute(
            """
            INSERT OR REPLACE INTO saved_scenarios (
                scenario_id, name, dataset_id, dataset_version, seed,
                commodity, market, forecast_model, forecast_date,
                arrival_change_pct, demand_change_pct,
                storage_settings_json, transport_settings_json,
                original_values_json, simulated_outputs_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                scenario_id,
                payload["name"],
                payload["dataset_id"],
                payload.get("dataset_version", "1.0"),
                int(payload.get("seed", 42)),
                payload["commodity"],
                payload["market"],
                payload["forecast_model"],
                payload["forecast_date"],
                float(payload["arrival_change_pct"]),
                float(payload["demand_change_pct"]),
                json.dumps(payload.get("storage_settings", {})),
                json.dumps(payload.get("transport_settings", {})),
                json.dumps(payload.get("original_values", {})),
                json.dumps(payload.get("simulated_outputs", {})),
                created_at,
            ),
        )
        conn.commit()
    finally:
        conn.close()
    return {**payload, "scenario_id": scenario_id, "created_at": created_at}


def list_scenarios() -> list[dict[str, Any]]:
    conn = _init_db()
    try:
        rows = conn.execute(
            "SELECT * FROM saved_scenarios ORDER BY created_at DESC"
        ).fetchall()
        return [
            {
                "scenario_id": r["scenario_id"],
                "name": r["name"],
                "dataset_id": r["dataset_id"],
                "dataset_version": r["dataset_version"],
                "seed": r["seed"],
                "commodity": r["commodity"],
                "market": r["market"],
                "forecast_model": r["forecast_model"],
                "forecast_date": r["forecast_date"],
                "arrival_change_pct": r["arrival_change_pct"],
                "demand_change_pct": r["demand_change_pct"],
                "storage_settings": json.loads(r["storage_settings_json"]),
                "transport_settings": json.loads(r["transport_settings_json"]),
                "original_values": json.loads(r["original_values_json"]),
                "simulated_outputs": json.loads(r["simulated_outputs_json"]),
                "created_at": r["created_at"],
            }
            for r in rows
        ]
    finally:
        conn.close()


def delete_scenario(scenario_id: str) -> bool:
    conn = _init_db()
    try:
        cur = conn.execute("DELETE FROM saved_scenarios WHERE scenario_id = ?", (scenario_id,))
        conn.commit()
        return cur.rowcount > 0
    finally:
        conn.close()
