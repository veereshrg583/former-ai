from pathlib import Path
import sys
import unittest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from main import app  # noqa: E402


class UnifiedBackendIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(app)

    def test_health_and_cors(self) -> None:
        r = self.client.get("/health")
        self.assertEqual(r.status_code, 200)
        data = r.json()
        self.assertEqual(data["status"], "ok")
        self.assertEqual(
            set(data["markets"]),
            {"Davangere", "Chikkamagalore", "Mysore (Bandipalya)"},
        )

        opt = self.client.options(
            "/predict",
            headers={
                "Origin": "http://localhost:5173",
                "Access-Control-Request-Method": "GET",
            },
        )
        self.assertEqual(opt.status_code, 200)
        self.assertEqual(
            opt.headers.get("access-control-allow-origin"),
            "http://localhost:5173",
        )

    def test_historical_endpoint(self) -> None:
        r = self.client.get(
            "/historical",
            params={"commodity": "Onion", "market": "Davangere", "days": 14},
        )
        self.assertEqual(r.status_code, 200)
        data = r.json()
        self.assertEqual(data["dataset_total_records"], 2634)
        self.assertEqual(len(data["records"]), 14)
        self.assertEqual(data["as_of"], "2024-12-31")

    def test_predict_and_metrics(self) -> None:
        r = self.client.get(
            "/predict",
            params={
                "commodity": "Onion",
                "market": "Davangere",
                "days": 5,
                "model": "RandomForest",
            },
        )
        self.assertEqual(r.status_code, 200)
        p = r.json()
        self.assertTrue(p["uses_arrivals"])
        self.assertEqual(len(p["predicted_prices"]), 5)

        m = self.client.get("/metrics")
        self.assertEqual(m.status_code, 200)
        self.assertEqual(len(m.json()), 24)

    def test_market_prices_missing_key(self) -> None:
        r = self.client.get("/market-prices", params={"commodity": "Tomato"})
        self.assertIn(r.status_code, (200, 502, 503))

    def test_ai_health_and_stream(self) -> None:
        h = self.client.get("/api/ai/health")
        self.assertEqual(h.status_code, 200)
        self.assertTrue(h.json()["rag_ready"])

        s = self.client.post(
            "/api/ai/chat/stream",
            json={
                "message": "What is the Onion forecast for Davanagere?",
                "language": "en",
                "history": [],
                "dashboard_context": {
                    "commodity": "Onion",
                    "market": "Davangere",
                    "horizonDays": 7,
                    "model": "RandomForest",
                },
            },
        )
        self.assertEqual(s.status_code, 200)
        self.assertIn("citations", s.text)


if __name__ == "__main__":
    unittest.main()
