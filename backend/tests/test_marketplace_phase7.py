"""Phase 7 Live Bidding, Smart Offer Ranking, Revisions, and Atomic Provisional Selection Tests."""

from __future__ import annotations

import tempfile
import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from main import app
from services import auth_service, marketplace_schema, marketplace_service, matching_service, offer_service


@pytest.fixture()
def isolated_env(monkeypatch: pytest.MonkeyPatch):
    with tempfile.TemporaryDirectory() as tmp_dir:
        tmp_path = Path(tmp_dir)
        auth_db = tmp_path / "test_auth.db"
        mkt_db = tmp_path / "test_marketplace.db"
        monkeypatch.setattr(auth_service, "AUTH_DB_PATH", auth_db)
        monkeypatch.setenv("AGRIPULSE_MARKETPLACE_DB_PATH", str(mkt_db))
        auth_service._FAILED_LOGINS.clear()
        marketplace_service._WRITE_TIMESTAMPS.clear()
        matching_service._MATCH_REFRESH_TS.clear()
        offer_service._OFFER_WRITE_TS.clear()
        marketplace_schema.init_marketplace_schema()
        yield tmp_path


def _reg_with_prefs(name: str, role: str, district: str = "Davanagere", commodity: str = "Tomato") -> TestClient:
    client = TestClient(app)
    r = client.post(
        "/api/auth/register",
        json={
            "full_name": name,
            "username": f"{role}_{uuid.uuid4().hex[:6]}",
            "password": "password123",
            "roles": [role],
            "active_role": role,
        },
    )
    assert r.status_code == 200
    assert client.put(
        f"/api/marketplace/preferences/{role}",
        json={
            "preferred_commodities": [commodity],
            "district": district,
            "discovery_enabled": True,
        },
    ).status_code == 200
    return client


def test_scenario_a_farmer_competitive_bidding_ranking_and_selection(isolated_env):
    farmer_a = _reg_with_prefs("Farmer A", "farmer")
    buyer_a = _reg_with_prefs("Buyer A", "buyer")
    buyer_b = _reg_with_prefs("Buyer B", "buyer")
    buyer_c = _reg_with_prefs("Buyer C", "buyer")
    unmatched_buyer = _reg_with_prefs("Unmatched Buyer", "buyer", district="Mysuru")

    # Farmer A publishes 500 kg Tomato selling request
    s_res = farmer_a.post(
        "/api/marketplace/requests/sell",
        json={
            "commodity": "Tomato",
            "quantity": 500,
            "unit": "kg",
            "expected_price_per_kg_inr": 26,
            "district": "Davanagere",
            "pickup_location": "Davanagere",
            "radius_km": 25,
        },
    )
    assert s_res.status_code == 200
    req_id = s_res.json()["request"]["request_id"]
    assert s_res.json()["matching"]["match_count"] == 3

    # Unmatched buyer cannot submit an offer (403)
    assert unmatched_buyer.post(
        "/api/marketplace/offers",
        json={"request_id": req_id, "quantity": 500, "unit": "kg", "price_per_kg_inr": 35},
    ).status_code == 403

    # Farmer A receives live WebSocket notification when Buyer A submits offer
    with farmer_a.websocket_connect("/api/notifications/ws") as f_ws:
        assert f_ws.receive_json()["event"] == "connected"
        # Buyer A: 500 * 26 - 500 farmer transport = 12,500
        oa = buyer_a.post(
            "/api/marketplace/offers",
            json={
                "request_id": req_id,
                "quantity": 500,
                "unit": "kg",
                "price_per_kg_inr": 26,
                "transport_payer": "farmer",
                "transport_cost_inr": 500,
                "transport_cost_state": "known",
            },
        )
        assert oa.status_code == 200
        ws_ev = f_ws.receive_json()
        assert ws_ev["notification"]["notification_type"] == "offer_received"

    # Buyer B: 500 * 30 - 2,500 farmer transport = 12,500
    ob = buyer_b.post(
        "/api/marketplace/offers",
        json={
            "request_id": req_id,
            "quantity": 500,
            "unit": "kg",
            "price_per_kg_inr": 30,
            "transport_payer": "farmer",
            "transport_cost_inr": 2500,
            "transport_cost_state": "known",
        },
    )
    assert ob.status_code == 200

    # Buyer C: 500 * 28 - 600 farmer transport = 13,400 (HIGHEST NET PROCEEDS!)
    oc = buyer_c.post(
        "/api/marketplace/offers",
        json={
            "request_id": req_id,
            "quantity": 500,
            "unit": "kg",
            "price_per_kg_inr": 28,
            "transport_payer": "farmer",
            "transport_cost_inr": 600,
            "transport_cost_state": "known",
        },
    )
    assert oc.status_code == 200
    oc_id = oc.json()["offer"]["offer_id"]

    # Bid privacy: Buyer A cannot view competing offers
    assert buyer_a.get(f"/api/marketplace/offers/request/{req_id}").status_code == 403

    # Farmer A views ranked offers -> Buyer C is #1 Best Recommended (₹13,400)
    ranked = farmer_a.get(f"/api/marketplace/offers/request/{req_id}").json()["offers"]
    assert len(ranked) == 3
    assert ranked[0]["offer_id"] == oc_id
    assert ranked[0]["is_best_recommended"] is True
    assert ranked[0]["estimated_farmer_net_inr"] == 13400.0

    # Buyer C revises offer to ₹29/kg (version 2); stale version 1 selection must fail with 409!
    rev = buyer_c.put(
        f"/api/marketplace/offers/{oc_id}/revise",
        json={"expected_version": 1, "price_per_kg_inr": 29},
    )
    assert rev.status_code == 200
    assert rev.json()["offer"]["version"] == 2

    stale_sel = farmer_a.post(f"/api/marketplace/offers/{oc_id}/select", json={"expected_version": 1})
    assert stale_sel.status_code == 409

    # Valid provisional selection at version 2
    sel = farmer_a.post(f"/api/marketplace/offers/{oc_id}/select", json={"expected_version": 2})
    assert sel.status_code == 200
    assert "Final deal confirmation" in sel.json()["message"]

    # Double-selection of remaining 0 kg must fail with 409
    ob_id = ob.json()["offer"]["offer_id"]
    assert farmer_a.post(f"/api/marketplace/offers/{ob_id}/select", json={"expected_version": 1}).status_code == 409

    # Buyer C cannot revise after provisional selection
    assert buyer_c.put(f"/api/marketplace/offers/{oc_id}/revise", json={"price_per_kg_inr": 20}).status_code == 409

    # Completed deals remains 0!
    f_sum = farmer_a.get("/api/marketplace/farmer/summary").json()["counts"]
    assert f_sum["completed_deals"] == 0
    assert f_sum["selected_offers"] == 1

    # Cancel selection releases remaining_qty_kg
    assert farmer_a.post(f"/api/marketplace/offers/{oc_id}/cancel-selection").status_code == 200
    assert farmer_a.get(f"/api/marketplace/offers/request/{req_id}").json()["remaining_qty_kg"] == 500.0


