"""Phase 4 Persistent Marketplace Tests: Listings, Images, Requests, Inquiries, Stock Allocation, Expiry, Security."""

from __future__ import annotations

import io
import tempfile
import uuid
from datetime import date, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from main import app
from services import auth_service, marketplace_schema, marketplace_service


@pytest.fixture()
def isolated_env(monkeypatch: pytest.MonkeyPatch):
    with tempfile.TemporaryDirectory() as tmp_dir:
        tmp_path = Path(tmp_dir)
        auth_db = tmp_path / "test_auth.db"
        mkt_db = tmp_path / "test_marketplace.db"
        upload_dir = tmp_path / "uploads"
        monkeypatch.setattr(auth_service, "AUTH_DB_PATH", auth_db)
        monkeypatch.setenv("AGRIPULSE_MARKETPLACE_DB_PATH", str(mkt_db))
        monkeypatch.setattr(marketplace_service, "UPLOAD_DIR", upload_dir)
        auth_service._FAILED_LOGINS.clear()
        marketplace_service._WRITE_TIMESTAMPS.clear()
        marketplace_schema.init_marketplace_schema()
        yield tmp_path


def _register(client: TestClient, name: str, role: str) -> str:
    uname = f"{role}_{uuid.uuid4().hex[:6]}"
    res = client.post(
        "/api/auth/register",
        json={
            "full_name": name,
            "username": uname,
            "password": "password123",
            "roles": [role],
            "active_role": role,
        },
    )
    assert res.status_code == 200
    return uname


def _make_png_bytes() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (64, 64), color=(210, 60, 40)).save(buf, format="PNG")
    return buf.getvalue()


