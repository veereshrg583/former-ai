"""Phase 5 Location-Based Smart Matching Engine Tests."""

from __future__ import annotations

import tempfile
import uuid
from datetime import date, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from main import app
from services import auth_service, marketplace_schema, marketplace_service, matching_service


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
        marketplace_schema.init_marketplace_schema()
        yield tmp_path


def _reg_with_prefs(name: str, roles: list[str], active_role: str, prefs: dict) -> TestClient:
    client = TestClient(app)
    uname = f"{active_role}_{uuid.uuid4().hex[:6]}"
    r = client.post(
        "/api/auth/register",
        json={
            "full_name": name,
            "username": uname,
            "password": "password123",
            "roles": roles,
            "active_role": active_role,
        },
    )
    assert r.status_code == 200
    p = client.put(f"/api/marketplace/preferences/{active_role}", json=prefs)
    assert p.status_code == 200
    return client


def test_haversine_and_coordinate_validation():
    assert matching_service.haversine_km(14.4644, 75.9218, 14.4644, 75.9218) == 0.0
    dist = matching_service.haversine_km(14.4644, 75.9218, 14.5110, 75.8040)
    assert 12.0 < dist < 15.0  # Davanagere <-> Harihar ~13.7 km

    with pytest.raises(marketplace_service.MarketplaceError):
        matching_service.validate_coordinates(95.0, 75.0)
    with pytest.raises(marketplace_service.MarketplaceError):
        matching_service.validate_coordinates(14.0, None)


