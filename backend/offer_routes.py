"""Phase 7 Live Bidding & Offer Management REST API Router."""

from __future__ import annotations

from typing import Any
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from services.auth_service import SESSION_COOKIE_NAME, get_session_user
from services.marketplace_service import MarketplaceError
from services.notification_service import dispatch_outbox_notifications
from services.offer_service import (
    cancel_offer_selection,
    list_offers_for_request,
    list_user_offers,
    reject_offer,
    report_suspicious_offer,
    revise_offer,
    select_offer_provisionally,
    submit_offer,
    withdraw_offer,
)

router = APIRouter(prefix="/api/marketplace/offers", tags=["offers"])


def _require_user(request: Request) -> dict[str, Any]:
    user = get_session_user(request.cookies.get(SESSION_COOKIE_NAME))
    if not user:
        raise HTTPException(401, "Authentication required.")
    return user


class OfferCreatePayload(BaseModel):
    request_id: int
    related_listing_id: int | None = None
    variety: str = Field(default="", max_length=80)
    quality_grade: str = Field(default="", max_length=60)
    harvest_date: str = Field(default="", max_length=20)
    quantity: float = Field(..., gt=0)
    unit: str = Field(default="kg", max_length=20)
    price_per_kg_inr: float = Field(..., gt=0)
    transport_payer: str = Field(default="buyer", max_length=20)
    transport_cost_inr: float | None = Field(default=None, ge=0)
    transport_cost_state: str | None = None
    handling_cost_inr: float | None = Field(default=None, ge=0)
    handling_cost_state: str | None = None
    other_charges_inr: float | None = Field(default=None, ge=0)
    other_charges_state: str | None = None
    delivery_preference: str = Field(default="either", max_length=20)
    proposed_date: str = Field(default="", max_length=20)
    expires_at: str | None = None
    message: str = Field(default="", max_length=500)
    idempotency_key: str | None = None


class OfferRevisePayload(BaseModel):
    expected_version: int | None = None
    quantity: float | None = Field(default=None, gt=0)
    unit: str | None = None
    price_per_kg_inr: float | None = Field(default=None, gt=0)
    transport_payer: str | None = None
    transport_cost_inr: float | None = Field(default=None, ge=0)
    transport_cost_state: str | None = None
    handling_cost_inr: float | None = Field(default=None, ge=0)
    handling_cost_state: str | None = None
    other_charges_inr: float | None = Field(default=None, ge=0)
    other_charges_state: str | None = None
    delivery_preference: str | None = None
    proposed_date: str | None = None
    expires_at: str | None = None
    message: str | None = None


class OfferSelectPayload(BaseModel):
    expected_version: int = Field(..., ge=1)


class OfferReportPayload(BaseModel):
    reason: str = Field(..., min_length=2, max_length=120)
    details: str = Field(default="", max_length=500)


@router.post("")
async def api_submit_offer(
    req: OfferCreatePayload,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        offer = submit_offer(user, req.model_dump())
        await dispatch_outbox_notifications()
        return {"offer": offer}
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.get("/mine")
def api_list_my_offers(
    role: str | None = None,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    eff_role = role if role in ("farmer", "buyer") else user.get("active_role", "farmer")
    return list_user_offers(str(user["user_id"]), eff_role)


@router.get("/request/{request_id}")
def api_list_request_offers(
    request_id: int,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        return list_offers_for_request(user, request_id)
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.put("/{offer_id}/revise")
async def api_revise_offer(
    offer_id: int,
    req: OfferRevisePayload,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        offer = revise_offer(user, offer_id, req.model_dump(exclude_unset=True))
        await dispatch_outbox_notifications()
        return {"offer": offer}
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.post("/{offer_id}/withdraw")
async def api_withdraw_offer(
    offer_id: int,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        offer = withdraw_offer(user, offer_id)
        await dispatch_outbox_notifications()
        return {"offer": offer}
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.post("/{offer_id}/select")
async def api_select_offer(
    offer_id: int,
    req: OfferSelectPayload,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        res = select_offer_provisionally(user, offer_id, req.expected_version)
        await dispatch_outbox_notifications()
        return res
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.post("/{offer_id}/cancel-selection")
async def api_cancel_offer_selection(
    offer_id: int,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        offer = cancel_offer_selection(user, offer_id)
        await dispatch_outbox_notifications()
        return {"offer": offer}
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.post("/{offer_id}/reject")
async def api_reject_offer(
    offer_id: int,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        offer = reject_offer(user, offer_id)
        await dispatch_outbox_notifications()
        return {"offer": offer}
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.post("/{offer_id}/report")
def api_report_offer(
    offer_id: int,
    req: OfferReportPayload,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        return report_suspicious_offer(user, offer_id, req.reason, req.details)
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None
