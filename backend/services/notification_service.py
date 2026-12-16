"""Phase 6 Real-Time Notification Service: Transactional Outbox Processor, WebSocket Hub, Preferences, and Push Subscriptions."""

from __future__ import annotations

import asyncio
import json
import os
import sqlite3
import uuid
from datetime import datetime, timezone
from typing import Any

from fastapi import WebSocket

from services.auth_service import _init_auth_db
from services.marketplace_schema import get_marketplace_connection, init_marketplace_schema
from services.marketplace_service import MarketplaceError, expire_stale_marketplace_records


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _utc_now_iso() -> str:
    return _utc_now().isoformat()


# ---------------------------------------------------------------------------
# Authenticated In-Memory WebSocket Hub (Multi-tab / Multi-device per user)
# ---------------------------------------------------------------------------

class NotificationHub:
    def __init__(self) -> None:
        self._connections: dict[str, set[WebSocket]] = {}
        self._lock = asyncio.Lock()

    async def connect(self, user_id: str, ws: WebSocket) -> None:
        await ws.accept()
        async with self._lock:
            self._connections.setdefault(user_id, set()).add(ws)

    async def disconnect(self, user_id: str, ws: WebSocket) -> None:
        async with self._lock:
            conns = self._connections.get(user_id)
            if conns:
                conns.discard(ws)
                if not conns:
                    self._connections.pop(user_id, None)

    async def active_user_count(self) -> int:
        async with self._lock:
            return len(self._connections)

    def is_user_online(self, user_id: str) -> bool:
        return bool(self._connections.get(user_id))

    async def send_to_user(self, user_id: str, payload: dict[str, Any]) -> bool:
        async with self._lock:
            targets = list(self._connections.get(user_id, ()))
        if not targets:
            return False
        delivered = False
        dead: list[WebSocket] = []
        for ws in targets:
            try:
                await ws.send_json(payload)
                delivered = True
            except Exception:
                dead.append(ws)
        if dead:
            async with self._lock:
                conns = self._connections.get(user_id)
                if conns:
                    for ws in dead:
                        conns.discard(ws)
                    if not conns:
                        self._connections.pop(user_id, None)
        return delivered


notification_hub = NotificationHub()


# ---------------------------------------------------------------------------
# Notification Preferences & Quiet Hours
# ---------------------------------------------------------------------------

def _pref_to_dict(row: sqlite3.Row | None, user_id: str) -> dict[str, Any]:
    if not row:
        return {
            "user_id": user_id,
            "marketplace_enabled": True,
            "sound_enabled": True,
            "sell_request_alerts": True,
            "buy_request_alerts": True,
            "direct_inquiry_alerts": True,
            "status_update_alerts": True,
            "quiet_hours_enabled": False,
            "quiet_start_hhmm": "22:00",
            "quiet_end_hhmm": "07:00",
            "push_enabled": False,
            "updated_at": _utc_now_iso(),
        }
    return {
        "user_id": row["user_id"],
        "marketplace_enabled": bool(row["marketplace_enabled"]),
        "sound_enabled": bool(row["sound_enabled"]),
        "sell_request_alerts": bool(row["sell_request_alerts"]),
        "buy_request_alerts": bool(row["buy_request_alerts"]),
        "direct_inquiry_alerts": bool(row["direct_inquiry_alerts"]),
        "status_update_alerts": bool(row["status_update_alerts"]),
        "quiet_hours_enabled": bool(row["quiet_hours_enabled"]),
        "quiet_start_hhmm": row["quiet_start_hhmm"] or "22:00",
        "quiet_end_hhmm": row["quiet_end_hhmm"] or "07:00",
        "push_enabled": bool(row["push_enabled"]),
        "updated_at": row["updated_at"],
    }


