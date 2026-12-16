"""Phase 9 Final Deal Confirmation, Fulfillment State Machine, Inventory Ledger, Ratings & Disputes Service."""

from __future__ import annotations

import json
import sqlite3
import threading
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from services.marketplace_schema import get_marketplace_connection, init_marketplace_schema
from services.marketplace_service import MarketplaceError, expire_stale_marketplace_records, sanitize_text
from services.offer_service import _emit_offer_outbox, _load_users_display

_DEAL_LOCK = threading.Lock()
_DEAL_RATE_TS: dict[str, list[float]] = {}
MAX_DEAL_WRITES_PER_MIN = 40

ALLOWED_TRANSITIONS: dict[str, set[str]] = {
    "pending_confirmation": {"confirmed", "cancelled", "expired", "disputed"},
    "confirmed": {"preparing_produce", "ready_for_pickup", "out_for_delivery", "cancelled", "disputed"},
    "preparing_produce": {"ready_for_pickup", "out_for_delivery", "cancelled", "disputed"},
    "ready_for_pickup": {"pickup_scheduled", "picked_up", "awaiting_completion", "cancelled", "disputed"},
    "pickup_scheduled": {"picked_up", "awaiting_completion", "cancelled", "disputed"},
    "picked_up": {"delivered", "awaiting_completion", "disputed"},
    "out_for_delivery": {"delivered", "awaiting_completion", "disputed"},
    "delivered": {"awaiting_completion", "disputed"},
    "awaiting_completion": {"completed", "disputed"},
    "completed": {"disputed"},
    "cancelled": set(),
    "expired": set(),
    "disputed": set(),
}

FULFILLMENT_READY_STATES = {
    "ready_for_pickup",
    "pickup_scheduled",
    "picked_up",
    "out_for_delivery",
    "delivered",
    "awaiting_completion",
}


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _utc_now_iso() -> str:
    return _utc_now().isoformat()


def _check_rate(user_id: str) -> None:
    now = time.time()
    with _DEAL_LOCK:
        stamps = [t for t in _DEAL_RATE_TS.get(user_id, []) if now - t < 60.0]
        if len(stamps) >= MAX_DEAL_WRITES_PER_MIN:
            raise MarketplaceError("Too many deal requests. Please wait a minute.", 429)
        stamps.append(now)
        _DEAL_RATE_TS[user_id] = stamps


def _record_history(
    conn: sqlite3.Connection,
    deal_id: int,
    prev_status: str,
    new_status: str,
    actor_user_id: str,
    reason: str = "",
    metadata: dict[str, Any] | None = None,
) -> None:
    conn.execute(
        """
        INSERT INTO deal_status_history (
            deal_id, previous_status, new_status, actor_user_id, reason, metadata_json, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (deal_id, prev_status, new_status, actor_user_id, reason, json.dumps(metadata or {}), _utc_now_iso()),
    )


def _record_ledger(
    conn: sqlite3.Connection,
    listing_id: int,
    deal_id: int | None,
    request_id: int | None,
    qty_reserved: float,
    qty_released: float,
    qty_fulfilled: float,
    remaining_stock: float,
    tx_type: str,
    actor_user_id: str,
    notes: str = "",
) -> None:
    conn.execute(
        """
        INSERT INTO inventory_ledger (
            listing_id, deal_id, request_id, qty_reserved_kg, qty_released_kg,
            qty_fulfilled_kg, remaining_stock_kg, transaction_type, actor_user_id, notes, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            listing_id,
            deal_id,
            request_id,
            round(qty_reserved, 3),
            round(qty_released, 3),
            round(qty_fulfilled, 3),
            round(max(0.0, remaining_stock), 3),
            tx_type,
            actor_user_id,
            notes,
            _utc_now_iso(),
        ),
    )


def _partner_display(user_id: str, role: str, users_map: dict[str, dict[str, Any]]) -> dict[str, Any]:
    u = users_map.get(user_id, {})
    name = u.get("full_name") or "Marketplace Partner"
    cat = "Farmer" if role == "farmer" else "Buyer"
    loc = ""
    if role == "farmer" and u.get("farmer_profile"):
        fp = u["farmer_profile"]
        name = fp.get("farm_name") or name
        loc = fp.get("taluk_or_village") or fp.get("district") or ""
    elif role == "buyer" and u.get("buyer_profile"):
        bp = u["buyer_profile"]
        name = bp.get("business_name") or name
        cat = bp.get("buyer_type") or "Buyer"
        loc = bp.get("district") or ""
    return {
        "user_id": user_id,
        "display_name": name,
        "category": cat,
        "approx_location": loc,
        "verification_status": u.get("verification_status", "unverified"),
    }


