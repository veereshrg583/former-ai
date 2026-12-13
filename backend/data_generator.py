"""Deterministic, seeded synthetic agricultural dataset generator (2024-01-01 to 2025-12-31)."""

from __future__ import annotations

import csv
import json
import math
import random
from datetime import date, timedelta
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent
CONFIG_PATH = ROOT / "config" / "generator_config.json"
OUT_CSV = ROOT / "data" / "synthetic_agricultural_data.csv"
OUT_META = ROOT / "data" / "generator_metadata.json"
OUT_DICT = ROOT.parent / "synthetic_data_dictionary.md"

BASE_PROFILES: dict[tuple[str, str], dict[str, float]] = {
    ("Tomato", "Davangere"): {"base_price": 1850.0, "amp": 420.0, "phase": 0.4, "base_arr": 1150.0},
    ("Tomato", "Chikkamagalore"): {"base_price": 2050.0, "amp": 380.0, "phase": 0.9, "base_arr": 880.0},
    ("Tomato", "Mysore (Bandipalya)"): {"base_price": 1950.0, "amp": 450.0, "phase": 0.2, "base_arr": 1020.0},
    ("Onion", "Davangere"): {"base_price": 2700.0, "amp": 520.0, "phase": 1.8, "base_arr": 1220.0},
    ("Onion", "Chikkamagalore"): {"base_price": 2950.0, "amp": 480.0, "phase": 2.2, "base_arr": 920.0},
    ("Onion", "Mysore (Bandipalya)"): {"base_price": 2850.0, "amp": 560.0, "phase": 1.5, "base_arr": 1080.0},
}