def get_notification_preferences(user_id: str) -> dict[str, Any]:
    init_marketplace_schema()
    conn = get_marketplace_connection()
    try:
        row = conn.execute(
            "SELECT * FROM notification_preferences WHERE user_id = ?",
            (user_id,),
        ).fetchone()
        return _pref_to_dict(row, user_id)
    finally:
        conn.close()


def update_notification_preferences(user_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    init_marketplace_schema()
    cur = get_notification_preferences(user_id)
    now_iso = _utc_now_iso()
    merged = {
        "marketplace_enabled": bool(payload.get("marketplace_enabled", cur["marketplace_enabled"])),
        "sound_enabled": bool(payload.get("sound_enabled", cur["sound_enabled"])),
        "sell_request_alerts": bool(payload.get("sell_request_alerts", cur["sell_request_alerts"])),
        "buy_request_alerts": bool(payload.get("buy_request_alerts", cur["buy_request_alerts"])),
        "direct_inquiry_alerts": bool(payload.get("direct_inquiry_alerts", cur["direct_inquiry_alerts"])),
        "status_update_alerts": bool(payload.get("status_update_alerts", cur["status_update_alerts"])),
        "quiet_hours_enabled": bool(payload.get("quiet_hours_enabled", cur["quiet_hours_enabled"])),
        "quiet_start_hhmm": str(payload.get("quiet_start_hhmm", cur["quiet_start_hhmm"]))[:5],
        "quiet_end_hhmm": str(payload.get("quiet_end_hhmm", cur["quiet_end_hhmm"]))[:5],
        "push_enabled": bool(payload.get("push_enabled", cur["push_enabled"])),
    }

    conn = get_marketplace_connection()
    try:
        conn.execute(
            """
            INSERT INTO notification_preferences (
                user_id, marketplace_enabled, sound_enabled, sell_request_alerts,
                buy_request_alerts, direct_inquiry_alerts, status_update_alerts,
                quiet_hours_enabled, quiet_start_hhmm, quiet_end_hhmm, push_enabled, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                marketplace_enabled = excluded.marketplace_enabled,
                sound_enabled = excluded.sound_enabled,
                sell_request_alerts = excluded.sell_request_alerts,
                buy_request_alerts = excluded.buy_request_alerts,
                direct_inquiry_alerts = excluded.direct_inquiry_alerts,
                status_update_alerts = excluded.status_update_alerts,
                quiet_hours_enabled = excluded.quiet_hours_enabled,
                quiet_start_hhmm = excluded.quiet_start_hhmm,
                quiet_end_hhmm = excluded.quiet_end_hhmm,
                push_enabled = excluded.push_enabled,
                updated_at = excluded.updated_at
            """,
            (
                user_id,
                1 if merged["marketplace_enabled"] else 0,
                1 if merged["sound_enabled"] else 0,
                1 if merged["sell_request_alerts"] else 0,
                1 if merged["buy_request_alerts"] else 0,
                1 if merged["direct_inquiry_alerts"] else 0,
                1 if merged["status_update_alerts"] else 0,
                1 if merged["quiet_hours_enabled"] else 0,
                merged["quiet_start_hhmm"],
                merged["quiet_end_hhmm"],
                1 if merged["push_enabled"] else 0,
                now_iso,
            ),
        )
        conn.commit()
        return {"user_id": user_id, **merged, "updated_at": now_iso}
    finally:
        conn.close()


def _is_quiet_hours_now(prefs: dict[str, Any], now_hhmm: str | None = None) -> bool:
    if not prefs.get("quiet_hours_enabled"):
        return False
    cur = now_hhmm or datetime.now().strftime("%H:%M")
    start = prefs.get("quiet_start_hhmm", "22:00")
    end = prefs.get("quiet_end_hhmm", "07:00")
    if start <= end:
        return start <= cur < end
    return cur >= start or cur < end


def _pref_allows_type(prefs: dict[str, Any], notif_type: str) -> bool:
    if not prefs.get("marketplace_enabled", True):
        return False
    if notif_type in ("matched_sell_request", "radius_match"):
        return bool(prefs.get("sell_request_alerts", True))
    if notif_type == "matched_buy_request":
        return bool(prefs.get("buy_request_alerts", True))
    if notif_type == "direct_inquiry":
        return bool(prefs.get("direct_inquiry_alerts", True))
    if notif_type in ("request_cancelled", "request_expired", "match_withdrawn", "request_updated", "listing_unavailable"):
        return bool(prefs.get("status_update_alerts", True))
    return True


# ---------------------------------------------------------------------------
# Web Push Subscription Persistence
# ---------------------------------------------------------------------------

def save_push_subscription(user_id: str, endpoint: str, p256dh: str, auth_key: str, user_agent: str = "") -> dict[str, Any]:
    if not endpoint.startswith("https://") and not endpoint.startswith("http://localhost"):
        raise MarketplaceError("Invalid push subscription endpoint.", 422)
    init_marketplace_schema()
    now_iso = _utc_now_iso()
    sub_id = uuid.uuid4().hex
    conn = get_marketplace_connection()
    try:
        conn.execute(
            """
            INSERT INTO push_subscriptions (subscription_id, user_id, endpoint, p256dh, auth_key, user_agent, is_active, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
            ON CONFLICT(endpoint) DO UPDATE SET
                user_id = excluded.user_id,
                p256dh = excluded.p256dh,
                auth_key = excluded.auth_key,
                is_active = 1,
                updated_at = excluded.updated_at
            """,
            (sub_id, user_id, endpoint, p256dh, auth_key, user_agent[:200], now_iso, now_iso),
        )
        conn.commit()
        return {"subscribed": True, "endpoint": endpoint}
    finally:
        conn.close()


def remove_push_subscription(user_id: str, endpoint: str) -> dict[str, Any]:
    init_marketplace_schema()
    conn = get_marketplace_connection()
    try:
        conn.execute(
            "DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?",
            (user_id, endpoint),
        )
        conn.commit()
        return {"removed": True}
    finally:
        conn.close()


def get_vapid_public_key() -> str | None:
    key = os.getenv("VAPID_PUBLIC_KEY", "").strip()
    return key if key else None


# ---------------------------------------------------------------------------
# Transactional Outbox -> Persistent Notifications + Live Broadcast
# ---------------------------------------------------------------------------

def _notif_row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
    try:
        data = json.loads(row["data_json"] or "{}")
    except Exception:
        data = {}
    return {
        "notification_id": row["notification_id"],
        "user_id": row["user_id"],
        "target_role": row["target_role"],
        "sender_user_id": row["sender_user_id"],
        "category": row["category"],
        "notification_type": row["notification_type"],
        "related_request_id": row["related_request_id"],
        "related_match_id": row["related_match_id"],
        "title": row["title"],
        "body": row["body"],
        "data": data,
        "priority": row["priority"] or "normal",
        "status": row["status"] or ("read" if row["is_read"] else "unread"),
        "is_read": bool(row["is_read"]),
        "delivery_status": row["delivery_status"] or "pending",
        "read_at": row["read_at"],
        "expires_at": row["expires_at"],
        "action_url": row["action_url"] or "",
        "created_at": row["created_at"],
    }


def _load_sender_names() -> dict[str, str]:
    conn = _init_auth_db()
    try:
        rows = conn.execute("SELECT user_id, full_name FROM users").fetchall()
        return {str(r["user_id"]): str(r["full_name"]) for r in rows}
    finally:
        conn.close()


def process_pending_outbox_events_sync() -> list[tuple[str, dict[str, Any]]]:
    """Synchronously convert unprocessed matching_events_outbox rows into idempotent persistent notifications."""
    init_marketplace_schema()
    sender_names = _load_sender_names()
    conn = get_marketplace_connection()
    created_events: list[tuple[str, dict[str, Any]]] = []
    now_iso = _utc_now_iso()

    try:
        conn.execute("BEGIN IMMEDIATE")
        expire_stale_marketplace_records(conn)

        outbox_rows = conn.execute(
            "SELECT * FROM matching_events_outbox WHERE processed = 0 ORDER BY created_at ASC LIMIT 200"
        ).fetchall()

        for ev in outbox_rows:
            ev_type = ev["event_type"]
            req_id = ev["request_id"]
            match_id = ev["match_id"]
            recipient_uid = ev["recipient_user_id"]
            recipient_role = ev["recipient_role"] or "all"

            req_row = conn.execute("SELECT * FROM trade_requests WHERE request_id = ?", (req_id,)).fetchone() if req_id else None
            is_chat_event = ev_type in (
                "chat_message_received",
                "counteroffer_received",
                "counteroffer_accepted",
                "counteroffer_declined",
                "counteroffer_withdrawn",
                "counteroffer_expired",
            )
            if (not req_row and not is_chat_event and ev_type != "verification_updated") or not recipient_uid:
                conn.execute("UPDATE matching_events_outbox SET processed = 1 WHERE event_id = ?", (ev["event_id"],))
                continue

            # Check recipient notification preferences
            pref_row = conn.execute(
                "SELECT * FROM notification_preferences WHERE user_id = ?",
                (recipient_uid,),
            ).fetchone()
            prefs = _pref_to_dict(pref_row, recipient_uid)

            notif_type = "system"
            category = "requests"
            title = ""
            body = ""
            action_url = ""
            dedup_key = f"{ev_type}:{req_id}:{match_id or 0}:{recipient_uid}"
            priority = "normal"

            req_comm = str(req_row["commodity"]) if req_row else str(json.loads(ev["payload_json"] or "{}").get("commodity", "Produce"))
            req_qty = float(req_row["requested_qty_kg"] or 0) if req_row else 0.0
            req_price = (
                round(req_row["expected_price_per_kg_paise"] / 100.0, 2)
                if req_row and req_row["expected_price_per_kg_paise"]
                else None
            )
            loc_label = str(req_row["location_label"] or req_row["district"]) if req_row else ""
            sender_id = str(req_row["creator_user_id"]) if req_row else ""
            sender_name = sender_names.get(sender_id, "Marketplace Partner")

            data_payload: dict[str, Any] = {
                "commodity": req_comm,
                "variety": req_row["variety"] or "" if req_row else "",
                "quantity_kg": req_qty,
                "price_per_kg_inr": req_price,
                "location_label": loc_label,
                "delivery_preference": req_row["preferred_delivery_mode"] or "either" if req_row else "either",
                "quality_grade": req_row["quality_grade"] or "" if req_row else "",
                "expires_at": req_row["expires_at"] if req_row else None,
                "request_status": req_row["status"] if req_row else "open",
                "sender_name": sender_name,
                "quiet_hours": _is_quiet_hours_now(prefs),
                "sound_allowed": prefs["sound_enabled"] and not _is_quiet_hours_now(prefs),
            }

            if ev_type == "new_eligible_recipient" and match_id:
                m_row = conn.execute("SELECT * FROM match_records WHERE match_id = ?", (match_id,)).fetchone()
                # Revalidate request & match eligibility before creating alert
                if not m_row or m_row["status"] != "matched" or req_row["status"] != "open":
                    conn.execute("UPDATE matching_events_outbox SET processed = 1 WHERE event_id = ?", (ev["event_id"],))
                    continue

                data_payload["distance_km"] = m_row["distance_km"]
                data_payload["match_tier"] = m_row["match_tier"]
                dist_str = f" (~{m_row['distance_km']} km)" if m_row["distance_km"] is not None else ""

                if recipient_role == "buyer":
                    notif_type = "matched_sell_request"
                    title = f"New {req_comm} Selling Request{dist_str}"
                    price_str = f" at ₹{req_price}/kg" if req_price else ""
                    body = f"{sender_name} listed {req_qty:g} kg of {req_comm}{price_str} near {loc_label}."
                    action_url = "#sell-requests"
                else:
                    notif_type = "matched_buy_request"
                    title = f"New {req_comm} Purchase Request{dist_str}"
                    price_str = f" (est. ₹{req_price}/kg)" if req_price else ""
                    body = f"{sender_name} needs {req_qty:g} kg of {req_comm}{price_str} near {loc_label}."
                    action_url = "#buy-requests"
                priority = "high"
                dedup_key = f"match:{match_id}:recipient:{recipient_uid}"

            elif ev_type == "direct_inquiry":
                if req_row["status"] != "open":
                    conn.execute("UPDATE matching_events_outbox SET processed = 1 WHERE event_id = ?", (ev["event_id"],))
                    continue
                notif_type = "direct_inquiry"
                title = f"Direct Inquiry for {req_comm}"
                body = f"{sender_name} requested {req_qty:g} kg of {req_comm} from your listing."
                action_url = "#buy-requests"
                priority = "high"
                dedup_key = f"inquiry:{req_id}:farmer:{recipient_uid}"

            elif ev_type in (
                "offer_received",
                "offer_revised",
                "offer_withdrawn",
                "offer_selected",
                "offer_rejected",
                "selection_cancelled",
                "offer_invalidated",
            ):
                notif_type = ev_type
                category = "updates" if ev_type in ("offer_withdrawn", "offer_rejected", "selection_cancelled", "offer_invalidated") else "requests"
                action_url = "#offers"
                priority = "high" if ev_type in ("offer_received", "offer_revised", "offer_selected") else "normal"
                offer_id_val = match_id or 0
                dedup_key = f"offer_ev:{ev_type}:{offer_id_val}:{recipient_uid}:{ev['event_id']}"
                titles = {
                    "offer_received": f"New Offer Received for {req_comm}",
                    "offer_revised": f"Offer Revised for {req_comm}",
                    "offer_withdrawn": f"Offer Withdrawn on {req_comm} Request",
                    "offer_selected": f"Your {req_comm} Offer Was Provisionally Selected!",
                    "offer_rejected": f"Offer Update on {req_comm} Request",
                    "selection_cancelled": f"Provisional Selection Cancelled ({req_comm})",
                    "offer_invalidated": f"Offer Invalidated ({req_comm})",
                }
                bodies = {
                    "offer_received": f"A new competitive offer was submitted on your {req_comm} request (#{req_id}). Open Live Offers to compare.",
                    "offer_revised": f"An active offer on your {req_comm} request (#{req_id}) was revised. Review the latest terms.",
                    "offer_withdrawn": f"An offer on {req_comm} request (#{req_id}) was withdrawn by the bidder.",
                    "offer_selected": f"Your offer (#{offer_id_val}) for {req_comm} was provisionally selected. Final deal confirmation follows in Phase 9.",
                    "offer_rejected": f"Your offer (#{offer_id_val}) for {req_comm} was not selected.",
                    "selection_cancelled": f"Provisional selection on offer #{offer_id_val} ({req_comm}) was cancelled.",
                    "offer_invalidated": f"Offer #{offer_id_val} for {req_comm} is no longer active because the request closed.",
                }
                title = titles[ev_type]
                body = bodies[ev_type]

            elif ev_type in ("match_withdrawn", "request_cancelled", "request_expired"):
                notif_type = ev_type
                category = "updates"
                status_word = "cancelled" if ev_type == "request_cancelled" else ("expired" if ev_type == "request_expired" else "withdrawn")
                title = f"{req_comm} Request #{req_id} {status_word.capitalize()}"
                body = f"The {req_comm} marketplace request (#{req_id}) is now {status_word}."
                action_url = "#notifications"
                # Also expire prior unread request notifications for this request
                conn.execute(
                    """
                    UPDATE notifications
                    SET status = 'expired'
                    WHERE related_request_id = ? AND user_id = ? AND status IN ('unread', 'read')
                      AND notification_type IN ('matched_sell_request', 'matched_buy_request', 'direct_inquiry')
                    """,
                    (req_id, recipient_uid),
                )
            elif is_chat_event:
                try:
                    ev_payload = json.loads(ev["payload_json"] or "{}")
                except Exception:
                    ev_payload = {}
                conv_id = ev_payload.get("conversation_id")
                data_payload["conversation_id"] = conv_id
                notif_type = ev_type
                category = "messages"
                action_url = "#messages"
                if ev_type == "chat_message_received":
                    title = f"New Message on {req_comm}"
                    # Privacy: never include private message text in notification/lock-screen body
                    body = f"You received a new private marketplace message regarding {req_comm}. Open Messages to view."
                    priority = "high"
                    dedup_key = f"chat:{ev['event_id']}"
                elif ev_type == "counteroffer_received":
                    title = f"New Counteroffer on {req_comm}"
                    body = f"A trading partner proposed updated terms for {req_comm}. Review in Messages."
                    priority = "high"
                    dedup_key = f"neg_recv:{match_id}:{ev['event_id']}"
                elif ev_type == "counteroffer_accepted":
                    title = f"Counteroffer Provisionally Accepted ({req_comm})"
                    body = f"Your proposed terms for {req_comm} were provisionally accepted. Review in Messages & Live Offers."
                    priority = "high"
                    dedup_key = f"neg_acc:{match_id}:{ev['event_id']}"
                elif ev_type == "counteroffer_declined":
                    title = f"Counteroffer Declined ({req_comm})"
                    body = f"Your counteroffer for {req_comm} was declined. Open Messages to propose new terms."
                    priority = "normal"
                    dedup_key = f"neg_dec:{match_id}:{ev['event_id']}"
                elif ev_type == "counteroffer_withdrawn":
                    title = f"Counteroffer Withdrawn ({req_comm})"
                    body = f"A pending counteroffer for {req_comm} was withdrawn."
                    priority = "normal"
                    dedup_key = f"neg_wdr:{match_id}:{ev['event_id']}"
                else:
                    title = f"Counteroffer Expired ({req_comm})"
                    body = f"A pending counteroffer for {req_comm} has expired."
                    priority = "normal"
                    dedup_key = f"neg_exp:{match_id}:{ev['event_id']}"
            elif ev_type in (
                "deal_created",
                "deal_party_confirmed",
                "deal_confirmed",
                "deal_status_updated",
                "deal_completion_requested",
                "deal_completed",
                "deal_cancelled",
                "deal_disputed",
                "verification_updated",
            ):
                notif_type = ev_type
                category = "deals"
                action_url = "#deals"
                dedup_key = f"deal:{ev_type}:{match_id}:{ev['event_id']}"
                priority = "high" if ev_type in ("deal_created", "deal_confirmed", "deal_completed", "deal_disputed") else "normal"
                title_map = {
                    "deal_created": f"Pending Deal Created ({req_comm})",
                    "deal_party_confirmed": f"Partner Confirmed Deal ({req_comm})",
                    "deal_confirmed": f"Deal Confirmed ({req_comm})",
                    "deal_status_updated": f"Fulfillment Updated ({req_comm})",
                    "deal_completion_requested": f"Confirm Handover / Receipt ({req_comm})",
                    "deal_completed": f"Transaction Completed ({req_comm})",
                    "deal_cancelled": f"Deal Cancelled ({req_comm})",
                    "deal_disputed": f"Dispute Raised on Deal ({req_comm})",
                    "verification_updated": "Account Verification Updated",
                }
                title = title_map[ev_type]
                body = (
                    "Your account verification status was updated after administrative review. Check Profile Settings."
                    if ev_type == "verification_updated"
                    else f"Deal #{match_id} for {req_comm} has an update. Open My Deals / My Purchases to review."
                )
            else:
                conn.execute("UPDATE matching_events_outbox SET processed = 1 WHERE event_id = ?", (ev["event_id"],))
                continue

            if not _pref_allows_type(prefs, notif_type):
                conn.execute("UPDATE matching_events_outbox SET processed = 1 WHERE event_id = ?", (ev["event_id"],))
                continue

            cur = conn.execute(
                """
                INSERT OR IGNORE INTO notifications (
                    user_id, target_role, sender_user_id, category, notification_type,
                    related_request_id, related_match_id, title, body, data_json,
                    priority, status, delivery_status, expires_at, dedup_key, action_url,
                    is_read, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'unread', 'pending', ?, ?, ?, 0, ?)
                """,
                (
                    recipient_uid,
                    recipient_role,
                    sender_id,
                    category,
                    notif_type,
                    req_id,
                    match_id,
                    title,
                    body,
                    json.dumps(data_payload),
                    priority,
                    req_row["expires_at"] if req_row else None,
                    dedup_key,
                    action_url,
                    now_iso,
                ),
            )
            if cur.rowcount and cur.lastrowid:
                n_row = conn.execute(
                    "SELECT * FROM notifications WHERE notification_id = ?",
                    (cur.lastrowid,),
                ).fetchone()
                if n_row:
                    created_events.append((recipient_uid, _notif_row_to_dict(n_row)))

            conn.execute("UPDATE matching_events_outbox SET processed = 1 WHERE event_id = ?", (ev["event_id"],))

        conn.commit()
        return created_events
    finally:
        conn.close()


async def dispatch_outbox_notifications() -> int:
    """Process outbox events and push real-time WebSocket frames to connected recipients."""
    events = await asyncio.to_thread(process_pending_outbox_events_sync)
    sent_ids: list[int] = []
    for recipient_uid, notif in events:
        ok = await notification_hub.send_to_user(
            recipient_uid,
            {"event": "notification", "notification": notif},
        )
        if ok:
            sent_ids.append(int(notif["notification_id"]))

    if sent_ids:
        def _mark_sent() -> None:
            conn = get_marketplace_connection()
            try:
                conn.execute(
                    f"UPDATE notifications SET delivery_status = 'sent' WHERE notification_id IN ({','.join('?' * len(sent_ids))})",
                    sent_ids,
                )
                conn.commit()
            finally:
                conn.close()
        await asyncio.to_thread(_mark_sent)
    return len(events)


# ---------------------------------------------------------------------------
# Notification Center Queries & Actions
# ---------------------------------------------------------------------------

def list_user_notifications(
    user_id: str,
    role: str | None = None,
    tab: str = "all",
    since_id: int | None = None,
    limit: int = 30,
    offset: int = 0,
) -> dict[str, Any]:
    init_marketplace_schema()
    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        expire_stale_marketplace_records(conn)
        conn.commit()

        where = ["user_id = ?"]
        params: list[Any] = [user_id]

        if role in ("farmer", "buyer"):
            where.append("target_role IN (?, 'all')")
            params.append(role)

        if since_id is not None:
            where.append("notification_id > ?")
            params.append(since_id)

        if tab == "unread":
            where.append("status = 'unread'")
        elif tab == "requests":
            where.append("category = 'requests' AND status != 'archived'")
        elif tab == "updates":
            where.append("category = 'updates' AND status != 'archived'")
        elif tab == "system":
            where.append("category = 'system' AND status != 'archived'")
        elif tab == "archived":
            where.append("status = 'archived'")
        else:
            where.append("status != 'archived'")

        sql_where = " AND ".join(where)
        total = conn.execute(f"SELECT COUNT(*) FROM notifications WHERE {sql_where}", params).fetchone()[0]
        rows = conn.execute(
            f"SELECT * FROM notifications WHERE {sql_where} ORDER BY notification_id DESC LIMIT ? OFFSET ?",
            [*params, max(1, min(limit, 100)), max(0, offset)],
        ).fetchall()

        unread_params: list[Any] = [user_id]
        unread_role_sql = ""
        if role in ("farmer", "buyer"):
            unread_role_sql = " AND target_role IN (?, 'all')"
            unread_params.append(role)
        unread_count = conn.execute(
            f"SELECT COUNT(*) FROM notifications WHERE user_id = ? AND status = 'unread'{unread_role_sql}",
            unread_params,
        ).fetchone()[0]

        return {
            "total": int(total),
            "unread_count": int(unread_count),
            "items": [_notif_row_to_dict(r) for r in rows],
        }
    finally:
        conn.close()


def mark_notification_read(user_id: str, notification_id: int) -> dict[str, Any]:
    init_marketplace_schema()
    conn = get_marketplace_connection()
    try:
        row = conn.execute("SELECT * FROM notifications WHERE notification_id = ?", (notification_id,)).fetchone()
        if not row:
            raise MarketplaceError("Notification not found.", 404)
        if row["user_id"] != user_id:
            raise MarketplaceError("Not authorized to access this notification.", 403)
        now_iso = _utc_now_iso()
        next_status = "read" if row["status"] == "unread" else row["status"]
        conn.execute(
            "UPDATE notifications SET is_read = 1, status = ?, read_at = COALESCE(read_at, ?) WHERE notification_id = ?",
            (next_status, now_iso, notification_id),
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM notifications WHERE notification_id = ?", (notification_id,)).fetchone()
        return _notif_row_to_dict(updated)
    finally:
        conn.close()


def mark_all_notifications_read(user_id: str, role: str | None = None) -> dict[str, Any]:
    init_marketplace_schema()
    conn = get_marketplace_connection()
    now_iso = _utc_now_iso()
    try:
        if role in ("farmer", "buyer"):
            cur = conn.execute(
                "UPDATE notifications SET is_read = 1, status = 'read', read_at = COALESCE(read_at, ?) WHERE user_id = ? AND status = 'unread' AND target_role IN (?, 'all')",
                (now_iso, user_id, role),
            )
        else:
            cur = conn.execute(
                "UPDATE notifications SET is_read = 1, status = 'read', read_at = COALESCE(read_at, ?) WHERE user_id = ? AND status = 'unread'",
                (now_iso, user_id),
            )
        conn.commit()
        return {"marked_read": int(cur.rowcount or 0)}
    finally:
        conn.close()


def archive_notification(user_id: str, notification_id: int) -> dict[str, Any]:
    init_marketplace_schema()
    conn = get_marketplace_connection()
    try:
        row = conn.execute("SELECT * FROM notifications WHERE notification_id = ?", (notification_id,)).fetchone()
        if not row:
            raise MarketplaceError("Notification not found.", 404)
        if row["user_id"] != user_id:
            raise MarketplaceError("Not authorized to archive this notification.", 403)
        conn.execute(
            "UPDATE notifications SET status = 'archived', is_read = 1, read_at = COALESCE(read_at, ?) WHERE notification_id = ?",
            (_utc_now_iso(), notification_id),
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM notifications WHERE notification_id = ?", (notification_id,)).fetchone()
        return _notif_row_to_dict(updated)
    finally:
        conn.close()


def acknowledge_notification_delivery(user_id: str, notification_id: int) -> dict[str, Any]:
    init_marketplace_schema()
    conn = get_marketplace_connection()
    try:
        row = conn.execute("SELECT user_id FROM notifications WHERE notification_id = ?", (notification_id,)).fetchone()
        if not row:
            raise MarketplaceError("Notification not found.", 404)
        if row["user_id"] != user_id:
            raise MarketplaceError("Not authorized.", 403)
        conn.execute(
            "UPDATE notifications SET delivery_status = 'acknowledged' WHERE notification_id = ?",
            (notification_id,),
        )
        conn.commit()
        return {"acknowledged": True, "notification_id": notification_id}
    finally:
        conn.close()