def _deal_to_dict(
    conn: sqlite3.Connection,
    row: sqlite3.Row,
    users_map: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    farmer_id = str(row["farmer_user_id"])
    buyer_id = str(row["buyer_user_id"])
    qty_kg = float(row["agreed_qty_kg"] or 0)
    price_paise = int(row["agreed_price_per_kg_paise"] or 0)
    f_net = row["estimated_farmer_net_paise"]
    b_tot = row["estimated_buyer_total_paise"]

    hist_rows = conn.execute(
        "SELECT * FROM deal_status_history WHERE deal_id = ? ORDER BY history_id ASC",
        (row["deal_id"],),
    ).fetchall()
    history = [
        {
            "history_id": h["history_id"],
            "previous_status": h["previous_status"],
            "new_status": h["new_status"],
            "actor_user_id": str(h["actor_user_id"]),
            "reason": h["reason"] or "",
            "created_at": h["created_at"],
        }
        for h in hist_rows
    ]

    rating_rows = conn.execute(
        "SELECT rater_user_id, score, review_text, created_at FROM ratings WHERE deal_id = ?",
        (row["deal_id"],),
    ).fetchall()
    ratings_by_user = {
        str(r["rater_user_id"]): {
            "score": int(r["score"]),
            "review_text": r["review_text"] or "",
            "created_at": r["created_at"],
        }
        for r in rating_rows
    }

    dispute_rows = conn.execute(
        "SELECT dispute_id, reporter_user_id, reason_category, description, status, created_at FROM reports_disputes WHERE deal_id = ? ORDER BY dispute_id DESC",
        (row["deal_id"],),
    ).fetchall()

    return {
        "deal_id": row["deal_id"],
        "request_id": row["request_id"],
        "offer_id": row["offer_id"],
        "offer_version": int(row["offer_version"] or 1),
        "listing_id": row["listing_id"],
        "farmer_user_id": farmer_id,
        "buyer_user_id": buyer_id,
        "farmer": _partner_display(farmer_id, "farmer", users_map),
        "buyer": _partner_display(buyer_id, "buyer", users_map),
        "commodity": row["commodity"],
        "variety": row["variety"] or "",
        "quality_grade": row["quality_grade"] or "",
        "agreed_qty_kg": qty_kg,
        "fulfilled_qty_kg": float(row["fulfilled_qty_kg"]) if row["fulfilled_qty_kg"] is not None else None,
        "original_unit": row["original_unit"] or "kg",
        "agreed_price_per_kg_paise": price_paise,
        "agreed_price_per_kg_inr": round(price_paise / 100.0, 2),
        "gross_value_paise": int(row["gross_value_paise"] or 0),
        "gross_value_inr": round((row["gross_value_paise"] or 0) / 100.0, 2),
        "farmer_transport_paise": row["farmer_transport_paise"],
        "farmer_transport_inr": round(row["farmer_transport_paise"] / 100.0, 2)
        if row["farmer_transport_paise"] is not None
        else None,
        "buyer_transport_paise": row["buyer_transport_paise"],
        "buyer_transport_inr": round(row["buyer_transport_paise"] / 100.0, 2)
        if row["buyer_transport_paise"] is not None
        else None,
        "farmer_handling_inr": round((row["farmer_handling_paise"] or 0) / 100.0, 2),
        "buyer_handling_inr": round((row["buyer_handling_paise"] or 0) / 100.0, 2),
        "other_charges_inr": round((row["other_charges_paise"] or 0) / 100.0, 2),
        "has_unknown_costs": bool(row["has_unknown_costs"]),
        "estimated_farmer_net_paise": f_net,
        "estimated_farmer_net_inr": round(f_net / 100.0, 2) if f_net is not None else None,
        "estimated_buyer_total_paise": b_tot,
        "estimated_buyer_total_inr": round(b_tot / 100.0, 2) if b_tot is not None else None,
        "transport_responsibility": row["transport_responsibility"] or "buyer",
        "delivery_preference": row["delivery_preference"] or "either",
        "pickup_schedule_note": row["pickup_schedule_note"] or "",
        "delivery_note": row["delivery_note"] or "",
        "agreed_fulfillment_date": row["agreed_fulfillment_date"] or "",
        "farmer_confirmed": bool(row["farmer_confirmed"]),
        "farmer_confirmed_at": row["farmer_confirmed_at"],
        "buyer_confirmed": bool(row["buyer_confirmed"]),
        "buyer_confirmed_at": row["buyer_confirmed_at"],
        "farmer_handover_confirmed": bool(row["farmer_handover_confirmed"]),
        "buyer_receipt_confirmed": bool(row["buyer_receipt_confirmed"]),
        "reservation_qty_kg": float(row["reservation_qty_kg"] or 0),
        "inventory_reconciled": bool(row["inventory_reconciled"]),
        "status": row["status"],
        "deal_version": int(row["deal_version"] or 1),
        "confirmation_deadline": row["confirmation_deadline"],
        "cancelled_by_user_id": row["cancelled_by_user_id"],
        "cancellation_reason": row["cancellation_reason"] or "",
        "payment_verification_status": row["payment_verification_status"] or "unverified_off_platform",
        "created_at": row["created_at"] or row["updated_at"],
        "confirmed_at": row["confirmed_at"],
        "completed_at": row["completed_at"],
        "updated_at": row["updated_at"],
        "history": history,
        "ratings": ratings_by_user,
        "disputes": [
            {
                "dispute_id": d["dispute_id"],
                "reporter_user_id": str(d["reporter_user_id"]),
                "reason_category": d["reason_category"],
                "description": d["description"],
                "status": d["status"],
                "created_at": d["created_at"],
            }
            for d in dispute_rows
        ],
    }


def expire_stale_deals(conn: sqlite3.Connection) -> None:
    """Expire pending_confirmation deals past confirmation_deadline and release reservations."""
    now_iso = _utc_now_iso()
    stale = conn.execute(
        """
        SELECT * FROM deals
        WHERE status = 'pending_confirmation'
          AND confirmation_deadline IS NOT NULL
          AND confirmation_deadline <= ?
        """,
        (now_iso,),
    ).fetchall()
    for d in stale:
        deal_id = int(d["deal_id"])
        res_qty = float(d["reservation_qty_kg"] or 0)
        if res_qty > 0 and d["listing_id"]:
            conn.execute(
                "UPDATE product_listings SET reserved_qty_kg = MAX(0, reserved_qty_kg - ?), updated_at = ? WHERE listing_id = ?",
                (res_qty, now_iso, int(d["listing_id"])),
            )
            lrow = conn.execute("SELECT available_qty_kg, reserved_qty_kg FROM product_listings WHERE listing_id = ?", (int(d["listing_id"]),)).fetchone()
            rem = (float(lrow["available_qty_kg"] or 0) - float(lrow["reserved_qty_kg"] or 0)) if lrow else 0.0
            _record_ledger(
                conn, int(d["listing_id"]), deal_id, d["request_id"], 0.0, res_qty, 0.0, rem, "deal_expired_release", "system", "Confirmation deadline expired"
            )
        if res_qty > 0 and d["request_id"]:
            conn.execute(
                """
                UPDATE trade_requests
                SET remaining_qty_kg = MIN(requested_qty_kg, remaining_qty_kg + ?),
                    status = CASE WHEN status = 'closed' THEN 'open' ELSE status END,
                    updated_at = ?
                WHERE request_id = ?
                """,
                (res_qty, now_iso, int(d["request_id"])),
            )
        conn.execute(
            "UPDATE deals SET status = 'expired', reservation_qty_kg = 0, updated_at = ? WHERE deal_id = ?",
            (now_iso, deal_id),
        )
        _record_history(conn, deal_id, "pending_confirmation", "expired", "system", "Confirmation deadline elapsed")


def create_deal_from_offer(user: dict[str, Any], offer_id: int, expected_offer_version: int) -> dict[str, Any]:
    actor_id = str(user["user_id"])
    _check_rate(actor_id)
    init_marketplace_schema()
    users_map = _load_users_display()
    conn = get_marketplace_connection()
    now_iso = _utc_now_iso()
    deadline_iso = (_utc_now() + timedelta(hours=48)).isoformat()

    try:
        conn.execute("BEGIN IMMEDIATE")
        expire_stale_marketplace_records(conn)
        expire_stale_deals(conn)

        off = conn.execute("SELECT * FROM trade_offers WHERE offer_id = ?", (offer_id,)).fetchone()
        if not off:
            raise MarketplaceError("Offer not found.", 404)
        if int(off["version"] or 1) != int(expected_offer_version):
            raise MarketplaceError("Offer version mismatch. Refresh to review the latest terms.", 409)

        req = conn.execute("SELECT * FROM trade_requests WHERE request_id = ?", (off["request_id"],)).fetchone()
        if not req:
            raise MarketplaceError("Marketplace request not found.", 404)

        dup = conn.execute(
            "SELECT deal_id FROM deals WHERE offer_id = ? AND status NOT IN ('cancelled', 'expired')",
            (offer_id,),
        ).fetchone()
        if dup:
            raise MarketplaceError(f"An active deal (#{dup['deal_id']}) already exists for this offer.", 409)

        bidder_id = str(off["bidder_user_id"])
        recip_id = str(off["recipient_user_id"])
        if actor_id not in (bidder_id, recip_id):
            raise MarketplaceError("You are not authorized to create a deal from this offer.", 403)
        if off["status"] in ("active", "revised") and actor_id != recip_id:
            raise MarketplaceError("Only the request owner can convert an unselected offer into a deal.", 403)
        if off["status"] not in ("active", "revised", "provisionally_selected"):
            raise MarketplaceError(f"Cannot create deal from offer with status '{off['status']}'.", 409)

        if off["bidder_role"] == "buyer":
            buyer_id, farmer_id = bidder_id, recip_id
        else:
            farmer_id, buyer_id = bidder_id, recip_id

        qty_kg = float(off["offered_qty_kg"] or 0)
        listing_id = off["related_listing_id"] or req["related_listing_id"]

        # Reservation handling: attach existing provisional reservation without double-reserving!
        if off["status"] == "provisionally_selected":
            reserved_kg = float(off["provisional_reserved_kg"] or qty_kg)
        else:
            if req["status"] != "open":
                raise MarketplaceError(f"Request #{req['request_id']} is '{req['status']}' and cannot accept new deals.", 409)
            rem_kg = float(req["remaining_qty_kg"] or 0)
            if qty_kg > rem_kg:
                raise MarketplaceError(
                    f"Cannot allocate {qty_kg:g} kg; only {rem_kg:g} kg remains unallocated on request #{req['request_id']}.",
                    409,
                )
            if listing_id:
                lrow = conn.execute("SELECT * FROM product_listings WHERE listing_id = ?", (int(listing_id),)).fetchone()
                if not lrow or lrow["status"] != "active":
                    raise MarketplaceError("Linked product listing is no longer active.", 409)
                unalloc = float(lrow["available_qty_kg"] or 0) - float(lrow["reserved_qty_kg"] or 0)
                if qty_kg > unalloc:
                    raise MarketplaceError(f"Insufficient listing inventory ({unalloc:g} kg remaining).", 409)
                conn.execute(
                    "UPDATE product_listings SET reserved_qty_kg = reserved_qty_kg + ?, updated_at = ? WHERE listing_id = ?",
                    (qty_kg, now_iso, int(listing_id)),
                )
            new_rem = max(0.0, round(rem_kg - qty_kg, 3))
            new_req_status = "closed" if new_rem <= 0 else "open"
            conn.execute(
                "UPDATE trade_requests SET remaining_qty_kg = ?, status = ?, updated_at = ? WHERE request_id = ?",
                (new_rem, new_req_status, now_iso, int(req["request_id"])),
            )
            conn.execute(
                "UPDATE trade_offers SET status = 'provisionally_selected', provisional_reserved_kg = ?, selected_at = ?, updated_at = ? WHERE offer_id = ?",
                (qty_kg, now_iso, now_iso, offer_id),
            )
            reserved_kg = qty_kg

        payer = str(off["transport_payer"] or "buyer")
        t_paise = off["transport_cost_paise"]
        h_paise = off["handling_cost_paise"]
        o_paise = off["other_charges_paise"]

        f_trans = t_paise if payer == "farmer" else (0 if payer == "buyer" else (t_paise // 2 if t_paise is not None else None))
        b_trans = t_paise if payer == "buyer" else (0 if payer == "farmer" else (t_paise - f_trans if t_paise is not None and f_trans is not None else None))
        f_hand = h_paise if payer == "farmer" else 0
        b_hand = h_paise if payer != "farmer" else 0
        has_unknown = (
            1
            if (
                off["transport_cost_state"] == "unknown"
                or off["handling_cost_state"] == "unknown"
                or off["other_charges_state"] == "unknown"
            )
            else 0
        )

        cur = conn.execute(
            """
            INSERT INTO deals (
                request_id, offer_id, offer_version, listing_id, farmer_user_id, buyer_user_id,
                commodity, variety, quality_grade, quantity_quintals, agreed_price_per_quintal, total_amount,
                agreed_qty_kg, original_unit, agreed_price_per_kg_paise, gross_value_paise,
                farmer_transport_paise, buyer_transport_paise, farmer_handling_paise, buyer_handling_paise,
                other_charges_paise, has_unknown_costs, estimated_farmer_net_paise, estimated_buyer_total_paise,
                transport_responsibility, delivery_preference, agreed_fulfillment_date,
                farmer_confirmed, buyer_confirmed, reservation_qty_kg, status, confirmation_deadline,
                confirmed_at, created_at, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 'pending_confirmation', ?, '', ?, ?)
            """,
            (
                int(off["request_id"]),
                offer_id,
                int(off["version"] or 1),
                listing_id,
                farmer_id,
                buyer_id,
                off["commodity"],
                off["variety"] or "",
                off["quality_grade"] or "",
                round(qty_kg / 100.0, 3),
                round((int(off["price_per_kg_paise"]) * 100) / 100.0, 2),
                round(int(off["gross_value_paise"]) / 100.0, 2),
                qty_kg,
                off["original_unit"] or "kg",
                int(off["price_per_kg_paise"]),
                int(off["gross_value_paise"]),
                f_trans,
                b_trans,
                f_hand,
                b_hand,
                o_paise or 0,
                has_unknown,
                off["estimated_farmer_net_paise"],
                off["estimated_buyer_total_paise"],
                payer,
                off["delivery_preference"] or "either",
                off["proposed_date"] or "",
                reserved_kg,
                deadline_iso,
                now_iso,
                now_iso,
            ),
        )
        deal_id = int(cur.lastrowid)
        _record_history(conn, deal_id, "", "pending_confirmation", actor_id, "Deal created from selected offer")
        if listing_id and off["status"] != "provisionally_selected":
            lrow = conn.execute("SELECT available_qty_kg, reserved_qty_kg FROM product_listings WHERE listing_id = ?", (int(listing_id),)).fetchone()
            rem_stock = (float(lrow["available_qty_kg"] or 0) - float(lrow["reserved_qty_kg"] or 0)) if lrow else 0.0
            _record_ledger(conn, int(listing_id), deal_id, int(req["request_id"]), reserved_kg, 0.0, 0.0, rem_stock, "deal_reserve", actor_id, f"Reserved for Deal #{deal_id}")

        _emit_offer_outbox(conn, "deal_created", int(req["request_id"]), deal_id, farmer_id, "farmer", {"deal_id": deal_id, "commodity": off["commodity"]})
        _emit_offer_outbox(conn, "deal_created", int(req["request_id"]), deal_id, buyer_id, "buyer", {"deal_id": deal_id, "commodity": off["commodity"]})

        deal_row = conn.execute("SELECT * FROM deals WHERE deal_id = ?", (deal_id,)).fetchone()
        conn.commit()
        return _deal_to_dict(conn, deal_row, users_map)
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def list_user_deals(user_id: str, role: str) -> list[dict[str, Any]]:
    init_marketplace_schema()
    users_map = _load_users_display()
    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        expire_stale_deals(conn)
        conn.commit()
        col = "farmer_user_id" if role == "farmer" else "buyer_user_id"
        rows = conn.execute(
            f"SELECT * FROM deals WHERE {col} = ? ORDER BY updated_at DESC, deal_id DESC",
            (user_id,),
        ).fetchall()
        return [_deal_to_dict(conn, r, users_map) for r in rows]
    finally:
        conn.close()


def get_deal_detail(user_id: str, deal_id: int) -> dict[str, Any]:
    init_marketplace_schema()
    users_map = _load_users_display()
    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        expire_stale_deals(conn)
        conn.commit()
        row = conn.execute("SELECT * FROM deals WHERE deal_id = ?", (deal_id,)).fetchone()
        if not row:
            raise MarketplaceError("Deal not found.", 404)
        if user_id not in (str(row["farmer_user_id"]), str(row["buyer_user_id"])):
            raise MarketplaceError("You are not authorized to view this deal.", 403)
        return _deal_to_dict(conn, row, users_map)
    finally:
        conn.close()


def confirm_deal_party(user_id: str, deal_id: int, expected_deal_version: int) -> dict[str, Any]:
    _check_rate(user_id)
    init_marketplace_schema()
    users_map = _load_users_display()
    conn = get_marketplace_connection()
    now_iso = _utc_now_iso()
    try:
        conn.execute("BEGIN IMMEDIATE")
        expire_stale_deals(conn)

        row = conn.execute("SELECT * FROM deals WHERE deal_id = ?", (deal_id,)).fetchone()
        if not row:
            raise MarketplaceError("Deal not found.", 404)
        farmer_id = str(row["farmer_user_id"])
        buyer_id = str(row["buyer_user_id"])
        if user_id not in (farmer_id, buyer_id):
            raise MarketplaceError("You are not authorized to confirm this deal.", 403)
        if row["status"] != "pending_confirmation":
            raise MarketplaceError(f"Deal is '{row['status']}' and cannot be confirmed.", 409)
        if int(row["deal_version"] or 1) != int(expected_deal_version):
            raise MarketplaceError("Deal terms changed (version mismatch). Refresh and review again.", 409)

        is_farmer = user_id == farmer_id
        if is_farmer and row["farmer_confirmed"]:
            raise MarketplaceError("You have already confirmed this deal.", 409)
        if not is_farmer and row["buyer_confirmed"]:
            raise MarketplaceError("You have already confirmed this deal.", 409)

        f_conf = 1 if (is_farmer or row["farmer_confirmed"]) else 0
        b_conf = 1 if ((not is_farmer) or row["buyer_confirmed"]) else 0
        both_confirmed = f_conf == 1 and b_conf == 1
        new_status = "confirmed" if both_confirmed else "pending_confirmation"
        confirmed_at = now_iso if both_confirmed else row["confirmed_at"]

        conn.execute(
            """
            UPDATE deals
            SET farmer_confirmed = ?,
                farmer_confirmed_at = CASE WHEN ? = 1 AND farmer_confirmed_at IS NULL THEN ? ELSE farmer_confirmed_at END,
                buyer_confirmed = ?,
                buyer_confirmed_at = CASE WHEN ? = 1 AND buyer_confirmed_at IS NULL THEN ? ELSE buyer_confirmed_at END,
                status = ?,
                confirmed_at = ?,
                deal_version = deal_version + 1,
                updated_at = ?
            WHERE deal_id = ?
            """,
            (f_conf, f_conf, now_iso, b_conf, b_conf, now_iso, new_status, confirmed_at, now_iso, deal_id),
        )
        _record_history(
            conn,
            deal_id,
            "pending_confirmation",
            new_status,
            user_id,
            "Bilateral confirmation complete" if both_confirmed else ("Farmer confirmed terms" if is_farmer else "Buyer confirmed terms"),
        )

        other_id = buyer_id if is_farmer else farmer_id
        other_role = "buyer" if is_farmer else "farmer"
        if both_confirmed:
            _emit_offer_outbox(conn, "deal_confirmed", int(row["request_id"]), deal_id, farmer_id, "farmer", {"deal_id": deal_id, "commodity": row["commodity"]})
            _emit_offer_outbox(conn, "deal_confirmed", int(row["request_id"]), deal_id, buyer_id, "buyer", {"deal_id": deal_id, "commodity": row["commodity"]})
        else:
            _emit_offer_outbox(
                conn,
                "deal_party_confirmed",
                int(row["request_id"]),
                deal_id,
                other_id,
                other_role,
                {"deal_id": deal_id, "commodity": row["commodity"]},
            )

        updated = conn.execute("SELECT * FROM deals WHERE deal_id = ?", (deal_id,)).fetchone()
        conn.commit()
        return _deal_to_dict(conn, updated, users_map)
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def update_deal_status(
    user_id: str,
    deal_id: int,
    new_status: str,
    note: str = "",
) -> dict[str, Any]:
    _check_rate(user_id)
    init_marketplace_schema()
    users_map = _load_users_display()
    conn = get_marketplace_connection()
    now_iso = _utc_now_iso()
    clean_note = sanitize_text(note, max_len=240)
    try:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT * FROM deals WHERE deal_id = ?", (deal_id,)).fetchone()
        if not row:
            raise MarketplaceError("Deal not found.", 404)
        farmer_id = str(row["farmer_user_id"])
        buyer_id = str(row["buyer_user_id"])
        if user_id not in (farmer_id, buyer_id):
            raise MarketplaceError("You are not authorized to update this deal.", 403)

        cur_status = str(row["status"])
        if new_status not in ALLOWED_TRANSITIONS.get(cur_status, set()) or new_status in ("completed", "cancelled", "expired", "disputed", "confirmed"):
            raise MarketplaceError(f"Transition from '{cur_status}' to '{new_status}' is not permitted here.", 409)

        if new_status in ("preparing_produce", "ready_for_pickup", "out_for_delivery") and user_id != farmer_id:
            raise MarketplaceError("Only the farmer can mark produce preparation or readiness.", 403)

        pickup_note = clean_note if new_status == "pickup_scheduled" else (row["pickup_schedule_note"] or "")
        deliv_note = clean_note if new_status in ("out_for_delivery", "delivered") else (row["delivery_note"] or "")

        conn.execute(
            """
            UPDATE deals
            SET status = ?, pickup_schedule_note = ?, delivery_note = ?, deal_version = deal_version + 1, updated_at = ?
            WHERE deal_id = ?
            """,
            (new_status, pickup_note, deliv_note, now_iso, deal_id),
        )
        _record_history(conn, deal_id, cur_status, new_status, user_id, clean_note or f"Status updated to {new_status}")

        other_id = buyer_id if user_id == farmer_id else farmer_id
        other_role = "buyer" if user_id == farmer_id else "farmer"
        _emit_offer_outbox(
            conn,
            "deal_status_updated",
            int(row["request_id"]),
            deal_id,
            other_id,
            other_role,
            {"deal_id": deal_id, "status": new_status, "commodity": row["commodity"]},
        )

        updated = conn.execute("SELECT * FROM deals WHERE deal_id = ?", (deal_id,)).fetchone()
        conn.commit()
        return _deal_to_dict(conn, updated, users_map)
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def confirm_fulfillment_completion(
    user_id: str,
    deal_id: int,
    fulfilled_qty_kg: float | None = None,
    note: str = "",
) -> dict[str, Any]:
    _check_rate(user_id)
    init_marketplace_schema()
    users_map = _load_users_display()
    conn = get_marketplace_connection()
    now_iso = _utc_now_iso()
    clean_note = sanitize_text(note, max_len=240)
    try:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT * FROM deals WHERE deal_id = ?", (deal_id,)).fetchone()
        if not row:
            raise MarketplaceError("Deal not found.", 404)
        farmer_id = str(row["farmer_user_id"])
        buyer_id = str(row["buyer_user_id"])
        if user_id not in (farmer_id, buyer_id):
            raise MarketplaceError("You are not authorized to complete this deal.", 403)

        cur_status = str(row["status"])
        if cur_status == "completed" or row["inventory_reconciled"]:
            raise MarketplaceError("Deal has already been completed and reconciled.", 409)
        if cur_status not in FULFILLMENT_READY_STATES:
            raise MarketplaceError(
                f"Deal must be ready for pickup or delivered before completion (current status: '{cur_status}').",
                409,
            )

        is_farmer = user_id == farmer_id
        agreed_qty = float(row["agreed_qty_kg"] or 0)
        final_qty = float(fulfilled_qty_kg) if fulfilled_qty_kg is not None else float(row["fulfilled_qty_kg"] or agreed_qty)
        if final_qty <= 0 or final_qty > agreed_qty * 1.1:
            raise MarketplaceError("Fulfilled quantity must be positive and within agreed tolerance.", 422)

        # If quantity changed from agreed/previous, require counterparty re-confirmation
        qty_changed = row["fulfilled_qty_kg"] is not None and abs(final_qty - float(row["fulfilled_qty_kg"])) > 0.001
        f_hand = 1 if (is_farmer or (row["farmer_handover_confirmed"] and not qty_changed)) else 0
        b_rec = 1 if ((not is_farmer) or (row["buyer_receipt_confirmed"] and not qty_changed)) else 0

        both_done = f_hand == 1 and b_rec == 1
        new_status = "completed" if both_done else "awaiting_completion"
        completed_at = now_iso if both_done else None

        reconciled = 0
        if both_done:
            reconciled = 1
            res_qty = float(row["reservation_qty_kg"] or 0)
            if row["listing_id"]:
                lid = int(row["listing_id"])
                conn.execute(
                    """
                    UPDATE product_listings
                    SET available_qty_kg = MAX(0, available_qty_kg - ?),
                        reserved_qty_kg = MAX(0, reserved_qty_kg - ?),
                        status = CASE WHEN MAX(0, available_qty_kg - ?) <= 0 THEN 'unavailable' ELSE status END,
                        updated_at = ?
                    WHERE listing_id = ?
                    """,
                    (final_qty, res_qty, final_qty, now_iso, lid),
                )
                lrow = conn.execute("SELECT available_qty_kg, reserved_qty_kg FROM product_listings WHERE listing_id = ?", (lid,)).fetchone()
                rem_stock = (float(lrow["available_qty_kg"] or 0) - float(lrow["reserved_qty_kg"] or 0)) if lrow else 0.0
                _record_ledger(
                    conn, lid, deal_id, row["request_id"], 0.0, res_qty, final_qty, rem_stock, "deal_fulfilled", user_id, f"Completed Deal #{deal_id}"
                )

        conn.execute(
            """
            UPDATE deals
            SET farmer_handover_confirmed = ?,
                buyer_receipt_confirmed = ?,
                fulfilled_qty_kg = ?,
                status = ?,
                inventory_reconciled = ?,
                completed_at = COALESCE(?, completed_at),
                deal_version = deal_version + 1,
                updated_at = ?
            WHERE deal_id = ?
            """,
            (f_hand, b_rec, final_qty, new_status, reconciled, completed_at, now_iso, deal_id),
        )
        _record_history(
            conn,
            deal_id,
            cur_status,
            new_status,
            user_id,
            clean_note or ("Both handover and receipt confirmed" if both_done else ("Farmer confirmed handover" if is_farmer else "Buyer confirmed receipt")),
        )

        if both_done:
            _emit_offer_outbox(conn, "deal_completed", int(row["request_id"]), deal_id, farmer_id, "farmer", {"deal_id": deal_id, "commodity": row["commodity"]})
            _emit_offer_outbox(conn, "deal_completed", int(row["request_id"]), deal_id, buyer_id, "buyer", {"deal_id": deal_id, "commodity": row["commodity"]})
        else:
            other_id = buyer_id if is_farmer else farmer_id
            other_role = "buyer" if is_farmer else "farmer"
            _emit_offer_outbox(conn, "deal_completion_requested", int(row["request_id"]), deal_id, other_id, other_role, {"deal_id": deal_id, "commodity": row["commodity"]})

        updated = conn.execute("SELECT * FROM deals WHERE deal_id = ?", (deal_id,)).fetchone()
        conn.commit()
        return _deal_to_dict(conn, updated, users_map)
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def cancel_deal(user_id: str, deal_id: int, reason: str) -> dict[str, Any]:
    _check_rate(user_id)
    init_marketplace_schema()
    clean_reason = sanitize_text(reason, max_len=240)
    if not clean_reason:
        raise MarketplaceError("Cancellation reason is required.", 422)
    users_map = _load_users_display()
    conn = get_marketplace_connection()
    now_iso = _utc_now_iso()
    try:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT * FROM deals WHERE deal_id = ?", (deal_id,)).fetchone()
        if not row:
            raise MarketplaceError("Deal not found.", 404)
        farmer_id = str(row["farmer_user_id"])
        buyer_id = str(row["buyer_user_id"])
        if user_id not in (farmer_id, buyer_id):
            raise MarketplaceError("You are not authorized to cancel this deal.", 403)

        cur_status = str(row["status"])
        if cur_status in ("completed", "disputed", "cancelled", "expired"):
            raise MarketplaceError(f"Cannot cancel a deal with status '{cur_status}'.", 409)
        if cur_status in ("picked_up", "out_for_delivery", "delivered", "awaiting_completion"):
            raise MarketplaceError("Produce transfer has already begun. Raise a dispute or reconcile instead of cancelling.", 409)

        res_qty = float(row["reservation_qty_kg"] or 0)
        if res_qty > 0 and row["listing_id"]:
            lid = int(row["listing_id"])
            conn.execute(
                "UPDATE product_listings SET reserved_qty_kg = MAX(0, reserved_qty_kg - ?), updated_at = ? WHERE listing_id = ?",
                (res_qty, now_iso, lid),
            )
            lrow = conn.execute("SELECT available_qty_kg, reserved_qty_kg FROM product_listings WHERE listing_id = ?", (lid,)).fetchone()
            rem_stock = (float(lrow["available_qty_kg"] or 0) - float(lrow["reserved_qty_kg"] or 0)) if lrow else 0.0
            _record_ledger(conn, lid, deal_id, row["request_id"], 0.0, res_qty, 0.0, rem_stock, "deal_cancel_release", user_id, clean_reason)

        if res_qty > 0 and row["request_id"]:
            conn.execute(
                """
                UPDATE trade_requests
                SET remaining_qty_kg = MIN(requested_qty_kg, remaining_qty_kg + ?),
                    status = CASE WHEN status = 'closed' THEN 'open' ELSE status END,
                    updated_at = ?
                WHERE request_id = ?
                """,
                (res_qty, now_iso, int(row["request_id"])),
            )

        conn.execute(
            """
            UPDATE deals
            SET status = 'cancelled', reservation_qty_kg = 0, cancelled_by_user_id = ?,
                cancellation_reason = ?, deal_version = deal_version + 1, updated_at = ?
            WHERE deal_id = ?
            """,
            (user_id, clean_reason, now_iso, deal_id),
        )
        _record_history(conn, deal_id, cur_status, "cancelled", user_id, clean_reason)

        other_id = buyer_id if user_id == farmer_id else farmer_id
        other_role = "buyer" if user_id == farmer_id else "farmer"
        _emit_offer_outbox(conn, "deal_cancelled", int(row["request_id"]), deal_id, other_id, other_role, {"deal_id": deal_id, "commodity": row["commodity"]})

        updated = conn.execute("SELECT * FROM deals WHERE deal_id = ?", (deal_id,)).fetchone()
        conn.commit()
        return _deal_to_dict(conn, updated, users_map)
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def submit_deal_rating(
    user_id: str,
    deal_id: int,
    score: int,
    review_text: str = "",
    product_quality_rating: int = 5,
    communication_rating: int = 5,
    reliability_rating: int = 5,
    fulfillment_rating: int = 5,
) -> dict[str, Any]:
    init_marketplace_schema()
    if not (1 <= int(score) <= 5):
        raise MarketplaceError("Rating score must be between 1 and 5.", 422)
    conn = get_marketplace_connection()
    now_iso = _utc_now_iso()
    try:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT * FROM deals WHERE deal_id = ?", (deal_id,)).fetchone()
        if not row:
            raise MarketplaceError("Deal not found.", 404)
        farmer_id = str(row["farmer_user_id"])
        buyer_id = str(row["buyer_user_id"])
        if user_id not in (farmer_id, buyer_id):
            raise MarketplaceError("Only deal participants can submit a rating.", 403)
        if row["status"] != "completed":
            raise MarketplaceError("Ratings can only be submitted after a deal is completed.", 409)

        ratee_id = buyer_id if user_id == farmer_id else farmer_id
        if ratee_id == user_id:
            raise MarketplaceError("You cannot rate yourself.", 422)

        dup = conn.execute(
            "SELECT rating_id FROM ratings WHERE deal_id = ? AND rater_user_id = ?",
            (deal_id, user_id),
        ).fetchone()
        if dup:
            raise MarketplaceError("You have already rated this completed deal.", 409)

        cur = conn.execute(
            """
            INSERT INTO ratings (
                deal_id, rater_user_id, ratee_user_id, score, review_text,
                product_quality_rating, communication_rating, reliability_rating, fulfillment_rating,
                moderation_status, reported_flag, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', 0, ?)
            """,
            (
                deal_id,
                user_id,
                ratee_id,
                int(score),
                sanitize_text(review_text, max_len=500),
                max(1, min(5, int(product_quality_rating))),
                max(1, min(5, int(communication_rating))),
                max(1, min(5, int(reliability_rating))),
                max(1, min(5, int(fulfillment_rating))),
                now_iso,
            ),
        )
        conn.commit()
        return {"rating_id": int(cur.lastrowid), "deal_id": deal_id, "score": int(score)}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def get_user_rating_summary(target_user_id: str) -> dict[str, Any]:
    init_marketplace_schema()
    conn = get_marketplace_connection()
    try:
        agg = conn.execute(
            """
            SELECT COUNT(*) AS cnt, AVG(score) AS avg_score
            FROM ratings
            WHERE ratee_user_id = ? AND moderation_status = 'published'
            """,
            (target_user_id,),
        ).fetchone()
        rows = conn.execute(
            """
            SELECT rating_id, deal_id, score, review_text, created_at
            FROM ratings
            WHERE ratee_user_id = ? AND moderation_status = 'published'
            ORDER BY rating_id DESC LIMIT 20
            """,
            (target_user_id,),
        ).fetchall()
        return {
            "user_id": target_user_id,
            "total_reviews": int(agg["cnt"] or 0),
            "average_rating": round(float(agg["avg_score"]), 2) if agg["avg_score"] is not None else None,
            "reviews": [
                {
                    "rating_id": r["rating_id"],
                    "deal_id": r["deal_id"],
                    "score": int(r["score"]),
                    "review_text": r["review_text"] or "",
                    "created_at": r["created_at"],
                }
                for r in rows
            ],
        }
    finally:
        conn.close()


def raise_deal_dispute(
    user_id: str,
    deal_id: int,
    reason_category: str,
    description: str,
) -> dict[str, Any]:
    init_marketplace_schema()
    clean_cat = sanitize_text(reason_category, max_len=80)
    clean_desc = sanitize_text(description, max_len=800)
    if not clean_cat or not clean_desc:
        raise MarketplaceError("Dispute category and description are required.", 422)

    conn = get_marketplace_connection()
    now_iso = _utc_now_iso()
    try:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT * FROM deals WHERE deal_id = ?", (deal_id,)).fetchone()
        if not row:
            raise MarketplaceError("Deal not found.", 404)
        farmer_id = str(row["farmer_user_id"])
        buyer_id = str(row["buyer_user_id"])
        if user_id not in (farmer_id, buyer_id):
            raise MarketplaceError("Only deal participants can raise a dispute.", 403)

        reported_id = buyer_id if user_id == farmer_id else farmer_id
        cur = conn.execute(
            """
            INSERT INTO reports_disputes (
                deal_id, listing_id, reporter_user_id, reported_user_id,
                reason_category, description, status, created_at, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?)
            """,
            (deal_id, row["listing_id"], user_id, reported_id, clean_cat, clean_desc, now_iso, now_iso),
        )
        cur_status = str(row["status"])
        if cur_status not in ("disputed", "cancelled", "expired"):
            conn.execute(
                "UPDATE deals SET status = 'disputed', deal_version = deal_version + 1, updated_at = ? WHERE deal_id = ?",
                (now_iso, deal_id),
            )
            _record_history(conn, deal_id, cur_status, "disputed", user_id, f"Dispute raised: {clean_cat}")

        other_role = "buyer" if user_id == farmer_id else "farmer"
        _emit_offer_outbox(conn, "deal_disputed", int(row["request_id"]), deal_id, reported_id, other_role, {"deal_id": deal_id, "commodity": row["commodity"]})
        conn.commit()
        return {"dispute_id": int(cur.lastrowid), "deal_id": deal_id, "status": "open"}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
