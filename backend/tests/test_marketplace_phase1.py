"""Phase 1 Marketplace v2 Backend Tests: Role-based Auth, Onboarding, and Schema."""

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
        schema_info = marketplace_schema.init_marketplace_schema()
        yield auth_db, mkt_db, schema_info


def test_marketplace_schema_initializes_all_phase2_tables(isolated_dbs):
    _, mkt_db, schema_info = isolated_dbs
    assert mkt_db.exists()
    for table_name in marketplace_schema.MARKETPLACE_TABLES:
        assert table_name in schema_info["tables"], f"Missing table {table_name}"


def test_farmer_buyer_and_dual_role_registration_and_login(isolated_dbs):
    client = TestClient(app)

    # 1. Register Farmer
    f_user = f"farmer_{uuid.uuid4().hex[:6]}"
    res_f = client.post(
        "/api/auth/register",
        json={
            "full_name": "Ramesh Gowda",
            "username": f_user,
            "password": "password123",
            "roles": ["farmer"],
            "active_role": "farmer",
        },
    )
    assert res_f.status_code == 200
    data_f = res_f.json()
    assert data_f["user"]["roles"] == ["farmer"]
    assert data_f["user"]["active_role"] == "farmer"
    assert data_f["user"]["onboarding_completed"] is False
    assert data_f["user"]["verification_status"] == "unverified"

    # Attempting to log in as Buyer with a Farmer-only account must return 403
    client.post("/api/auth/logout")
    bad_role_login = client.post(
        "/api/auth/login",
        json={"username": f_user, "password": "password123", "desired_role": "buyer"},
    )
    assert bad_role_login.status_code == 403

    # 2. Register Buyer
    b_user = f"buyer_{uuid.uuid4().hex[:6]}"
    res_b = client.post(
        "/api/auth/register",
        json={
            "full_name": "Anita Traders",
            "username": b_user,
            "password": "password123",
            "roles": ["buyer"],
            "active_role": "buyer",
        },
    )
    assert res_b.status_code == 200
    assert res_b.json()["user"]["roles"] == ["buyer"]
    assert res_b.json()["user"]["active_role"] == "buyer"

    # 3. Register Dual-role user and switch active role
    d_user = f"dual_{uuid.uuid4().hex[:6]}"
    res_d = client.post(
        "/api/auth/register",
        json={
            "full_name": "Kiran Agro",
            "username": d_user,
            "password": "password123",
            "roles": ["farmer", "buyer"],
            "active_role": "farmer",
        },
    )
    assert res_d.status_code == 200
    assert set(res_d.json()["user"]["roles"]) == {"farmer", "buyer"}
    assert res_d.json()["user"]["active_role"] == "farmer"

    sw = client.post("/api/auth/switch-role", json={"active_role": "buyer"})
    assert sw.status_code == 200
    assert sw.json()["user"]["active_role"] == "buyer"

    # 4. Complete onboarding profile
    onb = client.post(
        "/api/auth/onboarding",
        json={
            "roles": ["farmer", "buyer"],
            "active_role": "buyer",
            "farmer_profile": {
                "farm_name": "Kiran Farms",
                "district": "Davanagere",
                "primary_crops": ["Tomato", "Onion"],
                "typical_quantity_quintals": 25.0,
                "storage_available": True,
                "preferred_mandi": "Davangere",
            },
            "buyer_profile": {
                "business_name": "Kiran Wholesale",
                "buyer_type": "wholesaler",
                "district": "Hubballi",
                "service_radius_km": 80,
                "preferred_commodities": ["Tomato"],
                "typical_order_quintals": 40,
            },
            "onboarding_completed": True,
        },
    )
    assert onb.status_code == 200
    onb_user = onb.json()["user"]
    assert onb_user["onboarding_completed"] is True
    assert onb_user["farmer_profile"]["farm_name"] == "Kiran Farms"
    assert onb_user["buyer_profile"]["business_name"] == "Kiran Wholesale"


def test_legacy_register_payload_defaults_to_farmer(isolated_dbs):
    client = TestClient(app)
    u = f"legacy_{uuid.uuid4().hex[:6]}"
    res = client.post(
        "/api/auth/register",
        json={"full_name": "Legacy User", "username": u, "password": "password123"},
    )
    assert res.status_code == 200
    assert res.json()["user"]["roles"] == ["farmer"]
    assert res.json()["user"]["active_role"] == "farmer"
