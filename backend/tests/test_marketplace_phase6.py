"""Phase 6 Real-Time Notification System Tests: WebSocket, Outbox Idempotency, Preferences, Push, and Isolation."""

from __future__ import annotations

import tempfile
import uuid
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
    assert client.put(f"/api/marketplace/preferences/{active_role}", json=prefs).status_code == 200
    return client


def test_websocket_auth_and_live_notification_delivery(isolated_env):
    unauth_client = TestClient(app)
    with pytest.raises(Exception):
        with unauth_client.websocket_connect("/api/notifications/ws"):
            pass

    farmer_a = _reg_with_prefs(
        "Farmer A",
        ["farmer"],
        "farmer",
        {
            "preferred_commodities": ["Tomato"],
            "district": "Davanagere",
            "latitude": 14.4644,
            "longitude": 75.9218,
            "preferred_radius_km": 25,
            "discovery_enabled": True,
        },
    )
    buyer_a = _reg_with_prefs(
        "Buyer A",
        ["buyer"],
        "buyer",
        {
            "preferred_commodities": ["Tomato"],
            "district": "Davanagere",
            "latitude": 14.5110,
            "longitude": 75.8040,
            "preferred_radius_km": 50,
            "discovery_enabled": True,
        },
    )
    buyer_far = _reg_with_prefs(
        "Buyer Far",
        ["buyer"],
        "buyer",
        {
            "preferred_commodities": ["Tomato"],
            "district": "Haveri",
            "latitude": 14.6200,
            "longitude": 75.6250,
            "preferred_radius_km": 50,
            "discovery_enabled": True,
        },
    )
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

    # Buyer A connects over authenticated WebSocket
    with buyer_a.websocket_connect("/api/notifications/ws") as ws:
        hello = ws.receive_json()
        assert hello["event"] == "connected"

        # Farmer A publishes Tomato selling request (25 km)
        s_res = farmer_a.post(
            "/api/marketplace/requests/sell",
            json={
                "commodity": "Tomato",
                "quantity": 100,
                "unit": "kg",
                "expected_price_per_kg_inr": 25,
                "pickup_location": "Davanagere",
                "radius_km": 25,
            },
        )
        assert s_res.status_code == 200
        sell_req_id = s_res.json()["request"]["request_id"]

        # Buyer A receives live WebSocket notification without polling!
        live_msg = ws.receive_json()
        assert live_msg["event"] == "notification"
        notif = live_msg["notification"]
        assert notif["notification_type"] == "matched_sell_request"
        assert notif["related_request_id"] == sell_req_id

    # Out-of-radius & opted-out buyers receive 0 notifications
    assert buyer_far.get("/api/notifications").json()["unread_count"] == 0
    assert buyer_optout.get("/api/notifications").json()["unread_count"] == 0

    # Refreshing match does not duplicate Buyer A's notification
    assert farmer_a.post(f"/api/marketplace/requests/{sell_req_id}/match").status_code == 200
    b_list = buyer_a.get("/api/notifications").json()
    assert b_list["unread_count"] == 1
    assert len(b_list["items"]) == 1

    # Expanding radius to 50 km notifies Buyer Far (and still only 1 for Buyer A!)
    assert farmer_a.post(f"/api/marketplace/requests/{sell_req_id}/expand-radius", json={"radius_km": 50}).status_code == 200
    assert buyer_far.get("/api/notifications").json()["unread_count"] == 1
    assert buyer_a.get("/api/notifications").json()["unread_count"] == 1

    # Unauthorized user (Farmer A) cannot read/mark Buyer A's notification
    nid = b_list["items"][0]["notification_id"]
    assert farmer_a.post(f"/api/notifications/{nid}/read").status_code == 403

    # Buyer A marks as read & archives
    assert buyer_a.post(f"/api/notifications/{nid}/read").json()["notification"]["is_read"] is True
    assert buyer_a.get("/api/notifications").json()["unread_count"] == 0
    assert buyer_a.post(f"/api/notifications/{nid}/archive").json()["notification"]["status"] == "archived"

    # Cancelling request generates request_cancelled update notification for Buyer A (offline recovery via since_id)
    assert farmer_a.post(f"/api/marketplace/requests/{sell_req_id}/cancel").status_code == 200
    missed = buyer_a.get("/api/notifications", params={"since_id": nid}).json()
    assert len(missed["items"]) == 1
    assert missed["items"][0]["notification_type"] == "request_cancelled"

    # Preferences & Push subscription persistence
    upd_pref = buyer_a.put("/api/notifications/preferences", json={"sound_enabled": False, "sell_request_alerts": False}).json()["preferences"]
    assert upd_pref["sound_enabled"] is False
    assert upd_pref["sell_request_alerts"] is False

    sub_res = buyer_a.post(
        "/api/notifications/push/subscribe",
        json={"endpoint": "https://push.example.local/sub/12345", "p256dh": "BTestKey1234567890", "auth_key": "Auth1234"},
    )
    assert sub_res.status_code == 200
    assert buyer_a.post("/api/notifications/push/unsubscribe", json={"endpoint": "https://push.example.local/sub/12345"}).status_code == 200
