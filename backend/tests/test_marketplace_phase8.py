"""Phase 8 Real-Time Private Chat, Counteroffer Negotiations, Attachments, and Safety Tests."""

from __future__ import annotations

import io
import tempfile
import uuid
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from main import app
from services import auth_service, chat_service, marketplace_schema, marketplace_service, matching_service, offer_service


@pytest.fixture()
def isolated_env(monkeypatch):
    with tempfile.TemporaryDirectory() as tmp_dir:
        tmp_path = Path(tmp_dir)
        auth_db = tmp_path / "test_auth.db"
        mkt_db = tmp_path / "test_mkt.db"
        monkeypatch.setattr(auth_service, "AUTH_DB_PATH", auth_db)
        monkeypatch.setenv("AGRIPULSE_MARKETPLACE_DB_PATH", str(mkt_db))
        monkeypatch.setattr(marketplace_service, "UPLOAD_DIR", tmp_path / "mkt_uploads")
        monkeypatch.setattr(chat_service, "get_chat_uploads_dir", lambda: tmp_path / "chat_uploads")
        auth_service._FAILED_LOGINS.clear()
        marketplace_service._WRITE_TIMESTAMPS.clear()
        matching_service._MATCH_REFRESH_TS.clear()
        offer_service._OFFER_WRITE_TS.clear()
        chat_service._MSG_RATE_TS.clear()
        chat_service._ATT_RATE_TS.clear()
        marketplace_schema.init_marketplace_schema()
        yield tmp_path


def _register_user(name: str, role: str, district: str = "Davangere", discoverable: bool = True) -> TestClient:
    client = TestClient(app)
    uname = f"{role}_{uuid.uuid4().hex[:6]}"
    r = client.post(
        "/api/auth/register",
        json={
            "full_name": name,
            "username": uname,
            "password": "password123",
            "roles": [role],
            "active_role": role,
        },
    )
    assert r.status_code == 200
    p = client.put(
        f"/api/marketplace/preferences/{role}",
        json={
            "preferred_commodities": ["Tomato", "Onion"],
            "district": district,
            "approx_area": district,
            "latitude": 14.4644,
            "longitude": 75.9218,
            "preferred_radius_km": 25,
            "discovery_enabled": discoverable,
        },
    )
    assert p.status_code == 200
    return client


def _make_jpeg_bytes() -> bytes:
    img = Image.new("RGB", (64, 64), color=(34, 139, 34))
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    return buf.getvalue()


