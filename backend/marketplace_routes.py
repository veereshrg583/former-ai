"""Phase 4 Marketplace REST API Router: Listings, Images, Sell/Buy Requests, and Direct Inquiries."""

from __future__ import annotations

from datetime import date
from typing import Any
from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from services.auth_service import SESSION_COOKIE_NAME, get_session_user
from services.marketplace_service import (
    MarketplaceError,
    cancel_request,
    create_buy_request,
    create_listing,
    create_sell_request,
    delete_product_image,
    get_product_image_file,
    get_public_listing,
    list_farmer_direct_inquiries,
    list_farmer_listings,
    list_my_requests,
    list_public_listings,
    save_product_image,
    update_listing,
)
from services.matching_service import (
    check_match_refresh_rate_limit,
    expand_request_radius,
    get_matched_incoming_requests,
    get_matches_for_request,
    get_matching_preferences,
    ignore_match,
    run_matching_for_request,
    upsert_matching_preferences,
)
from services.notification_service import dispatch_outbox_notifications

router = APIRouter(prefix="/api/marketplace", tags=["marketplace"])


def _require_user(request: Request) -> dict[str, Any]:
    user = get_session_user(request.cookies.get(SESSION_COOKIE_NAME))
    if not user:
        raise HTTPException(401, "Authentication required. Please log in.")
    return user


def _require_farmer(user: dict[str, Any] = Depends(_require_user)) -> dict[str, Any]:
    if "farmer" not in user.get("roles", []) or user.get("active_role") != "farmer":
        raise HTTPException(403, "Active farmer role required.")
    return user


def _require_buyer(user: dict[str, Any] = Depends(_require_user)) -> dict[str, Any]:
    if "buyer" not in user.get("roles", []) or user.get("active_role") != "buyer":
        raise HTTPException(403, "Active buyer role required.")
    return user


class ListingCreateRequest(BaseModel):
    commodity: str = Field(..., min_length=1, max_length=80)
    category: str = Field(default="Vegetables", max_length=40)
    product_name: str = Field(..., min_length=1, max_length=100)
    variety: str = Field(default="", max_length=80)
    description: str = Field(default="", max_length=500)
    photos: list[str] = Field(default_factory=list)
    available_quantity: float = Field(..., gt=0)
    unit: str = Field(default="kg", max_length=20)
    price_per_kg_inr: float = Field(..., gt=0)
    min_order_quantity: float = Field(default=1.0, gt=0)
    quality_grade: str = Field(default="Standard", max_length=60)
    harvest_date: str = Field(default="", max_length=20)
    district: str = Field(default="", max_length=80)
    approximate_location: str = Field(default="", max_length=120)
    state: str = Field(default="Karnataka", max_length=60)
    delivery_preference: str = Field(default="either", max_length=20)
    status: str = Field(default="active", max_length=20)
    expires_at: str | None = None
    idempotency_key: str | None = None


class ListingUpdateRequest(BaseModel):
    product_name: str | None = None
    variety: str | None = None
    description: str | None = None
    photos: list[str] | None = None
    available_quantity: float | None = Field(default=None, gt=0)
    unit: str | None = None
    price_per_kg_inr: float | None = Field(default=None, gt=0)
    min_order_quantity: float | None = Field(default=None, gt=0)
    quality_grade: str | None = None
    approximate_location: str | None = None
    delivery_preference: str | None = None
    status: str | None = None


class SellRequestCreatePayload(BaseModel):
    related_listing_id: int | None = None
    commodity: str = Field(..., min_length=1, max_length=80)
    category: str = Field(default="Vegetables", max_length=40)
    variety: str = Field(default="", max_length=80)
    quantity: float = Field(..., gt=0)
    unit: str = Field(default="kg", max_length=20)
    expected_price_per_kg_inr: float = Field(..., gt=0)
    min_acceptable_price_per_kg_inr: float | None = Field(default=None, gt=0)
    quality_grade: str = Field(default="Standard", max_length=60)
    district: str = Field(default="", max_length=80)
    pickup_location: str = Field(default="", max_length=120)
    radius_km: float = Field(default=25, ge=1, le=200)
    delivery_preference: str = Field(default="either", max_length=20)
    expires_at: str | None = None
    notes: str = Field(default="", max_length=500)
    status: str = Field(default="open", max_length=20)
    idempotency_key: str | None = None