def test_full_phase4_listing_inquiry_request_stock_and_security(isolated_env):
    farmer_a = TestClient(app)
    farmer_b = TestClient(app)
    buyer_a = TestClient(app)

    _register(farmer_a, "Farmer A", "farmer")
    _register(farmer_b, "Farmer B", "farmer")
    _register(buyer_a, "Buyer A", "buyer")

    # 1. Image upload: reject non-image, accept real PNG
    bad_img = farmer_a.post(
        "/api/marketplace/images",
        files={"file": ("evil.txt", b"not an image", "text/plain")},
    )
    assert bad_img.status_code in (415, 422)

    ok_img = farmer_a.post(
        "/api/marketplace/images",
        files={"file": ("tomato.png", _make_png_bytes(), "image/png")},
    )
    assert ok_img.status_code == 200
    img_url = ok_img.json()["url"]
    assert farmer_a.get(img_url).status_code == 200

    # 2. Farmer A publishes Tomato listing (500 kg, min order 10 kg, ₹24/kg)
    l_res = farmer_a.post(
        "/api/marketplace/listings",
        json={
            "commodity": "Tomato",
            "category": "Vegetables",
            "product_name": "Fresh Hybrid Tomato",
            "variety": "Hybrid",
            "photos": [img_url],
            "available_quantity": 5,
            "unit": "quintal",
            "price_per_kg_inr": 24.0,
            "min_order_quantity": 10.0,
            "quality_grade": "Grade A",
            "district": "Davanagere",
            "approximate_location": "Harihar Taluk",
            "delivery_preference": "either",
            "status": "active",
            "idempotency_key": "list-1",
        },
    )
    assert l_res.status_code == 200
    listing = l_res.json()["listing"]
    lid = listing["listing_id"]
    assert listing["available_qty_kg"] == 500.0
    assert listing["price_per_kg_paise"] == 2400

    # Idempotency check returns same listing
    l_dup = farmer_a.post(
        "/api/marketplace/listings",
        json={
            "commodity": "Tomato",
            "product_name": "Fresh Hybrid Tomato",
            "available_quantity": 5,
            "unit": "quintal",
            "price_per_kg_inr": 24.0,
            "idempotency_key": "list-1",
        },
    )
    assert l_dup.status_code == 200
    assert l_dup.json()["listing"]["listing_id"] == lid

    # Cross-user isolation: Farmer B cannot edit Farmer A's listing
    forbid_edit = farmer_b.patch(f"/api/marketplace/listings/{lid}", json={"price_per_kg_inr": 10.0})
    assert forbid_edit.status_code == 403

    # 3. Buyer A discovers Farmer A's listing (multilingual search supported)
    pub = buyer_a.get("/api/marketplace/listings", params={"search": "ಟೊಮೆಟೊ"})
    assert pub.status_code == 200
    assert pub.json()["total"] == 1
    assert "farmer_user_id" not in pub.json()["items"][0]

    # Minimum order restriction check (< 10 kg rejected)
    too_small = buyer_a.post(
        "/api/marketplace/inquiries",
        json={
            "related_listing_id": lid,
            "commodity": "Tomato",
            "required_quantity": 2,
            "unit": "kg",
            "preferred_price_per_kg_inr": 24,
            "purchase_location": "Bengaluru",
        },
    )
    assert too_small.status_code == 422

    # Valid direct inquiry (50 kg)
    inq_res = buyer_a.post(
        "/api/marketplace/inquiries",
        json={
            "related_listing_id": lid,
            "commodity": "Tomato",
            "required_quantity": 50,
            "unit": "kg",
            "preferred_price_per_kg_inr": 24,
            "purchase_location": "Davanagere",
        },
    )
    assert inq_res.status_code == 200

    # Farmer A sees the direct inquiry
    f_inqs = farmer_a.get("/api/marketplace/farmer/inquiries")
    assert f_inqs.status_code == 200
    assert len(f_inqs.json()["items"]) == 1
    assert f_inqs.json()["items"][0]["requested_qty_kg"] == 50.0

    # 4. Farmer A creates a linked SELL request (300 kg) -> reserves 300 kg, prevents overselling 250 kg
    s1 = farmer_a.post(
        "/api/marketplace/requests/sell",
        json={
            "related_listing_id": lid,
            "commodity": "Tomato",
            "quantity": 300,
            "unit": "kg",
            "expected_price_per_kg_inr": 25,
            "pickup_location": "Harihar",
        },
    )
    assert s1.status_code == 200
    assert "Request published." in s1.json()["message"]

    oversell = farmer_a.post(
        "/api/marketplace/requests/sell",
        json={
            "related_listing_id": lid,
            "commodity": "Tomato",
            "quantity": 250,
            "unit": "kg",
            "expected_price_per_kg_inr": 25,
            "pickup_location": "Harihar",
        },
    )
    assert oversell.status_code == 422

    # 5. Summary counts reflect real database records
    f_sum = farmer_a.get("/api/marketplace/farmer/summary").json()["counts"]
    assert f_sum["available_products"] == 1
    assert f_sum["available_qty_kg"] == 200.0
    assert f_sum["active_sell_requests"] == 1
    assert f_sum["direct_inquiries"] == 1

    b_sum = buyer_a.get("/api/marketplace/buyer/summary").json()["counts"]
    assert b_sum["available_products"] == 1
    assert b_sum["active_purchase_requests"] == 1
    assert b_sum["direct_inquiries"] == 1

    # 6. Cancelling sell request releases reserved quantity
    rid = s1.json()["request"]["request_id"]
    can_res = farmer_a.post(f"/api/marketplace/requests/{rid}/cancel")
    assert can_res.status_code == 200
    assert can_res.json()["request"]["status"] == "cancelled"
    assert farmer_a.get("/api/marketplace/farmer/summary").json()["counts"]["available_qty_kg"] == 500.0

    # 7. Expired request auto-expires without deletion & releases stock
    yesterday = (date.today() - timedelta(days=1)).isoformat()
    s_exp = farmer_a.post(
        "/api/marketplace/requests/sell",
        json={
            "related_listing_id": lid,
            "commodity": "Tomato",
            "quantity": 100,
            "unit": "kg",
            "expected_price_per_kg_inr": 25,
            "pickup_location": "Harihar",
            "expires_at": yesterday,
        },
    )
    assert s_exp.status_code == 200
    reqs = farmer_a.get("/api/marketplace/requests/mine", params={"request_type": "sell"}).json()["items"]
    exp_item = [r for r in reqs if r["request_id"] == s_exp.json()["request"]["request_id"]][0]
    assert exp_item["status"] == "expired"
    assert farmer_a.get("/api/marketplace/farmer/summary").json()["counts"]["available_qty_kg"] == 500.0