def generate_synthetic_dataset(
    seed: int | None = None,
    write_files: bool = True,
) -> dict[str, Any]:
    cfg = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    used_seed = int(seed if seed is not None else cfg["seed"])
    rng = random.Random(used_seed)

    start = date.fromisoformat(cfg["start_date"])
    end = date.fromisoformat(cfg["end_date"])
    total_days = (end - start).days + 1
    commodities: list[str] = cfg["commodities"]
    markets: list[str] = cfg["markets"]
    missing_rate = float(cfg.get("missing_rate", 0.03))
    outlier_rate = float(cfg.get("outlier_rate", 0.008))

    rows: list[dict[str, Any]] = []
    missing_count = 0
    outlier_count = 0

    for crop in commodities:
        for mkt in markets:
            prof = BASE_PROFILES[(crop, mkt)]
            prev_noise = 0.0
            for day_idx in range(total_days):
                dt = start + timedelta(days=day_idx)
                doy = dt.timetuple().tm_yday
                dow = dt.weekday()

                # Crop-specific seasonal wave + harvest glut (Oct-Dec for Tomato, Mar-May for Onion)
                seasonal_effect = prof["amp"] * math.sin(2.0 * math.pi * doy / 365.0 + prof["phase"])
                harvest_season = (
                    (crop == "Tomato" and dt.month in (10, 11, 12))
                    or (crop == "Onion" and dt.month in (3, 4, 5))
                )
                glut_drop = -220.0 if harvest_season else 0.0

                # Weekly market cycle (higher mid-week, lower Sunday)
                weekly_effect = 65.0 * math.sin(2.0 * math.pi * dow / 7.0)

                # Autocorrelated market noise + occasional shock
                shock_flag = rng.random() < 0.025
                shock_val = rng.choice([-280.0, 310.0]) if shock_flag else 0.0
                prev_noise = 0.65 * prev_noise + rng.gauss(0.0, 55.0)

                raw_price = prof["base_price"] + seasonal_effect + glut_drop + weekly_effect + prev_noise + shock_val
                is_outlier = rng.random() < outlier_rate
                if is_outlier:
                    raw_price *= rng.choice([1.45, 0.62])
                    outlier_count += 1

                modal_price = max(250.0, round(raw_price, 2))
                min_price = round(modal_price * rng.uniform(0.84, 0.93), 2)
                max_price = round(modal_price * rng.uniform(1.06, 1.16), 2)

                # Supply inversely correlated with harvest glut + weekly fluctuation
                arr_mult = 1.28 if harvest_season else 0.95
                raw_arr = prof["base_arr"] * arr_mult + rng.gauss(0.0, 110.0) - 0.15 * seasonal_effect
                arrivals_q: float | None = max(0.0, round(raw_arr, 2))

                # ~3% missing values (preserve missing vs zero distinction)
                price_out: float | str = modal_price
                arr_out: float | str = arrivals_q
                if rng.random() < missing_rate:
                    if rng.random() < 0.6:
                        arr_out = ""
                    else:
                        price_out = ""
                    missing_count += 1

                rows.append(
                    {
                        "date": dt.isoformat(),
                        "commodity": crop,
                        "market": mkt,
                        "modal_price": price_out,
                        "min_price": min_price if price_out != "" else "",
                        "max_price": max_price if price_out != "" else "",
                        "arrival_quantity": arr_out,
                        "price_unit": cfg["price_unit"],
                        "arrival_unit": cfg["arrival_unit"],
                        "synthetic_origin": "SYNTHETIC_SEEDED",
                        "harvest_season": 1 if harvest_season else 0,
                        "weekly_effect": round(weekly_effect, 2),
                        "seasonal_effect": round(seasonal_effect, 2),
                        "random_shock": 1 if shock_flag else 0,
                        "is_outlier": 1 if is_outlier else 0,
                    }
                )

    metadata = {
        "seed": used_seed,
        "start_date": cfg["start_date"],
        "end_date": cfg["end_date"],
        "total_rows": len(rows),
        "commodities": commodities,
        "markets": markets,
        "missing_values": missing_count,
        "missing_pct": round((missing_count / len(rows)) * 100.0, 2) if rows else 0.0,
        "outliers_flagged": outlier_count,
        "price_unit": cfg["price_unit"],
        "arrival_unit": cfg["arrival_unit"],
        "synthetic_origin": "SYNTHETIC_SEEDED",
    }

    if write_files:
        OUT_CSV.parent.mkdir(parents=True, exist_ok=True)
        fieldnames = list(rows[0].keys())
        with OUT_CSV.open("w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=fieldnames)
            w.writeheader()
            w.writerows(rows)
        OUT_META.write_text(json.dumps(metadata, indent=2), encoding="utf-8")
        OUT_DICT.write_text(
            "# Synthetic Agricultural Data Dictionary\n\n"
            f"- **Generator:** `backend/data_generator.py` (Seed `{used_seed}`)\n"
            f"- **Date Range:** `{cfg['start_date']}` to `{cfg['end_date']}` ({total_days} calendar days × 6 pairs = {len(rows)} rows)\n"
            "- **Columns:** `date` (ISO `YYYY-MM-DD`), `commodity`, `market`, `modal_price` (`INR/quintal`), `min_price`, `max_price`, `arrival_quantity` (`quintals`), `price_unit`, `arrival_unit`, `synthetic_origin` (`SYNTHETIC_SEEDED`), `harvest_season` (`0/1`), `weekly_effect`, `seasonal_effect`, `random_shock` (`0/1`), `is_outlier` (`0/1`).\n"
            "- **Statistical Assumptions:** Sinusoidal annual seasonality + crop-specific harvest glut (`Oct-Dec` Tomato, `Mar-May` Onion), 7-day weekly cycle, AR(1) noise (`phi=0.65`, `sigma=55`), 2.5% shock probability, ~3% missingness, ~0.8% outliers.\n",
            encoding="utf-8",
        )

    return {"metadata": metadata, "rows": rows}


if __name__ == "__main__":
    res = generate_synthetic_dataset(write_files=True)
    print(json.dumps(res["metadata"], indent=2))
