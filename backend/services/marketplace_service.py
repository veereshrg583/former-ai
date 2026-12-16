"""Phase 4 Persistent Marketplace Service: Listings, Requests, Direct Inquiries, Stock Allocation, Expiry, and Safe Image Handling."""

from __future__ import annotations

import io
import json
import re
import sqlite3
import threading
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from PIL import Image, ImageOps

from services.marketplace_schema import (
    BASE_DIR,
    get_marketplace_connection,
    init_marketplace_schema,
)

UPLOAD_DIR = BASE_DIR / "data" / "uploads" / "marketplace"
MAX_IMAGE_BYTES = 5 * 1024 * 1024  # 5 MB raw upload limit
MAX_IMAGE_DIM = 1280
ALLOWED_FORMATS = {"JPEG": ("image/jpeg", ".jpg"), "PNG": ("image/png", ".png"), "WEBP": ("image/webp", ".webp")}

_RATE_LOCK = threading.Lock()
_WRITE_TIMESTAMPS: dict[str, list[float]] = {}
MAX_WRITES_PER_MINUTE = 40

MULTILINGUAL_COMMODITY_ALIASES: dict[str, list[str]] = {
    "tomato": ["tomato", "ಟೊಮೆಟೊ", "टमाटर"],
    "onion": ["onion", "ಈರುಳ್ಳಿ", "प्याज"],
    "potato": ["potato", "ಆಲೂಗಡ್ಡೆ", "आलू"],
    "brinjal": ["brinjal", "ಬದನೆಕಾಯಿ", "बैंगन"],
    "cabbage": ["cabbage", "ಎಲೆಕೋಸು", "पत्ता गोभी"],
    "banana": ["banana", "ಬಾಳೆಹಣ್ಣು", "केला"],
    "pomegranate": ["pomegranate", "ದಾಳಿಂಬೆ", "अनार"],
    "maize": ["maize", "ಮೆಕ್ಕೆಜೋಳ", "मक्का"],
    "paddy": ["paddy", "ಭತ್ತ", "धान"],
    "wheat": ["wheat", "ಗೋಧಿ", "गेहूं"],
    "green gram": ["green gram", "ಹೆಸರುಕಾಳು", "मूंग"],
    "bengal gram": ["bengal gram", "ಕಡಲೆಕಾಳು", "चना"],
    "chilli": ["chilli", "ಮೆಣಸಿನಕಾಯಿ", "मिर्च"],
    "turmeric": ["turmeric", "ಅರಿಶಿನ", "हल्दी"],
    "garlic": ["garlic", "ಬೆಳ್ಳುಳ್ಳಿ", "लहसुन"],
    "groundnut": ["groundnut", "ಶೇಂಗಾ", "मूंगफली"],
    "coconut": ["coconut", "ತೆಂಗಿನಕಾಯಿ", "नारियल"],
    "arecanut": ["arecanut", "ಅಡಿಕೆ", "सुपारी"],
}


class MarketplaceError(Exception):
    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.status_code = status_code


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _today_iso_date() -> str:
    return _utc_now().date().isoformat()


def check_write_rate_limit(user_id: str) -> None:
    now = time.time()
    with _RATE_LOCK:
        stamps = [t for t in _WRITE_TIMESTAMPS.get(user_id, []) if now - t < 60.0]
        if len(stamps) >= MAX_WRITES_PER_MINUTE:
            raise MarketplaceError("Too many marketplace write requests. Please wait a minute.", 429)
        stamps.append(now)
        _WRITE_TIMESTAMPS[user_id] = stamps


def sanitize_text(val: str | None, max_len: int = 200) -> str:
    cleaned = re.sub(r"[\x00-\x1f\x7f]", " ", str(val or "")).strip()
    return cleaned[:max_len]


def to_kilograms(quantity: float, unit: str) -> float:
    u = str(unit or "kg").strip().lower()
    if quantity <= 0 or not isinstance(quantity, (int, float)):
        raise MarketplaceError("Quantity must be greater than 0.", 422)
    if u in ("kg", "kilogram", "kilograms"):
        return round(float(quantity), 3)
    if u in ("quintal", "quintals", "q"):
        return round(float(quantity) * 100.0, 3)
    if u in ("tonne", "tonnes", "ton", "tons", "t"):
        return round(float(quantity) * 1000.0, 3)
    raise MarketplaceError("Unit must be 'kg', 'quintal', or 'tonne'.", 422)


def inr_to_paise(amount_inr: float) -> int:
    if amount_inr <= 0 or not isinstance(amount_inr, (int, float)):
        raise MarketplaceError("Price/amount must be greater than 0.", 422)
    return int(round(float(amount_inr) * 100))


def _validate_expiry(expires_at: str | None) -> str | None:
    if not expires_at or not str(expires_at).strip():
        return None
    raw = str(expires_at).strip()[:10]
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", raw):
        raise MarketplaceError("Expiry date must be in YYYY-MM-DD format.", 422)
    return raw


