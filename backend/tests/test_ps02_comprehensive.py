from pathlib import Path
import sys
import unittest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from main import app  # noqa: E402
from services.supply_demand_service import analyze_market_balance  # noqa: E402


class Ps02ComprehensiveTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app)

    def test_csv_unit_conversions_missing_vs_zero_and_cleanup(self) -> None:
        csv_text = (
            "\ufeffdate,Crop,Mandi,Modal_Price,Arrival_Quantity,price_unit,arrival_unit\n"
            "2025-01-01,Tomato,Davanagere,24,2.5,per_kg,tonnes\n"
            "2025-01-02,Tomato,Davanagere,2500,0,quintal,quintal\n"
            "2025-01-03,Tomato,Davanagere,2550,,quintal,quintal\n"
            "2025-01-03,Tomato,Davanagere,2550,,quintal,quintal\n"
            "2025-01-04,Tomato,Davanagere,-100,10,quintal,quintal\n"
        )
        r = self.client.post(
            "/api/datasets/import",
            json={"file_name": "test_units.csv", "csv_text": csv_text},
        )
        self.assertEqual(r.status_code, 200)
        data = r.json()
        ds_id = data["dataset_id"]
        try:
            self.assertEqual(data["accepted_rows"], 3)
            self.assertEqual(data["rejected_rows"], 1)  # negative price
            self.assertEqual(data["duplicate_rows"], 1)
            self.assertEqual(data["missing_values"], 2)
            self.assertEqual(data["unit_conversions"], 2)

            recs = self.client.get(f"/api/datasets/{ds_id}/records").json()["records"]
            self.assertEqual(recs[0]["modal_price_inr_per_q"], 2400.0)
            self.assertEqual(recs[0]["arrivals_q"], 25.0)
            self.assertEqual(recs[1]["arrivals_q"], 0.0)  # zero stays zero
            self.assertIsNone(recs[2]["arrivals_q"])  # missing stays None
        finally:
            self.client.delete(f"/api/datasets/{ds_id}")

    def test_imported_dataset_forecast(self) -> None:
        csv_text = (BACKEND_DIR / "samples" / "valid_agricultural_data.csv").read_text(encoding="utf-8")
        r = self.client.post(
            "/api/datasets/import",
            json={"file_name": "valid_agricultural_data.csv", "csv_text": csv_text},
        )
        self.assertEqual(r.status_code, 200)
        ds_id = r.json()["dataset_id"]
        try:
            fc = self.client.post(
                f"/api/datasets/{ds_id}/forecast",
                params={"commodity": "Tomato", "market": "Davangere", "days": 5, "model": "MA7"},
            )
            self.assertEqual(fc.status_code, 200)
            fc_data = fc.json()
            self.assertEqual(len(fc_data["predicted_prices"]), 5)
            self.assertIn("MAE", fc_data["evaluation"])
        finally:
            self.client.delete(f"/api/datasets/{ds_id}")

    def test_volatility_and_model_comparison(self) -> None:
        v = self.client.get("/volatility", params={"commodity": "Onion", "market": "Davangere", "window": 7})
        self.assertEqual(v.status_code, 200)
        vd = v.json()
        self.assertIn(vd["volatility_level"], ("Low volatility", "Moderate volatility", "High volatility"))
        self.assertGreater(vd["observations"], 100)

        mc = self.client.get("/model-comparison")
        self.assertEqual(mc.status_code, 200)
        rows = mc.json()["rows"]
        self.assertEqual(len(rows), 24)
        self.assertIn("improvement_pct", rows[0])

    def test_supply_demand_storage_acceptance_cases(self) -> None:
        c1 = analyze_market_balance("Davangere", 1200, 1000, 100)
        self.assertEqual(c1["excess_beyond_capacity_q"], 100.0)
        self.assertEqual(c1["storable_surplus_q"], 100.0)
        self.assertEqual(c1["status"], "Excess Beyond Storage Capacity")

        c2 = analyze_market_balance("Davangere", 1050, 1000, 100)
        self.assertEqual(c2["storable_surplus_q"], 50.0)
        self.assertEqual(c2["excess_beyond_capacity_q"], 0.0)
        self.assertEqual(c2["status"], "Surplus Within Storage Capacity")

        c3 = analyze_market_balance("Davangere", 1000, 1000, 100)
        self.assertEqual(c3["status"], "Balanced")

        c4 = analyze_market_balance("Davangere", 800, 1000, 100)
        self.assertEqual(c4["shortage_q"], 200.0)
        self.assertEqual(c4["status"], "Shortage")

        c_zero_dem = analyze_market_balance("Davangere", 500, 0, 0)
        self.assertIsNone(c_zero_dem["mismatch_pct"])
        self.assertEqual(c_zero_dem["excess_beyond_capacity_q"], 500.0)

        bad = self.client.post(
            "/api/supply-demand/analyze",
            json={"markets": [{"market": "Davangere", "arrivals_q": -5, "demand_q": 100, "free_storage_q": 50}]},
        )
        self.assertEqual(bad.status_code, 422)

    def test_redistribution_planner(self) -> None:
        r = self.client.post(
            "/api/redistribution/plan",
            json={
                "markets": [
                    {"market": "Davangere", "arrivals_q": 1200, "demand_q": 1000, "free_storage_q": 100},
                    {"market": "Mysore (Bandipalya)", "arrivals_q": 800, "demand_q": 1000, "free_storage_q": 100},
                ],
                "distances_km": {"Davangere": {"Mysore (Bandipalya)": 310}},
                "rate_per_tonne_km": 4.0,
            },
        )
        self.assertEqual(r.status_code, 200)
        transfers = r.json()["transfers"]
        self.assertEqual(len(transfers), 1)
        self.assertEqual(transfers[0]["suggested_quantity_q"], 100.0)


if __name__ == "__main__":
    unittest.main()
