"""Phase 5 Location-Based Smart Matching Engine (Geospatial Haversine + Deterministic Eligibility & Ranking)."""

from __future__ import annotations

import json
import math
import sqlite3
import threading
import time
import uuid
from datetime import datetime, timezone
from typing import Any

from services.auth_service import _init_auth_db
from services.marketplace_schema import get_marketplace_connection, init_marketplace_schema
from services.marketplace_service import (
    MULTILINGUAL_COMMODITY_ALIASES,
    MarketplaceError,
    expire_stale_marketplace_records,
    sanitize_text,
)

EARTH_RADIUS_KM = 6371.0088

DEFAULT_RANKING_WEIGHTS: dict[str, float] = {
    "active_demand_or_supply": 35.0,
    "distance": 25.0,
    "quantity": 15.0,
    "price": 15.0,
    "delivery": 10.0,
}

_MATCH_RATE_LOCK = threading.Lock()
_MATCH_REFRESH_TS: dict[str, float] = {}
MAX_REFRESHES_PER_MINUTE = 30


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def check_match_refresh_rate_limit(user_id: str) -> None:
    now = time.time()
    with _MATCH_RATE_LOCK:
        stamps = [t for t in _MATCH_REFRESH_TS.get(user_id, []) if now - t < 60.0]
        if len(stamps) >= MAX_REFRESHES_PER_MINUTE:
            raise MarketplaceError("Too many matching refresh requests. Please wait a minute.", 429)
        stamps.append(now)
        _MATCH_REFRESH_TS[user_id] = stamps