def expire_stale_marketplace_records(conn: sqlite3.Connection) -> None:
    """Automatically mark expired listings/requests inactive and release reserved stock without deleting history."""
    today = _today_iso_date()
    now_iso = _utc_now().isoformat()

    # Release reserved stock for open SELL requests that have expired
    expired_sell_rows = conn.execute(
        """
        SELECT request_id, related_listing_id, requested_qty_kg
        FROM trade_requests
        WHERE status = 'open' AND request_type = 'sell'
          AND expires_at IS NOT NULL AND expires_at != '' AND expires_at < ?
        """,
        (today,),
    ).fetchall()

    for row in expired_sell_rows:
        if row["related_listing_id"]:
            conn.execute(
                """
                UPDATE product_listings
                SET reserved_qty_kg = MAX(0, reserved_qty_kg - ?), updated_at = ?
                WHERE listing_id = ?
                """,
                (float(row["requested_qty_kg"] or 0), now_iso, row["related_listing_id"]),
            )
        conn.execute(
            "UPDATE trade_requests SET status = 'expired', updated_at = ? WHERE request_id = ?",
            (now_iso, row["request_id"]),
        )

    # Mark remaining expired open/draft BUY/SELL requests and expire their matches & active offers
    conn.execute(
        """
        UPDATE trade_offers
        SET status = 'expired', updated_at = ?
        WHERE status IN ('active', 'revised')
          AND request_id IN (
              SELECT request_id FROM trade_requests
              WHERE status IN ('open', 'draft')
                AND expires_at IS NOT NULL AND expires_at != '' AND expires_at < ?
          )
        """,
        (now_iso, today),
    )
    conn.execute(
        """
        UPDATE match_records
        SET status = 'expired', updated_at = ?
        WHERE status = 'matched'
          AND request_id IN (
              SELECT request_id FROM trade_requests
              WHERE status IN ('open', 'draft')
                AND expires_at IS NOT NULL AND expires_at != '' AND expires_at < ?
          )
        """,
        (now_iso, today),
    )
    conn.execute(
        """
        UPDATE trade_requests
        SET status = 'expired', matching_status = 'expired', updated_at = ?
        WHERE status IN ('open', 'draft')
          AND expires_at IS NOT NULL AND expires_at != '' AND expires_at < ?
        """,
        (now_iso, today),
    )

    # Mark expired listings
    conn.execute(
        """
        UPDATE product_listings
        SET status = 'expired', updated_at = ?
        WHERE status IN ('active', 'draft', 'paused')
          AND expires_at IS NOT NULL AND expires_at != '' AND expires_at < ?
        """,
        (now_iso, today),
    )

    # Invalidate pending negotiations on closed/expired/cancelled requests
    conn.execute(
        """
        UPDATE negotiations
        SET status = 'invalidated', updated_at = ?
        WHERE status = 'pending'
          AND request_id IN (
              SELECT request_id FROM trade_requests WHERE status IN ('cancelled', 'expired', 'closed')
          )
        """,
        (now_iso,),
    )


def _listing_row_to_dict(row: sqlite3.Row, include_private: bool = False) -> dict[str, Any]:
    photos = []
    try:
        photos = json.loads(row["photos_json"] or "[]")
    except Exception:
        photos = []
    avail_kg = float(row["available_qty_kg"] or 0)
    res_kg = float(row["reserved_qty_kg"] or 0)
    unallocated_kg = max(0.0, round(avail_kg - res_kg, 3))
    price_paise = int(row["price_per_kg_paise"] or 0)

    out = {
        "listing_id": row["listing_id"],
        "commodity_id": row["commodity_id"] or row["commodity"].lower().replace(" ", "-"),
        "commodity": row["commodity"],
        "category": row["category"] or "Vegetables",
        "product_name": row["product_name"] or row["commodity"],
        "variety": row["variety"] or "",
        "description": row["description"] or "",
        "photos": photos,
        "available_qty_kg": avail_kg,
        "reserved_qty_kg": res_kg,
        "unallocated_qty_kg": unallocated_kg,
        "original_unit": row["original_unit"] or "kg",
        "price_per_kg_paise": price_paise,
        "price_per_kg_inr": round(price_paise / 100.0, 2),
        "min_order_qty_kg": float(row["min_order_qty_kg"] or 1.0),
        "quality_grade": row["quality_grade"] or "Standard",
        "harvest_date": row["harvest_date"] or "",
        "approximate_location": row["approximate_location"] or row["district"],
        "district": row["district"],
        "state": row["state"] or "Karnataka",
        "delivery_preference": row["delivery_preference"] or "either",
        "status": row["status"],
        "expires_at": row["expires_at"],
        "seller_display_name": row["seller_display_name"] or "Registered Farmer",
        "seller_verification_status": row["seller_verification_status"] or "unverified",
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }
    if include_private:
        out["farmer_user_id"] = row["farmer_user_id"]
    return out


