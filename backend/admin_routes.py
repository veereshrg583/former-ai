"""Phase 11 Administration, Account Verification, Moderation, Risk, Disputes & System Health REST Router."""

from __future__ import annotations

from typing import Any
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field

from services.admin_service import (
    get_admin_dashboard_stats,
    get_my_verification_requests,
    get_system_health_snapshot,
    list_admin_disputes,
    list_admin_users,
    list_audit_logs_admin,
    list_moderation_listings_admin,
    list_moderation_ratings_admin,
    list_verification_requests_admin,
    moderate_listing_admin,
    moderate_rating_admin,
    moderate_user_account,
    require_admin_role,
    resolve_admin_dispute,
    review_risk_event,
    review_verification_request,
    revoke_sessions_admin,
    run_rule_based_risk_scan,
    submit_verification_request,
)
from services.auth_service import SESSION_COOKIE_NAME, AuthError, get_session_user
from services.marketplace_service import MarketplaceError
from services.notification_service import dispatch_outbox_notifications

router = APIRouter(tags=["marketplace-admin"])


def _require_user(request: Request) -> dict[str, Any]:
    user = get_session_user(request.cookies.get(SESSION_COOKIE_NAME))
    if not user:
        raise HTTPException(401, "Authentication required.")
    return user


class VerificationRequestPayload(BaseModel):
    requested_role: str = Field(..., pattern="^(farmer|buyer)$")
    business_or_farm_name: str = Field(..., min_length=2, max_length=120)
    district: str = Field(..., min_length=2, max_length=80)
    identity_summary: str = Field(..., min_length=5, max_length=300)
    contact_note: str = Field(default="", max_length=120)
    is_adult_confirmed: bool = False


class UserStatusPayload(BaseModel):
    account_status: str = Field(..., pattern="^(active|restricted|suspended)$")
    reason: str = Field(..., min_length=2, max_length=240)


class ReasonPayload(BaseModel):
    reason: str = Field(..., min_length=2, max_length=240)


class VerificationReviewPayload(BaseModel):
    status: str = Field(..., pattern="^(under_review|verified|rejected|verification_revoked)$")
    review_notes: str = Field(..., min_length=2, max_length=300)


class ModerateListingPayload(BaseModel):
    moderation_status: str = Field(..., pattern="^(approved|flagged|hidden|removed)$")
    reason: str = Field(..., min_length=2, max_length=240)


class ModerateRatingPayload(BaseModel):
    moderation_status: str = Field(..., pattern="^(published|hidden|flagged)$")
    reason: str = Field(..., min_length=2, max_length=240)


class RiskReviewPayload(BaseModel):
    status: str = Field(..., pattern="^(reviewed|dismissed|confirmed)$")
    notes: str = Field(..., min_length=2, max_length=240)


class DisputeResolvePayload(BaseModel):
    status: str = Field(..., pattern="^(open|under_review|awaiting_participant_response|resolved|dismissed|escalated)$")
    resolution_notes: str = Field(..., min_length=2, max_length=400)


# ---------------------------------------------------------------------------
# User Verification Endpoints
# ---------------------------------------------------------------------------

