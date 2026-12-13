from pathlib import Path
import sys
import unittest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from data_generator import generate_synthetic_dataset  # noqa: E402
from main import app  # noqa: E402
from services.dataset_service import clean_and_impute_series  # noqa: E402
from services.forecasting_service import _calc_metrics, evaluate_final_14_day_holdout, generate_forecast  # noqa: E402
from services.supply_demand_service import analyze_market_balance, load_market_config  # noqa: E402
from ai.market_tools import getCurrentMarketPrice, getPriceForecast  # noqa: E402


class PrdComplianceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app)

    def test_synthetic_reproducibility_and_seed_divergence(self) -> None:
        r1 = generate_synthetic_dataset(seed=42, write_files=False)
        r2 = generate_synthetic_dataset(seed=42, write_files=False)
        r3 = generate_synthetic_dataset(seed=99, write_files=False)
        self.assertEqual(r1["rows"], r2["rows"])
        self.assertNotEqual(r1["rows"][0]["modal_price"], r3["rows"][0]["modal_price"])
        self.assertEqual(r1["metadata"]["total_rows"], 4386)

    def test_three_day_ffill_and_gt_three_day_exclusion(self) -> None:
        rows = [
            {"date": "2025-01-01", "commodity": "Tomato", "market": "Davangere", "modal_price_inr_per_q": 1000.0, "arrivals_q": 0.0},
            {"date": "2025-01-02", "commodity": "Tomato", "market": "Davangere", "modal_price_inr_per_q": None, "arrivals_q": None},
            {"date": "2025-01-04", "commodity": "Tomato", "market": "Davangere", "modal_price_inr_per_q": None, "arrivals_q": None},
            {"date": "2025-01-06", "commodity": "Tomato", "market": "Davangere", "modal_price_inr_per_q": None, "arrivals_q": None},
        ]
        cleaned, report = clean_and_impute_series(rows)
        # Day 2 (gap 1d) & Day 4 (gap 3d from Jan 1) imputed; Day 6 (gap 5d > 3) excluded
        self.assertEqual(len(cleaned), 3)
        self.assertEqual(report["excluded_rows"], 1)
        self.assertTrue(cleaned[1]["price_imputed"])
        self.assertEqual(cleaned[1]["arrivals_q"], 0.0)  # zero preserved

    def test_all_five_horizons_and_seasonal_ma(self) -> None:
        for h in (3, 5, 7, 10, 14):
            fc = generate_forecast("synthetic", "Onion", "Davangere", days=h, model="SeasonalMA")
            self.assertEqual(len(fc["predicted_prices"]), h)
            self.assertEqual(len(fc["interval95"]), h)
            self.assertIn("Forecasts are modeled estimates", fc["disclaimer"])

    def test_14_day_holdout_and_mape_zero_exclusion(self) -> None:
        m = _calc_metrics([100.0, 0.0, 200.0], [110.0, 50.0, 180.0])
        self.assertEqual(m["zeros_excluded_from_mape"], 1)
        self.assertAlmostEqual(m["MAPE"], 10.0, places=2)

        rows = evaluate_final_14_day_holdout("synthetic")
        self.assertEqual(len(rows), 30)  # 6 pairs * 5 models
        self.assertTrue(all(r["N"] > 0 for r in rows))

    def test_supply_ratio_thresholds_and_storage_utilization(self) -> None:
        acute = analyze_market_balance("Davangere", 600, 1000, 100, occupied_storage_q=400, total_storage_q=500)
        self.assertEqual(acute["supply_ratio"], 0.6)
        self.assertTrue(any(a["type"] == "Acute shortage" for a in acute["alerts"]))

        excess = analyze_market_balance("Davangere", 1450, 1000, 100, occupied_storage_q=400, total_storage_q=500)
        self.assertEqual(excess["supply_ratio"], 1.45)
        self.assertEqual(excess["projected_storage_utilization_pct"], 100.0)
        alert_types = {a["type"] for a in excess["alerts"]}
        self.assertIn("Excess supply risk", alert_types)
        self.assertIn("High storage utilization", alert_types)
        self.assertIn("Potential wastage risk", alert_types)

    def test_market_config_and_scenario_persistence(self) -> None:
        cfg = load_market_config()
        self.assertEqual(cfg["transport_cost_inr_per_q"]["Davangere"]["Mysore (Bandipalya)"], 124)

        saved = self.client.post(
            "/api/scenarios/save",
            json={
                "name": "Test Shock",
                "dataset_id": "synthetic",
                "seed": 42,
                "commodity": "Onion",
                "market": "Davangere",
                "forecast_model": "SeasonalMA",
                "forecast_date": "2026-01-01",
                "arrival_change_pct": 30,
                "demand_change_pct": 0,
            },
        ).json()
        sid = saved["scenario_id"]
        try:
            listed = self.client.get("/api/scenarios").json()["scenarios"]
            self.assertTrue(any(s["scenario_id"] == sid for s in listed))
        finally:
            self.client.delete(f"/api/scenarios/{sid}")

    def test_assistant_synthetic_consistency(self) -> None:
        cp = getCurrentMarketPrice("Onion", "Mysuru", dataset_id="synthetic")
        self.assertTrue(cp["available"])
        self.assertEqual(cp["last_sample_date"], "2025-12-31")
        fc = getPriceForecast("Onion", "Mysuru", horizon_days=14, model="SeasonalMA", dataset_id="synthetic")
        self.assertTrue(fc["available"])
        self.assertEqual(len(fc["forecast_days"]), 14)


if __name__ == "__main__":
    unittest.main()