def validate_coordinates(lat: float | None, lon: float | None) -> tuple[float | None, float | None]:
    if lat is None and lon is None:
        return None, None
    if lat is None or lon is None:
        raise MarketplaceError("Both latitude and longitude must be provided together.", 422)
    if not isinstance(lat, (int, float)) or not isinstance(lon, (int, float)):
        raise MarketplaceError("Coordinates must be numeric.", 422)
    if math.isnan(lat) or math.isnan(lon) or math.isinf(lat) or math.isinf(lon):
        raise MarketplaceError("Invalid coordinates.", 422)
    if lat < -90.0 or lat > 90.0 or lon < -180.0 or lon > 180.0:
        raise MarketplaceError("Latitude must be [-90, 90] and longitude [-180, 180].", 422)
    return round(float(lat), 6), round(float(lon), 6)


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute straight-line Haversine distance in kilometers."""
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2.0) ** 2 + math.cos(p1) * math.cos(p2) * (math.sin(dl / 2.0) ** 2)
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))
    return round(EARTH_RADIUS_KM * c, 2)


def _canonical_commodity(raw: str) -> str:
    clean = str(raw or "").strip().lower()
    for canon, aliases in MULTILINGUAL_COMMODITY_ALIASES.items():
        if clean == canon or clean in [a.lower() for a in aliases]:
            return canon
    return clean


def _commodities_compatible(req_commodity: str, candidate_commodities: list[str]) -> bool:
    target = _canonical_commodity(req_commodity)
    return any(_canonical_commodity(c) == target for c in candidate_commodities if str(c).strip())


def _delivery_compatible(pref_a: str | None, pref_b: str | None) -> bool:
    a = (pref_a or "either").strip().lower()
    b = (pref_b or "either").strip().lower()
    if a in ("either", "pickup_or_delivery", "") or b in ("either", "pickup_or_delivery", ""):
        return True
    return a == b


def _load_auth_users_map() -> dict[str, dict[str, Any]]:
    """Load safe display metadata for registered users from agripulse_auth.db (no passwords/PII)."""
    conn = _init_auth_db()
    try:
        users = conn.execute("SELECT user_id, full_name, roles_json, verification_status FROM users").fetchall()
        f_profs = {
            r["user_id"]: r
            for r in conn.execute("SELECT user_id, farm_name, district, taluk_or_village, primary_crops FROM farmer_profiles").fetchall()
        }
        b_profs = {
            r["user_id"]: r
            for r in conn.execute("SELECT user_id, business_name, buyer_type, district, preferred_commodities, service_radius_km FROM buyer_profiles").fetchall()
        }
        out: dict[str, dict[str, Any]] = {}
        for u in users:
            uid = u["user_id"]
            try:
                roles = json.loads(u["roles_json"] or '["farmer"]')
            except Exception:
                roles = ["farmer"]
            fp = f_profs.get(uid)
            bp = b_profs.get(uid)
            out[uid] = {
                "user_id": uid,
                "full_name": u["full_name"],
                "roles": roles,
                "verification_status": u["verification_status"] or "unverified",
                "farmer_profile": dict(fp) if fp else None,
                "buyer_profile": dict(bp) if bp else None,
            }
        return out
    finally:
        conn.close()


def _pref_row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
    try:
        comms = json.loads(row["preferred_commodities_json"] or "[]")
    except Exception:
        comms = []
    return {
        "user_id": row["user_id"],
        "marketplace_role": row["marketplace_role"],
        "preferred_commodities": comms,
        "min_qty_kg": row["min_qty_kg"],
        "max_qty_kg": row["max_qty_kg"],
        "preferred_radius_km": float(row["preferred_radius_km"] or 25.0),
        "discovery_enabled": bool(row["discovery_enabled"]),
        "matching_available": bool(row["matching_available"]),
        "delivery_preference": row["delivery_preference"] or "either",
        "max_budget_per_kg_inr": round(row["max_budget_per_kg_paise"] / 100.0, 2) if row["max_budget_per_kg_paise"] else None,
        "min_price_per_kg_inr": round(row["min_price_per_kg_paise"] / 100.0, 2) if row["min_price_per_kg_paise"] else None,
        "district": row["district"] or "",
        "state": row["state"] or "Karnataka",
        "approx_area": row["approx_area"] or "",
        "latitude": row["latitude"],
        "longitude": row["longitude"],
        "has_coordinates": row["latitude"] is not None and row["longitude"] is not None,
        "location_source": row["location_source"] or "manual",
        "location_accuracy_m": row["location_accuracy_m"],
        "location_updated_at": row["location_updated_at"],
        "updated_at": row["updated_at"],
    }


def _ensure_pref_for_user(conn: sqlite3.Connection, user_id: str, role: str, auth_info: dict[str, Any] | None) -> dict[str, Any]:
    row = conn.execute(
        "SELECT * FROM matching_preferences WHERE user_id = ? AND marketplace_role = ?",
        (user_id, role),
    ).fetchone()
    if row:
        return _pref_row_to_dict(row)

    # Seed defaults from onboarding profile if present
    comms: list[str] = []
    district = "Karnataka"
    approx_area = ""
    radius = 25.0
    if auth_info:
        if role == "farmer" and auth_info.get("farmer_profile"):
            fp = auth_info["farmer_profile"]
            try:
                comms = json.loads(fp.get("primary_crops") or "[]")
            except Exception:
                comms = []
            district = fp.get("district") or "Karnataka"
            approx_area = fp.get("taluk_or_village") or district
        elif role == "buyer" and auth_info.get("buyer_profile"):
            bp = auth_info["buyer_profile"]
            try:
                comms = json.loads(bp.get("preferred_commodities") or "[]")
            except Exception:
                comms = []
            district = bp.get("district") or "Karnataka"
            approx_area = district
            radius = float(bp.get("service_radius_km") or 25.0)

    now_iso = _utc_now_iso()
    conn.execute(
        """
        INSERT INTO matching_preferences (
            user_id, marketplace_role, preferred_commodities_json, preferred_radius_km,
            discovery_enabled, matching_available, delivery_preference,
            district, state, approx_area, location_source, updated_at
        )
        VALUES (?, ?, ?, ?, 1, 1, 'either', ?, 'Karnataka', ?, 'manual', ?)
        ON CONFLICT(user_id, marketplace_role) DO NOTHING
        """,
        (user_id, role, json.dumps(comms), radius, district, approx_area, now_iso),
    )
    created = conn.execute(
        "SELECT * FROM matching_preferences WHERE user_id = ? AND marketplace_role = ?",
        (user_id, role),
    ).fetchone()
    return _pref_row_to_dict(created)


def get_matching_preferences(user: dict[str, Any], role: str) -> dict[str, Any]:
    if role not in ("farmer", "buyer"):
        raise MarketplaceError("Role must be 'farmer' or 'buyer'.", 422)
    init_marketplace_schema()
    auth_map = _load_auth_users_map()
    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        pref = _ensure_pref_for_user(conn, user["user_id"], role, auth_map.get(user["user_id"]))
        conn.commit()
        return pref
    finally:
        conn.close()


def upsert_matching_preferences(user: dict[str, Any], role: str, payload: dict[str, Any]) -> dict[str, Any]:
    if role not in ("farmer", "buyer"):
        raise MarketplaceError("Role must be 'farmer' or 'buyer'.", 422)
    if role not in user.get("roles", []):
        raise MarketplaceError(f"Your account does not hold the '{role}' role.", 403)

    init_marketplace_schema()
    auth_map = _load_auth_users_map()
    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        cur_pref = _ensure_pref_for_user(conn, user["user_id"], role, auth_map.get(user["user_id"]))

        lat = payload.get("latitude", cur_pref["latitude"])
        lon = payload.get("longitude", cur_pref["longitude"])
        if payload.get("clear_coordinates"):
            lat, lon = None, None
        else:
            lat, lon = validate_coordinates(lat, lon)

        radius = float(payload.get("preferred_radius_km", cur_pref["preferred_radius_km"]))
        if radius < 1 or radius > 200:
            raise MarketplaceError("Preferred search radius must be between 1 and 200 km.", 422)

        comms = payload.get("preferred_commodities", cur_pref["preferred_commodities"])
        comms_clean = [sanitize_text(c, 60) for c in comms if str(c).strip()]

        min_qty = payload.get("min_qty_kg", cur_pref["min_qty_kg"])
        max_qty = payload.get("max_qty_kg", cur_pref["max_qty_kg"])
        if min_qty is not None and float(min_qty) <= 0:
            raise MarketplaceError("Minimum quantity must be positive.", 422)
        if max_qty is not None and float(max_qty) <= 0:
            raise MarketplaceError("Maximum quantity must be positive.", 422)
        if min_qty is not None and max_qty is not None and float(min_qty) > float(max_qty):
            raise MarketplaceError("Minimum quantity cannot exceed maximum quantity.", 422)

        loc_source = sanitize_text(payload.get("location_source") or cur_pref["location_source"], 30)
        loc_acc = payload.get("location_accuracy_m", cur_pref["location_accuracy_m"])
        now_iso = _utc_now_iso()
        loc_updated = now_iso if ("latitude" in payload or "district" in payload or "approx_area" in payload) else cur_pref["location_updated_at"]

        conn.execute(
            """
            UPDATE matching_preferences
            SET preferred_commodities_json = ?, min_qty_kg = ?, max_qty_kg = ?,
                preferred_radius_km = ?, discovery_enabled = ?, matching_available = ?,
                delivery_preference = ?, district = ?, state = ?, approx_area = ?,
                latitude = ?, longitude = ?, location_source = ?, location_accuracy_m = ?,
                location_updated_at = ?, updated_at = ?
            WHERE user_id = ? AND marketplace_role = ?
            """,
            (
                json.dumps(comms_clean),
                float(min_qty) if min_qty is not None else None,
                float(max_qty) if max_qty is not None else None,
                radius,
                1 if payload.get("discovery_enabled", cur_pref["discovery_enabled"]) else 0,
                1 if payload.get("matching_available", cur_pref["matching_available"]) else 0,
                sanitize_text(payload.get("delivery_preference") or cur_pref["delivery_preference"], 30),
                sanitize_text(payload.get("district") if "district" in payload else cur_pref["district"], 80),
                sanitize_text(payload.get("state") if "state" in payload else cur_pref["state"], 60),
                sanitize_text(payload.get("approx_area") if "approx_area" in payload else cur_pref["approx_area"], 120),
                lat,
                lon,
                loc_source,
                float(loc_acc) if loc_acc is not None else None,
                loc_updated,
                now_iso,
                user["user_id"],
                role,
            ),
        )
        conn.commit()
        updated = conn.execute(
            "SELECT * FROM matching_preferences WHERE user_id = ? AND marketplace_role = ?",
            (user["user_id"], role),
        ).fetchone()
        return _pref_row_to_dict(updated)
    finally:
        conn.close()


def _emit_outbox_event(
    conn: sqlite3.Connection,
    event_type: str,
    request_id: int,
    match_id: int | None = None,
    recipient_user_id: str | None = None,
    recipient_role: str | None = None,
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
            match_id,
            recipient_user_id,
            recipient_role,
            json.dumps(payload or {}),
            _utc_now_iso(),
        ),
    )


def _match_row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
    try:
        reasons = json.loads(row["explanation_json"] or "[]")
    except Exception:
        reasons = []
    return {
        "match_id": row["match_id"],
        "request_id": row["request_id"],
        "matched_user_id": row["matched_user_id"],
        "matched_role": row["matched_role"],
        "related_listing_id": row["related_listing_id"],
        "related_opposite_request_id": row["related_opposite_request_id"],
        "distance_km": row["distance_km"],
        "match_score": row["match_score"],
        "match_tier": row["match_tier"],
        "status": row["status"],
        "reasons": reasons,
        "matched_display_name": row["matched_display_name"],
        "matched_category": row["matched_category"],
        "matched_district": row["matched_district"],
        "matched_location_label": row["matched_location_label"],
        "matched_verification_status": row["matched_verification_status"],
        "matched_available_qty_kg": row["matched_available_qty_kg"],
        "matched_price_per_kg_inr": row["matched_price_per_kg_inr"],
        "matched_variety": row["matched_variety"] or "",
        "matched_quality_grade": row["matched_quality_grade"] or "",
        "matched_delivery_preference": row["matched_delivery_preference"] or "either",
        "expires_at": row["expires_at"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def run_matching_for_request(
    request_id: int,
    owner_user_id: str | None = None,
    weights: dict[str, float] | None = None,
) -> dict[str, Any]:
    """Run deterministic smart matching for an open BUY or SELL request."""
    init_marketplace_schema()
    w = {**DEFAULT_RANKING_WEIGHTS, **(weights or {})}
    auth_map = _load_auth_users_map()
    conn = get_marketplace_connection()
    now_iso = _utc_now_iso()

    try:
        conn.execute("BEGIN IMMEDIATE")
        expire_stale_marketplace_records(conn)

        req_row = conn.execute("SELECT * FROM trade_requests WHERE request_id = ?", (request_id,)).fetchone()
        if not req_row:
            raise MarketplaceError("Marketplace request not found.", 404)
        if owner_user_id is not None and req_row["creator_user_id"] != owner_user_id:
            raise MarketplaceError("Not authorized to run matching for this request.", 403)
        if req_row["status"] != "open":
            raise MarketplaceError(f"Cannot match a request with status '{req_row['status']}'.", 409)

        req_owner_id = str(req_row["creator_user_id"])
        req_type = str(req_row["request_type"])  # 'sell' or 'buy'
        target_role = "buyer" if req_type == "sell" else "farmer"
        req_role = "farmer" if req_type == "sell" else "buyer"
        req_radius_km = float(req_row["max_transport_distance_km"] or 25.0)
        req_qty_kg = float(req_row["requested_qty_kg"] or 0.0)
        req_price_paise = req_row["expected_price_per_kg_paise"]
        req_commodity = str(req_row["commodity"])
        req_district = str(req_row["district"] or "")
        req_delivery = str(req_row["preferred_delivery_mode"] or "either")

        owner_pref = _ensure_pref_for_user(conn, req_owner_id, req_role, auth_map.get(req_owner_id))
        owner_lat, owner_lon = owner_pref["latitude"], owner_pref["longitude"]

        # Load blocked relationships
        blocked_rows = conn.execute(
            "SELECT blocker_user_id, blocked_user_id FROM blocked_users WHERE blocker_user_id = ? OR blocked_user_id = ?",
            (req_owner_id, req_owner_id),
        ).fetchall()
        blocked_ids = {
            r["blocked_user_id"] if r["blocker_user_id"] == req_owner_id else r["blocker_user_id"]
            for r in blocked_rows
        }

        # Preload opposite-side open requests and active listings
        opposite_type = "buy" if req_type == "sell" else "sell"
        opp_reqs_by_user: dict[str, list[sqlite3.Row]] = {}
        for r in conn.execute(
            "SELECT * FROM trade_requests WHERE request_type = ? AND status = 'open'",
            (opposite_type,),
        ).fetchall():
            opp_reqs_by_user.setdefault(str(r["creator_user_id"]), []).append(r)

        listings_by_farmer: dict[str, list[sqlite3.Row]] = {}
        if target_role == "farmer":
            for l in conn.execute(
                "SELECT * FROM product_listings WHERE status = 'active' AND (available_qty_kg - reserved_qty_kg) > 0"
            ).fetchall():
                listings_by_farmer.setdefault(str(l["farmer_user_id"]), []).append(l)

        eligible_candidates: list[dict[str, Any]] = []

        for cand_uid, cand_auth in auth_map.items():
            # Mandatory Filter 1: No self-matching
            if cand_uid == req_owner_id:
                continue
            # Mandatory Filter 2: No blocked users
            if cand_uid in blocked_ids:
                continue
            # Mandatory Filter 3: Must hold target role
            if target_role not in cand_auth.get("roles", []):
                continue

            cand_pref = _ensure_pref_for_user(conn, cand_uid, target_role, cand_auth)
            # Mandatory Filter 4: Explicit discovery consent & availability
            if not cand_pref["discovery_enabled"] or not cand_pref["matching_available"]:
                continue

            # Mandatory Filter 5: Location & Radius
            cand_lat, cand_lon = cand_pref["latitude"], cand_pref["longitude"]
            dist_km: float | None = None
            reasons: list[str] = []

            if owner_lat is not None and owner_lon is not None and cand_lat is not None and cand_lon is not None:
                dist_km = haversine_km(owner_lat, owner_lon, cand_lat, cand_lon)
                effective_radius = min(req_radius_km, cand_pref["preferred_radius_km"])
                if dist_km > effective_radius:
                    continue
                reasons.append(f"Located within {effective_radius:g} km radius (~{dist_km} km straight-line)")
            else:
                # Coordinates missing on one or both sides -> fall back strictly to same district
                cand_dist = cand_pref["district"].strip().lower()
                r_dist = req_district.strip().lower()
                if not cand_dist or not r_dist or cand_dist != r_dist:
                    continue
                reasons.append(f"Same district ({cand_pref['district']}; distance unavailable without coordinates)")

            # Mandatory Filter 6: Commodity & Supply/Demand Compatibility
            cand_opp_reqs = [
                r for r in opp_reqs_by_user.get(cand_uid, [])
                if _commodities_compatible(req_commodity, [r["commodity"]])
            ]
            cand_listings = [
                l for l in listings_by_farmer.get(cand_uid, [])
                if _commodities_compatible(req_commodity, [l["commodity"]])
            ]
            pref_match = _commodities_compatible(req_commodity, cand_pref["preferred_commodities"])

            if not cand_opp_reqs and not cand_listings and not pref_match:
                continue

            # Delivery preference compatibility
            if not _delivery_compatible(req_delivery, cand_pref["delivery_preference"]):
                continue

            # Determine match tier & scoring
            score = 0.0
            match_tier = "preference"
            related_listing_id: int | None = None
            related_opp_req_id: int | None = None
            matched_qty: float | None = None
            matched_price_inr: float | None = None
            matched_variety = ""
            matched_grade = ""

            if target_role == "buyer":
                if cand_opp_reqs:
                    best_opp = cand_opp_reqs[0]
                    match_tier = "active_demand"
                    related_opp_req_id = best_opp["request_id"]
                    matched_qty = float(best_opp["requested_qty_kg"] or 0)
                    matched_price_inr = (
                        round(best_opp["expected_price_per_kg_paise"] / 100.0, 2)
                        if best_opp["expected_price_per_kg_paise"]
                        else None
                    )
                    score += w["active_demand_or_supply"]
                    reasons.append("Has an active purchase request for this crop")
                else:
                    score += w["active_demand_or_supply"] * 0.3
                    reasons.append("Matches buyer's preferred commodity")

                b_prof = cand_auth.get("buyer_profile") or {}
                display_name = b_prof.get("business_name") or cand_auth["full_name"]
                category = b_prof.get("buyer_type") or "Buyer"
            else:
                # Target is Farmer: prioritize confirmed listings, then active sell requests, then preferences
                if cand_listings:
                    # Pick best listing with unallocated qty; prevent duplicate farmer matches
                    best_l = max(
                        cand_listings,
                        key=lambda x: float(x["available_qty_kg"] or 0) - float(x["reserved_qty_kg"] or 0),
                    )
                    avail_kg = float(best_l["available_qty_kg"] or 0) - float(best_l["reserved_qty_kg"] or 0)
                    min_ord = float(best_l["min_order_qty_kg"] or 1.0)
                    if req_qty_kg < min_ord and not bool(req_row["allow_partial_fulfillment"]):
                        continue
                    match_tier = "confirmed_listing"
                    related_listing_id = best_l["listing_id"]
                    matched_qty = round(avail_kg, 2)
                    matched_price_inr = round((best_l["price_per_kg_paise"] or 0) / 100.0, 2)
                    matched_variety = best_l["variety"] or ""
                    matched_grade = best_l["quality_grade"] or ""
                    score += w["active_demand_or_supply"]
                    reasons.append("Has confirmed available produce listing")
                    if avail_kg >= req_qty_kg:
                        score += w["quantity"]
                        reasons.append("Available quantity meets your requirement")
                    else:
                        score += w["quantity"] * 0.5
                elif cand_opp_reqs:
                    best_opp = cand_opp_reqs[0]
                    match_tier = "active_supply"
                    related_opp_req_id = best_opp["request_id"]
                    matched_qty = float(best_opp["requested_qty_kg"] or 0)
                    matched_price_inr = (
                        round(best_opp["expected_price_per_kg_paise"] / 100.0, 2)
                        if best_opp["expected_price_per_kg_paise"]
                        else None
                    )
                    score += w["active_demand_or_supply"] * 0.8
                    reasons.append("Has an active selling request for this crop")
                else:
                    match_tier = "preference"
                    score += w["active_demand_or_supply"] * 0.25
                    reasons.append("Grows this commodity (inventory not yet listed)")

                f_prof = cand_auth.get("farmer_profile") or {}
                display_name = f_prof.get("farm_name") or cand_auth["full_name"]
                category = "Farmer"

            # Distance score
            if dist_km is not None:
                eff_r = max(1.0, min(req_radius_km, cand_pref["preferred_radius_km"]))
                score += w["distance"] * max(0.0, 1.0 - (dist_km / eff_r))
            else:
                score += w["distance"] * 0.4

            # Price compatibility (neutral if unknown)
            if req_price_paise and matched_price_inr:
                req_inr = req_price_paise / 100.0
                if (req_type == "buy" and matched_price_inr <= req_inr) or (
                    req_type == "sell" and matched_price_inr >= req_inr
                ):
                    score += w["price"]
                    reasons.append("Price expectation is compatible")
                else:
                    score += w["price"] * 0.4
            else:
                score += w["price"] * 0.35

            # Delivery score
            score += w["delivery"]
            reasons.append("Compatible pickup/delivery preference")

            eligible_candidates.append(
                {
                    "matched_user_id": cand_uid,
                    "matched_role": target_role,
                    "related_listing_id": related_listing_id,
                    "related_opposite_request_id": related_opp_req_id,
                    "distance_km": dist_km,
                    "match_score": round(score, 2),
                    "match_tier": match_tier,
                    "reasons": reasons,
                    "matched_display_name": display_name,
                    "matched_category": category,
                    "matched_district": cand_pref["district"],
                    "matched_location_label": cand_pref["approx_area"] or cand_pref["district"],
                    "matched_verification_status": cand_auth["verification_status"],
                    "matched_available_qty_kg": matched_qty,
                    "matched_price_per_kg_inr": matched_price_inr,
                    "matched_variety": matched_variety,
                    "matched_quality_grade": matched_grade,
                    "matched_delivery_preference": cand_pref["delivery_preference"],
                }
            )

        # Withdraw existing matches that are no longer eligible (preserve 'ignored')
        eligible_uids = {c["matched_user_id"] for c in eligible_candidates}
        existing_rows = conn.execute(
            "SELECT match_id, matched_user_id, status FROM match_records WHERE request_id = ?",
            (request_id,),
        ).fetchall()
        for ex in existing_rows:
            if ex["matched_user_id"] not in eligible_uids and ex["status"] == "matched":
                conn.execute(
                    "UPDATE match_records SET status = 'withdrawn', updated_at = ? WHERE match_id = ?",
                    (now_iso, ex["match_id"]),
                )
                _emit_outbox_event(
                    conn,
                    "match_withdrawn",
                    request_id,
                    ex["match_id"],
                    ex["matched_user_id"],
                    target_role,
                )

        # Upsert eligible matches
        for c in eligible_candidates:
            existing_match = conn.execute(
                "SELECT match_id, status FROM match_records WHERE request_id = ? AND matched_user_id = ? AND matched_role = ?",
                (request_id, c["matched_user_id"], c["matched_role"]),
            ).fetchone()

            if existing_match and existing_match["status"] == "ignored":
                # Keep ignored status, refresh metadata
                conn.execute(
                    """
                    UPDATE match_records
                    SET distance_km = ?, match_score = ?, match_tier = ?, explanation_json = ?,
                        matched_available_qty_kg = ?, matched_price_per_kg_inr = ?, updated_at = ?
                    WHERE match_id = ?
                    """,
                    (
                        c["distance_km"],
                        c["match_score"],
                        c["match_tier"],
                        json.dumps(c["reasons"]),
                        c["matched_available_qty_kg"],
                        c["matched_price_per_kg_inr"],
                        now_iso,
                        existing_match["match_id"],
                    ),
                )
            elif existing_match:
                conn.execute(
                    """
                    UPDATE match_records
                    SET related_listing_id = ?, related_opposite_request_id = ?,
                        distance_km = ?, match_score = ?, match_tier = ?, status = 'matched',
                        explanation_json = ?, matched_display_name = ?, matched_category = ?,
                        matched_district = ?, matched_location_label = ?,
                        matched_available_qty_kg = ?, matched_price_per_kg_inr = ?,
                        expires_at = ?, updated_at = ?
                    WHERE match_id = ?
                    """,
                    (
                        c["related_listing_id"],
                        c["related_opposite_request_id"],
                        c["distance_km"],
                        c["match_score"],
                        c["match_tier"],
                        json.dumps(c["reasons"]),
                        c["matched_display_name"],
                        c["matched_category"],
                        c["matched_district"],
                        c["matched_location_label"],
                        c["matched_available_qty_kg"],
                        c["matched_price_per_kg_inr"],
                        req_row["expires_at"],
                        now_iso,
                        existing_match["match_id"],
                    ),
                )
            else:
                cur = conn.execute(
                    """
                    INSERT INTO match_records (
                        request_id, request_owner_id, matched_user_id, matched_role,
                        related_listing_id, related_opposite_request_id,
                        distance_km, match_score, match_tier, status, explanation_json,
                        matched_display_name, matched_category, matched_district,
                        matched_location_label, matched_verification_status,
                        matched_available_qty_kg, matched_price_per_kg_inr,
                        matched_variety, matched_quality_grade, matched_delivery_preference,
                        expires_at, created_at, updated_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'matched', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        request_id,
                        req_owner_id,
                        c["matched_user_id"],
                        c["matched_role"],
                        c["related_listing_id"],
                        c["related_opposite_request_id"],
                        c["distance_km"],
                        c["match_score"],
                        c["match_tier"],
                        json.dumps(c["reasons"]),
                        c["matched_display_name"],
                        c["matched_category"],
                        c["matched_district"],
                        c["matched_location_label"],
                        c["matched_verification_status"],
                        c["matched_available_qty_kg"],
                        c["matched_price_per_kg_inr"],
                        c["matched_variety"],
                        c["matched_quality_grade"],
                        c["matched_delivery_preference"],
                        req_row["expires_at"],
                        now_iso,
                        now_iso,
                    ),
                )
                _emit_outbox_event(
                    conn,
                    "new_eligible_recipient",
                    request_id,
                    cur.lastrowid,
                    c["matched_user_id"],
                    c["matched_role"],
                    {"match_tier": c["match_tier"], "commodity": req_commodity},
                )

        m_status = "matches_found" if eligible_candidates else "no_matches"
        conn.execute(
            "UPDATE trade_requests SET matching_status = ?, updated_at = ? WHERE request_id = ?",
            (m_status, now_iso, request_id),
        )
        _emit_outbox_event(
            conn,
            "request_matched",
            request_id,
            None,
            req_owner_id,
            req_role,
            {"match_count": len(eligible_candidates), "status": m_status},
        )
        conn.commit()

        final_rows = conn.execute(
            """
            SELECT * FROM match_records
            WHERE request_id = ? AND status = 'matched'
            ORDER BY match_score DESC, COALESCE(distance_km, 999999) ASC
            """,
            (request_id,),
        ).fetchall()
        return {
            "request_id": request_id,
            "matching_status": m_status,
            "match_count": len(final_rows),
            "matches": [_match_row_to_dict(r) for r in final_rows],
        }
    finally:
        conn.close()