def test_scenario_b_buyer_lowest_cost_ranking_and_unknown_costs(isolated_env):
    buyer_a = _reg_with_prefs("Buyer A", "buyer")
    farmer_1 = _reg_with_prefs("Farmer 1", "farmer")
    farmer_2 = _reg_with_prefs("Farmer 2", "farmer")
    farmer_3 = _reg_with_prefs("Farmer 3", "farmer")
    farmer_unknown = _reg_with_prefs("Farmer Unknown", "farmer")

    b_res = buyer_a.post(
        "/api/marketplace/requests/buy",
        json={
            "commodity": "Tomato",
            "required_quantity": 50,
            "unit": "kg",
            "preferred_price_per_kg_inr": 25,
            "district": "Davanagere",
            "purchase_location": "Davanagere",
            "radius_km": 25,
        },
    )
    assert b_res.status_code == 200
    req_id = b_res.json()["request"]["request_id"]

    # Farmer 1: 50 * 24 + 50 = 1,250
    farmer_1.post(
        "/api/marketplace/offers",
        json={"request_id": req_id, "quantity": 50, "unit": "kg", "price_per_kg_inr": 24, "transport_payer": "buyer", "transport_cost_inr": 50, "transport_cost_state": "known"},
    )
    # Farmer 2: 50 * 18 + 300 = 1,200
    farmer_2.post(
        "/api/marketplace/offers",
        json={"request_id": req_id, "quantity": 50, "unit": "kg", "price_per_kg_inr": 18, "transport_payer": "buyer", "transport_cost_inr": 300, "transport_cost_state": "known"},
    )
    # Farmer 3: 50 * 20 + 100 = 1,100 (LOWEST TOTAL COST!)
    f3 = farmer_3.post(
        "/api/marketplace/offers",
        json={"request_id": req_id, "quantity": 50, "unit": "kg", "price_per_kg_inr": 20, "transport_payer": "buyer", "transport_cost_inr": 100, "transport_cost_state": "known"},
    )
    # Farmer Unknown: 50 * 15, unknown transport -> must NOT rank as cheapest!
    farmer_unknown.post(
        "/api/marketplace/offers",
        json={"request_id": req_id, "quantity": 50, "unit": "kg", "price_per_kg_inr": 15, "transport_payer": "buyer", "transport_cost_state": "unknown"},
    )

    ranked = buyer_a.get(f"/api/marketplace/offers/request/{req_id}").json()["offers"]
    assert ranked[0]["offer_id"] == f3.json()["offer"]["offer_id"]
    assert ranked[0]["is_best_recommended"] is True
    assert ranked[0]["estimated_buyer_total_inr"] == 1100.0

    unknown_row = [o for o in ranked if o["has_unknown_costs"]][0]
    assert unknown_row["estimated_buyer_total_paise"] is None
    assert unknown_row["is_best_recommended"] is False
