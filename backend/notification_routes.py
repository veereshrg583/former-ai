"""Phase 6 Real-Time Notification REST & WebSocket Router."""

from __future__ import annotations

from typing import Any
from fastapi import APIRouter, Depends, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field

from services.auth_service import SESSION_COOKIE_NAME, get_session_user
from services.marketplace_service import MarketplaceError
from services.notification_service import (
    acknowledge_notification_delivery,
    archive_notification,
    get_notification_preferences,
    get_vapid_public_key,
    list_user_notifications,
    mark_all_notifications_read,
    mark_notification_read,
    notification_hub,
    remove_push_subscription,
    save_push_subscription,
    update_notification_preferences,
)

router = APIRouter(prefix="/api/notifications", tags=["notifications"])


def _require_user(request: Request) -> dict[str, Any]:
    user = get_session_user(request.cookies.get(SESSION_COOKIE_NAME))
    if not user:
        raise HTTPException(401, "Authentication required.")
    return user


class NotificationPreferencesUpdate(BaseModel):
    marketplace_enabled: bool | None = None
    sound_enabled: bool | None = None
    sell_request_alerts: bool | None = None
    buy_request_alerts: bool | None = None
    direct_inquiry_alerts: bool | None = None
    status_update_alerts: bool | None = None
    quiet_hours_enabled: bool | None = None
    quiet_start_hhmm: str | None = Field(default=None, max_length=5)
    quiet_end_hhmm: str | None = Field(default=None, max_length=5)
    push_enabled: bool | None = None


class PushSubscriptionPayload(BaseModel):
    endpoint: str = Field(..., min_length=10, max_length=1000)
    p256dh: str = Field(..., min_length=10, max_length=500)
    auth_key: str = Field(..., min_length=4, max_length=500)


class PushUnsubscribePayload(BaseModel):
    endpoint: str = Field(..., min_length=10, max_length=1000)


@router.get("")
def api_list_notifications(
    role: str | None = None,
    tab: str = "all",
    since_id: int | None = None,
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    return list_user_notifications(
        user_id=user["user_id"],
        role=role,
        tab=tab,
        since_id=since_id,
        limit=limit,
        offset=offset,
    )


@router.post("/{notification_id}/read")
def api_mark_read(
    notification_id: int,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        return {"notification": mark_notification_read(user["user_id"], notification_id)}
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.post("/read-all")
def api_mark_all_read(
    role: str | None = None,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    return mark_all_notifications_read(user["user_id"], role=role)


@router.post("/{notification_id}/archive")
def api_archive_notification(
    notification_id: int,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        return {"notification": archive_notification(user["user_id"], notification_id)}
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.post("/{notification_id}/ack")
def api_ack_delivery(
    notification_id: int,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        return acknowledge_notification_delivery(user["user_id"], notification_id)
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.get("/preferences")
def api_get_notif_preferences(
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    return {"preferences": get_notification_preferences(user["user_id"])}


@router.put("/preferences")
def api_update_notif_preferences(
    req: NotificationPreferencesUpdate,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    return {
        "preferences": update_notification_preferences(
            user["user_id"],
            req.model_dump(exclude_unset=True),
        )
    }


@router.get("/push/vapid-key")
def api_get_vapid_key() -> dict[str, Any]:
    key = get_vapid_public_key()
    return {"configured": key is not None, "public_key": key}


@router.post("/push/subscribe")
def api_subscribe_push(
    req: PushSubscriptionPayload,
    request: Request,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    try:
        ua = request.headers.get("user-agent", "")
        return save_push_subscription(
            user_id=user["user_id"],
            endpoint=req.endpoint,
            p256dh=req.p256dh,
            auth_key=req.auth_key,
            user_agent=ua,
        )
    except MarketplaceError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.post("/push/unsubscribe")
def api_unsubscribe_push(
    req: PushUnsubscribePayload,
    user: dict[str, Any] = Depends(_require_user),
) -> dict[str, Any]:
    return remove_push_subscription(user["user_id"], req.endpoint)


# ---------------------------------------------------------------------------
# Authenticated Real-Time WebSocket Endpoint
# ---------------------------------------------------------------------------

def _origin_allowed(origin: str | None) -> bool:
    if not origin:
        return True  # Non-browser clients / TestClient
    allowed_prefixes = (
        "http://localhost",
        "https://localhost",
        "http://127.0.0.1",
        "https://127.0.0.1",
    )
    return origin.startswith(allowed_prefixes) or origin.endswith(".vercel.app")


@router.websocket("/ws")
async def websocket_notifications(websocket: WebSocket) -> None:
    origin = websocket.headers.get("origin")
    if not _origin_allowed(origin):
        await websocket.close(code=1008)
        return

    token = websocket.cookies.get(SESSION_COOKIE_NAME)
    user = get_session_user(token)
    if not user:
        await websocket.close(code=1008)
        return

    user_id = str(user["user_id"])
    await notification_hub.connect(user_id, websocket)
    try:
        await websocket.send_json({"event": "connected", "user_id": user_id})
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_text("pong")
                continue
            try:
                import json
                frame = json.loads(msg)
                if isinstance(frame, dict) and frame.get("type") == "typing":
                    conv_id = int(frame.get("conversation_id") or 0)
                    is_typing = bool(frame.get("is_typing"))
                    if conv_id > 0:
                        from services.marketplace_schema import get_marketplace_connection
                        conn = get_marketplace_connection()
                        try:
                            conv = conn.execute(
                                "SELECT farmer_user_id, buyer_user_id FROM conversations WHERE conversation_id = ?",
                                (conv_id,),
                            ).fetchone()
                            if conv and user_id in (str(conv["farmer_user_id"]), str(conv["buyer_user_id"])):
                                partner_id = (
                                    str(conv["buyer_user_id"])
                                    if user_id == str(conv["farmer_user_id"])
                                    else str(conv["farmer_user_id"])
                                )
                                await notification_hub.send_to_user(
                                    partner_id,
                                    {
                                        "event": "chat_typing",
                                        "conversation_id": conv_id,
                                        "user_id": user_id,
                                        "is_typing": is_typing,
                                    },
                                )
                        finally:
                            conn.close()
            except Exception:
                pass
    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        await notification_hub.disconnect(user_id, websocket)