@router.post("/api/marketplace/verification/request")
def api_submit_verification(
    req: VerificationRequestPayload,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        return submit_verification_request(
            user=user,
            requested_role=req.requested_role,
            business_or_farm_name=req.business_or_farm_name,
            district=req.district,
            identity_summary=req.identity_summary,
            contact_note=req.contact_note,
            is_adult_confirmed=req.is_adult_confirmed,
        )
    except (MarketplaceError, AuthError) as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.get("/api/marketplace/verification/mine")
def api_my_verifications(user: dict[str, Any] = Depends(_require_user)) -> dict[str, Any]:
    return {"items": get_my_verification_requests(str(user["user_id"]))}


# ---------------------------------------------------------------------------
# Restricted Administrative Endpoints
# ---------------------------------------------------------------------------

@router.get("/api/admin/dashboard")
def api_admin_dashboard(user: dict[str, Any] = Depends(_require_user)) -> dict[str, Any]:
    try:
        require_admin_role(user)
        return {"stats": get_admin_dashboard_stats(), "admin_role": user.get("admin_role")}
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.get("/api/admin/users")
def api_admin_users(
    search: str = Query(default=""),
    role: str = Query(default=""),
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        require_admin_role(user, ("admin", "moderator"))
        return {"items": list_admin_users(search=search, role_filter=role)}
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.post("/api/admin/users/{target_user_id}/status")
def api_admin_user_status(
    target_user_id: str,
    req: UserStatusPayload,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        return moderate_user_account(user, target_user_id, req.account_status, req.reason)
    except (MarketplaceError, AuthError) as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.post("/api/admin/users/{target_user_id}/revoke-sessions")
def api_admin_revoke_sessions(
    target_user_id: str,
    req: ReasonPayload,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        return revoke_sessions_admin(user, target_user_id, req.reason)
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.get("/api/admin/verifications")
def api_admin_verifications(
    status: str = Query(default=""),
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        require_admin_role(user, ("admin", "moderator"))
        return {"items": list_verification_requests_admin(status_filter=status)}
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.post("/api/admin/verifications/{verification_id}/review")
async def api_admin_review_verification(
    verification_id: int,
    req: VerificationReviewPayload,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        res = review_verification_request(user, verification_id, req.status, req.review_notes)
    except (MarketplaceError, AuthError) as exc:
        raise HTTPException(exc.status_code, str(exc)) from None
    await dispatch_outbox_notifications()
    return res


@router.get("/api/admin/listings")
def api_admin_listings(
    status: str = Query(default=""),
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        require_admin_role(user, ("admin", "moderator"))
        return {"items": list_moderation_listings_admin(status_filter=status)}
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.post("/api/admin/listings/{listing_id}/moderate")
def api_admin_moderate_listing(
    listing_id: int,
    req: ModerateListingPayload,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        return moderate_listing_admin(user, listing_id, req.moderation_status, req.reason)
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.get("/api/admin/ratings")
def api_admin_ratings(user: dict[str, Any] = Depends(_require_user)) -> dict[str, Any]:
    try:
        require_admin_role(user, ("admin", "moderator", "dispute_reviewer"))
        return {"items": list_moderation_ratings_admin()}
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.post("/api/admin/ratings/{rating_id}/moderate")
def api_admin_moderate_rating(
    rating_id: int,
    req: ModerateRatingPayload,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        return moderate_rating_admin(user, rating_id, req.moderation_status, req.reason)
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.get("/api/admin/risk-events")
def api_admin_risk_events(user: dict[str, Any] = Depends(_require_user)) -> dict[str, Any]:
    try:
        return {"items": run_rule_based_risk_scan(user)}
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.post("/api/admin/risk-events/{risk_id}/review")
def api_admin_review_risk(
    risk_id: int,
    req: RiskReviewPayload,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        return review_risk_event(user, risk_id, req.status, req.notes)
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.get("/api/admin/disputes")
def api_admin_disputes(user: dict[str, Any] = Depends(_require_user)) -> dict[str, Any]:
    try:
        require_admin_role(user, ("admin", "dispute_reviewer"))
        return {"items": list_admin_disputes()}
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.post("/api/admin/disputes/{dispute_id}/resolve")
def api_admin_resolve_dispute(
    dispute_id: int,
    req: DisputeResolvePayload,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        return resolve_admin_dispute(user, dispute_id, req.status, req.resolution_notes)
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.get("/api/admin/audit-logs")
def api_admin_audit_logs(
    limit: int = Query(default=100, ge=1, le=200),
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        require_admin_role(user, ("admin",))
        return {"items": list_audit_logs_admin(limit=limit)}
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.get("/api/admin/system-health")
def api_admin_system_health(user: dict[str, Any] = Depends(_require_user)) -> dict[str, Any]:
    try:
        require_admin_role(user, ("admin",))
        return {"health": get_system_health_snapshot()}
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None