def get_matches_for_request(request_id: int, owner_user_id: str) -> dict[str, Any]:
    init_marketplace_schema()
    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        expire_stale_marketplace_records(conn)
        conn.commit()

        req_row = conn.execute("SELECT * FROM trade_requests WHERE request_id = ?", (request_id,)).fetchone()
        if not req_row:
            raise MarketplaceError("Request not found.", 404)
        if req_row["creator_user_id"] != owner_user_id:
            raise MarketplaceError("Not authorized to view matches for this request.", 403)

        rows = conn.execute(
            """
            SELECT * FROM match_records
            WHERE request_id = ? AND status = 'matched'
            ORDER BY match_score DESC, COALESCE(distance_km, 999999) ASC
            """,
            (request_id,),
        ).fetchall()
        return {
            "request_id": request_id,
            "request_status": req_row["status"],
            "matching_status": req_row["matching_status"] or "searching",
            "search_radius_km": float(req_row["max_transport_distance_km"] or 25.0),
            "match_count": len(rows),
            "matches": [_match_row_to_dict(r) for r in rows],
        }
    finally:
        conn.close()


def expand_request_radius(request_id: int, owner_user_id: str, new_radius_km: float) -> dict[str, Any]:
    if new_radius_km < 1 or new_radius_km > 200:
        raise MarketplaceError("Search radius must be between 1 and 200 km.", 422)
    init_marketplace_schema()
    conn = get_marketplace_connection()
    try:
        req_row = conn.execute("SELECT creator_user_id, status FROM trade_requests WHERE request_id = ?", (request_id,)).fetchone()
        if not req_row:
            raise MarketplaceError("Request not found.", 404)
        if req_row["creator_user_id"] != owner_user_id:
            raise MarketplaceError("Not authorized to update this request.", 403)
        if req_row["status"] != "open":
            raise MarketplaceError("Only open requests can expand search radius.", 409)
        conn.execute(
            "UPDATE trade_requests SET max_transport_distance_km = ?, updated_at = ? WHERE request_id = ?",
            (float(new_radius_km), _utc_now_iso(), request_id),
        )
        conn.commit()
    finally:
        conn.close()
    return run_matching_for_request(request_id, owner_user_id=owner_user_id)


