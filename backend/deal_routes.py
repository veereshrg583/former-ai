"""Phase 9 Final Deal Confirmation, Fulfillment Tracking, Ratings & Disputes REST Router."""

from __future__ import annotations

from typing import Any
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field

from services.auth_service import SESSION_COOKIE_NAME, get_session_user
from services.deal_service import (
    cancel_deal,
    confirm_deal_party,
    confirm_fulfillment_completion,
    create_deal_from_offer,
    get_deal_detail,
    get_user_rating_summary,
    list_user_deals,
    raise_deal_dispute,
    submit_deal_rating,
    update_deal_status,
)
from services.marketplace_service import MarketplaceError
from services.notification_service import dispatch_outbox_notifications

router = APIRouter(prefix="/api/marketplace/deals", tags=["marketplace-deals"])


def _require_user(request: Request) -> dict[str, Any]:
    user = get_session_user(request.cookies.get(SESSION_COOKIE_NAME))
    if not user:
        raise HTTPException(401, "Authentication required.")
    return user


class CreateDealPayload(BaseModel):
    expected_offer_version: int = Field(..., ge=1)


class ConfirmDealPayload(BaseModel):
    expected_deal_version: int = Field(..., ge=1)


class UpdateStatusPayload(BaseModel):
    status: str
    note: str = Field(default="", max_length=240)


class CompleteDealPayload(BaseModel):
    fulfilled_qty_kg: float | None = Field(default=None, gt=0)
    note: str = Field(default="", max_length=240)


class CancelDealPayload(BaseModel):
    reason: str = Field(..., min_length=2, max_length=240)


class RatingPayload(BaseModel):
    score: int = Field(..., ge=1, le=5)
    review_text: str = Field(default="", max_length=500)
    product_quality_rating: int = Field(default=5, ge=1, le=5)
    communication_rating: int = Field(default=5, ge=1, le=5)
    reliability_rating: int = Field(default=5, ge=1, le=5)
    fulfillment_rating: int = Field(default=5, ge=1, le=5)


class DisputePayload(BaseModel):
    reason_category: str = Field(..., min_length=2, max_length=80)
    description: str = Field(..., min_length=3, max_length=800)


@router.post("/from-offer/{offer_id}")
async def api_create_deal_from_offer(
    offer_id: int,
    req: CreateDealPayload,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        deal = create_deal_from_offer(user, offer_id, req.expected_offer_version)
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None
    await dispatch_outbox_notifications()
    return {"deal": deal}


@router.get("/mine")
def api_list_my_deals(
    role: str = Query(default="farmer", pattern="^(farmer|buyer)$"),
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    return {"items": list_user_deals(str(user["user_id"]), role)}


@router.get("/ratings/{target_user_id}")
def api_get_user_ratings(
    target_user_id: str,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    return get_user_rating_summary(target_user_id)


@router.get("/{deal_id}")
def api_get_deal(
    deal_id: int,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        return {"deal": get_deal_detail(str(user["user_id"]), deal_id)}
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.post("/{deal_id}/confirm")
async def api_confirm_deal(
    deal_id: int,
    req: ConfirmDealPayload,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        deal = confirm_deal_party(str(user["user_id"]), deal_id, req.expected_deal_version)
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None
    await dispatch_outbox_notifications()
    return {"deal": deal}


@router.post("/{deal_id}/status")
async def api_update_deal_status(
    deal_id: int,
    req: UpdateStatusPayload,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        deal = update_deal_status(str(user["user_id"]), deal_id, req.status, note=req.note)
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None
    await dispatch_outbox_notifications()
    return {"deal": deal}


@router.post("/{deal_id}/complete")
async def api_complete_deal(
    deal_id: int,
    req: CompleteDealPayload,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        deal = confirm_fulfillment_completion(
            str(user["user_id"]),
            deal_id,
            fulfilled_qty_kg=req.fulfilled_qty_kg,
            note=req.note,
        )
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None
    await dispatch_outbox_notifications()
    return {"deal": deal}


@router.post("/{deal_id}/cancel")
async def api_cancel_deal(
    deal_id: int,
    req: CancelDealPayload,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        deal = cancel_deal(str(user["user_id"]), deal_id, req.reason)
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None
    await dispatch_outbox_notifications()
    return {"deal": deal}


@router.post("/{deal_id}/rate")
def api_rate_deal(
    deal_id: int,
    req: RatingPayload,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        return submit_deal_rating(
            user_id=str(user["user_id"]),
            deal_id=deal_id,
            score=req.score,
            review_text=req.review_text,
            product_quality_rating=req.product_quality_rating,
            communication_rating=req.communication_rating,
            reliability_rating=req.reliability_rating,
            fulfillment_rating=req.fulfillment_rating,
        )
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.post("/{deal_id}/dispute")
async def api_dispute_deal(
    deal_id: int,
    req: DisputePayload,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        res = raise_deal_dispute(str(user["user_id"]), deal_id, req.reason_category, req.description)
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None
    await dispatch_outbox_notifications()
    return res
