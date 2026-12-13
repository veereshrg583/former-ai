import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from main import app  # noqa: E402
from services.live_market_service import _CACHE  # noqa: E402
import services.market_history as market_history  # noqa: E402
from services.market_history import get_snapshot_history, upsert_and_enrich_changes  # noqa: E402


class _MockResp:
    def __init__(self, status_code: int, payload: dict) -> None:
        self.status_code = status_code
        self._payload = payload

    def raise_for_status(self) -> None:
        if self.status_code >= 400:
            raise RuntimeError(f"HTTP {self.status_code}")

    def json(self) -> dict:
        return self._payload


class LiveMarketBoardTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls._tmp_dir = tempfile.TemporaryDirectory()
        cls._orig_db_path = market_history.DB_PATH
        market_history.DB_PATH = Path(cls._tmp_dir.name) / "test_live_mandi_history.db"
        cls.client = TestClient(app)

    @classmethod
    def tearDownClass(cls) -> None:
        market_history.DB_PATH = cls._orig_db_path
        cls._tmp_dir.cleanup()

    def test_missing_api_key_uses_sqlite_cache_or_returns_503(self) -> None:
        old = os.environ.pop("DATA_GOV_API_KEY", None)
        try:
            r = self.client.get("/api/markets/live")
            if r.status_code == 200:
                self.assertEqual(r.json()["connection_status"], "cached")
                self.assertTrue(r.json()["cached"])
            else:
                self.assertEqual(r.status_code, 503)
                self.assertEqual(r.json()["detail"], "Government market feed is not configured.")
        finally:
            if old is not None:
                os.environ["DATA_GOV_API_KEY"] = old

    def test_historical_fallback_mode(self) -> None:
        r = self.client.get("/api/markets/live", params={"mode": "historical"})
        self.assertEqual(r.status_code, 200)
        data = r.json()
        self.assertEqual(data["connection_status"], "historical")
        self.assertFalse(data["is_live"])
        self.assertEqual(data["latest_report_date"], "2024-12-31")
        self.assertEqual(data["total_records"], 18)

    def test_sqlite_history_and_price_change_math(self) -> None:
        day1 = [
            {
                "state": "Karnataka",
                "district": "TestDist",
                "market": "TestHubballi",
                "commodity": "Arecanut",
                "variety": "Red",
                "grade": "FAQ",
                "unit": "INR/quintal",
                "report_date": "2026-12-10",
                "min_price": 40000.0,
                "max_price": 45000.0,
                "modal_price": 42000.0,
            }
        ]
        res1 = upsert_and_enrich_changes(day1, "2026-12-10T10:00:00+05:30")
        self.assertIsNone(res1[0]["price_change"])

        day2 = [{**day1[0], "report_date": "2026-12-11", "modal_price": 43260.0}]
        res2 = upsert_and_enrich_changes(day2, "2026-12-11T10:00:00+05:30")
        self.assertEqual(res2[0]["price_change"], 1260.0)
        self.assertEqual(res2[0]["price_change_pct"], 3.0)

        hist = get_snapshot_history("Arecanut", "TestHubballi", "Red", "FAQ", "Karnataka")
        self.assertGreaterEqual(len(hist), 2)

    def test_mocked_agmarknet_filtering_and_priority(self) -> None:
        _CACHE._entries.clear()
        fixture_payload = {
            "total": 3,
            "records": [
                {
                    "state": "Karnataka",
                    "district": "Dharwad",
                    "market": "Hubballi (Amaragol)",
                    "commodity": "Maize",
                    "variety": "Hybrid",
                    "grade": "FAQ",
                    "arrival_date": "11/12/2026",
                    "min_price": "1900",
                    "max_price": "2250",
                    "modal_price": "2100",
                },
                {
                    "state": "Karnataka",
                    "district": "Bengaluru",
                    "market": "Bengaluru",
                    "commodity": "Tomato",
                    "variety": "Local",
                    "grade": "FAQ",
                    "arrival_date": "11/12/2026",
                    "min_price": "2200",
                    "max_price": "2800",
                    "modal_price": "2500",
                },
                {
                    "state": "Karnataka",
                    "district": "Haveri",
                    "market": "Hangal",
                    "commodity": "Paddy(Dhan)(Common)",
                    "variety": "Sona",
                    "grade": "FAQ",
                    "arrival_date": "11/12/2026",
                    "min_price": "2100",
                    "max_price": "2400",
                    "modal_price": "2280",
                },
            ],
        }
        os.environ["DATA_GOV_API_KEY"] = "test-fixture-key"
        try:
            with patch("services.live_market_service.httpx.get", return_value=_MockResp(200, fixture_payload)):
                r = self.client.get("/api/markets/live", params={"state": "Karnataka"})
                self.assertEqual(r.status_code, 200)
                data = r.json()
                self.assertEqual(data["connection_status"], "connected")
                self.assertEqual(data["total_records"], 3)
                # Filter by commodity
                r2 = self.client.get("/api/markets/live", params={"commodity": "Maize"})
                self.assertEqual(r2.status_code, 200)
                self.assertEqual(r2.json()["total_records"], 1)
                self.assertEqual(r2.json()["records"][0]["market"], "Hubballi (Amaragol)")
        finally:
            os.environ.pop("DATA_GOV_API_KEY", None)
            _CACHE._entries.clear()


if __name__ == "__main__":
    unittest.main()