def _request_row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
    exp_paise = row["expected_price_per_kg_paise"]
    min_paise = row["min_acceptable_price_per_kg_paise"]
    max_b_paise = row["max_budget_paise"]
    return {
        "request_id": row["request_id"],
        "creator_role": row["creator_role"],
        "request_type": row["request_type"],
        "related_listing_id": row["related_listing_id"],
        "commodity": row["commodity"],
        "category": row["category"] or "Vegetables",
        "variety": row["variety"] or "",
        "requested_qty_kg": float(row["requested_qty_kg"] or 0),
        "remaining_qty_kg": float(row["remaining_qty_kg"] or 0),
        "original_unit": row["original_unit"] or "kg",
        "expected_price_per_kg_paise": exp_paise,
        "expected_price_per_kg_inr": round(exp_paise / 100.0, 2) if exp_paise else None,
        "min_acceptable_price_per_kg_paise": min_paise,
        "min_acceptable_price_per_kg_inr": round(min_paise / 100.0, 2) if min_paise else None,
        "max_budget_paise": max_b_paise,
        "max_budget_inr": round(max_b_paise / 100.0, 2) if max_b_paise else None,
        "quality_grade": row["quality_grade"] or "",
        "district": row["district"],
        "location_label": row["location_label"] or row["district"],
        "search_radius_km": float(row["max_transport_distance_km"] or 25),
        "delivery_preference": row["preferred_delivery_mode"] or "either",
        "allow_partial_fulfillment": bool(row["allow_partial_fulfillment"]),
        "required_date": row["required_date"] or "",
        "expires_at": row["expires_at"],
        "notes": row["notes"] or "",
        "status": row["status"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


# ---------------------------------------------------------------------------
# Product Image Upload & Sanitization (Strips EXIF / GPS metadata)
# ---------------------------------------------------------------------------

def save_product_image(owner_user_id: str, raw_bytes: bytes, original_filename: str) -> dict[str, Any]:
    check_write_rate_limit(owner_user_id)
    if not raw_bytes:
        raise MarketplaceError("Empty image file.", 422)
    if len(raw_bytes) > MAX_IMAGE_BYTES:
        raise MarketplaceError("Image exceeds maximum allowed size of 5 MB.", 413)

    try:
        with Image.open(io.BytesIO(raw_bytes)) as img:
            img.verify()
        with Image.open(io.BytesIO(raw_bytes)) as img:
            fmt = (img.format or "").upper()
            if fmt not in ALLOWED_FORMATS:
                raise MarketplaceError("Unsupported image format. Use JPEG, PNG, or WebP.", 415)
            content_type, ext = ALLOWED_FORMATS[fmt]
            clean_img = ImageOps.exif_transpose(img)
            if clean_img.mode not in ("RGB", "RGBA"):
                clean_img = clean_img.convert("RGB")
            clean_img.thumbnail((MAX_IMAGE_DIM, MAX_IMAGE_DIM))
            width, height = clean_img.size

            image_id = uuid.uuid4().hex
            safe_name = f"{image_id}{ext}"
            UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
            dest = (UPLOAD_DIR / safe_name).resolve()
            if UPLOAD_DIR.resolve() not in dest.parents:
                raise MarketplaceError("Invalid image path.", 400)

            save_kwargs: dict[str, Any] = {"optimize": True}
            if fmt in ("JPEG", "WEBP"):
                save_kwargs["quality"] = 85
            if fmt == "JPEG" and clean_img.mode == "RGBA":
                clean_img = clean_img.convert("RGB")

            # Saving via Pillow creates a fresh file without EXIF/GPS tags
            clean_img.save(dest, format=fmt, **save_kwargs)
            size_bytes = dest.stat().st_size
    except MarketplaceError:
        raise
    except Exception:
        raise MarketplaceError("Invalid or corrupted image file.", 422) from None

    init_marketplace_schema()
    conn = get_marketplace_connection()
    now_iso = _utc_now().isoformat()
    try:
        conn.execute(
            """
            INSERT INTO marketplace_images (image_id, owner_user_id, filename, content_type, size_bytes, width, height, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (image_id, owner_user_id, safe_name, content_type, size_bytes, width, height, now_iso),
        )
        conn.commit()
    finally:
        conn.close()

    return {
        "image_id": image_id,
        "url": f"/api/marketplace/images/{safe_name}",
        "content_type": content_type,
        "size_bytes": size_bytes,
        "width": width,
        "height": height,
    }


def get_product_image_file(filename: str) -> tuple[Path, str]:
    if not re.fullmatch(r"[a-f0-9]{32}\.(jpg|png|webp)", filename):
        raise MarketplaceError("Invalid image identifier.", 400)
    path = (UPLOAD_DIR / filename).resolve()
    if UPLOAD_DIR.resolve() not in path.parents or not path.exists():
        raise MarketplaceError("Image not found.", 404)
    ext = path.suffix.lower()
    ctype = "image/jpeg" if ext == ".jpg" else ("image/png" if ext == ".png" else "image/webp")
    return path, ctype


def delete_product_image(owner_user_id: str, filename: str) -> dict[str, Any]:
    if not re.fullmatch(r"[a-f0-9]{32}\.(jpg|png|webp)", filename):
        raise MarketplaceError("Invalid image identifier.", 400)
    init_marketplace_schema()
    conn = get_marketplace_connection()
    try:
        row = conn.execute(
            "SELECT owner_user_id FROM marketplace_images WHERE filename = ?",
            (filename,),
        ).fetchone()
        if not row:
            raise MarketplaceError("Image not found.", 404)
        if row["owner_user_id"] != owner_user_id:
            raise MarketplaceError("Not authorized to delete this image.", 403)
        conn.execute("DELETE FROM marketplace_images WHERE filename = ?", (filename,))
        conn.commit()
    finally:
        conn.close()

    path = (UPLOAD_DIR / filename).resolve()
    if UPLOAD_DIR.resolve() in path.parents and path.exists():
        path.unlink(missing_ok=True)
    return {"deleted": True, "filename": filename}


# ---------------------------------------------------------------------------
# Product Listings CRUD
# ---------------------------------------------------------------------------

def create_listing(user: dict[str, Any], payload: dict[str, Any]) -> dict[str, Any]:
    farmer_id = user["user_id"]
    check_write_rate_limit(farmer_id)
    init_marketplace_schema()

    commodity = sanitize_text(payload.get("commodity"), 80)
    if not commodity:
        raise MarketplaceError("Commodity is required.", 422)
    unit = sanitize_text(payload.get("unit") or "kg", 20).lower()
    avail_kg = to_kilograms(float(payload.get("available_quantity") or 0), unit)
    min_order_raw = float(payload.get("min_order_quantity") or 1.0)
    min_order_kg = to_kilograms(min_order_raw, unit if payload.get("min_order_unit_matches") else "kg")
    if min_order_kg > avail_kg:
        raise MarketplaceError("Minimum order quantity cannot exceed available stock.", 422)
    price_paise = inr_to_paise(float(payload.get("price_per_kg_inr") or 0))
    status = sanitize_text(payload.get("status") or "active", 20).lower()
    if status not in ("draft", "active"):
        raise MarketplaceError("Initial listing status must be 'draft' or 'active'.", 422)

    district = sanitize_text(payload.get("district") or (user.get("farmer_profile") or {}).get("district") or "Karnataka", 80)
    approx_loc = sanitize_text(payload.get("approximate_location") or district, 120)
    expires_at = _validate_expiry(payload.get("expires_at"))
    photos = [sanitize_text(p, 160) for p in (payload.get("photos") or [])[:5] if str(p).strip()]
    idem_key = sanitize_text(payload.get("idempotency_key"), 80) or None

    now_iso = _utc_now().isoformat()
    seller_name = sanitize_text(
        (user.get("farmer_profile") or {}).get("farm_name") or user.get("full_name") or "Registered Farmer",
        80,
    )
    ver_status = user.get("verification_status") or "unverified"

    conn = get_marketplace_connection()
    try:
        if idem_key:
            existing = conn.execute(
                "SELECT * FROM product_listings WHERE farmer_user_id = ? AND idempotency_key = ?",
                (farmer_id, idem_key),
            ).fetchone()
            if existing:
                return _listing_row_to_dict(existing, include_private=True)

        cur = conn.execute(
            """
            INSERT INTO product_listings (
                farmer_user_id, commodity_id, commodity, category, product_name, variety,
                description, photos_json, quantity_quintals, available_qty_kg, reserved_qty_kg,
                original_unit, asking_price_per_quintal, price_per_kg_paise, min_order_qty_kg,
                quality_grade, harvest_date, district, approximate_location, state,
                delivery_preference, status, expires_at, seller_display_name,
                seller_verification_status, idempotency_key, created_at, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                farmer_id,
                commodity.lower().replace(" ", "-"),
                commodity,
                sanitize_text(payload.get("category") or "Vegetables", 40),
                sanitize_text(payload.get("product_name") or commodity, 100),
                sanitize_text(payload.get("variety"), 80),
                sanitize_text(payload.get("description"), 500),
                json.dumps(photos),
                round(avail_kg / 100.0, 4),
                avail_kg,
                unit,
                round((price_paise / 100.0) * 100.0, 2),
                price_paise,
                min_order_kg,
                sanitize_text(payload.get("quality_grade") or "Standard", 60),
                sanitize_text(payload.get("harvest_date") or _today_iso_date(), 20),
                district,
                approx_loc,
                sanitize_text(payload.get("state") or "Karnataka", 60),
                sanitize_text(payload.get("delivery_preference") or "either", 20),
                status,
                expires_at,
                seller_name,
                ver_status,
                idem_key,
                now_iso,
                now_iso,
            ),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM product_listings WHERE listing_id = ?", (cur.lastrowid,)).fetchone()
        return _listing_row_to_dict(row, include_private=True)
    finally:
        conn.close()


def list_farmer_listings(farmer_user_id: str) -> list[dict[str, Any]]:
    init_marketplace_schema()
    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        expire_stale_marketplace_records(conn)
        conn.commit()
        rows = conn.execute(
            "SELECT * FROM product_listings WHERE farmer_user_id = ? AND status != 'archived' ORDER BY updated_at DESC",
            (farmer_user_id,),
        ).fetchall()
        return [_listing_row_to_dict(r, include_private=True) for r in rows]
    finally:
        conn.close()


def list_public_listings(
    search: str = "",
    category: str = "",
    district: str = "",
    min_price_inr: float | None = None,
    max_price_inr: float | None = None,
    min_qty_kg: float | None = None,
    quality_grade: str = "",
    delivery_preference: str = "",
    sort_by: str = "newest",
    limit: int = 24,
    offset: int = 0,
) -> dict[str, Any]:
    init_marketplace_schema()
    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        expire_stale_marketplace_records(conn)
        conn.commit()
        rows = conn.execute(
            """
            SELECT * FROM product_listings
            WHERE status = 'active'
              AND COALESCE(moderation_status, 'approved') NOT IN ('hidden', 'removed')
              AND (available_qty_kg - reserved_qty_kg) > 0
            ORDER BY created_at DESC
            """
        ).fetchall()
    finally:
        conn.close()

    items = [_listing_row_to_dict(r, include_private=False) for r in rows]
    q = search.strip().lower()
    cat_q = category.strip().lower()
    dist_q = district.strip().lower()
    grade_q = quality_grade.strip().lower()
    del_q = delivery_preference.strip().lower()

    filtered: list[dict[str, Any]] = []
    for item in items:
        if q:
            comm_key = item["commodity"].lower()
            aliases = " ".join(MULTILINGUAL_COMMODITY_ALIASES.get(comm_key, []))
            blob = f"{item['commodity']} {item['product_name']} {item['variety']} {item['category']} {aliases}".lower()
            if q not in blob:
                continue
        if cat_q and cat_q != "all" and item["category"].lower() != cat_q:
            continue
        if dist_q and dist_q not in f"{item['district']} {item['approximate_location']}".lower():
            continue
        if min_price_inr is not None and item["price_per_kg_inr"] < min_price_inr:
            continue
        if max_price_inr is not None and item["price_per_kg_inr"] > max_price_inr:
            continue
        if min_qty_kg is not None and item["unallocated_qty_kg"] < min_qty_kg:
            continue
        if grade_q and grade_q != "all" and grade_q not in item["quality_grade"].lower():
            continue
        if del_q and del_q not in ("all", "") and item["delivery_preference"].lower() not in (del_q, "either"):
            continue
        filtered.append(item)

    if sort_by == "lowest_price":
        filtered.sort(key=lambda x: x["price_per_kg_paise"])
    elif sort_by == "highest_qty":
        filtered.sort(key=lambda x: x["unallocated_qty_kg"], reverse=True)
    else:
        filtered.sort(key=lambda x: x["created_at"], reverse=True)

    total = len(filtered)
    sliced = filtered[offset : offset + max(1, min(limit, 100))]
    return {"total": total, "limit": limit, "offset": offset, "items": sliced}


def get_public_listing(listing_id: int) -> dict[str, Any]:
    init_marketplace_schema()
    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        expire_stale_marketplace_records(conn)
        conn.commit()
        row = conn.execute(
            "SELECT * FROM product_listings WHERE listing_id = ? AND status = 'active'",
            (listing_id,),
        ).fetchone()
        if not row:
            raise MarketplaceError("Listing not found or no longer active.", 404)
        return _listing_row_to_dict(row, include_private=False)
    finally:
        conn.close()


def update_listing(farmer_user_id: str, listing_id: int, payload: dict[str, Any]) -> dict[str, Any]:
    check_write_rate_limit(farmer_user_id)
    init_marketplace_schema()
    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT * FROM product_listings WHERE listing_id = ?", (listing_id,)).fetchone()
        if not row:
            raise MarketplaceError("Listing not found.", 404)
        if row["farmer_user_id"] != farmer_user_id:
            raise MarketplaceError("Only the listing owner can modify this listing.", 403)
        if row["status"] == "archived":
            raise MarketplaceError("Archived listings cannot be modified.", 409)

        new_avail = float(row["available_qty_kg"])
        if "available_quantity" in payload and payload["available_quantity"] is not None:
            unit = sanitize_text(payload.get("unit") or row["original_unit"] or "kg", 20)
            new_avail = to_kilograms(float(payload["available_quantity"]), unit)
            if new_avail < float(row["reserved_qty_kg"] or 0):
                raise MarketplaceError(
                    "Available stock cannot be reduced below quantity reserved by active selling requests.",
                    422,
                )

        new_min = float(row["min_order_qty_kg"] or 1.0)
        if "min_order_quantity" in payload and payload["min_order_quantity"] is not None:
            new_min = float(payload["min_order_quantity"])
            if new_min <= 0 or new_min > new_avail:
                raise MarketplaceError("Minimum order quantity must be positive and <= available stock.", 422)

        new_price_paise = int(row["price_per_kg_paise"])
        if "price_per_kg_inr" in payload and payload["price_per_kg_inr"] is not None:
            new_price_paise = inr_to_paise(float(payload["price_per_kg_inr"]))

        new_status = sanitize_text(payload.get("status") or row["status"], 20).lower()
        if new_status not in ("draft", "active", "paused", "unavailable", "archived"):
            raise MarketplaceError("Invalid listing status.", 422)

        photos_json = row["photos_json"]
        if "photos" in payload and payload["photos"] is not None:
            photos_json = json.dumps([sanitize_text(p, 160) for p in payload["photos"][:5] if str(p).strip()])

        now_iso = _utc_now().isoformat()
        conn.execute(
            """
            UPDATE product_listings
            SET product_name = ?, variety = ?, description = ?, photos_json = ?,
                available_qty_kg = ?, quantity_quintals = ?, price_per_kg_paise = ?,
                asking_price_per_quintal = ?, min_order_qty_kg = ?, quality_grade = ?,
                approximate_location = ?, delivery_preference = ?, status = ?, updated_at = ?
            WHERE listing_id = ?
            """,
            (
                sanitize_text(payload.get("product_name") or row["product_name"], 100),
                sanitize_text(payload.get("variety") if "variety" in payload else row["variety"], 80),
                sanitize_text(payload.get("description") if "description" in payload else row["description"], 500),
                photos_json,
                new_avail,
                round(new_avail / 100.0, 4),
                new_price_paise,
                round((new_price_paise / 100.0) * 100.0, 2),
                new_min,
                sanitize_text(payload.get("quality_grade") or row["quality_grade"], 60),
                sanitize_text(payload.get("approximate_location") or row["approximate_location"], 120),
                sanitize_text(payload.get("delivery_preference") or row["delivery_preference"], 20),
                new_status,
                now_iso,
                listing_id,
            ),
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM product_listings WHERE listing_id = ?", (listing_id,)).fetchone()
        return _listing_row_to_dict(updated, include_private=True)
    finally:
        conn.close()


# ---------------------------------------------------------------------------
# Sell Requests, Buy Requests & Direct Inquiries
# ---------------------------------------------------------------------------

def create_sell_request(user: dict[str, Any], payload: dict[str, Any]) -> dict[str, Any]:
    farmer_id = user["user_id"]
    check_write_rate_limit(farmer_id)
    init_marketplace_schema()

    commodity = sanitize_text(payload.get("commodity"), 80)
    if not commodity:
        raise MarketplaceError("Commodity is required.", 422)
    unit = sanitize_text(payload.get("unit") or "kg", 20).lower()
    req_kg = to_kilograms(float(payload.get("quantity") or 0), unit)
    exp_paise = inr_to_paise(float(payload.get("expected_price_per_kg_inr") or 0))
    min_paise = (
        inr_to_paise(float(payload["min_acceptable_price_per_kg_inr"]))
        if payload.get("min_acceptable_price_per_kg_inr") not in (None, "")
        else None
    )
    if min_paise is not None and min_paise > exp_paise:
        raise MarketplaceError("Minimum acceptable price cannot exceed expected price.", 422)

    status = sanitize_text(payload.get("status") or "open", 20).lower()
    if status not in ("draft", "open"):
        raise MarketplaceError("Request status must be 'draft' or 'open'.", 422)

    related_listing_id = payload.get("related_listing_id")
    expires_at = _validate_expiry(payload.get("expires_at"))
    district = sanitize_text(payload.get("district") or (user.get("farmer_profile") or {}).get("district") or "Karnataka", 80)
    loc_label = sanitize_text(payload.get("pickup_location") or district, 120)
    idem_key = sanitize_text(payload.get("idempotency_key"), 80) or None
    now_iso = _utc_now().isoformat()

    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        expire_stale_marketplace_records(conn)

        if idem_key:
            existing = conn.execute(
                "SELECT * FROM trade_requests WHERE creator_user_id = ? AND idempotency_key = ?",
                (farmer_id, idem_key),
            ).fetchone()
            if existing:
                conn.commit()
                return _request_row_to_dict(existing)

        if related_listing_id is not None:
            lrow = conn.execute(
                "SELECT * FROM product_listings WHERE listing_id = ?",
                (int(related_listing_id),),
            ).fetchone()
            if not lrow:
                raise MarketplaceError("Linked product listing not found.", 404)
            if lrow["farmer_user_id"] != farmer_id:
                raise MarketplaceError("You can only link your own product listings.", 403)
            if lrow["status"] != "active":
                raise MarketplaceError("Linked listing must be active.", 422)
            unallocated = float(lrow["available_qty_kg"] or 0) - float(lrow["reserved_qty_kg"] or 0)
            if req_kg > unallocated:
                raise MarketplaceError(
                    f"Insufficient unallocated stock ({unallocated:.2f} kg remaining) on linked listing.",
                    422,
                )
            if status == "open":
                conn.execute(
                    "UPDATE product_listings SET reserved_qty_kg = reserved_qty_kg + ?, updated_at = ? WHERE listing_id = ?",
                    (req_kg, now_iso, int(related_listing_id)),
                )

        cur = conn.execute(
            """
            INSERT INTO trade_requests (
                creator_user_id, creator_role, request_type, related_listing_id,
                commodity, category, variety, quantity_quintals, requested_qty_kg, remaining_qty_kg,
                original_unit, target_price_per_quintal, expected_price_per_kg_paise,
                min_acceptable_price_per_kg_paise, quality_grade, max_transport_distance_km,
                preferred_delivery_mode, district, location_label, expires_at,
                notes, status, idempotency_key, created_at, updated_at
            )
            VALUES (?, 'farmer', 'sell', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                farmer_id,
                int(related_listing_id) if related_listing_id is not None else None,
                commodity,
                sanitize_text(payload.get("category") or "Vegetables", 40),
                sanitize_text(payload.get("variety"), 80),
                round(req_kg / 100.0, 4),
                req_kg,
                req_kg,
                unit,
                round((exp_paise / 100.0) * 100.0, 2),
                exp_paise,
                min_paise,
                sanitize_text(payload.get("quality_grade") or "Standard", 60),
                float(payload.get("radius_km") or 25),
                sanitize_text(payload.get("delivery_preference") or "either", 20),
                district,
                loc_label,
                expires_at,
                sanitize_text(payload.get("notes"), 500),
                status,
                idem_key,
                now_iso,
                now_iso,
            ),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM trade_requests WHERE request_id = ?", (cur.lastrowid,)).fetchone()
        return _request_row_to_dict(row)
    finally:
        conn.close()


def create_buy_request(user: dict[str, Any], payload: dict[str, Any]) -> dict[str, Any]:
    buyer_id = user["user_id"]
    check_write_rate_limit(buyer_id)
    init_marketplace_schema()

    commodity = sanitize_text(payload.get("commodity"), 80)
    if not commodity:
        raise MarketplaceError("Commodity is required.", 422)
    unit = sanitize_text(payload.get("unit") or "kg", 20).lower()
    req_kg = to_kilograms(float(payload.get("required_quantity") or 0), unit)
    pref_paise = inr_to_paise(float(payload.get("preferred_price_per_kg_inr") or 0))
    max_budget_paise = (
        inr_to_paise(float(payload["max_total_budget_inr"]))
        if payload.get("max_total_budget_inr") not in (None, "")
        else None
    )
    status = sanitize_text(payload.get("status") or "open", 20).lower()
    if status not in ("draft", "open"):
        raise MarketplaceError("Request status must be 'draft' or 'open'.", 422)

    related_listing_id = payload.get("related_listing_id")
    target_farmer_user_id: str | None = None
    expires_at = _validate_expiry(payload.get("expires_at"))
    district = sanitize_text(payload.get("district") or (user.get("buyer_profile") or {}).get("district") or "Karnataka", 80)
    loc_label = sanitize_text(payload.get("purchase_location") or district, 120)
    idem_key = sanitize_text(payload.get("idempotency_key"), 80) or None
    now_iso = _utc_now().isoformat()

    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        expire_stale_marketplace_records(conn)

        if idem_key:
            existing = conn.execute(
                "SELECT * FROM trade_requests WHERE creator_user_id = ? AND idempotency_key = ?",
                (buyer_id, idem_key),
            ).fetchone()
            if existing:
                conn.commit()
                return _request_row_to_dict(existing)

        if related_listing_id is not None:
            lrow = conn.execute(
                "SELECT * FROM product_listings WHERE listing_id = ? AND status = 'active'",
                (int(related_listing_id),),
            ).fetchone()
            if not lrow:
                raise MarketplaceError("Referenced product listing is unavailable.", 404)
            unallocated = float(lrow["available_qty_kg"] or 0) - float(lrow["reserved_qty_kg"] or 0)
            min_order = float(lrow["min_order_qty_kg"] or 1.0)
            if req_kg < min_order:
                raise MarketplaceError(f"Minimum order quantity for this listing is {min_order} kg.", 422)
            if req_kg > unallocated:
                raise MarketplaceError(f"Requested quantity exceeds available stock ({unallocated:.2f} kg).", 422)
            target_farmer_user_id = str(lrow["farmer_user_id"])

        cur = conn.execute(
            """
            INSERT INTO trade_requests (
                creator_user_id, creator_role, request_type, related_listing_id, target_farmer_user_id,
                commodity, category, variety, quantity_quintals, requested_qty_kg, remaining_qty_kg,
                original_unit, target_price_per_quintal, expected_price_per_kg_paise, max_budget_paise,
                quality_grade, max_transport_distance_km, preferred_delivery_mode,
                allow_partial_fulfillment, required_date, district, location_label, expires_at,
                notes, status, idempotency_key, created_at, updated_at
            )
            VALUES (?, 'buyer', 'buy', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                buyer_id,
                int(related_listing_id) if related_listing_id is not None else None,
                target_farmer_user_id,
                commodity,
                sanitize_text(payload.get("category") or "Vegetables", 40),
                sanitize_text(payload.get("variety"), 80),
                round(req_kg / 100.0, 4),
                req_kg,
                req_kg,
                unit,
                round((pref_paise / 100.0) * 100.0, 2),
                pref_paise,
                max_budget_paise,
                sanitize_text(payload.get("quality_grade") or "Any Quality", 60),
                float(payload.get("radius_km") or 25),
                sanitize_text(payload.get("delivery_preference") or "either", 20),
                1 if payload.get("allow_partial_fulfillment", True) else 0,
                sanitize_text(payload.get("required_date") or _today_iso_date(), 20),
                district,
                loc_label,
                expires_at,
                sanitize_text(payload.get("notes"), 500),
                status,
                idem_key,
                now_iso,
                now_iso,
            ),
        )
        conn.commit()
        row = conn.execute("SELECT * FROM trade_requests WHERE request_id = ?", (cur.lastrowid,)).fetchone()
        if target_farmer_user_id:
            conn.execute(
                """
                INSERT INTO matching_events_outbox (
                    event_id, event_type, request_id, match_id, recipient_user_id, recipient_role,
                    payload_json, processed, created_at
                )
                VALUES (?, 'direct_inquiry', ?, NULL, ?, 'farmer', '{}', 0, ?)
                """,
                (uuid.uuid4().hex, cur.lastrowid, target_farmer_user_id, now_iso),
            )
            conn.commit()
        return _request_row_to_dict(row)
    finally:
        conn.close()


def list_my_requests(user_id: str, request_type: str | None = None) -> list[dict[str, Any]]:
    init_marketplace_schema()
    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        expire_stale_marketplace_records(conn)
        conn.commit()
        if request_type in ("sell", "buy"):
            rows = conn.execute(
                "SELECT * FROM trade_requests WHERE creator_user_id = ? AND request_type = ? ORDER BY created_at DESC",
                (user_id, request_type),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM trade_requests WHERE creator_user_id = ? ORDER BY created_at DESC",
                (user_id,),
            ).fetchall()
        return [_request_row_to_dict(r) for r in rows]
    finally:
        conn.close()


def list_farmer_direct_inquiries(farmer_user_id: str) -> list[dict[str, Any]]:
    """Return direct listing-specific buyer purchase inquiries targeted to this farmer (no PII exposed)."""
    init_marketplace_schema()
    conn = get_marketplace_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        expire_stale_marketplace_records(conn)
        conn.commit()
        rows = conn.execute(
            """
            SELECT r.*, l.product_name AS listing_product_name
            FROM trade_requests r
            LEFT JOIN product_listings l ON l.listing_id = r.related_listing_id
            WHERE r.target_farmer_user_id = ? AND r.request_type = 'buy' AND r.status = 'open'
            ORDER BY r.created_at DESC
            """,
            (farmer_user_id,),
        ).fetchall()
        out = []
        for r in rows:
            d = _request_row_to_dict(r)
            d["listing_product_name"] = r["listing_product_name"] or d["commodity"]
            out.append(d)
        return out
    finally:
        conn.close()


def cancel_request(user_id: str, request_id: int) -> dict[str, Any]:
    check_write_rate_limit(user_id)
    init_marketplace_schema()
    conn = get_marketplace_connection()
    now_iso = _utc_now().isoformat()
    try:
        conn.execute("BEGIN IMMEDIATE")
        row = conn.execute("SELECT * FROM trade_requests WHERE request_id = ?", (request_id,)).fetchone()
        if not row:
            raise MarketplaceError("Request not found.", 404)
        if row["creator_user_id"] != user_id:
            raise MarketplaceError("Only the request owner can cancel this request.", 403)
        if row["status"] in ("cancelled", "closed", "expired"):
            raise MarketplaceError(f"Request is already {row['status']}.", 409)

        if row["request_type"] == "sell" and row["status"] == "open" and row["related_listing_id"]:
            conn.execute(
                """
                UPDATE product_listings
                SET reserved_qty_kg = MAX(0, reserved_qty_kg - ?), updated_at = ?
                WHERE listing_id = ?
                """,
                (float(row["requested_qty_kg"] or 0), now_iso, int(row["related_listing_id"])),
            )

        conn.execute(
            "UPDATE trade_requests SET status = 'cancelled', matching_status = 'withdrawn', updated_at = ? WHERE request_id = ?",
            (now_iso, request_id),
        )
        conn.execute(
            "UPDATE negotiations SET status = 'invalidated', updated_at = ? WHERE request_id = ? AND status = 'pending'",
            (now_iso, request_id),
        )
        matched_recipients = conn.execute(
            "SELECT match_id, matched_user_id, matched_role FROM match_records WHERE request_id = ? AND status = 'matched'",
            (request_id,),
        ).fetchall()
        conn.execute(
            "UPDATE match_records SET status = 'withdrawn', updated_at = ? WHERE request_id = ? AND status = 'matched'",
            (now_iso, request_id),
        )
        for mr in matched_recipients:
            conn.execute(
                """
                INSERT INTO matching_events_outbox (
                    event_id, event_type, request_id, match_id, recipient_user_id, recipient_role,
                    payload_json, processed, created_at
                )
                VALUES (?, 'request_cancelled', ?, ?, ?, ?, '{}', 0, ?)
                """,
                (uuid.uuid4().hex, request_id, mr["match_id"], mr["matched_user_id"], mr["matched_role"], now_iso),
            )
        # Invalidate active/selected offers on cancelled request and release provisional reservations
        active_offers = conn.execute(
            "SELECT offer_id, bidder_user_id, bidder_role, related_listing_id, provisional_reserved_kg, status FROM trade_offers WHERE request_id = ? AND status IN ('active', 'revised', 'provisionally_selected')",
            (request_id,),
        ).fetchall()
        for ao in active_offers:
            if ao["status"] == "provisionally_selected" and ao["related_listing_id"] and float(ao["provisional_reserved_kg"] or 0) > 0:
                conn.execute(
                    "UPDATE product_listings SET reserved_qty_kg = MAX(0, reserved_qty_kg - ?), updated_at = ? WHERE listing_id = ?",
                    (float(ao["provisional_reserved_kg"]), now_iso, ao["related_listing_id"]),
                )
            conn.execute(
                "UPDATE trade_offers SET status = 'invalidated', provisional_reserved_kg = 0, updated_at = ? WHERE offer_id = ?",
                (now_iso, ao["offer_id"]),
            )
            conn.execute(
                """
                INSERT INTO matching_events_outbox (
                    event_id, event_type, request_id, match_id, recipient_user_id, recipient_role,
                    payload_json, processed, created_at
                )
                VALUES (?, 'offer_invalidated', ?, ?, ?, ?, '{}', 0, ?)
                """,
                (uuid.uuid4().hex, request_id, ao["offer_id"], ao["bidder_user_id"], ao["bidder_role"], now_iso),
            )
        conn.commit()
        updated = conn.execute("SELECT * FROM trade_requests WHERE request_id = ?", (request_id,)).fetchone()
        return _request_row_to_dict(updated)
    finally:
        conn.close()