def test_multi_user_farmer_and_buyer_matching_lifecycle(isolated_env):
    # Farmer A: Tomatoes at Davanagere (14.4644, 75.9218)
    farmer_a = _reg_with_prefs(
        "Farmer A",
        ["farmer", "buyer"],
        "farmer",
        {
            "preferred_commodities": ["Tomato"],
            "district": "Davanagere",
            "approx_area": "Davanagere",
            "latitude": 14.4644,
            "longitude": 75.9218,
            "preferred_radius_km": 25,
            "discovery_enabled": True,
        },
    )
    # Also set Farmer A's Buyer preference to Tomato to verify self-matching is prevented!
    farmer_a.put(
        "/api/marketplace/preferences/buyer",
        json={
            "preferred_commodities": ["Tomato"],
            "district": "Davanagere",
            "latitude": 14.4644,
            "longitude": 75.9218,
            "discovery_enabled": True,
        },
    )

    # Farmer B: Onions only at Davanagere
    farmer_b = _reg_with_prefs(
        "Farmer B",
        ["farmer"],
        "farmer",
        {
            "preferred_commodities": ["Onion"],
            "district": "Davanagere",
            "latitude": 14.4660,
            "longitude": 75.9250,
            "preferred_radius_km": 25,
            "discovery_enabled": True,
        },
    )

    # Buyer A: Tomatoes at Harihar (~13.7 km from Davanagere)
    buyer_a = _reg_with_prefs(
        "Buyer A",
        ["buyer"],
        "buyer",
        {
            "preferred_commodities": ["Tomato"],
            "district": "Davanagere",
            "approx_area": "Harihar",
            "latitude": 14.5110,
            "longitude": 75.8040,
            "preferred_radius_km": 50,
            "discovery_enabled": True,
        },
    )

    # Buyer B: Onions only at Davanagere
    buyer_b = _reg_with_prefs(
        "Buyer B",
        ["buyer"],
        "buyer",
        {
            "preferred_commodities": ["Onion"],
            "district": "Davanagere",
            "latitude": 14.4700,
            "longitude": 75.9200,
            "preferred_radius_km": 25,
            "discovery_enabled": True,
        },
    )

    # Buyer C: Tomatoes at Ranebennur (~34 km from Davanagere -> outside 25 km, inside 50 km)
    buyer_c = _reg_with_prefs(
        "Buyer C",
        ["buyer"],
        "buyer",
        {
            "preferred_commodities": ["Tomato"],
            "district": "Haveri",
            "approx_area": "Ranebennur",
            "latitude": 14.6200,
            "longitude": 75.6250,
            "preferred_radius_km": 50,
            "discovery_enabled": True,
        },
    )

    # Buyer OptOut: Tomatoes at Davanagere, discovery_enabled=False
    buyer_optout = _reg_with_prefs(
        "Buyer OptOut",
        ["buyer"],
        "buyer",
        {
            "preferred_commodities": ["Tomato"],
            "district": "Davanagere",
            "latitude": 14.4650,
            "longitude": 75.9220,
            "preferred_radius_km": 25,
            "discovery_enabled": False,
        },
    )

    # Farmer A publishes Tomato listing (500 kg)
    l_res = farmer_a.post(
        "/api/marketplace/listings",
        json={
            "commodity": "Tomato",
            "product_name": "Fresh Tomato",
            "available_quantity": 500,
            "unit": "kg",
            "price_per_kg_inr": 24,
            "district": "Davanagere",
        },
    )
    assert l_res.status_code == 200

    # 1. Farmer A publishes Tomato selling request (25 km radius)
    s_res = farmer_a.post(
        "/api/marketplace/requests/sell",
        json={
            "commodity": "Tomato",
            "quantity": 200,
            "unit": "kg",
            "expected_price_per_kg_inr": 24,
            "pickup_location": "Davanagere",
            "radius_km": 25,
        },
    )
    assert s_res.status_code == 200
    s_data = s_res.json()
    sell_req_id = s_data["request"]["request_id"]
    # Only Buyer A is matched (Buyer B is Onion, Buyer C is ~36 km > 25 km, Buyer OptOut is disabled, Farmer A self-match excluded)
    assert s_data["matching"]["match_count"] == 1
    assert s_data["matching"]["matches"][0]["matched_display_name"] == "Buyer A"

    # Buyer A sees the incoming selling request; Buyer B & OptOut do not
    assert len(buyer_a.get("/api/marketplace/incoming-matches/buyer").json()["items"]) == 1
    assert len(buyer_b.get("/api/marketplace/incoming-matches/buyer").json()["items"]) == 0
    assert len(buyer_optout.get("/api/marketplace/incoming-matches/buyer").json()["items"]) == 0

    # Unauthorized user (Buyer A) cannot read Farmer A's private request matches
    assert buyer_a.get(f"/api/marketplace/requests/{sell_req_id}/matches").status_code == 403

    # Refreshing does not duplicate matches
    ref_res = farmer_a.post(f"/api/marketplace/requests/{sell_req_id}/match")
    assert ref_res.status_code == 200
    assert ref_res.json()["match_count"] == 1

    # Expanding radius to 50 km adds Buyer C!
    exp_res = farmer_a.post(
        f"/api/marketplace/requests/{sell_req_id}/expand-radius",
        json={"radius_km": 50},
    )
    assert exp_res.status_code == 200
    assert exp_res.json()["match_count"] == 2
    names = {m["matched_display_name"] for m in exp_res.json()["matches"]}
    assert names == {"Buyer A", "Buyer C"}

    # Buyer C ignores the match -> hidden from default incoming matches
    c_matches = buyer_c.get("/api/marketplace/incoming-matches/buyer").json()["items"]
    assert len(c_matches) == 1
    ign = buyer_c.post(f"/api/marketplace/matches/{c_matches[0]['match_id']}/ignore")
    assert ign.status_code == 200
    assert len(buyer_c.get("/api/marketplace/incoming-matches/buyer").json()["items"]) == 0

    # 2. Buyer A publishes Tomato purchase request -> matches Farmer A (with confirmed listing), excludes Farmer B (Onion)
    b_res = buyer_a.post(
        "/api/marketplace/requests/buy",
        json={
            "commodity": "Tomato",
            "required_quantity": 100,
            "unit": "kg",
            "preferred_price_per_kg_inr": 25,
            "purchase_location": "Harihar",
            "radius_km": 25,
        },
    )
    assert b_res.status_code == 200
    b_match = b_res.json()["matching"]
    assert b_match["match_count"] == 1
    assert b_match["matches"][0]["matched_display_name"] == "Farmer A"
    assert b_match["matches"][0]["match_tier"] == "confirmed_listing"

    # Farmer A sees the matched incoming purchase request
    f_inc = farmer_a.get("/api/marketplace/incoming-matches/farmer").json()["items"]
    assert len(f_inc) == 1
    assert len(farmer_b.get("/api/marketplace/incoming-matches/farmer").json()["items"]) == 0

    # 3. Cancelling Farmer A's sell request withdraws its matches
    can = farmer_a.post(f"/api/marketplace/requests/{sell_req_id}/cancel")
    assert can.status_code == 200
    assert len(buyer_a.get("/api/marketplace/incoming-matches/buyer").json()["items"]) == 0

    # 4. Expired request becomes inactive and hides matches
    yesterday = (date.today() - timedelta(days=1)).isoformat()
    exp_req = buyer_a.post(
        "/api/marketplace/requests/buy",
        json={
            "commodity": "Tomato",
            "required_quantity": 50,
            "unit": "kg",
            "preferred_price_per_kg_inr": 25,
            "purchase_location": "Harihar",
            "radius_km": 25,
        },
    )
    assert exp_req.status_code == 200
    exp_rid = exp_req.json()["request"]["request_id"]
    assert len(farmer_a.get("/api/marketplace/incoming-matches/farmer").json()["items"]) == 2
    # Simulate clock passing expiry date
    conn = marketplace_schema.get_marketplace_connection()
    conn.execute("UPDATE trade_requests SET expires_at = ? WHERE request_id = ?", (yesterday, exp_rid))
    conn.commit()
    conn.close()
    assert len(farmer_a.get("/api/marketplace/incoming-matches/farmer").json()["items"]) == 1
