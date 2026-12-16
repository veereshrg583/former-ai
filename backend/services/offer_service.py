"""Phase 7 Live Bidding, Competitive Offers, Smart Ranking, Revisions, and Atomic Provisional Selection."""

from __future__ import annotations

import json
import sqlite3
import threading
import time
import uuid
from datetime import datetime, timezone
from typing import Any

from services.auth_service import _init_auth_db
from services.marketplace_schema import get_marketplace_connection, init_marketplace_schema
from services.marketplace_service import (
    MarketplaceError,
    expire_stale_marketplace_records,
    inr_to_paise,
    sanitize_text,
    to_kilograms,
)

VALID_COST_STATES = ("known", "none", "unknown", "estimated")
VALID_PAYERS = ("farmer", "buyer", "split")

_OFFER_RATE_LOCK = threading.Lock()
_OFFER_WRITE_TS: dict[str, list[float]] = {}
MAX_OFFER_WRITES_PER_MIN = 40


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def check_offer_rate_limit(user_id: str) -> None:
    now = time.time()
    with _OFFER_RATE_LOCK:
        stamps = [t for t in _OFFER_WRITE_TS.get(user_id, []) if now - t < 60.0]
        if len(stamps) >= MAX_OFFER_WRITES_PER_MIN:
            raise MarketplaceError("Too many offer requests. Please wait a minute.", 429)
        stamps.append(now)
        _OFFER_WRITE_TS[user_id] = stamps


def _parse_cost(amount_inr: float | None, state: str | None) -> tuple[int | None, str]:
    st = str(state or ("unknown" if amount_inr is None else "known")).strip().lower()
    if st not in VALID_COST_STATES:
        raise MarketplaceError("Cost state must be 'known', 'none', 'unknown', or 'estimated'.", 422)
    if st == "unknown":
        return None, "unknown"
    if st == "none":
        return 0, "none"
    if amount_inr is None or float(amount_inr) < 0:
        raise MarketplaceError("Known/estimated expense cannot be negative.", 422)
    return int(round(float(amount_inr) * 100)), st