class BuyRequestCreatePayload(BaseModel):
    related_listing_id: int | None = None
    commodity: str = Field(..., min_length=1, max_length=80)
    category: str = Field(default="Vegetables", max_length=40)
    variety: str = Field(default="", max_length=80)
    required_quantity: float = Field(..., gt=0)
    unit: str = Field(default="kg", max_length=20)
    preferred_price_per_kg_inr: float = Field(..., gt=0)
    max_total_budget_inr: float | None = Field(default=None, gt=0)
    quality_grade: str = Field(default="Any Quality", max_length=60)
    required_date: str = Field(default="", max_length=20)
    district: str = Field(default="", max_length=80)
    purchase_location: str = Field(default="", max_length=120)
    radius_km: float = Field(default=25, ge=1, le=200)
    delivery_preference: str = Field(default="either", max_length=20)
    allow_partial_fulfillment: bool = True
    expires_at: str | None = None
    notes: str = Field(default="", max_length=500)
    status: str = Field(default="open", max_length=20)
    idempotency_key: str | None = None


# ---------------------------------------------------------------------------
# Product Image Endpoints
# ---------------------------------------------------------------------------

@router.post("/images")
async def api_upload_image(
    file: UploadFile = File(...),
    user: dict[str, Any] = Depends(_require_farmer),
) -> dict[str, Any]:
    raw = await file.read()
    try:
        return save_product_image(user["user_id"], raw, file.filename or "upload.jpg")
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.get("/images/{filename}")
def api_get_image(filename: str):
    try:
        path, ctype = get_product_image_file(filename)
        return FileResponse(str(path), media_type=ctype)
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.delete("/images/{filename}")
def api_delete_image(
    filename: str,
    user: dict[str, Any] = Depends(_require_farmer),
) -> dict[str, Any]:
    try:
        return delete_product_image(user["user_id"], filename)
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


# ---------------------------------------------------------------------------
# Product Listing Endpoints
# ---------------------------------------------------------------------------

@router.post("/listings")
def api_create_listing(
    req: ListingCreateRequest,
    user: dict[str, Any] = Depends(_require_farmer),
) -> dict[str, Any]:
    try:
        return {"listing": create_listing(user, req.model_dump())}
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.get("/listings/mine")
def api_list_farmer_listings(
    user: dict[str, Any] = Depends(_require_farmer),
) -> dict[str, Any]:
    return {"items": list_farmer_listings(user["user_id"])}


