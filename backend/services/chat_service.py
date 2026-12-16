"""Phase 8 Real-Time Private Chat, Counteroffer Negotiations, Attachments, and Safety Service."""

from __future__ import annotations

import io
import json
import sqlite3
import threading
import time
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from PIL import Image, ImageOps

from services.marketplace_schema import BASE_DIR, get_marketplace_connection, init_marketplace_schema
from services.marketplace_service import (
    MarketplaceError,
    expire_stale_marketplace_records,
    inr_to_paise,
    sanitize_text,
    to_kilograms,
)
from services.offer_service import (
    VALID_PAYERS,
    _compute_financials,
    _emit_offer_outbox as _enqueue_outbox,
    _load_users_display,
    _parse_cost,
    _record_revision as _record_offer_revision,
)

MAX_CHAT_IMAGE_BYTES = 5 * 1024 * 1024
_RATE_LOCK = threading.Lock()
_MSG_RATE_TS: dict[str, list[float]] = {}
_ATT_RATE_TS: dict[str, list[float]] = {}
MAX_MESSAGES_PER_MIN = 30
MAX_ATTACHMENTS_PER_MIN = 10


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _utc_now_iso() -> str:
    return _utc_now().isoformat()


def get_chat_uploads_dir() -> Path:
    d = BASE_DIR / "data" / "uploads" / "chat"
    d.mkdir(parents=True, exist_ok=True)
    return d


def _check_rate(bucket: dict[str, list[float]], user_id: str, limit: int, label: str) -> None:
    now = time.time()
    with _RATE_LOCK:
        stamps = [t for t in bucket.get(user_id, []) if now - t < 60.0]
        if len(stamps) >= limit:
            raise MarketplaceError(f"Too many {label}. Please wait a minute.", 429)
        stamps.append(now)
        bucket[user_id] = stamps


def _is_blocked(conn: sqlite3.Connection, user_a: str, user_b: str) -> tuple[bool, str | None]:
    row = conn.execute(
        """
        SELECT blocker_user_id FROM user_blocks
        WHERE (blocker_user_id = ? AND blocked_user_id = ?)
           OR (blocker_user_id = ? AND blocked_user_id = ?)
        LIMIT 1
        """,
        (user_a, user_b, user_b, user_a),
    ).fetchone()
    if row:
        return True, str(row["blocker_user_id"])
    return False, None


def _require_participant(conn: sqlite3.Connection, conversation_id: int, user_id: str) -> sqlite3.Row:
    conv = conn.execute(
        "SELECT * FROM conversations WHERE conversation_id = ?",
        (conversation_id,),
    ).fetchone()
    if not conv:
        raise MarketplaceError("Conversation not found.", 404)
    if user_id not in (str(conv["farmer_user_id"]), str(conv["buyer_user_id"])):
        raise MarketplaceError("You are not authorized to access this conversation.", 403)
    return conv


def _expire_stale_negotiations(conn: sqlite3.Connection) -> None:
    now_iso = _utc_now_iso()
    conn.execute(
        """
        UPDATE negotiations
        SET status = 'expired', updated_at = ?
        WHERE status = 'pending' AND expires_at IS NOT NULL AND expires_at <= ?
        """,
        (now_iso, now_iso),
    )


def invalidate_negotiations_for_request(conn: sqlite3.Connection, request_id: int) -> None:
    now_iso = _utc_now_iso()
    conn.execute(
        """
        UPDATE negotiations
        SET status = 'invalidated', updated_at = ?
        WHERE request_id = ? AND status = 'pending'
        """,
        (now_iso, request_id),
    )


def _participant_info(user_id: str, role: str, users_map: dict[str, dict[str, Any]]) -> dict[str, Any]:
    uinfo = users_map.get(user_id, {})
    display_name = uinfo.get("full_name") or "Marketplace Partner"
    category = "Farmer" if role == "farmer" else "Buyer"
    approx_loc = ""
    if role == "farmer" and uinfo.get("farmer_profile"):
        fp = uinfo["farmer_profile"]
        display_name = fp.get("farm_name") or display_name
        approx_loc = fp.get("taluk_or_village") or fp.get("district") or ""
    elif role == "buyer" and uinfo.get("buyer_profile"):
        bp = uinfo["buyer_profile"]
        display_name = bp.get("business_name") or display_name
        category = bp.get("buyer_type") or "Buyer"
        approx_loc = bp.get("district") or ""
    return {
        "user_id": user_id,
        "display_name": display_name,
        "category": category,
        "approx_location": approx_loc,
        "verification_status": uinfo.get("verification_status", "unverified"),
    }


