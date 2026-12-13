import json
import sys
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from main import app
from services.live_market_service import LiveFeedError


class MandiChatTest(unittest.TestCase):
    client = TestClient(app)
    question = "What is the latest government-reported tomato price in Karnataka? Mention the market, modal price, report date and data source."

    def chat(self, message):
        result = self.client.post("/api/ai/chat/stream", json={"message": message})
        self.assertEqual(result.status_code, 200)
        return [json.loads(line[6:]) for line in result.text.splitlines() if line.startswith("data: ")]

    @patch("ai.routes.stream_gemini_response", side_effect=AssertionError)
    @patch("ai.mandi_answer.get_live_mandi_board")
    def test_report(self, feed, external):
        for cached in (True, False):
            feed.return_value = dict(cached=cached, records=[
                dict(commodity="Tomato", report_date="2026-12-12", market="Test APMC", modal_price=1700),
                dict(commodity="Tomato", report_date="2026-12-11", market="Older", modal_price=2400),
                dict(commodity="Onion", report_date="2026-12-13", market="Wrong", modal_price=800),
            ])
            events = self.chat(self.question)
            text = events[2]["content"]
            self.assertEqual(events[0]["citations"], [])
            self.assertEqual("cached" in text, cached)
            for expected in ("Test APMC", "1,700.00", "2026-12-12", "AGMARKNET"):
                self.assertIn(expected, text)
            self.assertNotIn("Wrong", text)
            self.assertNotIn("Older", text)
        feed.side_effect = LiveFeedError("offline")
        self.assertIn("No government report", self.chat(self.question)[2]["content"])

    @patch.dict("os.environ", {"GEMINI_API_KEY": "dummy"})
    @patch.dict(sys.modules, {"google": None})
    def test_missing_dependency(self):
        self.assertFalse(self.client.get("/api/ai/health").json()["gemini_connected"])
        events = self.chat("Compare the selected forecast")
        self.assertTrue(any("Local dashboard" in e.get("content", "") for e in events))

    @patch("ai.routes.stream_gemini_response", side_effect=AssertionError)
    @patch("ai.mandi_answer.get_live_mandi_board")
    def test_highest_against_named_market(self, feed, external):
        question = ("Which Karnataka market has the highest tomato price, and how much more "
                    "will I earn by selling 10 quintals there compared to Ramanagara?")
        def report(market, price, day="2026-12-12"):
            return dict(commodity="Tomato", report_date=day, market=market, modal_price=price)
        rows = [report("Belgaum APMC", 4500), report("Chamarajanagar APMC", 1700),
                report("Ramanagara APMC", 2000), report("Old", 9900, "2026-12-11")]
        feed.return_value = dict(cached=False, records=rows)
        events = self.chat(question)
        self.assertEqual(events[0]["citations"], [])
        text = events[2]["content"]
        for expected in ("Belgaum APMC", "Ramanagara", "₹45,000", "₹20,000",
                         "₹25,000.00 more", "Before transport", "2026-12-12"):
            self.assertIn(expected, text)
        self.assertNotIn("Old", text)
        self.assertIn("₹6,250.00 more", self.chat(question.replace("10 ", "2.5 "))[2]["content"])
        rows[2]["report_date"] = "2026-12-11"
        self.assertNotIn("Gross revenue", self.chat(question)[2]["content"])
