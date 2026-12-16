"""Phase 9 Deal Confirmation, Fulfillment State Machine, Inventory Ledger, Ratings & Disputes Tests."""

from __future__ import annotations

import tempfile
import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from main import app
from services import auth_service, deal_service, marketplace_schema, marketplace_service, matching_service, offer_service


@pytest.fixture()
def isolated_env(monkeypatch):
    with tempfile.TemporaryDirectory() as tmp_dir:
        tmp_path = Path(tmp_dir)
        auth_db = tmp_path / "test_auth.db"
        mkt_db = tmp_path / "test_mkt.db"
        monkeypatch.setattr(auth_service, "AUTH_DB_PATH", auth_db)
        monkeypatch.setenv("AGRIPULSE_MARKETPLACE_DB_PATH", str(mkt_db))
        monkeypatch.setattr(marketplace_service, "UPLOAD_DIR", tmp_path / "mkt_uploads")
        auth_service._FAILED_LOGINS.clear()
        marketplace_service._WRITE_TIMESTAMPS.clear()
        matching_service._MATCH_REFRESH_TS.clear()
        offer_service._OFFER_WRITE_TS.clear()
        deal_service._DEAL_RATE_TS.clear()
        marketplace_schema.init_marketplace_schema()
        yield tmp_path


def _register_user(name: str, role: str) -> TestClient:
    client = TestClient(app)
    uname = f"{role}_{uuid.uuid4().hex[:6]}"
    r = client.post(
        "/api/auth/register",
        json={"full_name": name, "username": uname, "password": "password123", "roles": [role], "active_role": role},
    )
    assert r.status_code == 200
    p = client.put(
        f"/api/marketplace/preferences/{role}",
        json={
            "preferred_commodities": ["Tomato", "Onion"],
            "district": "Davangere",
            "approx_area": "Davangere",
            "latitude": 14.4644,
            "longitude": 75.9218,
            "preferred_radius_km": 25,
            "discovery_enabled": True,
        },
    )
    assert p.status_code == 200
    return client