def test_phase8_full_negotiation_realtime_ws_security_and_attachments(isolated_env):
    farmer = _register_user("Farmer A", "farmer")
    buyer_a = _register_user("Buyer A", "buyer")
    buyer_b = _register_user("Buyer B", "buyer")
    stranger = _register_user("Stranger", "buyer", district="Mysuru", discoverable=False)

    # 1. Farmer publishes sell request (1000 kg Tomato @ ₹26/kg)
    req_res = farmer.post(
        "/api/marketplace/requests/sell",
        json={
            "commodity": "Tomato",
            "quantity": 1000,
            "unit": "kg",
            "expected_price_per_kg_inr": 26,
            "district": "Davangere",
            "pickup_location": "Davangere",
            "radius_km": 25,
            "status": "open",
        },
    )
    assert req_res.status_code == 200
    sell_req_id = req_res.json()["request"]["request_id"]

    # 2. Buyer A submits initial offer (₹24/kg, buyer pays transport ₹0)
    off_res = buyer_a.post(
        "/api/marketplace/offers",
        json={
            "request_id": sell_req_id,
            "quantity": 1000,
            "unit": "kg",
            "price_per_kg_inr": 24,
            "transport_payer": "buyer",
            "transport_cost_state": "none",
            "handling_cost_state": "none",
            "delivery_preference": "pickup",
        },
    )
    assert off_res.status_code == 200
    offer_id = off_res.json()["offer"]["offer_id"]

    # 3. Unrelated user cannot open conversation on this offer or request
    assert stranger.post("/api/marketplace/chat/conversations", json={"offer_id": offer_id}).status_code == 403
    assert stranger.post("/api/marketplace/chat/conversations", json={"request_id": sell_req_id}).status_code == 403

    # 4. Farmer opens conversation on offer_id; deduplicates on second call
    conv_res = farmer.post("/api/marketplace/chat/conversations", json={"offer_id": offer_id})
    assert conv_res.status_code == 200
    conv_id = conv_res.json()["conversation"]["conversation_id"]
    conv_dup = buyer_a.post("/api/marketplace/chat/conversations", json={"offer_id": offer_id})
    assert conv_dup.status_code == 200
    assert conv_dup.json()["conversation"]["conversation_id"] == conv_id

    # Buyer B (matched to request, not party to Buyer A's offer) cannot access Farmer<->Buyer A conversation
    assert buyer_b.get(f"/api/marketplace/chat/conversations/{conv_id}").status_code == 403
    assert buyer_b.post(f"/api/marketplace/chat/conversations/{conv_id}/messages", json={"body": "spy"}).status_code == 403

    # 5. Real-time WebSocket message delivery, typing indicator, idempotency & read receipts
    with buyer_a.websocket_connect("/api/notifications/ws") as ws_b:
        hello = ws_b.receive_json()
        assert hello["event"] == "connected"

        # Farmer sends message with idempotency_key
        m1 = farmer.post(
            f"/api/marketplace/chat/conversations/{conv_id}/messages",
            json={"body": "Harvested fresh this morning!", "idempotency_key": "idem-1"},
        )
        assert m1.status_code == 200
        assert m1.json()["duplicate"] is False

        # Duplicate retry returns duplicate=True without inserting a second message
        m1_dup = farmer.post(
            f"/api/marketplace/chat/conversations/{conv_id}/messages",
            json={"body": "Harvested fresh this morning!", "idempotency_key": "idem-1"},
        )
        assert m1_dup.status_code == 200
        assert m1_dup.json()["duplicate"] is True

        # Buyer A receives chat_message + notification over WS without refreshing
        received_events = []
        for _ in range(3):
            frame = ws_b.receive_json()
            received_events.append(frame.get("event"))
            if "chat_message" in received_events:
                break
        assert "chat_message" in received_events

        # Buyer A marks read
        rd = buyer_a.post(f"/api/marketplace/chat/conversations/{conv_id}/read")
        assert rd.status_code == 200
        assert rd.json()["marked_count"] >= 1

    # 6. Private Attachment Upload + Authorized Access + Invalid Attachment Rejection
    bad_att = farmer.post(
        f"/api/marketplace/chat/conversations/{conv_id}/attachments",
        files={"file": ("malware.exe", b"MZ\x90\x00notanimage", "application/octet-stream")},
    )
    assert bad_att.status_code == 422

    good_att = farmer.post(
        f"/api/marketplace/chat/conversations/{conv_id}/attachments",
        files={"file": ("tomato.jpg", _make_jpeg_bytes(), "image/jpeg")},
    )
    assert good_att.status_code == 200
    att_id = good_att.json()["attachment_id"]
    att_url = good_att.json()["url"]

    assert buyer_b.get(att_url).status_code == 403
    assert buyer_a.get(att_url).status_code == 200

    # 7. Two-way structured counteroffer negotiation & versioned offer sync
    # Buyer A proposes ₹25/kg, 1000 kg, buyer pays transport ₹500
    c1 = buyer_a.post(
        f"/api/marketplace/chat/conversations/{conv_id}/counteroffers",
        json={
            "offer_id": offer_id,
            "quantity": 1000,
            "unit": "kg",
            "price_per_kg_inr": 25,
            "transport_payer": "buyer",
            "transport_cost_state": "known",
            "transport_cost_inr": 500,
            "handling_cost_state": "none",
            "explanation": "Can do ₹25/kg with our own truck",
        },
    )
    assert c1.status_code == 200
    neg1 = c1.json()["negotiation"]
    assert neg1["estimated_farmer_net_paise"] == 2500000
    assert neg1["estimated_buyer_total_paise"] == 2550000

    # Farmer counters with ₹25.50/kg, buyer pays transport (unknown cost -> incomplete buyer total!)
    c2 = farmer.post(
        f"/api/marketplace/chat/conversations/{conv_id}/counteroffers",
        json={
            "offer_id": offer_id,
            "quantity": 1000,
            "unit": "kg",
            "price_per_kg_inr": 25.5,
            "transport_payer": "buyer",
            "transport_cost_state": "unknown",
            "handling_cost_state": "none",
            "explanation": "Meet at ₹25.50/kg",
        },
    )
    assert c2.status_code == 200
    neg2 = c2.json()["negotiation"]
    assert neg2["has_unknown_costs"] is True
    assert neg2["estimated_buyer_total_paise"] is None  # Unknown cost never treated as 0

    # Proposer (Farmer) cannot accept own counteroffer
    self_acc = farmer.post(
        f"/api/marketplace/chat/negotiations/{neg2['negotiation_id']}/respond",
        json={"action": "accept", "expected_version": 1},
    )
    assert self_acc.status_code == 403

    # Buyer A rejects stale version -> 409
    stale_acc = buyer_a.post(
        f"/api/marketplace/chat/negotiations/{neg2['negotiation_id']}/respond",
        json={"action": "accept", "expected_version": 99},
    )
    assert stale_acc.status_code == 409

    # Buyer A accepts neg2 -> updates trade_offers (v2) without creating a completed deal
    acc = buyer_a.post(
        f"/api/marketplace/chat/negotiations/{neg2['negotiation_id']}/respond",
        json={"action": "accept", "expected_version": 1},
    )
    assert acc.status_code == 200
    assert acc.json()["negotiation"]["status"] == "provisionally_accepted"

    detail = farmer.get(f"/api/marketplace/chat/conversations/{conv_id}").json()
    assert detail["conversation"]["context"]["current_offer"]["price_per_kg_inr"] == 25.5
    assert detail["conversation"]["context"]["current_offer"]["version"] == 2
    assert len(detail["negotiations"]) == 2
    assert detail["negotiations"][1]["status"] == "superseded"

    # Farmer provisionally selects offer -> further counteroffers blocked (409) until selection cancelled
    sel = farmer.post(f"/api/marketplace/offers/{offer_id}/select", json={"expected_version": 2})
    assert sel.status_code == 200
    blocked_neg = buyer_a.post(
        f"/api/marketplace/chat/conversations/{conv_id}/counteroffers",
        json={"offer_id": offer_id, "quantity": 1000, "unit": "kg", "price_per_kg_inr": 23},
    )
    assert blocked_neg.status_code == 409

    # Blocking prevents new messages while preserving history
    blk = farmer.post(f"/api/marketplace/chat/conversations/{conv_id}/block", json={"reason": "test"})
    assert blk.status_code == 200
    assert buyer_a.post(f"/api/marketplace/chat/conversations/{conv_id}/messages", json={"body": "hi"}).status_code == 403
    assert farmer.post(f"/api/marketplace/chat/conversations/{conv_id}/unblock").status_code == 200
    assert buyer_a.post(f"/api/marketplace/chat/conversations/{conv_id}/messages", json={"body": "back!"}).status_code == 200
