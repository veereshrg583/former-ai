"""Phase 2 Marketplace v2 Backend Tests: Farmer Summary Endpoint & Role Authorization."""

from __future__ import annotations

import tempfile
import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from main import app
from services import auth_service, marketplace_schema


@pytest.fixture()
def isolated_dbs(monkeypatch: pytest.MonkeyPatch):
    with tempfile.TemporaryDirectory() as tmp_dir:
        tmp_path = Path(tmp_dir)
        auth_db = tmp_path / "test_auth.db"
        mkt_db = tmp_path / "test_marketplace.db"
        monkeypatch.setattr(auth_service, "AUTH_DB_PATH", auth_db)
        monkeypatch.setenv("AGRIPULSE_MARKETPLACE_DB_PATH", str(mkt_db))
        auth_service._FAILED_LOGINS.clear()
        marketplace_schema.init_marketplace_schema()
        yield auth_db, mkt_db


def test_farmer_summary_requires_auth_and_farmer_role(isolated_dbs):
    client = TestClient(app)

    # Unauthenticated -> 401
    unauth = client.get("/api/marketplace/farmer/summary")
    assert unauth.status_code == 401

    # Buyer-only account -> 403
    buyer_u = f"buyer_{uuid.uuid4().hex[:6]}"
    reg_b = client.post(
        "/api/auth/register",
        json={
            "full_name": "Buyer Only",
            "username": buyer_u,
            "password": "password123",
            "roles": ["buyer"],
            "active_role": "buyer",
        },
    )
    assert reg_b.status_code == 200
    forbid_b = client.get("/api/marketplace/farmer/summary")
    assert forbid_b.status_code == 403

    # Dual-role account: 403 when active_role == 'buyer', 200 with 0 counts when active_role == 'farmer'
    client.post("/api/auth/logout")
    dual_u = f"dual_{uuid.uuid4().hex[:6]}"
    reg_d = client.post(
        "/api/auth/register",
        json={
            "full_name": "Dual Partner",
            "username": dual_u,
            "password": "password123",
            "roles": ["farmer", "buyer"],
            "active_role": "buyer",
        },
    )
    assert reg_d.status_code == 200
    assert client.get("/api/marketplace/farmer/summary").status_code == 403

    sw = client.post("/api/auth/switch-role", json={"active_role": "farmer"})
    assert sw.status_code == 200

    ok_res = client.get("/api/marketplace/farmer/summary")
    assert ok_res.status_code == 200
    data = ok_res.json()
    assert data["active_role"] == "farmer"
    assert data["matching_engine_active"] is False
    assert data["counts"] == {
        "active_sell_requests": 0,
        "received_offers": 0,
        "sent_offers": 0,
        "selected_offers": 0,
        "available_products": 0,
        "available_qty_kg": 0.0,
        "reserved_stock_kg": 0.0,
        "pending_deals": 0,
        "confirmed_deals": 0,
        "completed_deals": 0,
        "fulfilled_qty_kg": 0.0,
        "recorded_gross_sales_inr": 0.0,
        "recorded_net_proceeds_inr": 0.0,
        "unread_notifications": 0,
        "incoming_buy_requests": 0,
        "direct_inquiries": 0,
        "matched_buyers": 0,
        "unread_messages": 0,
        "active_conversations": 0,
        "pending_counteroffers": 0,
    }