def get_matched_incoming_requests(
    user_id: str,
    target_role: str,
    include_ignored: bool = False,
    status_filter: str = "active",
) -> list[dict[str, Any]]:
    """Retrieve genuine automatically-matched incoming requests assigned to this user."""
    if target_role not in ("farmer", "buyer"):
        raise MarketplaceError("Role must be 'farmer' or 'buyer'.", 422)
    init_marketplace_schema()
    auth_map = _load_auth_users_map()
    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        expire_stale_marketplace_records(conn)
        conn.commit()

        req_statuses = ("open",) if status_filter == "active" else ("open", "expired", "cancelled")
        match_statuses = ("matched", "ignored") if include_ignored else ("matched",)
        rows = conn.execute(
            f"""
            SELECT m.*, r.commodity, r.category, r.variety, r.requested_qty_kg, r.original_unit,
                   r.expected_price_per_kg_paise, r.max_budget_paise, r.quality_grade,
                   r.preferred_delivery_mode, r.district, r.location_label, r.expires_at AS req_expires_at,
                   r.status AS req_status, r.notes, r.request_type
            FROM match_records m
            JOIN trade_requests r ON r.request_id = m.request_id
            WHERE m.matched_user_id = ? AND m.matched_role = ?
              AND m.status IN ({','.join('?' * len(match_statuses))})
              AND r.status IN ({','.join('?' * len(req_statuses))})
            ORDER BY m.match_score DESC, m.created_at DESC
            """,
            (user_id, target_role, *match_statuses, *req_statuses),
        ).fetchall()

        out: list[dict[str, Any]] = []
        for r in rows:
            owner_info = auth_map.get(str(r["request_owner_id"]), {})
            owner_name = owner_info.get("full_name", "Marketplace Partner")
            if r["request_type"] == "sell" and owner_info.get("farmer_profile"):
                owner_name = owner_info["farmer_profile"].get("farm_name") or owner_name
            elif r["request_type"] == "buy" and owner_info.get("buyer_profile"):
                owner_name = owner_info["buyer_profile"].get("business_name") or owner_name
            try:
                reasons = json.loads(r["explanation_json"] or "[]")
            except Exception:
                reasons = []
            out.append(
                {
                    "match_id": r["match_id"],
                    "request_id": r["request_id"],
                    "request_type": r["request_type"],
                    "request_status": r["req_status"],
                    "match_status": r["status"],
                    "match_tier": r["match_tier"],
                    "match_score": r["match_score"],
                    "distance_km": r["distance_km"],
                    "reasons": reasons,
                    "sender_display_name": owner_name,
                    "sender_verification_status": owner_info.get("verification_status", "unverified"),
                    "commodity": r["commodity"],
                    "variety": r["variety"] or "",
                    "requested_qty_kg": float(r["requested_qty_kg"] or 0),
                    "expected_price_per_kg_inr": (
                        round(r["expected_price_per_kg_paise"] / 100.0, 2)
                        if r["expected_price_per_kg_paise"]
                        else None
                    ),
                    "max_budget_inr": (
                        round(r["max_budget_paise"] / 100.0, 2)
                        if r["max_budget_paise"]
                        else None
                    ),
                    "quality_grade": r["quality_grade"] or "",
                    "delivery_preference": r["preferred_delivery_mode"] or "either",
                    "location_label": r["location_label"] or r["district"],
                    "expires_at": r["req_expires_at"],
                    "notes": r["notes"] or "",
                    "created_at": r["created_at"],
                }
            )
        return out
    finally:
        conn.close()


def ignore_match(match_id: int, user_id: str) -> dict[str, Any]:
    init_marketplace_schema()
    conn = get_marketplace_connection()
    try:
        row = conn.execute("SELECT * FROM match_records WHERE match_id = ?", (match_id,)).fetchone()
        if not row:
            raise MarketplaceError("Match not found.", 404)
        if row["matched_user_id"] != user_id:
            raise MarketplaceError("Only the matched recipient can ignore this match.", 403)
        conn.execute(
            "UPDATE match_records SET status = 'ignored', updated_at = ? WHERE match_id = ?",
            (_utc_now_iso(), match_id),
        )
        conn.commit()
        return {"match_id": match_id, "status": "ignored"}
    finally:
        conn.close()
