"""Phase 8 Real-Time Private Chat, Counteroffers, Attachments, and Safety REST Router."""

from __future__ import annotations

from typing import Any
from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from services.auth_service import SESSION_COOKIE_NAME, get_session_user
from services.chat_service import (
    block_conversation_partner,
    create_counteroffer,
    get_chat_attachment_file,
    get_conversation_detail,
    get_or_create_conversation,
    list_conversations,
    mark_conversation_read,
    mark_message_delivered,
    report_conversation,
    respond_counteroffer,
    save_chat_attachment,
    send_message,
    unblock_conversation_partner,
    withdraw_counteroffer,
)
from services.marketplace_service import MarketplaceError
from services.notification_service import dispatch_outbox_notifications, notification_hub

router = APIRouter(prefix="/api/marketplace/chat", tags=["marketplace-chat"])


def _require_user(request: Request) -> dict[str, Any]:
    user = get_session_user(request.cookies.get(SESSION_COOKIE_NAME))
    if not user:
        raise HTTPException(401, "Authentication required.")
    return user


class OpenConversationPayload(BaseModel):
    request_id: int | None = None
    listing_id: int | None = None
    offer_id: int | None = None
    match_id: int | None = None
    partner_user_id: str | None = None


class SendMessagePayload(BaseModel):
    body: str = Field(default="", max_length=1500)
    message_type: str = Field(default="text")
    attachment_id: str | None = None
    idempotency_key: str | None = Field(default=None, max_length=80)


class CounterofferPayload(BaseModel):
    offer_id: int | None = None
    quantity: float = Field(..., gt=0)
    unit: str = Field(default="kg")
    price_per_kg_inr: float = Field(..., gt=0)
    transport_payer: str = Field(default="buyer")
    transport_cost_inr: float | None = Field(default=None, ge=0)
    transport_cost_state: str | None = Field(default="unknown")
    handling_cost_inr: float | None = Field(default=None, ge=0)
    handling_cost_state: str | None = Field(default="none")
    other_charges_inr: float | None = Field(default=None, ge=0)
    other_charges_state: str | None = Field(default="none")
    delivery_preference: str = Field(default="either")
    proposed_date: str = Field(default="", max_length=24)
    explanation: str = Field(default="", max_length=500)
    expires_in_hours: int = Field(default=48, ge=1, le=168)


class RespondCounterofferPayload(BaseModel):
    action: str = Field(..., pattern="^(accept|decline)$")
    expected_version: int = Field(..., ge=1)


class BlockPayload(BaseModel):
    reason: str = Field(default="", max_length=240)


class ReportPayload(BaseModel):
    reason: str = Field(..., min_length=2, max_length=120)
    details: str = Field(default="", max_length=600)
    message_id: int | None = None
    negotiation_id: int | None = None


