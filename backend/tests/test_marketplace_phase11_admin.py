"""Phase 11 Administration, Verification, Moderation, Risk, Disputes, and Security Tests."""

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


def _reg_user(name: str, role: str) -> tuple[TestClient, str]:
    client = TestClient(app)
    uname = f"{role}_{uuid.uuid4().hex[:6]}"
    r = client.post(
        "/api/auth/register",
        json={"full_name": name, "username": uname, "password": "password123", "roles": [role], "active_role": role},
    )
    assert r.status_code == 200
    assert r.json()["user"]["admin_role"] == "none"
    return client, uname


def _login_admin(username: str, password: str, admin_role: str = "admin") -> TestClient:
    auth_service.provision_admin_user(f"Admin {admin_role}", username, password, admin_role=admin_role)
    c = TestClient(app)
    r = c.post("/api/auth/login", json={"username": username, "password": password})
    assert r.status_code == 200
    assert r.json()["user"]["admin_role"] == admin_role
    return c


def test_phase11_admin_auth_verification_moderation_suspension_and_security(isolated_env):
    farmer, farmer_uname = _reg_user("Farmer One", "farmer")
    buyer, _ = _reg_user("Buyer One", "buyer")
    admin = _login_admin("adm_root", "AdminStrong123!", "admin")
    moderator = _login_admin("mod_user", "ModStrong123!", "moderator")
    reviewer = _login_admin("rev_user", "RevStrong123!", "dispute_reviewer")

    # 1. Security headers check
    health_res = admin.get("/health")
    assert health_res.headers.get("X-Content-Type-Options") == "nosniff"
    assert health_res.headers.get("X-Frame-Options") == "DENY"

    # 2. Public registration cannot grant admin_role & ordinary users get 403 on admin endpoints
    assert farmer.get("/api/admin/dashboard").status_code == 403
    assert buyer.get("/api/admin/users").status_code == 403
    assert moderator.get("/api/admin/audit-logs").status_code == 403
    assert reviewer.post("/api/admin/users/fake/status", json={"account_status": "suspended", "reason": "test"}).status_code == 403

    # 3. Adult-confirmed verification workflow
    no_adult = farmer.post(
        "/api/marketplace/verification/request",
        json={
            "requested_role": "farmer",
            "business_or_farm_name": "Green Farm",
            "district": "Davangere",
            "identity_summary": "Tomato grower",
            "is_adult_confirmed": False,
        },
    )
    assert no_adult.status_code == 422

    ok_verif = farmer.post(
        "/api/marketplace/verification/request",
        json={
            "requested_role": "farmer",
            "business_or_farm_name": "Green Farm",
            "district": "Davangere",
            "identity_summary": "Tomato grower near Davangere APMC",
            "is_adult_confirmed": True,
        },
    )
    assert ok_verif.status_code == 200
    vid = ok_verif.json()["verification_id"]

    rev_res = moderator.post(
        f"/api/admin/verifications/{vid}/review",
        json={"status": "verified", "review_notes": "Manual review approved"},
    )
    assert rev_res.status_code == 200
    assert farmer.get("/api/auth/session").json()["user"]["verification_status"] == "verified"

    # 4. Listing moderation hides listing from public discovery
    lst = farmer.post(
        "/api/marketplace/listings",
        json={"commodity": "Tomato", "product_name": "Moderation Test Tomato", "available_quantity": 200, "unit": "kg", "price_per_kg_inr": 25, "district": "Davangere", "status": "active"},
    ).json()["listing"]
    assert len(buyer.get("/api/marketplace/listings").json()["items"]) == 1

    mod_res = moderator.post(
        f"/api/admin/listings/{lst['listing_id']}/moderate",
        json={"moderation_status": "hidden", "reason": "Misleading description check"},
    )
    assert mod_res.status_code == 200
    assert len(buyer.get("/api/marketplace/listings").json()["items"]) == 0

    # 5. Admin dashboard stats & audit log check
    dash = admin.get("/api/admin/dashboard").json()["stats"]
    assert dash["total_farmers"] >= 1
    assert dash["reported_listings"] >= 1
    assert len(admin.get("/api/admin/audit-logs").json()["items"]) >= 2

    # 6. Account suspension revokes existing session & blocks re-login
    farmer_uid = farmer.get("/api/auth/session").json()["user"]["user_id"]
    susp = admin.post(
        f"/api/admin/users/{farmer_uid}/status",
        json={"account_status": "suspended", "reason": "Confirmed policy violation"},
    )
    assert susp.status_code == 200
    # Existing farmer session is immediately invalidated
    assert farmer.get("/api/auth/session").json()["authenticated"] is False
    # Re-login blocked with 403
    relogin = TestClient(app).post("/api/auth/login", json={"username": farmer_uname, "password": "password123"})
    assert relogin.status_code == 403