def test_phase9_full_deal_lifecycle_bilateral_confirm_and_inventory_reconciliation(isolated_env):
    farmer = _register_user("Farmer A", "farmer")
    buyer_a = _register_user("Buyer A", "buyer")
    stranger = _register_user("Stranger", "buyer")

    # 1. Farmer publishes 500 kg Tomato listing
    lst = farmer.post(
        "/api/marketplace/listings",
        json={
            "commodity": "Tomato",
            "product_name": "Fresh Davangere Tomato",
            "available_quantity": 500,
            "unit": "kg",
            "price_per_kg_inr": 25,
            "district": "Davangere",
            "status": "active",
        },
    )
    assert lst.status_code == 200
    listing_id = lst.json()["listing"]["listing_id"]

    # 2. Farmer creates sell request linked to listing (300 kg)
    req = farmer.post(
        "/api/marketplace/requests/sell",
        json={
            "related_listing_id": listing_id,
            "commodity": "Tomato",
            "quantity": 300,
            "unit": "kg",
            "expected_price_per_kg_inr": 25,
            "district": "Davangere",
            "pickup_location": "Davangere",
            "radius_km": 25,
            "status": "open",
        },
    )
    assert req.status_code == 200
    req_id = req.json()["request"]["request_id"]

    # 3. Buyer A submits offer (300 kg @ ₹24/kg)
    off = buyer_a.post(
        "/api/marketplace/offers",
        json={
            "request_id": req_id,
            "quantity": 300,
            "unit": "kg",
            "price_per_kg_inr": 24,
            "transport_payer": "buyer",
            "transport_cost_state": "known",
            "transport_cost_inr": 400,
            "handling_cost_state": "none",
            "delivery_preference": "pickup",
        },
    )
    assert off.status_code == 200
    offer_id = off.json()["offer"]["offer_id"]

    # 4. Farmer provisionally selects offer (reserves 300 kg on listing)
    sel = farmer.post(f"/api/marketplace/offers/{offer_id}/select", json={"expected_version": 1})
    assert sel.status_code == 200

    # 5. Convert selected offer to Pending Deal (does NOT double-reserve!)
    dl = farmer.post(f"/api/marketplace/deals/from-offer/{offer_id}", json={"expected_offer_version": 1})
    assert dl.status_code == 200
    deal = dl.json()["deal"]
    deal_id = deal["deal_id"]
    assert deal["status"] == "pending_confirmation"
    assert deal["reservation_qty_kg"] == 300.0
    assert deal["estimated_farmer_net_paise"] == 720000
    assert deal["estimated_buyer_total_paise"] == 760000

    # Duplicate deal creation -> 409
    assert farmer.post(f"/api/marketplace/deals/from-offer/{offer_id}", json={"expected_offer_version": 1}).status_code == 409
    # Stranger cannot view or confirm deal -> 403
    assert stranger.get(f"/api/marketplace/deals/{deal_id}").status_code == 403
    assert stranger.post(f"/api/marketplace/deals/{deal_id}/confirm", json={"expected_deal_version": 1}).status_code == 403

    # Cannot jump directly from pending_confirmation to completed -> 409
    assert farmer.post(f"/api/marketplace/deals/{deal_id}/complete", json={}).status_code == 409

    # 6. Bilateral confirmation
    c1 = farmer.post(f"/api/marketplace/deals/{deal_id}/confirm", json={"expected_deal_version": 1})
    assert c1.status_code == 200
    assert c1.json()["deal"]["status"] == "pending_confirmation"
    assert c1.json()["deal"]["farmer_confirmed"] is True
    assert c1.json()["deal"]["buyer_confirmed"] is False

    # Stale version rejected -> 409
    assert buyer_a.post(f"/api/marketplace/deals/{deal_id}/confirm", json={"expected_deal_version": 1}).status_code == 409

    c2 = buyer_a.post(f"/api/marketplace/deals/{deal_id}/confirm", json={"expected_deal_version": 2})
    assert c2.status_code == 200
    assert c2.json()["deal"]["status"] == "confirmed"
    assert c2.json()["deal"]["buyer_confirmed"] is True

    # 7. Fulfillment state machine
    # Buyer cannot mark preparing_produce -> 403
    assert buyer_a.post(f"/api/marketplace/deals/{deal_id}/status", json={"status": "preparing_produce"}).status_code == 403

    assert farmer.post(f"/api/marketplace/deals/{deal_id}/status", json={"status": "preparing_produce"}).status_code == 200
    assert farmer.post(f"/api/marketplace/deals/{deal_id}/status", json={"status": "ready_for_pickup"}).status_code == 200
    assert buyer_a.post(f"/api/marketplace/deals/{deal_id}/status", json={"status": "pickup_scheduled", "note": "Morning 8 AM"}).status_code == 200
    assert buyer_a.post(f"/api/marketplace/deals/{deal_id}/status", json={"status": "picked_up"}).status_code == 200

    # Cancellation after picked_up rejected -> 409
    assert buyer_a.post(f"/api/marketplace/deals/{deal_id}/cancel", json={"reason": "Changed mind"}).status_code == 409

    # 8. Handover & Receipt completion -> reconciles inventory exactly once
    h1 = farmer.post(f"/api/marketplace/deals/{deal_id}/complete", json={"fulfilled_qty_kg": 300})
    assert h1.status_code == 200
    assert h1.json()["deal"]["status"] == "awaiting_completion"

    h2 = buyer_a.post(f"/api/marketplace/deals/{deal_id}/complete", json={"fulfilled_qty_kg": 300})
    assert h2.status_code == 200
    assert h2.json()["deal"]["status"] == "completed"
    assert h2.json()["deal"]["inventory_reconciled"] is True

    # Duplicate completion rejected -> 409
    assert buyer_a.post(f"/api/marketplace/deals/{deal_id}/complete", json={"fulfilled_qty_kg": 300}).status_code == 409

    # Listing inventory check: 500 - 300 = 200 kg available, 0 reserved
    my_listings = farmer.get("/api/marketplace/listings/mine").json()["items"]
    assert my_listings[0]["available_qty_kg"] == 200.0
    assert my_listings[0]["reserved_qty_kg"] == 0.0

    # 9. Dashboard summaries reflect completed transaction
    f_sum = farmer.get("/api/marketplace/farmer/summary").json()["counts"]
    assert f_sum["completed_deals"] == 1
    assert f_sum["fulfilled_qty_kg"] == 300.0
    assert f_sum["recorded_net_proceeds_inr"] == 7200.0

    b_sum = buyer_a.get("/api/marketplace/buyer/summary").json()["counts"]
    assert b_sum["completed_deals"] == 1
    assert b_sum["purchased_qty_kg"] == 300.0
    assert b_sum["recorded_purchase_expenses_inr"] == 7600.0

    # 10. Ratings & duplicate rating prevention
    rt = buyer_a.post(f"/api/marketplace/deals/{deal_id}/rate", json={"score": 5, "review_text": "Top quality produce"})
    assert rt.status_code == 200
    assert buyer_a.post(f"/api/marketplace/deals/{deal_id}/rate", json={"score": 4}).status_code == 409