def _negotiation_to_dict(row: sqlite3.Row) -> dict[str, Any]:
    qty_kg = float(row["proposed_qty_kg"] or 0)
    price_paise = int(row["proposed_price_per_kg_paise"] or 0)
    f_net = row["estimated_farmer_net_paise"]
    b_tot = row["estimated_buyer_total_paise"]
    t_paise = row["transport_cost_paise"]
    h_paise = row["handling_cost_paise"]
    o_paise = row["other_charges_paise"]
    return {
        "negotiation_id": row["negotiation_id"],
        "conversation_id": row["conversation_id"],
        "request_id": row["request_id"],
        "offer_id": row["offer_id"],
        "proposer_user_id": str(row["proposer_user_id"]),
        "recipient_user_id": str(row["recipient_user_id"]),
        "proposer_role": row["proposer_role"],
        "previous_offer_version": int(row["previous_offer_version"] or 0),
        "proposed_qty_kg": qty_kg,
        "original_unit": row["original_unit"] or "kg",
        "proposed_price_per_kg_paise": price_paise,
        "proposed_price_per_kg_inr": round(price_paise / 100.0, 2),
        "gross_value_paise": int(row["gross_value_paise"] or 0),
        "gross_value_inr": round((row["gross_value_paise"] or 0) / 100.0, 2),
        "transport_payer": row["transport_payer"],
        "transport_cost_paise": t_paise,
        "transport_cost_inr": round(t_paise / 100.0, 2) if t_paise is not None else None,
        "transport_cost_state": row["transport_cost_state"],
        "handling_cost_paise": h_paise,
        "handling_cost_inr": round(h_paise / 100.0, 2) if h_paise is not None else None,
        "handling_cost_state": row["handling_cost_state"],
        "other_charges_paise": o_paise,
        "other_charges_inr": round(o_paise / 100.0, 2) if o_paise is not None else None,
        "other_charges_state": row["other_charges_state"],
        "estimated_farmer_net_paise": f_net,
        "estimated_farmer_net_inr": round(f_net / 100.0, 2) if f_net is not None else None,
        "estimated_buyer_total_paise": b_tot,
        "estimated_buyer_total_inr": round(b_tot / 100.0, 2) if b_tot is not None else None,
        "has_unknown_costs": (
            row["transport_cost_state"] == "unknown"
            or row["handling_cost_state"] == "unknown"
            or row["other_charges_state"] == "unknown"
        ),
        "delivery_preference": row["delivery_preference"],
        "proposed_date": row["proposed_date"] or "",
        "explanation": row["explanation"] or "",
        "expires_at": row["expires_at"],
        "status": row["status"],
        "version": int(row["version"] or 1),
        "responded_by_user_id": row["responded_by_user_id"],
        "responded_at": row["responded_at"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def _message_to_dict(
    row: sqlite3.Row,
    neg_map: dict[int, dict[str, Any]] | None = None,
) -> dict[str, Any]:
    neg_id = row["negotiation_id"]
    att_id = row["attachment_id"]
    return {
        "message_id": row["message_id"],
        "conversation_id": row["conversation_id"],
        "sender_user_id": str(row["sender_user_id"]),
        "message_type": row["message_type"] or "text",
        "body": row["body"] or "",
        "attachment_id": att_id,
        "attachment_url": f"/api/marketplace/chat/attachments/{att_id}" if att_id else None,
        "negotiation_id": neg_id,
        "negotiation": (neg_map or {}).get(neg_id) if neg_id else None,
        "offer_id": row["offer_id"],
        "delivery_status": row["delivery_status"] or "sent",
        "is_read": bool(row["is_read"]),
        "delivered_at": row["delivered_at"],
        "read_at": row["read_at"],
        "edited_at": row["edited_at"],
        "created_at": row["created_at"],
    }


def _build_conversation_context(conn: sqlite3.Connection, conv: sqlite3.Row) -> dict[str, Any]:
    req_row = None
    if conv["request_id"]:
        req_row = conn.execute(
            "SELECT * FROM trade_requests WHERE request_id = ?",
            (conv["request_id"],),
        ).fetchone()
    listing_row = None
    if conv["listing_id"]:
        listing_row = conn.execute(
            "SELECT * FROM product_listings WHERE listing_id = ?",
            (conv["listing_id"],),
        ).fetchone()
    offer_row = None
    if conv["offer_id"]:
        offer_row = conn.execute(
            "SELECT * FROM trade_offers WHERE offer_id = ?",
            (conv["offer_id"],),
        ).fetchone()
    elif conv["request_id"]:
        offer_row = conn.execute(
            """
            SELECT * FROM trade_offers
            WHERE request_id = ?
              AND ((bidder_user_id = ? AND recipient_user_id = ?)
                OR (bidder_user_id = ? AND recipient_user_id = ?))
            ORDER BY updated_at DESC LIMIT 1
            """,
            (
                conv["request_id"],
                str(conv["farmer_user_id"]),
                str(conv["buyer_user_id"]),
                str(conv["buyer_user_id"]),
                str(conv["farmer_user_id"]),
            ),
        ).fetchone()

    photos: list[str] = []
    if listing_row and listing_row["photos_json"]:
        try:
            photos = json.loads(listing_row["photos_json"])
        except Exception:
            photos = []

    req_price_paise = req_row["expected_price_per_kg_paise"] if req_row else None
    return {
        "request_id": req_row["request_id"] if req_row else None,
        "request_type": req_row["request_type"] if req_row else None,
        "request_status": req_row["status"] if req_row else None,
        "commodity": (req_row["commodity"] if req_row else None)
        or (listing_row["commodity"] if listing_row else None)
        or conv["commodity"]
        or "",
        "variety": (req_row["variety"] if req_row else None)
        or (listing_row["variety"] if listing_row else None)
        or "",
        "requested_qty_kg": float(req_row["requested_qty_kg"]) if req_row else (float(listing_row["available_qty_kg"]) if listing_row else 0.0),
        "remaining_qty_kg": float(req_row["remaining_qty_kg"]) if req_row else 0.0,
        "expected_price_per_kg_inr": round(req_price_paise / 100.0, 2) if req_price_paise else None,
        "location_label": (req_row["location_label"] if req_row else None)
        or (listing_row["approximate_location"] if listing_row else None)
        or (req_row["district"] if req_row else "")
        or "",
        "request_expires_at": req_row["expires_at"] if req_row else None,
        "listing_id": listing_row["listing_id"] if listing_row else None,
        "listing_status": listing_row["status"] if listing_row else None,
        "listing_photo": photos[0] if photos else None,
        "current_offer": (
            {
                "offer_id": offer_row["offer_id"],
                "status": offer_row["status"],
                "version": int(offer_row["version"] or 1),
                "offered_qty_kg": float(offer_row["offered_qty_kg"]),
                "price_per_kg_inr": round(int(offer_row["price_per_kg_paise"]) / 100.0, 2),
                "estimated_farmer_net_inr": round(offer_row["estimated_farmer_net_paise"] / 100.0, 2)
                if offer_row["estimated_farmer_net_paise"] is not None
                else None,
                "estimated_buyer_total_inr": round(offer_row["estimated_buyer_total_paise"] / 100.0, 2)
                if offer_row["estimated_buyer_total_paise"] is not None
                else None,
            }
            if offer_row
            else None
        ),
    }


def _conversation_to_dict(
    conn: sqlite3.Connection,
    conv: sqlite3.Row,
    viewer_id: str,
    users_map: dict[str, dict[str, Any]],
    online_checker=None,
) -> dict[str, Any]:
    farmer_id = str(conv["farmer_user_id"])
    buyer_id = str(conv["buyer_user_id"])
    partner_id = buyer_id if viewer_id == farmer_id else farmer_id
    partner_role = "buyer" if viewer_id == farmer_id else "farmer"

    unread_count = conn.execute(
        "SELECT COUNT(*) FROM messages WHERE conversation_id = ? AND sender_user_id != ? AND is_read = 0",
        (conv["conversation_id"], viewer_id),
    ).fetchone()[0]
    pending_neg_count = conn.execute(
        "SELECT COUNT(*) FROM negotiations WHERE conversation_id = ? AND recipient_user_id = ? AND status = 'pending'",
        (conv["conversation_id"], viewer_id),
    ).fetchone()[0]
    blocked, blocker_id = _is_blocked(conn, farmer_id, buyer_id)
    context = _build_conversation_context(conn, conv)

    return {
        "conversation_id": conv["conversation_id"],
        "farmer_user_id": farmer_id,
        "buyer_user_id": buyer_id,
        "partner": {
            **_participant_info(partner_id, partner_role, users_map),
            "role": partner_role,
            "is_online": bool(online_checker(partner_id)) if online_checker else False,
        },
        "request_id": conv["request_id"],
        "listing_id": conv["listing_id"],
        "offer_id": conv["offer_id"],
        "match_id": conv["match_id"],
        "commodity": context["commodity"] or conv["commodity"],
        "status": conv["status"],
        "last_message_preview": conv["last_message_preview"] or "",
        "last_message_at": conv["last_message_at"] or conv["updated_at"],
        "unread_count": int(unread_count),
        "pending_counteroffers": int(pending_neg_count),
        "is_blocked": blocked,
        "blocked_by_me": blocker_id == viewer_id if blocked else False,
        "context": context,
        "created_at": conv["created_at"],
        "updated_at": conv["updated_at"],
    }


def get_or_create_conversation(
    user_id: str,
    active_role: str,
    request_id: int | None = None,
    listing_id: int | None = None,
    offer_id: int | None = None,
    match_id: int | None = None,
    partner_user_id: str | None = None,
) -> dict[str, Any]:
    init_marketplace_schema()
    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        expire_stale_marketplace_records(conn)
        _expire_stale_negotiations(conn)

        farmer_id: str | None = None
        buyer_id: str | None = None
        resolved_req_id = request_id
        resolved_listing_id = listing_id
        resolved_offer_id = offer_id
        resolved_match_id = match_id
        commodity = ""

        if offer_id is not None:
            off = conn.execute("SELECT * FROM trade_offers WHERE offer_id = ?", (offer_id,)).fetchone()
            if not off:
                raise MarketplaceError("Offer not found.", 404)
            bidder = str(off["bidder_user_id"])
            recipient = str(off["recipient_user_id"])
            if user_id not in (bidder, recipient):
                raise MarketplaceError("You are not authorized to message on this offer.", 403)
            if off["bidder_role"] == "buyer":
                buyer_id, farmer_id = bidder, recipient
            else:
                farmer_id, buyer_id = bidder, recipient
            resolved_req_id = int(off["request_id"])
            resolved_listing_id = off["related_listing_id"]
            resolved_match_id = off["match_id"]
            commodity = str(off["commodity"] or "")

        elif match_id is not None:
            m = conn.execute("SELECT * FROM match_records WHERE match_id = ?", (match_id,)).fetchone()
            if not m:
                raise MarketplaceError("Match record not found.", 404)
            owner = str(m["request_owner_id"])
            matched = str(m["matched_user_id"])
            if user_id not in (owner, matched):
                raise MarketplaceError("You are not authorized to message on this match.", 403)
            req = conn.execute("SELECT * FROM trade_requests WHERE request_id = ?", (m["request_id"],)).fetchone()
            if not req:
                raise MarketplaceError("Marketplace request not found.", 404)
            if req["request_type"] == "sell":
                farmer_id, buyer_id = owner, matched
            else:
                buyer_id, farmer_id = owner, matched
            resolved_req_id = int(req["request_id"])
            resolved_listing_id = req["related_listing_id"]
            commodity = str(req["commodity"] or "")

        elif request_id is not None:
            req = conn.execute("SELECT * FROM trade_requests WHERE request_id = ?", (request_id,)).fetchone()
            if not req:
                raise MarketplaceError("Marketplace request not found.", 404)
            commodity = str(req["commodity"] or "")
            resolved_listing_id = req["related_listing_id"]
            owner = str(req["creator_user_id"])
            target_farmer = str(req["target_farmer_user_id"]) if req["target_farmer_user_id"] else None

            if req["request_type"] == "sell":
                farmer_id = owner
                if user_id != owner:
                    # Buyer must be matched or have an offer on this request
                    has_rel = conn.execute(
                        """
                        SELECT 1 FROM match_records WHERE request_id = ? AND matched_user_id = ? AND status = 'matched'
                        UNION ALL
                        SELECT 1 FROM trade_offers WHERE request_id = ? AND bidder_user_id = ?
                        LIMIT 1
                        """,
                        (request_id, user_id, request_id, user_id),
                    ).fetchone()
                    if not has_rel:
                        raise MarketplaceError("No active marketplace match or offer links you to this request.", 403)
                    buyer_id = user_id
                else:
                    if not partner_user_id:
                        raise MarketplaceError("Specify a matched buyer or offer to open a conversation.", 422)
                    has_rel = conn.execute(
                        """
                        SELECT 1 FROM match_records WHERE request_id = ? AND matched_user_id = ? AND status = 'matched'
                        UNION ALL
                        SELECT 1 FROM trade_offers WHERE request_id = ? AND bidder_user_id = ?
                        LIMIT 1
                        """,
                        (request_id, partner_user_id, request_id, partner_user_id),
                    ).fetchone()
                    if not has_rel:
                        raise MarketplaceError("Target buyer is not matched to this request.", 403)
                    buyer_id = partner_user_id
            else:
                buyer_id = owner
                if target_farmer and user_id in (owner, target_farmer):
                    farmer_id = target_farmer
                elif user_id != owner:
                    has_rel = conn.execute(
                        """
                        SELECT 1 FROM match_records WHERE request_id = ? AND matched_user_id = ? AND status = 'matched'
                        UNION ALL
                        SELECT 1 FROM trade_offers WHERE request_id = ? AND bidder_user_id = ?
                        LIMIT 1
                        """,
                        (request_id, user_id, request_id, user_id),
                    ).fetchone()
                    if not has_rel:
                        raise MarketplaceError("No active marketplace match or offer links you to this request.", 403)
                    farmer_id = user_id
                else:
                    if not partner_user_id:
                        raise MarketplaceError("Specify a matched farmer or offer to open a conversation.", 422)
                    has_rel = conn.execute(
                        """
                        SELECT 1 FROM match_records WHERE request_id = ? AND matched_user_id = ? AND status = 'matched'
                        UNION ALL
                        SELECT 1 FROM trade_offers WHERE request_id = ? AND bidder_user_id = ?
                        LIMIT 1
                        """,
                        (request_id, partner_user_id, request_id, partner_user_id),
                    ).fetchone()
                    if not has_rel:
                        raise MarketplaceError("Target farmer is not matched to this request.", 403)
                    farmer_id = partner_user_id

        elif listing_id is not None:
            lst = conn.execute("SELECT * FROM product_listings WHERE listing_id = ?", (listing_id,)).fetchone()
            if not lst:
                raise MarketplaceError("Product listing not found.", 404)
            commodity = str(lst["commodity"] or "")
            farmer_id = str(lst["farmer_user_id"])
            if user_id == farmer_id:
                if not partner_user_id:
                    raise MarketplaceError("Specify a buyer inquiry participant to message.", 422)
                buyer_id = partner_user_id
            else:
                if active_role != "buyer":
                    raise MarketplaceError("Switch to Buyer role to message about this product listing.", 403)
                buyer_id = user_id
        else:
            raise MarketplaceError("A marketplace request, match, offer, or listing is required to start a chat.", 422)

        if not farmer_id or not buyer_id:
            raise MarketplaceError("Could not determine conversation participants.", 422)
        if farmer_id == buyer_id:
            raise MarketplaceError("You cannot start a private conversation with yourself.", 422)

        blocked, _ = _is_blocked(conn, farmer_id, buyer_id)
        if blocked:
            raise MarketplaceError("Messaging is unavailable because one participant has blocked the other.", 403)

        existing = conn.execute(
            """
            SELECT * FROM conversations
            WHERE farmer_user_id = ?
              AND buyer_user_id = ?
              AND COALESCE(request_id, 0) = COALESCE(?, 0)
              AND COALESCE(listing_id, 0) = COALESCE(?, 0)
            LIMIT 1
            """,
            (farmer_id, buyer_id, resolved_req_id, resolved_listing_id),
        ).fetchone()

        now_iso = _utc_now_iso()
        if existing:
            conv_id = int(existing["conversation_id"])
            if resolved_offer_id and not existing["offer_id"]:
                conn.execute(
                    "UPDATE conversations SET offer_id = ?, updated_at = ? WHERE conversation_id = ?",
                    (resolved_offer_id, now_iso, conv_id),
                )
        else:
            cur = conn.execute(
                """
                INSERT INTO conversations (
                    request_id, listing_id, offer_id, match_id, commodity,
                    farmer_user_id, buyer_user_id, status, last_message_preview,
                    last_message_at, created_at, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, 'active', '', ?, ?, ?)
                """,
                (
                    resolved_req_id,
                    resolved_listing_id,
                    resolved_offer_id,
                    resolved_match_id,
                    commodity,
                    farmer_id,
                    buyer_id,
                    now_iso,
                    now_iso,
                    now_iso,
                ),
            )
            conv_id = int(cur.lastrowid)

        conv_row = conn.execute("SELECT * FROM conversations WHERE conversation_id = ?", (conv_id,)).fetchone()
        conn.commit()
        users_map = _load_users_display()
        return _conversation_to_dict(conn, conv_row, user_id, users_map)
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def list_conversations(user_id: str, search: str = "", online_checker=None) -> list[dict[str, Any]]:
    init_marketplace_schema()
    conn = get_marketplace_connection()
    try:
        rows = conn.execute(
            """
            SELECT * FROM conversations
            WHERE farmer_user_id = ? OR buyer_user_id = ?
            ORDER BY COALESCE(last_message_at, updated_at) DESC, conversation_id DESC
            """,
            (user_id, user_id),
        ).fetchall()
        users_map = _load_users_display()
        items = [_conversation_to_dict(conn, r, user_id, users_map, online_checker=online_checker) for r in rows]
        q = search.strip().lower()
        if q:
            items = [
                c
                for c in items
                if q in c["partner"]["display_name"].lower()
                or q in c["commodity"].lower()
                or q in (c["last_message_preview"] or "").lower()
            ]
        return items
    finally:
        conn.close()


def get_conversation_detail(
    user_id: str,
    conversation_id: int,
    before_id: int | None = None,
    limit: int = 50,
    online_checker=None,
) -> dict[str, Any]:
    init_marketplace_schema()
    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        expire_stale_marketplace_records(conn)
        _expire_stale_negotiations(conn)
        conv = _require_participant(conn, conversation_id, user_id)
        conn.commit()

        users_map = _load_users_display()
        conv_dict = _conversation_to_dict(conn, conv, user_id, users_map, online_checker=online_checker)

        neg_rows = conn.execute(
            "SELECT * FROM negotiations WHERE conversation_id = ? ORDER BY created_at DESC, negotiation_id DESC",
            (conversation_id,),
        ).fetchall()
        neg_list = [_negotiation_to_dict(n) for n in neg_rows]
        neg_map = {n["negotiation_id"]: n for n in neg_list}

        if before_id:
            msg_rows = conn.execute(
                """
                SELECT * FROM messages
                WHERE conversation_id = ? AND message_id < ?
                ORDER BY message_id DESC LIMIT ?
                """,
                (conversation_id, before_id, limit),
            ).fetchall()
        else:
            msg_rows = conn.execute(
                """
                SELECT * FROM messages
                WHERE conversation_id = ?
                ORDER BY message_id DESC LIMIT ?
                """,
                (conversation_id, limit),
            ).fetchall()

        messages = [_message_to_dict(m, neg_map) for m in reversed(msg_rows)]
        return {
            "conversation": conv_dict,
            "messages": messages,
            "negotiations": neg_list,
            "has_more": len(msg_rows) == limit,
        }
    finally:
        conn.close()


def send_message(
    user_id: str,
    conversation_id: int,
    body: str = "",
    message_type: str = "text",
    attachment_id: str | None = None,
    idempotency_key: str | None = None,
) -> dict[str, Any]:
    init_marketplace_schema()
    _check_rate(_MSG_RATE_TS, user_id, MAX_MESSAGES_PER_MIN, "messages")
    clean_body = sanitize_text(body, max_len=1500)
    if message_type not in ("text", "image"):
        raise MarketplaceError("Unsupported message type.", 422)
    if message_type == "text" and not clean_body and not attachment_id:
        raise MarketplaceError("Message cannot be empty.", 422)

    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        conv = _require_participant(conn, conversation_id, user_id)
        farmer_id = str(conv["farmer_user_id"])
        buyer_id = str(conv["buyer_user_id"])
        recipient_id = buyer_id if user_id == farmer_id else farmer_id
        recipient_role = "buyer" if user_id == farmer_id else "farmer"

        blocked, _ = _is_blocked(conn, farmer_id, buyer_id)
        if blocked:
            raise MarketplaceError("Cannot send message because this conversation is blocked.", 403)

        if idempotency_key:
            dup = conn.execute(
                "SELECT * FROM messages WHERE sender_user_id = ? AND idempotency_key = ?",
                (user_id, idempotency_key),
            ).fetchone()
            if dup:
                conn.commit()
                return {
                    "message": _message_to_dict(dup),
                    "recipient_user_id": recipient_id,
                    "duplicate": True,
                }

        if attachment_id:
            att = conn.execute(
                "SELECT * FROM chat_attachments WHERE attachment_id = ? AND conversation_id = ?",
                (attachment_id, conversation_id),
            ).fetchone()
            if not att or str(att["uploader_user_id"]) != user_id:
                raise MarketplaceError("Invalid or unauthorized attachment reference.", 403)
            if not clean_body:
                message_type = "image"

        now_iso = _utc_now_iso()
        cur = conn.execute(
            """
            INSERT INTO messages (
                conversation_id, sender_user_id, message_type, body, attachment_id,
                delivery_status, is_read, idempotency_key, created_at
            )
            VALUES (?, ?, ?, ?, ?, 'sent', 0, ?, ?)
            """,
            (conversation_id, user_id, message_type, clean_body, attachment_id, idempotency_key, now_iso),
        )
        msg_id = int(cur.lastrowid)
        preview = clean_body[:80] if clean_body else "Sent a produce photo"
        conn.execute(
            "UPDATE conversations SET last_message_preview = ?, last_message_at = ?, updated_at = ? WHERE conversation_id = ?",
            (preview, now_iso, now_iso, conversation_id),
        )

        # Privacy-safe notification (never expose message text in lock-screen push preview)
        _enqueue_outbox(
            conn,
            "chat_message_received",
            int(conv["request_id"] or 0),
            conversation_id,
            recipient_id,
            recipient_role,
            {
                "conversation_id": conversation_id,
                "message_id": msg_id,
                "commodity": conv["commodity"] or "Produce",
            },
        )

        msg_row = conn.execute("SELECT * FROM messages WHERE message_id = ?", (msg_id,)).fetchone()
        conn.commit()
        return {
            "message": _message_to_dict(msg_row),
            "recipient_user_id": recipient_id,
            "duplicate": False,
        }
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def mark_conversation_read(user_id: str, conversation_id: int) -> dict[str, Any]:
    init_marketplace_schema()
    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        conv = _require_participant(conn, conversation_id, user_id)
        partner_id = str(conv["buyer_user_id"]) if user_id == str(conv["farmer_user_id"]) else str(conv["farmer_user_id"])
        now_iso = _utc_now_iso()
        cur = conn.execute(
            """
            UPDATE messages
            SET is_read = 1, delivery_status = 'read', read_at = COALESCE(read_at, ?), delivered_at = COALESCE(delivered_at, ?)
            WHERE conversation_id = ? AND sender_user_id != ? AND is_read = 0
            """,
            (now_iso, now_iso, conversation_id, user_id),
        )
        conn.commit()
        return {
            "conversation_id": conversation_id,
            "marked_count": cur.rowcount,
            "read_at": now_iso,
            "partner_user_id": partner_id,
        }
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def mark_message_delivered(user_id: str, conversation_id: int, message_id: int) -> dict[str, Any]:
    init_marketplace_schema()
    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        conv = _require_participant(conn, conversation_id, user_id)
        partner_id = str(conv["buyer_user_id"]) if user_id == str(conv["farmer_user_id"]) else str(conv["farmer_user_id"])
        now_iso = _utc_now_iso()
        conn.execute(
            """
            UPDATE messages
            SET delivery_status = CASE WHEN delivery_status = 'read' THEN 'read' ELSE 'delivered' END,
                delivered_at = COALESCE(delivered_at, ?)
            WHERE message_id = ? AND conversation_id = ? AND sender_user_id != ?
            """,
            (now_iso, message_id, conversation_id, user_id),
        )
        conn.commit()
        return {"conversation_id": conversation_id, "message_id": message_id, "partner_user_id": partner_id}
    finally:
        conn.close()


def save_chat_attachment(user_id: str, conversation_id: int, raw_bytes: bytes, filename: str) -> dict[str, Any]:
    init_marketplace_schema()
    _check_rate(_ATT_RATE_TS, user_id, MAX_ATTACHMENTS_PER_MIN, "attachment uploads")
    if not raw_bytes or len(raw_bytes) > MAX_CHAT_IMAGE_BYTES:
        raise MarketplaceError("Attachment must be a valid image under 5 MB.", 422)

    conn = get_marketplace_connection()
    try:
        conv = _require_participant(conn, conversation_id, user_id)
        blocked, _ = _is_blocked(conn, str(conv["farmer_user_id"]), str(conv["buyer_user_id"]))
        if blocked:
            raise MarketplaceError("Cannot upload attachment in a blocked conversation.", 403)
    finally:
        conn.close()

    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            img.verify()
        with Image.open(io.BytesIO(raw_bytes)) as img2:
            cleaned = ImageOps.exif_transpose(img2)
            if cleaned.mode not in ("RGB", "RGBA"):
                cleaned = cleaned.convert("RGB")
            elif cleaned.mode == "RGBA":
                cleaned = cleaned.convert("RGB")
            cleaned.thumbnail((1600, 1600))
            buf = io.BytesIO()
            cleaned.save(buf, format="JPEG", quality=85, optimize=True)
            out_bytes = buf.getvalue()
    except Exception:
        raise MarketplaceError("Unsupported or corrupted image file. Upload JPG, PNG, or WebP.", 422) from None

    att_id = f"att_{uuid.uuid4().hex}"
    target = get_chat_uploads_dir() / f"{att_id}.jpg"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(out_bytes)
    now_iso = _utc_now_iso()

    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        conn.execute(
            """
            INSERT INTO chat_attachments (
                attachment_id, conversation_id, uploader_user_id, filename, content_type, size_bytes, created_at
            )
            VALUES (?, ?, ?, ?, 'image/jpeg', ?, ?)
            """,
            (att_id, conversation_id, user_id, f"{att_id}.jpg", len(out_bytes), now_iso),
        )
        conn.commit()
    finally:
        conn.close()

    return {
        "attachment_id": att_id,
        "url": f"/api/marketplace/chat/attachments/{att_id}",
        "content_type": "image/jpeg",
        "size_bytes": len(out_bytes),
    }


def get_chat_attachment_file(user_id: str, attachment_id: str) -> tuple[Path, str]:
    init_marketplace_schema()
    conn = get_marketplace_connection()
    try:
        row = conn.execute("SELECT * FROM chat_attachments WHERE attachment_id = ?", (attachment_id,)).fetchone()
        if not row:
            raise MarketplaceError("Attachment not found.", 404)
        _require_participant(conn, int(row["conversation_id"]), user_id)
        path = get_chat_uploads_dir() / str(row["filename"])
        if not path.exists():
            raise MarketplaceError("Attachment file missing.", 404)
        return path, str(row["content_type"] or "image/jpeg")
    finally:
        conn.close()


def create_counteroffer(user_id: str, active_role: str, conversation_id: int, payload: dict[str, Any]) -> dict[str, Any]:
    init_marketplace_schema()
    _check_rate(_MSG_RATE_TS, user_id, MAX_MESSAGES_PER_MIN, "counteroffers")

    unit = str(payload.get("unit") or "kg").strip().lower()
    qty_kg = to_kilograms(float(payload.get("quantity", 0)), unit)
    price_paise = inr_to_paise(float(payload.get("price_per_kg_inr", 0)))

    transport_payer = str(payload.get("transport_payer") or "buyer").strip().lower()
    if transport_payer not in VALID_PAYERS:
        raise MarketplaceError("transport_payer must be 'farmer', 'buyer', or 'split'.", 422)

    t_paise, t_state = _parse_cost(payload.get("transport_cost_inr"), payload.get("transport_cost_state"))
    h_paise, h_state = _parse_cost(payload.get("handling_cost_inr"), payload.get("handling_cost_state") or "none")
    o_paise, o_state = _parse_cost(payload.get("other_charges_inr"), payload.get("other_charges_state") or "none")
    gross, farmer_net, buyer_total = _compute_financials(
        price_paise, qty_kg, t_paise, t_state, transport_payer, h_paise, h_state, o_paise, o_state
    )

    delivery_pref = str(payload.get("delivery_preference") or "either").strip().lower()
    proposed_date = sanitize_text(str(payload.get("proposed_date") or ""), max_len=24)
    explanation = sanitize_text(str(payload.get("explanation") or ""), max_len=500)
    expires_hours = int(payload.get("expires_in_hours") or 48)
    expires_at = (_utc_now() + timedelta(hours=max(1, min(expires_hours, 168)))).isoformat()

    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        expire_stale_marketplace_records(conn)
        _expire_stale_negotiations(conn)

        conv = _require_participant(conn, conversation_id, user_id)
        farmer_id = str(conv["farmer_user_id"])
        buyer_id = str(conv["buyer_user_id"])
        recipient_id = buyer_id if user_id == farmer_id else farmer_id
        proposer_role = "farmer" if user_id == farmer_id else "buyer"
        recipient_role = "buyer" if proposer_role == "farmer" else "farmer"

        blocked, _ = _is_blocked(conn, farmer_id, buyer_id)
        if blocked:
            raise MarketplaceError("Cannot negotiate in a blocked conversation.", 403)

        req_id = conv["request_id"]
        if not req_id:
            raise MarketplaceError("Counteroffers require an active marketplace request.", 422)
        req_row = conn.execute("SELECT * FROM trade_requests WHERE request_id = ?", (req_id,)).fetchone()
        if not req_row or req_row["status"] != "open":
            raise MarketplaceError("Cannot negotiate on a closed, cancelled, or expired request.", 409)

        offer_id = payload.get("offer_id") or conv["offer_id"]
        prev_version = 0
        if offer_id:
            off_row = conn.execute("SELECT * FROM trade_offers WHERE offer_id = ?", (offer_id,)).fetchone()
            if not off_row:
                raise MarketplaceError("Referenced offer not found.", 404)
            if off_row["status"] == "provisionally_selected":
                raise MarketplaceError(
                    "Offer is provisionally selected with reserved stock. Cancel the provisional selection first before negotiating new terms.",
                    409,
                )
            if off_row["status"] in ("withdrawn", "expired", "invalidated"):
                raise MarketplaceError(f"Cannot counteroffer on an offer with status '{off_row['status']}'.", 409)
            prev_version = int(off_row["version"] or 1)

        now_iso = _utc_now_iso()
        # Supersede any prior pending counteroffers in this conversation
        conn.execute(
            """
            UPDATE negotiations
            SET status = 'superseded', updated_at = ?
            WHERE conversation_id = ? AND status = 'pending'
            """,
            (now_iso, conversation_id),
        )

        cur = conn.execute(
            """
            INSERT INTO negotiations (
                conversation_id, request_id, offer_id, proposer_user_id, recipient_user_id,
                proposer_role, previous_offer_version, proposed_qty_kg, original_unit,
                proposed_price_per_kg_paise, gross_value_paise, transport_payer,
                transport_cost_paise, transport_cost_state, handling_cost_paise, handling_cost_state,
                other_charges_paise, other_charges_state, estimated_farmer_net_paise,
                estimated_buyer_total_paise, delivery_preference, proposed_date, explanation,
                expires_at, status, version, created_at, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 1, ?, ?)
            """,
            (
                conversation_id,
                int(req_id),
                offer_id,
                user_id,
                recipient_id,
                proposer_role,
                prev_version,
                qty_kg,
                unit,
                price_paise,
                gross,
                transport_payer,
                t_paise,
                t_state,
                h_paise,
                h_state,
                o_paise,
                o_state,
                farmer_net,
                buyer_total,
                delivery_pref,
                proposed_date,
                explanation,
                expires_at,
                now_iso,
                now_iso,
            ),
        )
        neg_id = int(cur.lastrowid)

        summary_text = f"Proposed counteroffer: {qty_kg} kg @ ₹{round(price_paise / 100.0, 2)}/kg"
        msg_cur = conn.execute(
            """
            INSERT INTO messages (
                conversation_id, sender_user_id, message_type, body, negotiation_id, offer_id,
                delivery_status, is_read, created_at
            )
            VALUES (?, ?, 'counteroffer', ?, ?, ?, 'sent', 0, ?)
            """,
            (conversation_id, user_id, summary_text, neg_id, offer_id, now_iso),
        )
        msg_id = int(msg_cur.lastrowid)

        conn.execute(
            "UPDATE conversations SET last_message_preview = ?, last_message_at = ?, updated_at = ? WHERE conversation_id = ?",
            (summary_text[:80], now_iso, now_iso, conversation_id),
        )

        _enqueue_outbox(
            conn,
            "counteroffer_received",
            int(req_id),
            neg_id,
            recipient_id,
            recipient_role,
            {"conversation_id": conversation_id, "negotiation_id": neg_id, "commodity": req_row["commodity"]},
        )

        neg_row = conn.execute("SELECT * FROM negotiations WHERE negotiation_id = ?", (neg_id,)).fetchone()
        msg_row = conn.execute("SELECT * FROM messages WHERE message_id = ?", (msg_id,)).fetchone()
        conn.commit()
        neg_dict = _negotiation_to_dict(neg_row)
        return {
            "negotiation": neg_dict,
            "message": _message_to_dict(msg_row, {neg_id: neg_dict}),
            "recipient_user_id": recipient_id,
        }
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def respond_counteroffer(
    user_id: str,
    negotiation_id: int,
    action: str,
    expected_version: int,
) -> dict[str, Any]:
    init_marketplace_schema()
    if action not in ("accept", "decline"):
        raise MarketplaceError("Action must be 'accept' or 'decline'.", 422)

    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        expire_stale_marketplace_records(conn)
        _expire_stale_negotiations(conn)

        neg = conn.execute("SELECT * FROM negotiations WHERE negotiation_id = ?", (negotiation_id,)).fetchone()
        if not neg:
            raise MarketplaceError("Counteroffer not found.", 404)
        if str(neg["recipient_user_id"]) != user_id:
            raise MarketplaceError("Only the intended recipient may accept or decline this counteroffer.", 403)
        if int(neg["version"]) != int(expected_version):
            raise MarketplaceError("Counteroffer version mismatch. Refresh and review the latest terms.", 409)
        if neg["status"] != "pending":
            raise MarketplaceError(f"Counteroffer is '{neg['status']}' and can no longer be acted upon.", 409)

        conv = _require_participant(conn, int(neg["conversation_id"]), user_id)
        blocked, _ = _is_blocked(conn, str(conv["farmer_user_id"]), str(conv["buyer_user_id"]))
        if blocked:
            raise MarketplaceError("Cannot respond in a blocked conversation.", 403)

        req_row = conn.execute("SELECT * FROM trade_requests WHERE request_id = ?", (neg["request_id"],)).fetchone()
        if not req_row or req_row["status"] != "open":
            raise MarketplaceError("Related marketplace request is no longer open.", 409)

        now_iso = _utc_now_iso()
        proposer_id = str(neg["proposer_user_id"])
        proposer_role = str(neg["proposer_role"])
        conv_id = int(neg["conversation_id"])
        linked_offer_id = neg["offer_id"]

        if action == "decline":
            conn.execute(
                """
                UPDATE negotiations
                SET status = 'declined', version = version + 1, responded_by_user_id = ?, responded_at = ?, updated_at = ?
                WHERE negotiation_id = ?
                """,
                (user_id, now_iso, now_iso, negotiation_id),
            )
            sys_text = f"Counteroffer #{negotiation_id} was declined."
            msg_cur = conn.execute(
                """
                INSERT INTO messages (
                    conversation_id, sender_user_id, message_type, body, negotiation_id, offer_id,
                    delivery_status, is_read, created_at
                )
                VALUES (?, ?, 'system', ?, ?, ?, 'sent', 0, ?)
                """,
                (conv_id, user_id, sys_text, negotiation_id, linked_offer_id, now_iso),
            )
            conn.execute(
                "UPDATE conversations SET last_message_preview = ?, last_message_at = ?, updated_at = ? WHERE conversation_id = ?",
                (sys_text[:80], now_iso, now_iso, conv_id),
            )
            _enqueue_outbox(
                conn,
                "counteroffer_declined",
                int(neg["request_id"]),
                negotiation_id,
                proposer_id,
                proposer_role,
                {"conversation_id": conv_id, "negotiation_id": negotiation_id, "commodity": req_row["commodity"]},
            )
        else:
            # Provisionally accept: update or create the corresponding trade_offer with immutable revision
            if linked_offer_id:
                off_row = conn.execute("SELECT * FROM trade_offers WHERE offer_id = ?", (linked_offer_id,)).fetchone()
                if not off_row:
                    raise MarketplaceError("Linked offer no longer exists.", 404)
                if off_row["status"] == "provisionally_selected":
                    raise MarketplaceError("Offer is already provisionally selected with reserved stock.", 409)
                new_ver = int(off_row["version"] or 1) + 1
                conn.execute(
                    """
                    UPDATE trade_offers
                    SET offered_qty_kg = ?, original_unit = ?, price_per_kg_paise = ?, gross_value_paise = ?,
                        transport_cost_paise = ?, transport_cost_state = ?, transport_payer = ?,
                        handling_cost_paise = ?, handling_cost_state = ?,
                        other_charges_paise = ?, other_charges_state = ?,
                        estimated_farmer_net_paise = ?, estimated_buyer_total_paise = ?,
                        delivery_preference = ?, proposed_date = ?, status = 'revised',
                        version = ?, updated_at = ?
                    WHERE offer_id = ?
                    """,
                    (
                        neg["proposed_qty_kg"],
                        neg["original_unit"],
                        neg["proposed_price_per_kg_paise"],
                        neg["gross_value_paise"],
                        neg["transport_cost_paise"],
                        neg["transport_cost_state"],
                        neg["transport_payer"],
                        neg["handling_cost_paise"],
                        neg["handling_cost_state"],
                        neg["other_charges_paise"],
                        neg["other_charges_state"],
                        neg["estimated_farmer_net_paise"],
                        neg["estimated_buyer_total_paise"],
                        neg["delivery_preference"],
                        neg["proposed_date"],
                        new_ver,
                        now_iso,
                        linked_offer_id,
                    ),
                )
                updated_off = conn.execute("SELECT * FROM trade_offers WHERE offer_id = ?", (linked_offer_id,)).fetchone()
                _record_offer_revision(conn, updated_off)
            else:
                # Create a new offer representing the agreed terms (never a completed deal!)
                bidder_id = str(conv["buyer_user_id"]) if req_row["request_type"] == "sell" else str(conv["farmer_user_id"])
                bidder_role = "buyer" if req_row["request_type"] == "sell" else "farmer"
                recip_id = str(conv["farmer_user_id"]) if bidder_role == "buyer" else str(conv["buyer_user_id"])
                cur_off = conn.execute(
                    """
                    INSERT INTO trade_offers (
                        request_id, match_id, bidder_user_id, recipient_user_id, bidder_role,
                        related_listing_id, commodity, variety, offered_qty_kg, original_unit,
                        price_per_kg_paise, gross_value_paise, transport_cost_paise, transport_cost_state,
                        transport_payer, handling_cost_paise, handling_cost_state,
                        other_charges_paise, other_charges_state, estimated_farmer_net_paise,
                        estimated_buyer_total_paise, delivery_preference, proposed_date, message,
                        expires_at, status, version, created_at, updated_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 1, ?, ?)
                    """,
                    (
                        neg["request_id"],
                        conv["match_id"],
                        bidder_id,
                        recip_id,
                        bidder_role,
                        conv["listing_id"],
                        req_row["commodity"],
                        req_row["variety"] or "",
                        neg["proposed_qty_kg"],
                        neg["original_unit"],
                        neg["proposed_price_per_kg_paise"],
                        neg["gross_value_paise"],
                        neg["transport_cost_paise"],
                        neg["transport_cost_state"],
                        neg["transport_payer"],
                        neg["handling_cost_paise"],
                        neg["handling_cost_state"],
                        neg["other_charges_paise"],
                        neg["other_charges_state"],
                        neg["estimated_farmer_net_paise"],
                        neg["estimated_buyer_total_paise"],
                        neg["delivery_preference"],
                        neg["proposed_date"],
                        neg["explanation"] or "Provisionally accepted via negotiation",
                        neg["expires_at"],
                        now_iso,
                        now_iso,
                    ),
                )
                linked_offer_id = int(cur_off.lastrowid)
                updated_off = conn.execute("SELECT * FROM trade_offers WHERE offer_id = ?", (linked_offer_id,)).fetchone()
                _record_offer_revision(conn, updated_off)
                conn.execute(
                    "UPDATE conversations SET offer_id = ?, updated_at = ? WHERE conversation_id = ?",
                    (linked_offer_id, now_iso, conv_id),
                )

            conn.execute(
                """
                UPDATE negotiations
                SET status = 'provisionally_accepted', offer_id = ?, version = version + 1,
                    responded_by_user_id = ?, responded_at = ?, updated_at = ?
                WHERE negotiation_id = ?
                """,
                (linked_offer_id, user_id, now_iso, now_iso, negotiation_id),
            )
            sys_text = f"Terms provisionally accepted ({neg['proposed_qty_kg']} kg @ ₹{round(int(neg['proposed_price_per_kg_paise']) / 100.0, 2)}/kg). Final deal confirmation happens in Phase 9."
            msg_cur = conn.execute(
                """
                INSERT INTO messages (
                    conversation_id, sender_user_id, message_type, body, negotiation_id, offer_id,
                    delivery_status, is_read, created_at
                )
                VALUES (?, ?, 'system', ?, ?, ?, 'sent', 0, ?)
                """,
                (conv_id, user_id, sys_text, negotiation_id, linked_offer_id, now_iso),
            )
            conn.execute(
                "UPDATE conversations SET last_message_preview = ?, last_message_at = ?, updated_at = ? WHERE conversation_id = ?",
                (sys_text[:80], now_iso, now_iso, conv_id),
            )
            _enqueue_outbox(
                conn,
                "counteroffer_accepted",
                int(neg["request_id"]),
                negotiation_id,
                proposer_id,
                proposer_role,
                {"conversation_id": conv_id, "negotiation_id": negotiation_id, "offer_id": linked_offer_id, "commodity": req_row["commodity"]},
            )

        neg_row = conn.execute("SELECT * FROM negotiations WHERE negotiation_id = ?", (negotiation_id,)).fetchone()
        msg_row = conn.execute("SELECT * FROM messages WHERE message_id = ?", (int(msg_cur.lastrowid),)).fetchone()
        conn.commit()
        neg_dict = _negotiation_to_dict(neg_row)
        return {
            "negotiation": neg_dict,
            "message": _message_to_dict(msg_row, {negotiation_id: neg_dict}),
            "recipient_user_id": proposer_id,
        }
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def withdraw_counteroffer(user_id: str, negotiation_id: int) -> dict[str, Any]:
    init_marketplace_schema()
    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        neg = conn.execute("SELECT * FROM negotiations WHERE negotiation_id = ?", (negotiation_id,)).fetchone()
        if not neg:
            raise MarketplaceError("Counteroffer not found.", 404)
        if str(neg["proposer_user_id"]) != user_id:
            raise MarketplaceError("Only the proposer may withdraw this counteroffer.", 403)
        if neg["status"] != "pending":
            raise MarketplaceError(f"Cannot withdraw a counteroffer with status '{neg['status']}'.", 409)

        now_iso = _utc_now_iso()
        conv_id = int(neg["conversation_id"])
        recipient_id = str(neg["recipient_user_id"])
        recipient_role = "buyer" if neg["proposer_role"] == "farmer" else "farmer"

        conn.execute(
            "UPDATE negotiations SET status = 'withdrawn', version = version + 1, updated_at = ? WHERE negotiation_id = ?",
            (now_iso, negotiation_id),
        )
        sys_text = f"Counteroffer #{negotiation_id} was withdrawn."
        msg_cur = conn.execute(
            """
            INSERT INTO messages (
                conversation_id, sender_user_id, message_type, body, negotiation_id, offer_id,
                delivery_status, is_read, created_at
            )
            VALUES (?, ?, 'system', ?, ?, ?, 'sent', 0, ?)
            """,
            (conv_id, user_id, sys_text, negotiation_id, neg["offer_id"], now_iso),
        )
        _enqueue_outbox(
            conn,
            "counteroffer_withdrawn",
            int(neg["request_id"]),
            negotiation_id,
            recipient_id,
            recipient_role,
            {"conversation_id": conv_id, "negotiation_id": negotiation_id},
        )

        neg_row = conn.execute("SELECT * FROM negotiations WHERE negotiation_id = ?", (negotiation_id,)).fetchone()
        msg_row = conn.execute("SELECT * FROM messages WHERE message_id = ?", (int(msg_cur.lastrowid),)).fetchone()
        conn.commit()
        neg_dict = _negotiation_to_dict(neg_row)
        return {
            "negotiation": neg_dict,
            "message": _message_to_dict(msg_row, {negotiation_id: neg_dict}),
            "recipient_user_id": recipient_id,
        }
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def block_conversation_partner(user_id: str, conversation_id: int, reason: str = "") -> dict[str, Any]:
    init_marketplace_schema()
    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        conv = _require_participant(conn, conversation_id, user_id)
        target_id = str(conv["buyer_user_id"]) if user_id == str(conv["farmer_user_id"]) else str(conv["farmer_user_id"])
        now_iso = _utc_now_iso()
        conn.execute(
            "INSERT OR IGNORE INTO user_blocks (blocker_user_id, blocked_user_id, reason, created_at) VALUES (?, ?, ?, ?)",
            (user_id, target_id, sanitize_text(reason, max_len=240), now_iso),
        )
        conn.commit()
        return {"blocked": True, "blocked_user_id": target_id}
    finally:
        conn.close()


def unblock_conversation_partner(user_id: str, conversation_id: int) -> dict[str, Any]:
    init_marketplace_schema()
    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        conv = _require_participant(conn, conversation_id, user_id)
        target_id = str(conv["buyer_user_id"]) if user_id == str(conv["farmer_user_id"]) else str(conv["farmer_user_id"])
        conn.execute(
            "DELETE FROM user_blocks WHERE blocker_user_id = ? AND blocked_user_id = ?",
            (user_id, target_id),
        )
        conn.commit()
        return {"blocked": False, "unblocked_user_id": target_id}
    finally:
        conn.close()


def report_conversation(
    user_id: str,
    conversation_id: int,
    reason: str,
    details: str = "",
    message_id: int | None = None,
    negotiation_id: int | None = None,
) -> dict[str, Any]:
    init_marketplace_schema()
    clean_reason = sanitize_text(reason, max_len=120)
    if not clean_reason:
        raise MarketplaceError("Report reason is required.", 422)
    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        conv = _require_participant(conn, conversation_id, user_id)
        target_id = str(conv["buyer_user_id"]) if user_id == str(conv["farmer_user_id"]) else str(conv["farmer_user_id"])
        now_iso = _utc_now_iso()
        cur = conn.execute(
            """
            INSERT INTO chat_reports (
                conversation_id, message_id, negotiation_id, reporter_user_id, reported_user_id,
                reason, details, status, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?)
            """,
            (
                conversation_id,
                message_id,
                negotiation_id,
                user_id,
                target_id,
                clean_reason,
                sanitize_text(details, max_len=600),
                now_iso,
            ),
        )
        conn.commit()
        return {"report_id": int(cur.lastrowid), "status": "open"}
    finally:
        conn.close()
