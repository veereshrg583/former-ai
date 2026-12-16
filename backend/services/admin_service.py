"""Phase 11 Administration, Verification, Moderation, Risk Detection, Disputes, Audit Logs, and System Health Service."""

from __future__ import annotations

import json
import os
import sqlite3
from datetime import datetime, timezone
from typing import Any

from services.auth_service import (
    _init_auth_db,
    revoke_user_sessions,
    set_user_account_status,
    set_user_verification_status,
)
from services.marketplace_schema import get_marketplace_connection, init_marketplace_schema
from services.marketplace_service import MarketplaceError, sanitize_text
from services.offer_service import _emit_offer_outbox


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def require_admin_role(user: dict[str, Any] | None, allowed: tuple[str, ...] = ("admin", "moderator", "dispute_reviewer")) -> str:
    if not user:
        raise MarketplaceError("Authentication required.", 401)
    ar = str(user.get("admin_role") or "none").lower()
    if ar not in allowed:
        raise MarketplaceError("Administrative permission required for this action.", 403)
    return ar


def _write_audit_log(
    conn: sqlite3.Connection,
    actor_user_id: str,
    actor_admin_role: str,
    action_type: str,
    resource_type: str,
    resource_id: str,
    previous_status: str,
    new_status: str,
    reason: str,
    outcome: str = "success",
    metadata: dict[str, Any] | None = None,
) -> None:
    conn.execute(
        """
        INSERT INTO admin_audit_logs (
            actor_user_id, actor_admin_role, action_type, resource_type, resource_id,
            previous_status, new_status, reason, outcome, metadata_json, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            actor_user_id,
            actor_admin_role,
            action_type,
            resource_type,
            str(resource_id),
            previous_status,
            new_status,
            sanitize_text(reason, max_len=300) or "Administrative review",
            outcome,
            json.dumps(metadata or {}),
            _utc_now_iso(),
        ),
    )


def get_admin_dashboard_stats() -> dict[str, Any]:
    init_marketplace_schema()
    aconn = _init_auth_db()
    mconn = get_marketplace_connection()
    try:
        users = aconn.execute("SELECT roles_json, account_status, verification_status, admin_role FROM users").fetchall()
        total_farmers = sum(1 for u in users if "farmer" in (u["roles_json"] or ""))
        total_buyers = sum(1 for u in users if "buyer" in (u["roles_json"] or ""))
        active_accounts = sum(1 for u in users if (u["account_status"] or "active") == "active")
        suspended_accounts = sum(1 for u in users if (u["account_status"] or "active") == "suspended")

        pending_verifications = mconn.execute(
            "SELECT COUNT(*) FROM verification_requests WHERE status IN ('verification_requested', 'under_review')"
        ).fetchone()[0]
        active_listings = mconn.execute(
            "SELECT COUNT(*) FROM product_listings WHERE status = 'active' AND COALESCE(moderation_status, 'approved') = 'approved'"
        ).fetchone()[0]
        reported_listings = mconn.execute(
            "SELECT COUNT(*) FROM product_listings WHERE COALESCE(moderation_status, 'approved') IN ('flagged', 'hidden', 'removed')"
        ).fetchone()[0]
        active_sell_requests = mconn.execute(
            "SELECT COUNT(*) FROM trade_requests WHERE request_type = 'sell' AND status = 'open'"
        ).fetchone()[0]
        active_buy_requests = mconn.execute(
            "SELECT COUNT(*) FROM trade_requests WHERE request_type = 'buy' AND status = 'open'"
        ).fetchone()[0]
        successful_matches = mconn.execute(
            "SELECT COUNT(*) FROM match_records WHERE status = 'matched'"
        ).fetchone()[0]
        active_offers = mconn.execute(
            "SELECT COUNT(*) FROM trade_offers WHERE status IN ('active', 'revised', 'provisionally_selected')"
        ).fetchone()[0]
        pending_deals = mconn.execute(
            "SELECT COUNT(*) FROM deals WHERE status = 'pending_confirmation'"
        ).fetchone()[0]
        confirmed_deals = mconn.execute(
            "SELECT COUNT(*) FROM deals WHERE status IN ('confirmed', 'preparing_produce', 'ready_for_pickup', 'pickup_scheduled', 'picked_up', 'out_for_delivery', 'delivered', 'awaiting_completion')"
        ).fetchone()[0]
        completed_deals = mconn.execute(
            "SELECT COUNT(*) FROM deals WHERE status = 'completed'"
        ).fetchone()[0]
        cancelled_deals = mconn.execute(
            "SELECT COUNT(*) FROM deals WHERE status IN ('cancelled', 'expired')"
        ).fetchone()[0]
        pending_disputes = mconn.execute(
            "SELECT COUNT(*) FROM reports_disputes WHERE status IN ('open', 'under_review', 'awaiting_participant_response', 'escalated')"
        ).fetchone()[0]
        open_risk_events = mconn.execute(
            "SELECT COUNT(*) FROM fraud_risk_events WHERE status = 'open'"
        ).fetchone()[0]
        open_chat_reports = mconn.execute(
            "SELECT COUNT(*) FROM chat_reports WHERE status = 'open'"
        ).fetchone()[0]
        notif_sent = mconn.execute(
            "SELECT COUNT(*) FROM notifications WHERE delivery_status = 'sent'"
        ).fetchone()[0]
        notif_pending = mconn.execute(
            "SELECT COUNT(*) FROM notifications WHERE delivery_status = 'pending'"
        ).fetchone()[0]

        return {
            "total_farmers": int(total_farmers),
            "total_buyers": int(total_buyers),
            "active_accounts": int(active_accounts),
            "suspended_accounts": int(suspended_accounts),
            "pending_verification_requests": int(pending_verifications),
            "active_listings": int(active_listings),
            "reported_listings": int(reported_listings),
            "active_sell_requests": int(active_sell_requests),
            "active_buy_requests": int(active_buy_requests),
            "successful_matches": int(successful_matches),
            "active_offers": int(active_offers),
            "pending_deals": int(pending_deals),
            "confirmed_deals": int(confirmed_deals),
            "completed_deals": int(completed_deals),
            "cancelled_deals": int(cancelled_deals),
            "pending_disputes": int(pending_disputes),
            "open_risk_events": int(open_risk_events),
            "open_reports": int(open_chat_reports),
            "notifications_sent": int(notif_sent),
            "notifications_pending": int(notif_pending),
        }
    finally:
        aconn.close()
        mconn.close()


def list_admin_users(search: str = "", role_filter: str = "") -> list[dict[str, Any]]:
    init_marketplace_schema()
    aconn = _init_auth_db()
    mconn = get_marketplace_connection()
    try:
        rows = aconn.execute(
            "SELECT user_id, full_name, username, roles_json, active_role, verification_status, account_status, admin_role, restriction_reason, created_at FROM users ORDER BY created_at DESC"
        ).fetchall()
        q = search.strip().lower()
        rf = role_filter.strip().lower()
        out: list[dict[str, Any]] = []
        for r in rows:
            roles = json.loads(r["roles_json"] or '["farmer"]')
            if rf and rf not in roles:
                continue
            if q and q not in (r["full_name"] or "").lower() and q not in (r["username"] or "").lower():
                continue
            uid = str(r["user_id"])
            complaints = mconn.execute(
                "SELECT COUNT(*) FROM reports_disputes WHERE reported_user_id = ?", (uid,)
            ).fetchone()[0] + mconn.execute(
                "SELECT COUNT(*) FROM chat_reports WHERE reported_user_id = ?", (uid,)
            ).fetchone()[0]
            deals_cnt = mconn.execute(
                "SELECT COUNT(*) FROM deals WHERE farmer_user_id = ? OR buyer_user_id = ?", (uid, uid)
            ).fetchone()[0]
            out.append(
                {
                    "user_id": uid,
                    "full_name": r["full_name"],
                    "username": r["username"],
                    "roles": roles,
                    "active_role": r["active_role"],
                    "verification_status": r["verification_status"] or "unverified",
                    "account_status": r["account_status"] or "active",
                    "admin_role": r["admin_role"] or "none",
                    "restriction_reason": r["restriction_reason"] or "",
                    "complaints_count": int(complaints),
                    "deals_count": int(deals_cnt),
                    "created_at": r["created_at"],
                }
            )
        return out
    finally:
        aconn.close()
        mconn.close()


def moderate_user_account(
    admin_user: dict[str, Any],
    target_user_id: str,
    account_status: str,
    reason: str,
) -> dict[str, Any]:
    ar = require_admin_role(admin_user, ("admin",))
    if not reason.strip():
        raise MarketplaceError("Administrative reason is required.", 422)
    if str(admin_user["user_id"]) == target_user_id and account_status != "active":
        raise MarketplaceError("You cannot suspend or restrict your own administrator account.", 422)

    prev = set_user_account_status(target_user_id, account_status, reason)
    init_marketplace_schema()
    mconn = get_marketplace_connection()
    try:
        mconn.execute("BEGIN IMMEDIATE")
        _write_audit_log(
            mconn,
            str(admin_user["user_id"]),
            ar,
            "user_account_status",
            "user",
            target_user_id,
            prev,
            account_status,
            reason,
        )
        mconn.commit()
    finally:
        mconn.close()
    return {"user_id": target_user_id, "previous_status": prev, "account_status": account_status}


def revoke_sessions_admin(admin_user: dict[str, Any], target_user_id: str, reason: str) -> dict[str, Any]:
    ar = require_admin_role(admin_user, ("admin",))
    if not reason.strip():
        raise MarketplaceError("Reason is required for session revocation.", 422)
    revoked = revoke_user_sessions(target_user_id)
    init_marketplace_schema()
    mconn = get_marketplace_connection()
    try:
        mconn.execute("BEGIN IMMEDIATE")
        _write_audit_log(
            mconn,
            str(admin_user["user_id"]),
            ar,
            "revoke_sessions",
            "user",
            target_user_id,
            "active_sessions",
            "revoked",
            reason,
            metadata={"revoked_count": revoked},
        )
        mconn.commit()
    finally:
        mconn.close()
    return {"user_id": target_user_id, "revoked_sessions": revoked}


# ---------------------------------------------------------------------------
# Verification Workflow (Manual Administrative Review)
# ---------------------------------------------------------------------------

def submit_verification_request(
    user: dict[str, Any],
    requested_role: str,
    business_or_farm_name: str,
    district: str,
    identity_summary: str,
    contact_note: str = "",
    is_adult_confirmed: bool = False,
) -> dict[str, Any]:
    if not is_adult_confirmed:
        raise MarketplaceError("Adult (18+) eligibility confirmation is required for marketplace verification.", 422)
    if requested_role not in ("farmer", "buyer"):
        raise MarketplaceError("requested_role must be farmer or buyer.", 422)
    clean_name = sanitize_text(business_or_farm_name, max_len=120)
    clean_dist = sanitize_text(district, max_len=80)
    clean_id = sanitize_text(identity_summary, max_len=300)
    if len(clean_name) < 2 or len(clean_dist) < 2 or len(clean_id) < 5:
        raise MarketplaceError("Please provide farm/business name, district, and trading details.", 422)

    uid = str(user["user_id"])
    init_marketplace_schema()
    now_iso = _utc_now_iso()
    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        existing = conn.execute(
            "SELECT verification_id FROM verification_requests WHERE user_id = ? AND status IN ('verification_requested', 'under_review')",
            (uid,),
        ).fetchone()
        if existing:
            raise MarketplaceError("You already have a pending verification request under review.", 409)
        cur = conn.execute(
            """
            INSERT INTO verification_requests (
                user_id, requested_role, business_or_farm_name, district, identity_summary,
                contact_note, is_adult_confirmed, status, created_at, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, 1, 'verification_requested', ?, ?)
            """,
            (uid, requested_role, clean_name, clean_dist, clean_id, sanitize_text(contact_note, max_len=120), now_iso, now_iso),
        )
        vid = int(cur.lastrowid)
        conn.commit()
    finally:
        conn.close()

    set_user_verification_status(uid, "verification_requested")
    return {"verification_id": vid, "status": "verification_requested", "review_mode": "manual_administrative_review"}


def get_my_verification_requests(user_id: str) -> list[dict[str, Any]]:
    init_marketplace_schema()
    conn = get_marketplace_connection()
    try:
        rows = conn.execute(
            "SELECT * FROM verification_requests WHERE user_id = ? ORDER BY verification_id DESC",
            (user_id,),
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def list_verification_requests_admin(status_filter: str = "") -> list[dict[str, Any]]:
    init_marketplace_schema()
    conn = get_marketplace_connection()
    aconn = _init_auth_db()
    try:
        users = {
            str(r["user_id"]): {"full_name": r["full_name"], "username": r["username"]}
            for r in aconn.execute("SELECT user_id, full_name, username FROM users").fetchall()
        }
        if status_filter:
            rows = conn.execute(
                "SELECT * FROM verification_requests WHERE status = ? ORDER BY verification_id DESC",
                (status_filter,),
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM verification_requests ORDER BY verification_id DESC").fetchall()
        out = []
        for r in rows:
            d = dict(r)
            u = users.get(str(r["user_id"]), {})
            d["full_name"] = u.get("full_name", "User")
            d["username"] = u.get("username", "")
            out.append(d)
        return out
    finally:
        conn.close()
        aconn.close()


def review_verification_request(
    admin_user: dict[str, Any],
    verification_id: int,
    new_status: str,
    review_notes: str,
) -> dict[str, Any]:
    ar = require_admin_role(admin_user, ("admin", "moderator"))
    if new_status not in ("under_review", "verified", "rejected", "verification_revoked"):
        raise MarketplaceError("Invalid verification decision status.", 422)
    if not review_notes.strip():
        raise MarketplaceError("Review notes are required.", 422)

    init_marketplace_schema()
    now_iso = _utc_now_iso()
    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT * FROM verification_requests WHERE verification_id = ?", (verification_id,)).fetchone()
        if not row:
            raise MarketplaceError("Verification request not found.", 404)
        prev = str(row["status"])
        uid = str(row["user_id"])
        conn.execute(
            """
            UPDATE verification_requests
            SET status = ?, reviewer_user_id = ?, review_notes = ?, reviewed_at = ?, updated_at = ?
            WHERE verification_id = ?
            """,
            (new_status, str(admin_user["user_id"]), sanitize_text(review_notes, max_len=300), now_iso, now_iso, verification_id),
        )
        _write_audit_log(
            conn,
            str(admin_user["user_id"]),
            ar,
            "verification_review",
            "verification_request",
            str(verification_id),
            prev,
            new_status,
            review_notes,
        )
        _emit_offer_outbox(
            conn,
            "verification_updated",
            0,
            verification_id,
            uid,
            str(row["requested_role"]),
            {"status": new_status, "verification_id": verification_id},
        )
        conn.commit()
    finally:
        conn.close()

    set_user_verification_status(uid, new_status)
    return {"verification_id": verification_id, "user_id": uid, "status": new_status}


# ---------------------------------------------------------------------------
# Listing Moderation & Review Moderation
# ---------------------------------------------------------------------------

def list_moderation_listings_admin(status_filter: str = "") -> list[dict[str, Any]]:
    init_marketplace_schema()
    conn = get_marketplace_connection()
    try:
        if status_filter:
            rows = conn.execute(
                "SELECT * FROM product_listings WHERE COALESCE(moderation_status, 'approved') = ? ORDER BY listing_id DESC LIMIT 100",
                (status_filter,),
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM product_listings ORDER BY listing_id DESC LIMIT 100").fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def moderate_listing_admin(
    admin_user: dict[str, Any],
    listing_id: int,
    moderation_status: str,
    reason: str,
) -> dict[str, Any]:
    ar = require_admin_role(admin_user, ("admin", "moderator"))
    if moderation_status not in ("approved", "flagged", "hidden", "removed"):
        raise MarketplaceError("moderation_status must be approved, flagged, hidden, or removed.", 422)
    if not reason.strip():
        raise MarketplaceError("Moderation reason is required.", 422)

    init_marketplace_schema()
    now_iso = _utc_now_iso()
    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT * FROM product_listings WHERE listing_id = ?", (listing_id,)).fetchone()
        if not row:
            raise MarketplaceError("Listing not found.", 404)
        prev = str(row["moderation_status"] or "approved")
        conn.execute(
            "UPDATE product_listings SET moderation_status = ?, moderation_reason = ?, updated_at = ? WHERE listing_id = ?",
            (moderation_status, sanitize_text(reason, max_len=240), now_iso, listing_id),
        )
        conn.execute(
            "INSERT INTO moderation_actions (actor_user_id, target_type, target_id, action, reason, created_at) VALUES (?, 'listing', ?, ?, ?, ?)",
            (str(admin_user["user_id"]), str(listing_id), moderation_status, sanitize_text(reason, max_len=240), now_iso),
        )
        _write_audit_log(
            conn,
            str(admin_user["user_id"]),
            ar,
            "listing_moderation",
            "product_listing",
            str(listing_id),
            prev,
            moderation_status,
            reason,
        )
        conn.commit()
        return {"listing_id": listing_id, "previous_status": prev, "moderation_status": moderation_status}
    finally:
        conn.close()


def list_moderation_ratings_admin() -> list[dict[str, Any]]:
    init_marketplace_schema()
    conn = get_marketplace_connection()
    try:
        rows = conn.execute("SELECT * FROM ratings ORDER BY rating_id DESC LIMIT 100").fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def moderate_rating_admin(
    admin_user: dict[str, Any],
    rating_id: int,
    moderation_status: str,
    reason: str,
) -> dict[str, Any]:
    ar = require_admin_role(admin_user, ("admin", "moderator", "dispute_reviewer"))
    if moderation_status not in ("published", "hidden", "flagged"):
        raise MarketplaceError("moderation_status must be published, hidden, or flagged.", 422)
    if not reason.strip():
        raise MarketplaceError("Moderation reason is required.", 422)

    init_marketplace_schema()
    now_iso = _utc_now_iso()
    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT * FROM ratings WHERE rating_id = ?", (rating_id,)).fetchone()
        if not row:
            raise MarketplaceError("Rating not found.", 404)
        prev = str(row["moderation_status"] or "published")
        conn.execute("UPDATE ratings SET moderation_status = ? WHERE rating_id = ?", (moderation_status, rating_id))
        conn.execute(
            "INSERT INTO moderation_actions (actor_user_id, target_type, target_id, action, reason, created_at) VALUES (?, 'rating', ?, ?, ?, ?)",
            (str(admin_user["user_id"]), str(rating_id), moderation_status, sanitize_text(reason, max_len=240), now_iso),
        )
        _write_audit_log(
            conn, str(admin_user["user_id"]), ar, "rating_moderation", "rating", str(rating_id), prev, moderation_status, reason
        )
        conn.commit()
        return {"rating_id": rating_id, "moderation_status": moderation_status}
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# Rule-Based Fraud Risk Detection & Disputes
# ---------------------------------------------------------------------------

def run_rule_based_risk_scan(admin_user: dict[str, Any]) -> list[dict[str, Any]]:
    require_admin_role(admin_user, ("admin", "moderator"))
    init_marketplace_schema()
    conn = get_marketplace_connection()
    now_iso = _utc_now_iso()
    try:
        conn.execute("BEGIN IMMEDIATE")
        # Rule 1: Repeated cancellations (>= 3 cancelled deals)
        cancels = conn.execute(
            """
            SELECT cancelled_by_user_id AS uid, COUNT(*) AS cnt
            FROM deals
            WHERE status = 'cancelled' AND cancelled_by_user_id IS NOT NULL
            GROUP BY cancelled_by_user_id
            HAVING cnt >= 3
            """
        ).fetchall()
        for c in cancels:
            exists = conn.execute(
                "SELECT 1 FROM fraud_risk_events WHERE user_id = ? AND risk_type = 'repeated_cancellations' AND status = 'open'",
                (str(c["uid"]),),
            ).fetchone()
            if not exists:
                conn.execute(
                    """
                    INSERT INTO fraud_risk_events (user_id, risk_type, severity, score, explanation, evidence_json, status, created_at, updated_at)
                    VALUES (?, 'repeated_cancellations', 'medium', 45, ?, ?, 'open', ?, ?)
                    """,
                    (str(c["uid"]), f"{c['cnt']} cancelled deals detected.", json.dumps({"cancelled_count": c["cnt"]}), now_iso, now_iso),
                )

        # Rule 2: Multiple complaints against an account (>= 2 reports/disputes)
        complaints = conn.execute(
            """
            SELECT reported_user_id AS uid, COUNT(*) AS cnt
            FROM reports_disputes
            WHERE reported_user_id IS NOT NULL
            GROUP BY reported_user_id
            HAVING cnt >= 2
            """
        ).fetchall()
        for cp in complaints:
            exists = conn.execute(
                "SELECT 1 FROM fraud_risk_events WHERE user_id = ? AND risk_type = 'repeated_complaints' AND status = 'open'",
                (str(cp["uid"]),),
            ).fetchone()
            if not exists:
                conn.execute(
                    """
                    INSERT INTO fraud_risk_events (user_id, risk_type, severity, score, explanation, evidence_json, status, created_at, updated_at)
                    VALUES (?, 'repeated_complaints', 'high', 65, ?, ?, 'open', ?, ?)
                    """,
                    (str(cp["uid"]), f"{cp['cnt']} transaction disputes/complaints filed.", json.dumps({"complaint_count": cp["cnt"]}), now_iso, now_iso),
                )

        conn.commit()
        rows = conn.execute("SELECT * FROM fraud_risk_events ORDER BY risk_id DESC LIMIT 100").fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def review_risk_event(admin_user: dict[str, Any], risk_id: int, status: str, notes: str) -> dict[str, Any]:
    ar = require_admin_role(admin_user, ("admin", "moderator"))
    if status not in ("reviewed", "dismissed", "confirmed"):
        raise MarketplaceError("status must be reviewed, dismissed, or confirmed.", 422)
    init_marketplace_schema()
    now_iso = _utc_now_iso()
    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT * FROM fraud_risk_events WHERE risk_id = ?", (risk_id,)).fetchone()
        if not row:
            raise MarketplaceError("Risk event not found.", 404)
        prev = str(row["status"])
        conn.execute(
            "UPDATE fraud_risk_events SET status = ?, reviewed_by = ?, review_notes = ?, updated_at = ? WHERE risk_id = ?",
            (status, str(admin_user["user_id"]), sanitize_text(notes, max_len=240), now_iso, risk_id),
        )
        _write_audit_log(
            conn, str(admin_user["user_id"]), ar, "risk_review", "fraud_risk_event", str(risk_id), prev, status, notes
        )
        conn.commit()
        return {"risk_id": risk_id, "status": status}
    finally:
        conn.close()


def list_admin_disputes() -> list[dict[str, Any]]:
    init_marketplace_schema()
    conn = get_marketplace_connection()
    try:
        rows = conn.execute(
            """
            SELECT rd.*, d.commodity, d.agreed_qty_kg, d.gross_value_paise, d.status AS deal_status
            FROM reports_disputes rd
            LEFT JOIN deals d ON d.deal_id = rd.deal_id
            ORDER BY rd.dispute_id DESC LIMIT 100
            """
        ).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def resolve_admin_dispute(
    admin_user: dict[str, Any],
    dispute_id: int,
    new_status: str,
    resolution_notes: str,
) -> dict[str, Any]:
    ar = require_admin_role(admin_user, ("admin", "dispute_reviewer"))
    if new_status not in ("open", "under_review", "awaiting_participant_response", "resolved", "dismissed", "escalated"):
        raise MarketplaceError("Invalid dispute resolution status.", 422)
    if not resolution_notes.strip():
        raise MarketplaceError("Resolution notes are required.", 422)

    init_marketplace_schema()
    now_iso = _utc_now_iso()
    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT * FROM reports_disputes WHERE dispute_id = ?", (dispute_id,)).fetchone()
        if not row:
            raise MarketplaceError("Dispute not found.", 404)
        prev = str(row["status"])
        conn.execute(
            """
            UPDATE reports_disputes
            SET status = ?, resolution_notes = ?, resolved_by_user_id = ?, resolved_at = ?, updated_at = ?
            WHERE dispute_id = ?
            """,
            (new_status, sanitize_text(resolution_notes, max_len=400), str(admin_user["user_id"]), now_iso, now_iso, dispute_id),
        )
        _write_audit_log(
            conn, str(admin_user["user_id"]), ar, "dispute_resolution", "dispute", str(dispute_id), prev, new_status, resolution_notes
        )
        conn.commit()
        return {"dispute_id": dispute_id, "status": new_status}
    finally:
        conn.close()


def list_audit_logs_admin(limit: int = 100) -> list[dict[str, Any]]:
    init_marketplace_schema()
    conn = get_marketplace_connection()
    try:
        rows = conn.execute("SELECT * FROM admin_audit_logs ORDER BY log_id DESC LIMIT ?", (limit,)).fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


def get_system_health_snapshot() -> dict[str, Any]:
    init_marketplace_schema()
    auth_ok = False
    mkt_ok = False
    agmarknet_status = "unverified"
    agmarknet_last_date = None
    outbox_pending = 0
    try:
        ac = _init_auth_db()
        ac.execute("SELECT 1").fetchone()
        ac.close()
        auth_ok = True
    except Exception:
        pass
    try:
        mc = get_marketplace_connection()
        mc.execute("SELECT 1").fetchone()
        outbox_pending = mc.execute("SELECT COUNT(*) FROM matching_events_outbox WHERE processed = 0").fetchone()[0]
        mc.close()
        mkt_ok = True
    except Exception:
        pass
    try:
        from services.live_market_service import get_live_mandi_board
        board = get_live_mandi_board(state="Karnataka", limit=1)
        agmarknet_status = "cached" if board.get("cached") else "connected"
        agmarknet_last_date = board.get("latest_report_date")
    except Exception:
        agmarknet_status = "unavailable"

    gemini_configured = bool(os.getenv("GEMINI_API_KEY", "").strip())
    vapid_configured = bool(os.getenv("VAPID_PUBLIC_KEY", "").strip() and os.getenv("VAPID_PRIVATE_KEY", "").strip())

    return {
        "backend_api": "operational",
        "auth_db": "operational" if auth_ok else "unavailable",
        "marketplace_db": "operational" if mkt_ok else "unavailable",
        "agmarknet_feed": agmarknet_status,
        "agmarknet_latest_date": agmarknet_last_date,
        "gemini_ai": "configured" if gemini_configured else "local_fallback_active",
        "web_push_vapid": "configured" if vapid_configured else "unconfigured_unverified",
        "outbox_pending_events": int(outbox_pending),
    }