def test_phase9_partial_fulfillment_overselling_prevention_and_cancellation_release(isolated_env):
    farmer = _register_user("Farmer P", "farmer")
    buyer_a = _register_user("Buyer A", "buyer")
    buyer_b = _register_user("Buyer B", "buyer")

    req = farmer.post(
        "/api/marketplace/requests/sell",
        json={
            "commodity": "Tomato",
            "quantity": 500,
            "unit": "kg",
            "expected_price_per_kg_inr": 25,
            "district": "Davangere",
            "pickup_location": "Davangere",
            "radius_km": 25,
            "status": "open",
        },
    )
    req_id = req.json()["request"]["request_id"]

    off_a = buyer_a.post("/api/marketplace/offers", json={"request_id": req_id, "quantity": 200, "unit": "kg", "price_per_kg_inr": 25, "transport_cost_state": "none"}).json()["offer"]
    off_b = buyer_b.post("/api/marketplace/offers", json={"request_id": req_id, "quantity": 150, "unit": "kg", "price_per_kg_inr": 25, "transport_cost_state": "none"}).json()["offer"]
    off_over = buyer_b.post("/api/marketplace/offers", json={"request_id": req_id, "quantity": 200, "unit": "kg", "price_per_kg_inr": 26, "transport_cost_state": "none"}).json()["offer"]

    # Deal A (200 kg) + Deal B (150 kg) -> 150 kg remains
    d_a = farmer.post(f"/api/marketplace/deals/from-offer/{off_a['offer_id']}", json={"expected_offer_version": 1})
    assert d_a.status_code == 200
    d_b = farmer.post(f"/api/marketplace/deals/from-offer/{off_b['offer_id']}", json={"expected_offer_version": 1})
    assert d_b.status_code == 200

    # Overselling 200 kg when only 150 kg remains -> 409
    d_over = farmer.post(f"/api/marketplace/deals/from-offer/{off_over['offer_id']}", json={"expected_offer_version": 1})
    assert d_over.status_code == 409

    # Cancel Deal B -> restores 150 kg so 300 kg remains, allowing off_over (200 kg) to succeed!
    c_b = buyer_b.post(f"/api/marketplace/deals/{d_b.json()['deal']['deal_id']}/cancel", json={"reason": "Schedule conflict"})
    assert c_b.status_code == 200
    assert c_b.json()["deal"]["status"] == "cancelled"

    d_over_ok = farmer.post(f"/api/marketplace/deals/from-offer/{off_over['offer_id']}", json={"expected_offer_version": 1})
    assert d_over_ok.status_code == 200