def _compute_financials(
    price_per_kg_paise: int,
    offered_qty_kg: float,
    transport_paise: int | None,
    transport_state: str,
    transport_payer: str,
    handling_paise: int | None,
    handling_state: str,
    other_paise: int | None,
    other_state: str,
) -> tuple[int, int | None, int | None]:
    """Compute gross value, estimated farmer net proceeds, and estimated buyer total cost in integer paise.
    Unknown costs paid by a party result in None (never silently treated as 0).
    """
    gross = int(round(price_per_kg_paise * offered_qty_kg))

    # Transport split
    if transport_payer == "farmer":
        f_trans = transport_paise
        b_trans = 0
    elif transport_payer == "buyer":
        f_trans = 0
        b_trans = transport_paise
    else:  # split 50/50
        f_trans = (transport_paise // 2) if transport_paise is not None else None
        b_trans = (transport_paise - f_trans) if (transport_paise is not None and f_trans is not None) else None

    # Handling & other charges: paid by farmer when farmer delivers, or by buyer when buyer picks up/pays
    # Use explicit state: if unknown, mark affected estimate as incomplete (None)
    if f_trans is None or (transport_payer == "farmer" and (handling_paise is None or other_paise is None)):
        farmer_net = None
    else:
        f_hand = handling_paise if (transport_payer == "farmer" and handling_paise is not None) else 0
        f_oth = other_paise if (transport_payer == "farmer" and other_paise is not None) else 0
        farmer_net = gross - f_trans - f_hand - f_oth

    if b_trans is None or (transport_payer != "farmer" and (handling_paise is None or other_paise is None)):
        buyer_total = None
    else:
        b_hand = handling_paise if (transport_payer != "farmer" and handling_paise is not None) else 0
        b_oth = other_paise if (transport_payer != "farmer" and other_paise is not None) else 0
        buyer_total = gross + b_trans + b_hand + b_oth

    return gross, farmer_net, buyer_total


def _load_users_display() -> dict[str, dict[str, Any]]:
    conn = _init_auth_db()
    try:
        users = conn.execute("SELECT user_id, full_name, verification_status FROM users").fetchall()
        f_profs = {
            r["user_id"]: dict(r)
            for r in conn.execute("SELECT user_id, farm_name, district, taluk_or_village FROM farmer_profiles").fetchall()
        }
        b_profs = {
            r["user_id"]: dict(r)
            for r in conn.execute("SELECT user_id, business_name, buyer_type, district FROM buyer_profiles").fetchall()
        }
        out: dict[str, dict[str, Any]] = {}
        for u in users:
            uid = str(u["user_id"])
            out[uid] = {
                "full_name": u["full_name"],
                "verification_status": u["verification_status"] or "unverified",
                "farmer_profile": f_profs.get(uid),
                "buyer_profile": b_profs.get(uid),
            }
        return out
    finally:
        conn.close()


def _emit_offer_outbox(
    conn: sqlite3.Connection,
    event_type: str,
    request_id: int,
    offer_id: int,
    recipient_user_id: str,
    recipient_role: str,
    payload: dict[str, Any] | None = None,
) -> None:
    conn.execute(
        """
        INSERT INTO matching_events_outbox (
            event_id, event_type, request_id, match_id, recipient_user_id, recipient_role,
            payload_json, processed, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
        """,
        (
            uuid.uuid4().hex,
            event_type,
            request_id,
            offer_id,
            recipient_user_id,
            recipient_role,
            json.dumps(payload or {}),
            _utc_now_iso(),
        ),
    )


def _offer_row_to_dict(row: sqlite3.Row, users_map: dict[str, dict[str, Any]] | None = None) -> dict[str, Any]:
    bidder_id = str(row["bidder_user_id"])
    bidder_role = str(row["bidder_role"])
    uinfo = (users_map or {}).get(bidder_id, {})
    display_name = uinfo.get("full_name", "Marketplace Partner")
    category = "Farmer" if bidder_role == "farmer" else "Buyer"
    approx_loc = ""
    if bidder_role == "farmer" and uinfo.get("farmer_profile"):
        fp = uinfo["farmer_profile"]
        display_name = fp.get("farm_name") or display_name
        approx_loc = fp.get("taluk_or_village") or fp.get("district") or ""
    elif bidder_role == "buyer" and uinfo.get("buyer_profile"):
        bp = uinfo["buyer_profile"]
        display_name = bp.get("business_name") or display_name
        category = bp.get("buyer_type") or "Buyer"
        approx_loc = bp.get("district") or ""

    qty_kg = float(row["offered_qty_kg"] or 0)
    price_paise = int(row["price_per_kg_paise"] or 0)
    f_net = row["estimated_farmer_net_paise"]
    b_tot = row["estimated_buyer_total_paise"]

    return {
        "offer_id": row["offer_id"],
        "request_id": row["request_id"],
        "match_id": row["match_id"],
        "bidder_user_id": bidder_id,
        "recipient_user_id": row["recipient_user_id"],
        "bidder_role": bidder_role,
        "bidder_display_name": display_name,
        "bidder_category": category,
        "bidder_location": approx_loc,
        "bidder_verification_status": uinfo.get("verification_status", "unverified"),
        "related_listing_id": row["related_listing_id"],
        "commodity": row["commodity"],
        "variety": row["variety"] or "",
        "quality_grade": row["quality_grade"] or "",
        "harvest_date": row["harvest_date"] or "",
        "offered_qty_kg": qty_kg,
        "original_unit": row["original_unit"] or "kg",
        "price_per_kg_paise": price_paise,
        "price_per_kg_inr": round(price_paise / 100.0, 2),
        "gross_value_paise": int(row["gross_value_paise"] or 0),
        "gross_value_inr": round((row["gross_value_paise"] or 0) / 100.0, 2),
        "transport_cost_paise": row["transport_cost_paise"],
        "transport_cost_inr": round(row["transport_cost_paise"] / 100.0, 2) if row["transport_cost_paise"] is not None else None,
        "transport_cost_state": row["transport_cost_state"],
        "transport_payer": row["transport_payer"],
        "handling_cost_paise": row["handling_cost_paise"],
        "handling_cost_inr": round(row["handling_cost_paise"] / 100.0, 2) if row["handling_cost_paise"] is not None else None,
        "handling_cost_state": row["handling_cost_state"],
        "other_charges_paise": row["other_charges_paise"],
        "other_charges_inr": round(row["other_charges_paise"] / 100.0, 2) if row["other_charges_paise"] is not None else None,
        "other_charges_state": row["other_charges_state"],
        "estimated_farmer_net_paise": f_net,
        "estimated_farmer_net_inr": round(f_net / 100.0, 2) if f_net is not None else None,
        "estimated_buyer_total_paise": b_tot,
        "estimated_buyer_total_inr": round(b_tot / 100.0, 2) if b_tot is not None else None,
        "delivery_preference": row["delivery_preference"],
        "proposed_date": row["proposed_date"] or "",
        "message": row["message"] or "",
        "expires_at": row["expires_at"],
        "status": row["status"],
        "version": int(row["version"] or 1),
        "selected_at": row["selected_at"],
        "provisional_reserved_kg": float(row["provisional_reserved_kg"] or 0),
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def _record_revision(conn: sqlite3.Connection, row: sqlite3.Row) -> None:
    conn.execute(
        """
        INSERT INTO trade_offer_revisions (
            offer_id, version, price_per_kg_paise, offered_qty_kg,
            transport_cost_paise, transport_cost_state, transport_payer,
            handling_cost_paise, handling_cost_state, other_charges_paise,
            estimated_farmer_net_paise, estimated_buyer_total_paise,
            delivery_preference, proposed_date, expires_at, message,
            status_at_revision, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            row["offer_id"],
            row["version"],
            row["price_per_kg_paise"],
            row["offered_qty_kg"],
            row["transport_cost_paise"],
            row["transport_cost_state"],
            row["transport_payer"],
            row["handling_cost_paise"],
            row["handling_cost_state"],
            row["other_charges_paise"],
            row["estimated_farmer_net_paise"],
            row["estimated_buyer_total_paise"],
            row["delivery_preference"],
            row["proposed_date"],
            row["expires_at"],
            row["message"],
            row["status"],
            _utc_now_iso(),
        ),
    )


def submit_offer(user: dict[str, Any], payload: dict[str, Any]) -> dict[str, Any]:
    bidder_id = str(user["user_id"])
    bidder_role = str(user["active_role"])
    check_offer_rate_limit(bidder_id)
    init_marketplace_schema()

    request_id = int(payload["request_id"])
    unit = sanitize_text(payload.get("unit") or "kg", 20).lower()
    offered_qty_kg = to_kilograms(float(payload.get("quantity") or 0), unit)
    price_paise = inr_to_paise(float(payload.get("price_per_kg_inr") or 0))

    transport_payer = sanitize_text(payload.get("transport_payer") or "buyer", 20).lower()
    if transport_payer not in VALID_PAYERS:
        raise MarketplaceError("Transport payer must be 'farmer', 'buyer', or 'split'.", 422)

    t_paise, t_state = _parse_cost(payload.get("transport_cost_inr"), payload.get("transport_cost_state"))
    h_paise, h_state = _parse_cost(payload.get("handling_cost_inr"), payload.get("handling_cost_state") or "none")
    o_paise, o_state = _parse_cost(payload.get("other_charges_inr"), payload.get("other_charges_state") or "none")

    gross_paise, f_net_paise, b_tot_paise = _compute_financials(
        price_paise, offered_qty_kg, t_paise, t_state, transport_payer, h_paise, h_state, o_paise, o_state
    )

    idem_key = sanitize_text(payload.get("idempotency_key"), 80) or None
    now_iso = _utc_now_iso()
    users_map = _load_users_display()

    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        expire_stale_marketplace_records(conn)

        if idem_key:
            dup = conn.execute(
                "SELECT * FROM trade_offers WHERE bidder_user_id = ? AND idempotency_key = ?",
                (bidder_id, idem_key),
            ).fetchone()
            if dup:
                conn.commit()
                return _offer_row_to_dict(dup, users_map)

        req_row = conn.execute("SELECT * FROM trade_requests WHERE request_id = ?", (request_id,)).fetchone()
        if not req_row:
            raise MarketplaceError("Marketplace request not found.", 404)
        if req_row["status"] != "open":
            raise MarketplaceError(f"Cannot submit offer for a request with status '{req_row['status']}'.", 409)

        req_owner_id = str(req_row["creator_user_id"])
        if req_owner_id == bidder_id:
            raise MarketplaceError("You cannot submit an offer on your own request.", 403)

        expected_bidder_role = "buyer" if req_row["request_type"] == "sell" else "farmer"
        if bidder_role != expected_bidder_role:
            raise MarketplaceError(f"Active '{expected_bidder_role}' role required to bid on this request.", 403)

        # Blocked check
        blk = conn.execute(
            "SELECT 1 FROM blocked_users WHERE (blocker_user_id = ? AND blocked_user_id = ?) OR (blocker_user_id = ? AND blocked_user_id = ?)",
            (req_owner_id, bidder_id, bidder_id, req_owner_id),
        ).fetchone()
        if blk:
            raise MarketplaceError("Not eligible to submit an offer on this request.", 403)

        # Eligibility check: must have an active match OR be responding to a direct inquiry
        match_row = conn.execute(
            "SELECT match_id, status FROM match_records WHERE request_id = ? AND matched_user_id = ? AND matched_role = ?",
            (request_id, bidder_id, bidder_role),
        ).fetchone()
        is_direct_target = str(req_row["target_farmer_user_id"] or "") == bidder_id
        if (not match_row or match_row["status"] != "matched") and not is_direct_target:
            raise MarketplaceError("Only matched eligible participants can submit offers on this request.", 403)

        # Quantity checks
        if bidder_role == "farmer" and not bool(req_row["allow_partial_fulfillment"]):
            if offered_qty_kg < float(req_row["requested_qty_kg"] or 0):
                raise MarketplaceError("Buyer requires full quantity fulfillment (partial offers disabled).", 422)

        related_listing_id = payload.get("related_listing_id")
        if related_listing_id is not None:
            lrow = conn.execute("SELECT * FROM product_listings WHERE listing_id = ?", (int(related_listing_id),)).fetchone()
            if not lrow or str(lrow["farmer_user_id"]) != bidder_id or lrow["status"] != "active":
                raise MarketplaceError("Invalid or inactive linked product listing.", 422)
            unallocated = float(lrow["available_qty_kg"] or 0) - float(lrow["reserved_qty_kg"] or 0)
            if offered_qty_kg > unallocated:
                raise MarketplaceError(f"Offered quantity exceeds available listing stock ({unallocated:.2f} kg).", 422)
            if offered_qty_kg < float(lrow["min_order_qty_kg"] or 1.0):
                raise MarketplaceError("Offered quantity is below listing minimum order.", 422)

        cur = conn.execute(
            """
            INSERT INTO trade_offers (
                request_id, match_id, bidder_user_id, recipient_user_id, bidder_role,
                related_listing_id, commodity, variety, quality_grade, harvest_date,
                offered_qty_kg, quantity_quintals, original_unit,
                price_per_kg_paise, offered_price_per_quintal, gross_value_paise,
                transport_cost_paise, transport_cost_estimate, transport_cost_state, transport_payer,
                handling_cost_paise, handling_cost_state, other_charges_paise, other_charges_state,
                estimated_farmer_net_paise, estimated_buyer_total_paise,
                delivery_preference, proposed_date, message, expires_at,
                status, version, idempotency_key, created_at, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 1, ?, ?, ?)
            """,
            (
                request_id,
                match_row["match_id"] if match_row else None,
                bidder_id,
                req_owner_id,
                bidder_role,
                int(related_listing_id) if related_listing_id is not None else None,
                str(req_row["commodity"]),
                sanitize_text(payload.get("variety") or req_row["variety"], 80),
                sanitize_text(payload.get("quality_grade") or req_row["quality_grade"], 60),
                sanitize_text(payload.get("harvest_date"), 20),
                offered_qty_kg,
                round(offered_qty_kg / 100.0, 4),
                unit,
                price_paise,
                round((price_paise / 100.0) * 100.0, 2),
                gross_paise,
                t_paise,
                round((t_paise or 0) / 100.0, 2),
                t_state,
                transport_payer,
                h_paise,
                h_state,
                o_paise,
                o_state,
                f_net_paise,
                b_tot_paise,
                sanitize_text(payload.get("delivery_preference") or "either", 20),
                sanitize_text(payload.get("proposed_date"), 20),
                sanitize_text(payload.get("message"), 500),
                sanitize_text(payload.get("expires_at"), 20) or None,
                idem_key,
                now_iso,
                now_iso,
            ),
        )
        offer_id = cur.lastrowid
        row = conn.execute("SELECT * FROM trade_offers WHERE offer_id = ?", (offer_id,)).fetchone()
        _record_revision(conn, row)
        recipient_role = "farmer" if req_row["request_type"] == "sell" else "buyer"
        _emit_offer_outbox(
            conn,
            "offer_received",
            request_id,
            offer_id,
            req_owner_id,
            recipient_role,
            {"commodity": str(req_row["commodity"]), "price_inr": round(price_paise / 100.0, 2), "qty_kg": offered_qty_kg},
        )
        conn.commit()
        return _offer_row_to_dict(row, users_map)
    finally:
        conn.close()


def rank_offers_for_request(req_row: sqlite3.Row, offer_dicts: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Deterministic smart ranking:
    - Farmer (request_type == 'sell'): maximize estimated_farmer_net_paise.
    - Buyer (request_type == 'buy'): minimize estimated_buyer_total_paise.
    - Separate complete-cost full-quantity offers from partial or incomplete-cost offers.
    """
    req_type = str(req_row["request_type"])
    req_qty_kg = float(req_row["requested_qty_kg"] or 0)

    def _enrich(o: dict[str, Any]) -> dict[str, Any]:
        is_full = o["offered_qty_kg"] >= req_qty_kg and req_qty_kg > 0
        primary_metric = o["estimated_farmer_net_paise"] if req_type == "sell" else o["estimated_buyer_total_paise"]
        has_unknown = primary_metric is None
        return {
            **o,
            "fulfillment_type": "full" if is_full else "partial",
            "has_unknown_costs": has_unknown,
            "effective_per_kg_inr": round((primary_metric / 100.0) / o["offered_qty_kg"], 2)
            if (primary_metric is not None and o["offered_qty_kg"] > 0)
            else None,
            "rank": 0,
            "is_best_recommended": False,
        }

    enriched = [_enrich(o) for o in offer_dicts]
    active_pool = [o for o in enriched if o["status"] in ("active", "revised", "provisionally_selected")]

    def _sort_key(o: dict[str, Any]) -> tuple:
        is_active = o["status"] in ("active", "revised", "provisionally_selected")
        is_full = o["fulfillment_type"] == "full"
        metric = o["estimated_farmer_net_paise"] if req_type == "sell" else o["estimated_buyer_total_paise"]
        has_metric = metric is not None
        val = (-metric if req_type == "sell" else metric) if metric is not None else 10**15
        return (0 if is_active else 1, 0 if is_full else 1, 0 if has_metric else 1, val)

    enriched.sort(key=_sort_key)

    best_candidate = next(
        (o for o in enriched if o["status"] in ("active", "revised") and o["fulfillment_type"] == "full" and not o["has_unknown_costs"]),
        None,
    ) or next(
        (o for o in enriched if o["status"] in ("active", "revised") and not o["has_unknown_costs"]),
        None,
    )

    for idx, o in enumerate(enriched, start=1):
        o["rank"] = idx
        if best_candidate and o["offer_id"] == best_candidate["offer_id"]:
            o["is_best_recommended"] = True
    return enriched


def list_offers_for_request(user: dict[str, Any], request_id: int) -> dict[str, Any]:
    init_marketplace_schema()
    users_map = _load_users_display()
    conn = get_marketplace_connection()
    try:
        req_row = conn.execute("SELECT * FROM trade_requests WHERE request_id = ?", (request_id,)).fetchone()
        if not req_row:
            raise MarketplaceError("Request not found.", 404)
        if str(req_row["creator_user_id"]) != str(user["user_id"]):
            raise MarketplaceError("Only the request owner can view all competing offers.", 403)

        rows = conn.execute(
            "SELECT * FROM trade_offers WHERE request_id = ? ORDER BY updated_at DESC",
            (request_id,),
        ).fetchall()
        dicts = [_offer_row_to_dict(r, users_map) for r in rows]
        ranked = rank_offers_for_request(req_row, dicts)
        return {
            "request_id": request_id,
            "request_type": req_row["request_type"],
            "commodity": req_row["commodity"],
            "requested_qty_kg": float(req_row["requested_qty_kg"] or 0),
            "remaining_qty_kg": float(req_row["remaining_qty_kg"] or 0),
            "request_status": req_row["status"],
            "offers": ranked,
        }
    finally:
        conn.close()


def list_user_offers(user_id: str, role: str) -> dict[str, Any]:
    init_marketplace_schema()
    users_map = _load_users_display()
    conn = get_marketplace_connection()
    try:
        received_rows = conn.execute(
            """
            SELECT o.*, r.request_type, r.requested_qty_kg
            FROM trade_offers o
            JOIN trade_requests r ON r.request_id = o.request_id
            WHERE o.recipient_user_id = ?
              AND ((r.request_type = 'sell' AND ? = 'farmer') OR (r.request_type = 'buy' AND ? = 'buyer'))
            ORDER BY o.updated_at DESC
            """,
            (user_id, role, role),
        ).fetchall()

        sent_rows = conn.execute(
            "SELECT * FROM trade_offers WHERE bidder_user_id = ? AND bidder_role = ? ORDER BY updated_at DESC",
            (user_id, role),
        ).fetchall()

        return {
            "received": [_offer_row_to_dict(r, users_map) for r in received_rows],
            "sent": [_offer_row_to_dict(r, users_map) for r in sent_rows],
        }
    finally:
        conn.close()


def revise_offer(user: dict[str, Any], offer_id: int, payload: dict[str, Any]) -> dict[str, Any]:
    bidder_id = str(user["user_id"])
    check_offer_rate_limit(bidder_id)
    init_marketplace_schema()
    users_map = _load_users_display()
    conn = get_marketplace_connection()
    now_iso = _utc_now_iso()
    try:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT * FROM trade_offers WHERE offer_id = ?", (offer_id,)).fetchone()
        if not row:
            raise MarketplaceError("Offer not found.", 404)
        if str(row["bidder_user_id"]) != bidder_id:
            raise MarketplaceError("Only the offer sender can revise this offer.", 403)
        if row["status"] not in ("active", "revised"):
            raise MarketplaceError(f"Cannot revise an offer with status '{row['status']}'.", 409)
        if "expected_version" in payload and payload["expected_version"] is not None:
            if int(payload["expected_version"]) != int(row["version"]):
                raise MarketplaceError("Offer version conflict. Refresh before revising.", 409)

        unit = sanitize_text(payload.get("unit") or row["original_unit"] or "kg", 20).lower()
        new_qty = to_kilograms(float(payload["quantity"]), unit) if payload.get("quantity") is not None else float(row["offered_qty_kg"])
        new_price_paise = inr_to_paise(float(payload["price_per_kg_inr"])) if payload.get("price_per_kg_inr") is not None else int(row["price_per_kg_paise"])
        payer = sanitize_text(payload.get("transport_payer") or row["transport_payer"], 20).lower()

        t_paise, t_state = (
            _parse_cost(payload.get("transport_cost_inr"), payload.get("transport_cost_state"))
            if ("transport_cost_inr" in payload or "transport_cost_state" in payload)
            else (row["transport_cost_paise"], row["transport_cost_state"])
        )
        h_paise, h_state = (
            _parse_cost(payload.get("handling_cost_inr"), payload.get("handling_cost_state"))
            if ("handling_cost_inr" in payload or "handling_cost_state" in payload)
            else (row["handling_cost_paise"], row["handling_cost_state"])
        )
        o_paise, o_state = (
            _parse_cost(payload.get("other_charges_inr"), payload.get("other_charges_state"))
            if ("other_charges_inr" in payload or "other_charges_state" in payload)
            else (row["other_charges_paise"], row["other_charges_state"])
        )

        gross_paise, f_net_paise, b_tot_paise = _compute_financials(
            new_price_paise, new_qty, t_paise, t_state, payer, h_paise, h_state, o_paise, o_state
        )

        new_ver = int(row["version"]) + 1
        conn.execute(
            """
            UPDATE trade_offers
            SET offered_qty_kg = ?, quantity_quintals = ?, original_unit = ?,
                price_per_kg_paise = ?, offered_price_per_quintal = ?, gross_value_paise = ?,
                transport_cost_paise = ?, transport_cost_state = ?, transport_payer = ?,
                handling_cost_paise = ?, handling_cost_state = ?,
                other_charges_paise = ?, other_charges_state = ?,
                estimated_farmer_net_paise = ?, estimated_buyer_total_paise = ?,
                delivery_preference = ?, proposed_date = ?, expires_at = ?, message = ?,
                status = 'revised', version = ?, updated_at = ?
            WHERE offer_id = ?
            """,
            (
                new_qty,
                round(new_qty / 100.0, 4),
                unit,
                new_price_paise,
                round((new_price_paise / 100.0) * 100.0, 2),
                gross_paise,
                t_paise,
                t_state,
                payer,
                h_paise,
                h_state,
                o_paise,
                o_state,
                f_net_paise,
                b_tot_paise,
                sanitize_text(payload.get("delivery_preference") or row["delivery_preference"], 20),
                sanitize_text(payload.get("proposed_date") if "proposed_date" in payload else row["proposed_date"], 20),
                sanitize_text(payload.get("expires_at") if "expires_at" in payload else row["expires_at"], 20) or None,
                sanitize_text(payload.get("message") if "message" in payload else row["message"], 500),
                new_ver,
                now_iso,
                offer_id,
            ),
        )
        updated = conn.execute("SELECT * FROM trade_offers WHERE offer_id = ?", (offer_id,)).fetchone()
        _record_revision(conn, updated)
        rec_role = "farmer" if row["bidder_role"] == "buyer" else "buyer"
        _emit_offer_outbox(conn, "offer_revised", row["request_id"], offer_id, row["recipient_user_id"], rec_role)
        conn.commit()
        return _offer_row_to_dict(updated, users_map)
    finally:
        conn.close()


def withdraw_offer(user: dict[str, Any], offer_id: int) -> dict[str, Any]:
    bidder_id = str(user["user_id"])
    init_marketplace_schema()
    users_map = _load_users_display()
    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT * FROM trade_offers WHERE offer_id = ?", (offer_id,)).fetchone()
        if not row:
            raise MarketplaceError("Offer not found.", 404)
        if str(row["bidder_user_id"]) != bidder_id:
            raise MarketplaceError("Only the offer sender can withdraw this offer.", 403)
        if row["status"] not in ("active", "revised"):
            raise MarketplaceError(f"Cannot withdraw offer with status '{row['status']}'.", 409)
        conn.execute(
            "UPDATE trade_offers SET status = 'withdrawn', updated_at = ? WHERE offer_id = ?",
            (_utc_now_iso(), offer_id),
        )
        rec_role = "farmer" if row["bidder_role"] == "buyer" else "buyer"
        _emit_offer_outbox(conn, "offer_withdrawn", row["request_id"], offer_id, row["recipient_user_id"], rec_role)
        conn.commit()
        updated = conn.execute("SELECT * FROM trade_offers WHERE offer_id = ?", (offer_id,)).fetchone()
        return _offer_row_to_dict(updated, users_map)
    finally:
        conn.close()


def select_offer_provisionally(user: dict[str, Any], offer_id: int, expected_version: int) -> dict[str, Any]:
    owner_id = str(user["user_id"])
    init_marketplace_schema()
    users_map = _load_users_display()
    conn = get_marketplace_connection()
    now_iso = _utc_now_iso()
    try:
        conn.execute("BEGIN IMMEDIATE")
        expire_stale_marketplace_records(conn)

        row = conn.execute("SELECT * FROM trade_offers WHERE offer_id = ?", (offer_id,)).fetchone()
        if not row:
            raise MarketplaceError("Offer not found.", 404)
        if str(row["recipient_user_id"]) != owner_id:
            raise MarketplaceError("Only the request owner can select an offer.", 403)
        if row["status"] not in ("active", "revised"):
            raise MarketplaceError(f"Cannot select offer with status '{row['status']}'.", 409)
        if int(row["version"]) != int(expected_version):
            raise MarketplaceError("Offer was revised (version mismatch). Refresh and review latest terms.", 409)

        req_row = conn.execute("SELECT * FROM trade_requests WHERE request_id = ?", (row["request_id"],)).fetchone()
        if not req_row or req_row["status"] != "open":
            raise MarketplaceError("Associated request is no longer open.", 409)

        qty_kg = float(row["offered_qty_kg"] or 0)
        rem_kg = float(req_row["remaining_qty_kg"] or 0)
        if qty_kg > rem_kg:
            raise MarketplaceError(
                f"Cannot select {qty_kg:g} kg; only {rem_kg:g} kg remains unallocated on this request.",
                409,
            )

        # If farmer offer linked to a product listing, reserve stock atomically
        if row["related_listing_id"]:
            lrow = conn.execute("SELECT * FROM product_listings WHERE listing_id = ?", (row["related_listing_id"],)).fetchone()
            if not lrow or lrow["status"] != "active":
                raise MarketplaceError("Farmer's linked listing is no longer active.", 409)
            unalloc = float(lrow["available_qty_kg"] or 0) - float(lrow["reserved_qty_kg"] or 0)
            if qty_kg > unalloc:
                raise MarketplaceError(f"Insufficient stock on listing ({unalloc:g} kg remaining).", 409)
            conn.execute(
                "UPDATE product_listings SET reserved_qty_kg = reserved_qty_kg + ?, updated_at = ? WHERE listing_id = ?",
                (qty_kg, now_iso, row["related_listing_id"]),
            )

        conn.execute(
            "UPDATE trade_requests SET remaining_qty_kg = MAX(0, remaining_qty_kg - ?), updated_at = ? WHERE request_id = ?",
            (qty_kg, now_iso, row["request_id"]),
        )
        conn.execute(
            """
            UPDATE trade_offers
            SET status = 'provisionally_selected', selected_at = ?, provisional_reserved_kg = ?, updated_at = ?
            WHERE offer_id = ?
            """,
            (now_iso, qty_kg, now_iso, offer_id),
        )
        _emit_offer_outbox(conn, "offer_selected", row["request_id"], offer_id, row["bidder_user_id"], row["bidder_role"])
        conn.commit()
        updated = conn.execute("SELECT * FROM trade_offers WHERE offer_id = ?", (offer_id,)).fetchone()
        return {
            "offer": _offer_row_to_dict(updated, users_map),
            "message": "Offer selected. Final deal confirmation will be available through the deal management workflow.",
        }
    finally:
        conn.close()


def cancel_offer_selection(user: dict[str, Any], offer_id: int) -> dict[str, Any]:
    owner_id = str(user["user_id"])
    init_marketplace_schema()
    users_map = _load_users_display()
    conn = get_marketplace_connection()
    now_iso = _utc_now_iso()
    try:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT * FROM trade_offers WHERE offer_id = ?", (offer_id,)).fetchone()
        if not row:
            raise MarketplaceError("Offer not found.", 404)
        if str(row["recipient_user_id"]) != owner_id:
            raise MarketplaceError("Only the request owner can cancel a provisional selection.", 403)
        if row["status"] != "provisionally_selected":
            raise MarketplaceError("Offer is not provisionally selected.", 409)

        reserved = float(row["provisional_reserved_kg"] or 0)
        if reserved > 0:
            conn.execute(
                "UPDATE trade_requests SET remaining_qty_kg = remaining_qty_kg + ?, updated_at = ? WHERE request_id = ?",
                (reserved, now_iso, row["request_id"]),
            )
            if row["related_listing_id"]:
                conn.execute(
                    "UPDATE product_listings SET reserved_qty_kg = MAX(0, reserved_qty_kg - ?), updated_at = ? WHERE listing_id = ?",
                    (reserved, now_iso, row["related_listing_id"]),
                )

        conn.execute(
            "UPDATE trade_offers SET status = 'selection_cancelled', provisional_reserved_kg = 0, updated_at = ? WHERE offer_id = ?",
            (now_iso, offer_id),
        )
        _emit_offer_outbox(conn, "selection_cancelled", row["request_id"], offer_id, row["bidder_user_id"], row["bidder_role"])
        conn.commit()
        updated = conn.execute("SELECT * FROM trade_offers WHERE offer_id = ?", (offer_id,)).fetchone()
        return _offer_row_to_dict(updated, users_map)
    finally:
        conn.close()


def reject_offer(user: dict[str, Any], offer_id: int) -> dict[str, Any]:
    owner_id = str(user["user_id"])
    init_marketplace_schema()
    users_map = _load_users_display()
    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT * FROM trade_offers WHERE offer_id = ?", (offer_id,)).fetchone()
        if not row:
            raise MarketplaceError("Offer not found.", 404)
        if str(row["recipient_user_id"]) != owner_id:
            raise MarketplaceError("Only the request owner can reject an offer.", 403)
        if row["status"] not in ("active", "revised"):
            raise MarketplaceError(f"Cannot reject offer with status '{row['status']}'.", 409)
        conn.execute(
            "UPDATE trade_offers SET status = 'rejected', updated_at = ? WHERE offer_id = ?",
            (_utc_now_iso(), offer_id),
        )
        _emit_offer_outbox(conn, "offer_rejected", row["request_id"], offer_id, row["bidder_user_id"], row["bidder_role"])
        conn.commit()
        updated = conn.execute("SELECT * FROM trade_offers WHERE offer_id = ?", (offer_id,)).fetchone()
        return _offer_row_to_dict(updated, users_map)
    finally:
        conn.close()


def report_suspicious_offer(user: dict[str, Any], offer_id: int, reason: str, details: str = "") -> dict[str, Any]:
    init_marketplace_schema()
    conn = get_marketplace_connection()
    try:
        row = conn.execute("SELECT offer_id FROM trade_offers WHERE offer_id = ?", (offer_id,)).fetchone()
        if not row:
            raise MarketplaceError("Offer not found.", 404)
        conn.execute(
            "INSERT INTO offer_reports (offer_id, reporter_user_id, reason, details, created_at) VALUES (?, ?, ?, ?, ?)",
            (offer_id, str(user["user_id"]), sanitize_text(reason, 120), sanitize_text(details, 500), _utc_now_iso()),
        )
        conn.commit()
        return {"reported": True, "offer_id": offer_id}
    finally:
        conn.close()