@router.get("/listings")
def api_list_public_listings(
    search: str = "",
    category: str = "",
    district: str = "",
    min_price_inr: float | None = None,
    max_price_inr: float | None = None,
    min_qty_kg: float | None = None,
    quality_grade: str = "",
    delivery_preference: str = "",
    sort_by: str = "newest",
    limit: int = Query(default=24, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> dict[str, Any]:
    return list_public_listings(
        search=search,
        category=category,
        district=district,
        min_price_inr=min_price_inr,
        max_price_inr=max_price_inr,
        min_qty_kg=min_qty_kg,
        quality_grade=quality_grade,
        delivery_preference=delivery_preference,
        sort_by=sort_by,
        limit=limit,
        offset=offset,
    )


@router.get("/listings/{listing_id}")
def api_get_public_listing(listing_id: int) -> dict[str, Any]:
    try:
        return {"listing": get_public_listing(listing_id)}
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.patch("/listings/{listing_id}")
def api_update_listing(
    listing_id: int,
    req: ListingUpdateRequest,
    user: dict[str, Any] = Depends(_require_farmer),
) -> dict[str, Any]:
    try:
        return {"listing": update_listing(user["user_id"], listing_id, req.model_dump(exclude_unset=True))}
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


# ---------------------------------------------------------------------------
# Sell Requests, Buy Requests, & Direct Listing Inquiries
# ---------------------------------------------------------------------------

@router.post("/requests/sell")
async def api_create_sell_request(
    req: SellRequestCreatePayload,
    user: dict[str, Any] = Depends(_require_farmer),
) -> dict[str, Any]:
    try:
        created = create_sell_request(user, req.model_dump())
        is_not_expired = not created.get("expires_at") or created["expires_at"] >= date.today().isoformat()
        matching = (
            run_matching_for_request(created["request_id"], owner_user_id=user["user_id"])
            if created["status"] == "open" and is_not_expired
            else {"request_id": created["request_id"], "matching_status": "expired" if not is_not_expired else "searching", "match_count": 0, "matches": []}
        )
        await dispatch_outbox_notifications()
        return {
            "request": created,
            "matching": matching,
            "message": f"Request published. Found {matching['match_count']} eligible buyer match(es).",
        }
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.post("/requests/buy")
async def api_create_buy_request(
    req: BuyRequestCreatePayload,
    user: dict[str, Any] = Depends(_require_buyer),
) -> dict[str, Any]:
    try:
        created = create_buy_request(user, req.model_dump())
        is_not_expired = not created.get("expires_at") or created["expires_at"] >= date.today().isoformat()
        matching = (
            run_matching_for_request(created["request_id"], owner_user_id=user["user_id"])
            if created["status"] == "open" and is_not_expired
            else {"request_id": created["request_id"], "matching_status": "expired" if not is_not_expired else "searching", "match_count": 0, "matches": []}
        )
        await dispatch_outbox_notifications()
        return {
            "request": created,
            "matching": matching,
            "message": f"Purchase request published. Found {matching['match_count']} eligible farmer match(es).",
        }
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.post("/inquiries")
async def api_create_listing_inquiry(
    req: BuyRequestCreatePayload,
    user: dict[str, Any] = Depends(_require_buyer),
) -> dict[str, Any]:
    if req.related_listing_id is None:
        raise HTTPException(422, "related_listing_id is required for a direct listing inquiry.")
    try:
        created = create_buy_request(user, req.model_dump())
        await dispatch_outbox_notifications()
        return {
            "inquiry": created,
            "message": "Direct purchase inquiry sent to the listing farmer.",
        }
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.get("/requests/mine")
def api_list_my_requests(
    request_type: str | None = None,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    return {"items": list_my_requests(user["user_id"], request_type=request_type)}


@router.get("/farmer/inquiries")
def api_list_farmer_inquiries(
    user: dict[str, Any] = Depends(_require_farmer),
) -> dict[str, Any]:
    return {"items": list_farmer_direct_inquiries(user["user_id"])}


@router.post("/requests/{request_id}/cancel")
async def api_cancel_request(
    request_id: int,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        res = cancel_request(user["user_id"], request_id)
        await dispatch_outbox_notifications()
        return {"request": res}
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


# ---------------------------------------------------------------------------
# Phase 5: Location & Matching Preferences + Smart Matching Endpoints
# ---------------------------------------------------------------------------

class MatchingPreferencesPayload(BaseModel):
    preferred_commodities: list[str] | None = None
    min_qty_kg: float | None = Field(default=None, gt=0)
    max_qty_kg: float | None = Field(default=None, gt=0)
    preferred_radius_km: float | None = Field(default=None, ge=1, le=200)
    discovery_enabled: bool | None = None
    matching_available: bool | None = None
    delivery_preference: str | None = None
    district: str | None = None
    state: str | None = None
    approx_area: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    clear_coordinates: bool = False
    location_source: str | None = None
    location_accuracy_m: float | None = None


class ExpandRadiusPayload(BaseModel):
    radius_km: float = Field(..., ge=1, le=200)


@router.get("/preferences/{role}")
def api_get_matching_preferences(
    role: str,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        return {"preferences": get_matching_preferences(user, role)}
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.put("/preferences/{role}")
def api_update_matching_preferences(
    role: str,
    req: MatchingPreferencesPayload,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        return {
            "preferences": upsert_matching_preferences(
                user,
                role,
                req.model_dump(exclude_unset=True),
            )
        }
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.post("/requests/{request_id}/match")
async def api_run_request_matching(
    request_id: int,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        check_match_refresh_rate_limit(user["user_id"])
        res = run_matching_for_request(request_id, owner_user_id=user["user_id"])
        await dispatch_outbox_notifications()
        return res
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.get("/requests/{request_id}/matches")
def api_get_request_matches(
    request_id: int,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        return get_matches_for_request(request_id, owner_user_id=user["user_id"])
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.post("/requests/{request_id}/expand-radius")
async def api_expand_request_radius(
    request_id: int,
    req: ExpandRadiusPayload,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        check_match_refresh_rate_limit(user["user_id"])
        res = expand_request_radius(request_id, owner_user_id=user["user_id"], new_radius_km=req.radius_km)
        await dispatch_outbox_notifications()
        return res
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.get("/incoming-matches/{role}")
def api_get_incoming_matches(
    role: str,
    include_ignored: bool = False,
    status_filter: str = "active",
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    if role not in user.get("roles", []) or user.get("active_role") != role:
        raise HTTPException(403, f"Active {role} role required.")
    try:
        return {
            "items": get_matched_incoming_requests(
                user["user_id"],
                target_role=role,
                include_ignored=include_ignored,
                status_filter=status_filter,
            )
        }
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.post("/matches/{match_id}/ignore")
def api_ignore_match(
    match_id: int,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        return ignore_match(match_id, user["user_id"])
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None
