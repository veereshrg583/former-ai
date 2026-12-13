import os
from pathlib import Path
import sys
import unittest

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from ai.gemini_service import is_gemini_configured, stream_gemini_response
from ai.market_tools import (
    build_allowlist_actions,
    compareMarkets,
    getCurrentMarketPrice,
    getPriceForecast,
    getSupplyDemand,
    normalize_market,
    runWhatIfSimulation,
)
from ai.prompt_builder import build_grounded_prompt
from ai.rag_service import RagService


class AgriPulseBackendTests(unittest.TestCase):
    def test_market_normalization_and_bengaluru_separation(self) -> None:
        self.assertEqual(normalize_market("Davanagere"), "Davangere")
        self.assertEqual(normalize_market("Davangere"), "Davangere")
        self.assertEqual(normalize_market("Chikkamagaluru"), "Chikkamagalore")
        self.assertEqual(normalize_market("Chikkamagalore"), "Chikkamagalore")
        self.assertEqual(normalize_market("Mysuru"), "Mysore (Bandipalya)")
        self.assertEqual(normalize_market("Mysore (Bandipalya)"), "Mysore (Bandipalya)")
        self.assertIsNone(normalize_market("Bengaluru"))
        self.assertIsNone(normalize_market("Bangalore"))

    def test_unavailable_market_returns_data_unavailable(self) -> None:
        cp = getCurrentMarketPrice("Tomato", "Bengaluru")
        self.assertFalse(cp["available"])
        self.assertEqual(cp["status"], "Data unavailable")
        self.assertIsNone(cp["modal_price_rs_per_q"])

        sd = getSupplyDemand("Onion", "Bengaluru")
        self.assertFalse(sd["available"])
        self.assertEqual(sd["status"], "Data unavailable")
        self.assertIsNone(sd["mismatch_q"])

        fc = getPriceForecast("Tomato", "Bengaluru", 7)
        self.assertFalse(fc["available"])
        self.assertEqual(fc["status"], "Data unavailable")
        self.assertEqual(fc["forecast_days"], [])

        self.assertEqual(compareMarkets("Tomato", "Bengaluru"), [])

    def test_both_crops_all_three_supported_markets_consistency(self) -> None:
        expected_prices = {
            ("Tomato", "Davangere"): 1000.0,
            ("Tomato", "Chikkamagalore"): 1989.0,
            ("Tomato", "Mysore (Bandipalya)"): 1200.0,
            ("Onion", "Davangere"): 3300.0,
            ("Onion", "Chikkamagalore"): 3921.0,
            ("Onion", "Mysore (Bandipalya)"): 4000.0,
        }
        aliases = {
            "Davangere": "Davanagere",
            "Chikkamagalore": "Chikkamagaluru",
            "Mysore (Bandipalya)": "Mysuru",
        }
        for (crop, canonical), exp_price in expected_prices.items():
            cp_canon = getCurrentMarketPrice(crop, canonical)
            cp_alias = getCurrentMarketPrice(crop, aliases[canonical])
            self.assertTrue(cp_canon["available"])
            self.assertEqual(cp_canon["modal_price_rs_per_q"], exp_price)
            self.assertEqual(cp_canon["last_sample_date"], "2024-12-31")
            self.assertEqual(cp_canon, cp_alias)

            fc = getPriceForecast(crop, aliases[canonical], 7, model="ARIMA")
            self.assertTrue(fc["available"])
            self.assertEqual(fc["market"], canonical)
            self.assertEqual(len(fc["forecast_days"]), 7)

    def test_supply_demand_matches_frontend(self) -> None:
        dvg = getSupplyDemand("Tomato", "Davanagere")
        self.assertEqual(dvg["market"], "Davangere")
        self.assertEqual(dvg["available_supply_q"], 1300)
        self.assertEqual(dvg["net_requirement_q"], 1100)
        self.assertEqual(dvg["mismatch_q"], 200)
        self.assertEqual(dvg["mismatch_pct"], 18.18)
        self.assertEqual(dvg["status"], "Surplus")

        chk = getSupplyDemand("Tomato", "Chikkamagaluru")
        self.assertEqual(chk["market"], "Chikkamagalore")
        self.assertEqual(chk["mismatch_q"], -50)
        self.assertEqual(chk["status"], "Shortage")

        mys = getSupplyDemand("Tomato", "Mysuru")
        self.assertEqual(mys["market"], "Mysore (Bandipalya)")
        self.assertEqual(mys["mismatch_q"], 0)
        self.assertEqual(mys["status"], "Balanced")

    def test_market_recommendation_math(self) -> None:
        rows = compareMarkets("Onion", "Davanagere", 10.0, 4.0)
        self.assertEqual(len(rows), 3)
        # Mysore (Bandipalya) = 4000*10 - 310*4*1 = 38760
        # Chikkamagalore = 3921*10 - 155*4*1 = 38590
        # Davangere = 3300*10 - 0 = 33000
        self.assertEqual(rows[0]["destination"], "Mysore (Bandipalya)")
        self.assertEqual(rows[0]["gross_revenue_rs"], 40000.0)
        self.assertEqual(rows[0]["transport_cost_rs"], 1240.0)
        self.assertEqual(rows[0]["net_revenue_rs"], 38760.0)

    def test_what_if_simulation_presets(self) -> None:
        self.assertEqual(runWhatIfSimulation("Tomato", "Davanagere", 30, 0)["simulated"]["mismatch_q"], 560)
        self.assertEqual(runWhatIfSimulation("Tomato", "Davanagere", 0, 20)["simulated"]["mismatch_q"], 0)
        self.assertEqual(runWhatIfSimulation("Tomato", "Davanagere", 30, 20)["simulated"]["mismatch_q"], 360)
        self.assertEqual(runWhatIfSimulation("Tomato", "Davanagere", -50, 0)["simulated"]["mismatch_q"], -400)

    def test_forecast_horizons(self) -> None:
        self.assertEqual(len(getPriceForecast("Tomato", "Davanagere", 3)["forecast_days"]), 3)
        self.assertEqual(len(getPriceForecast("Tomato", "Davanagere", 5)["forecast_days"]), 5)
        self.assertEqual(len(getPriceForecast("Tomato", "Davanagere", 7)["forecast_days"]), 7)

    def test_rag_retrieval_and_metadata(self) -> None:
        rag = RagService(BACKEND_DIR / "knowledge")
        self.assertGreater(rag.store.count(), 0)
        hits = rag.retrieve("What is tomato price in Davanagere?", commodity="Tomato", market="Davanagere")
        self.assertGreater(len(hits), 0)
        self.assertIn("dataType", hits[0])

    def test_allowlist_navigation(self) -> None:
        actions = build_allowlist_actions("Open price forecasting and select Onion in Mysuru for 7 days")
        types = {a["type"] for a in actions}
        self.assertIn("navigate", types)
        self.assertIn("set_commodity", types)
        self.assertIn("set_market", types)
        self.assertIn("set_horizon", types)

    def test_missing_gemini_key_and_unavailable_market_honesty(self) -> None:
        os.environ["GEMINI_API_KEY"] = ""
        self.assertFalse(is_gemini_configured())
        for mkt in ("Mysuru", "Bengaluru"):
            sys_inst, user_p, tools = build_grounded_prompt(
                "What is today's onion price?",
                "en",
                [],
                {"commodity": "Onion", "market": mkt, "horizonDays": 5, "model": "RandomForest"},
                [],
            )
            events = list(stream_gemini_response(sys_inst, user_p, tools))
            meta = next(e for e in events if e["type"] == "meta")
            self.assertFalse(meta["gemini_connected"])
            text = "".join(e.get("content", "") for e in events if e["type"] == "token")
            self.assertIn("Gemini API is not connected", text)
            if mkt == "Bengaluru":
                self.assertIn("Data unavailable", text)
            else:
                self.assertIn("4,000.00", text)


if __name__ == "__main__":
    unittest.main()