@router.post("/conversations")
def api_open_conversation(
    req: OpenConversationPayload,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        conv = get_or_create_conversation(
            user_id=str(user["user_id"]),
            active_role=str(user.get("active_role") or "farmer"),
            request_id=req.request_id,
            listing_id=req.listing_id,
            offer_id=req.offer_id,
            match_id=req.match_id,
            partner_user_id=req.partner_user_id,
        )
        return {"conversation": conv}
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.get("/conversations")
def api_list_conversations(
    search: str = Query(default=""),
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    items = list_conversations(
        user_id=str(user["user_id"]),
        search=search,
        online_checker=notification_hub.is_user_online,
    )
    return {"items": items}


@router.get("/conversations/{conversation_id}")
def api_get_conversation(
    conversation_id: int,
    before_id: int | None = Query(default=None, ge=1),
    limit: int = Query(default=50, ge=1, le=100),
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        return get_conversation_detail(
            user_id=str(user["user_id"]),
            conversation_id=conversation_id,
            before_id=before_id,
            limit=limit,
            online_checker=notification_hub.is_user_online,
        )
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.post("/conversations/{conversation_id}/messages")
async def api_send_message(
    conversation_id: int,
    req: SendMessagePayload,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    uid = str(user["user_id"])
    try:
        res = send_message(
            user_id=uid,
            conversation_id=conversation_id,
            body=req.body,
            message_type=req.message_type,
            attachment_id=req.attachment_id,
            idempotency_key=req.idempotency_key,
        )
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None

    if not res.get("duplicate"):
        frame = {
            "event": "chat_message",
            "conversation_id": conversation_id,
            "message": res["message"],
        }
        delivered = await notification_hub.send_to_user(res["recipient_user_id"], frame)
        await notification_hub.send_to_user(uid, frame)
        if delivered:
            mark_message_delivered(res["recipient_user_id"], conversation_id, int(res["message"]["message_id"]))
            res["message"]["delivery_status"] = "delivered"
            await notification_hub.send_to_user(
                uid,
                {
                    "event": "chat_delivered",
                    "conversation_id": conversation_id,
                    "message_id": res["message"]["message_id"],
                },
            )
        await dispatch_outbox_notifications()

    return {"message": res["message"], "duplicate": res.get("duplicate", False)}


@router.post("/conversations/{conversation_id}/read")
async def api_mark_read(
    conversation_id: int,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        res = mark_conversation_read(str(user["user_id"]), conversation_id)
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None

    if res["marked_count"] > 0:
        await notification_hub.send_to_user(
            res["partner_user_id"],
            {
                "event": "chat_read",
                "conversation_id": conversation_id,
                "read_at": res["read_at"],
                "reader_user_id": str(user["user_id"]),
            },
        )
    return {"conversation_id": conversation_id, "marked_count": res["marked_count"], "read_at": res["read_at"]}


@router.post("/conversations/{conversation_id}/attachments")
async def api_upload_chat_attachment(
    conversation_id: int,
    file: UploadFile = File(...),
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    raw = await file.read()
    try:
        return save_chat_attachment(str(user["user_id"]), conversation_id, raw, file.filename or "photo.jpg")
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.get("/attachments/{attachment_id}")
def api_get_chat_attachment(
    attachment_id: str,
    user: dict[str, Any] = Depends(_require_user),
):
    try:
        path, ctype = get_chat_attachment_file(str(user["user_id"]), attachment_id)
        return FileResponse(str(path), media_type=ctype)
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.post("/conversations/{conversation_id}/counteroffers")
async def api_create_counteroffer(
    conversation_id: int,
    req: CounterofferPayload,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    uid = str(user["user_id"])
    try:
        res = create_counteroffer(
            user_id=uid,
            active_role=str(user.get("active_role") or "farmer"),
            conversation_id=conversation_id,
            payload=req.model_dump(),
        )
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None

    frame = {
        "event": "negotiation_update",
        "conversation_id": conversation_id,
        "negotiation": res["negotiation"],
        "message": res["message"],
    }
    await notification_hub.send_to_user(res["recipient_user_id"], frame)
    await notification_hub.send_to_user(uid, frame)
    await dispatch_outbox_notifications()
    return {"negotiation": res["negotiation"], "message": res["message"]}


@router.post("/negotiations/{negotiation_id}/respond")
async def api_respond_counteroffer(
    negotiation_id: int,
    req: RespondCounterofferPayload,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    uid = str(user["user_id"])
    try:
        res = respond_counteroffer(
            user_id=uid,
            negotiation_id=negotiation_id,
            action=req.action,
            expected_version=req.expected_version,
        )
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None

    conv_id = int(res["negotiation"]["conversation_id"])
    frame = {
        "event": "negotiation_update",
        "conversation_id": conv_id,
        "negotiation": res["negotiation"],
        "message": res["message"],
    }
    await notification_hub.send_to_user(res["recipient_user_id"], frame)
    await notification_hub.send_to_user(uid, frame)
    await dispatch_outbox_notifications()
    return {"negotiation": res["negotiation"], "message": res["message"]}


@router.post("/negotiations/{negotiation_id}/withdraw")
async def api_withdraw_counteroffer(
    negotiation_id: int,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    uid = str(user["user_id"])
    try:
        res = withdraw_counteroffer(user_id=uid, negotiation_id=negotiation_id)
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None

    conv_id = int(res["negotiation"]["conversation_id"])
    frame = {
        "event": "negotiation_update",
        "conversation_id": conv_id,
        "negotiation": res["negotiation"],
        "message": res["message"],
    }
    await notification_hub.send_to_user(res["recipient_user_id"], frame)
    await notification_hub.send_to_user(uid, frame)
    await dispatch_outbox_notifications()
    return {"negotiation": res["negotiation"], "message": res["message"]}


@router.post("/conversations/{conversation_id}/block")
def api_block_partner(
    conversation_id: int,
    req: BlockPayload,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        return block_conversation_partner(str(user["user_id"]), conversation_id, reason=req.reason)
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.post("/conversations/{conversation_id}/unblock")
def api_unblock_partner(
    conversation_id: int,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        return unblock_conversation_partner(str(user["user_id"]), conversation_id)
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.post("/conversations/{conversation_id}/report")
def api_report_conversation(
    conversation_id: int,
    req: ReportPayload,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        return report_conversation(
            user_id=str(user["user_id"]),
            conversation_id=conversation_id,
            reason=req.reason,
            details=req.details,
            message_id=req.message_id,
            negotiation_id=req.negotiation_id,
        )
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None
