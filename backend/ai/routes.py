"""FastAPI routes for AgriPulse AI Assistant & RAG."""

import json
from pathlib import Path
import time
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse
from ai.gemini_service import (
    get_gemini_config,
    stream_gemini_response,
)
from ai.mandi_answer import mandi_answer
from ai.market_tools import build_allowlist_actions
from ai.prompt_builder import build_grounded_prompt
from ai.rag_service import RagService
from ai.schemas import ChatRequest, HealthResponse

_last_reply = None  # Last successful external response in this process.
router = APIRouter(prefix="/api/ai", tags=["AgriPulse AI"])

KNOWLEDGE_DIR = Path(__file__).resolve().parent.parent / "knowledge"
rag_service = RagService(KNOWLEDGE_DIR)

# Simple in-memory per-IP rate limiter (30 requests / 60s)
_RATE_BUCKETS: dict[str, list[float]] = {}
RATE_LIMIT = 30
RATE_WINDOW_SEC = 60.0


def _check_rate_limit(client_ip: str) -> None:
    now = time.time()
    bucket = [t for t in _RATE_BUCKETS.get(client_ip, []) if now - t < RATE_WINDOW_SEC]
    if len(bucket) >= RATE_LIMIT:
        raise HTTPException(status_code=429, detail="Rate limit exceeded. Please wait.")
    bucket.append(now)
    _RATE_BUCKETS[client_ip] = bucket


@router.get("/health", response_model=HealthResponse)
def ai_health() -> HealthResponse:
    key, model = get_gemini_config()
    connected = bool(key and _last_reply and _last_reply[0] == model
                     and time.monotonic() - _last_reply[1] < 300)
    return HealthResponse(
        status="ok",
        gemini_connected=connected,
        rag_ready=rag_service.store.count() > 0,
        indexed_chunks=rag_service.store.count(),
        model=model if connected else None,
        message=("External reply received within five minutes." if connected else
                 "Local tools available. External model connection unverified."),
    )


@router.post("/rag/reindex")
def reindex_rag() -> dict[str, int | str]:
    count = rag_service.reindex()
    return {"status": "reindexed", "indexed_chunks": count}


@router.post("/chat/stream")
def chat_stream(payload: ChatRequest, request: Request) -> StreamingResponse:
    client_ip = request.client.host if request.client else "local"
    _check_rate_limit(client_ip)

    report = mandi_answer(payload.message)
    if report is not None:
        badge, answer = report
        events = [
            {"type": "citations", "citations": []},
            {"type": "meta", "data_badge": badge},
            {"type": "token", "content": answer},
            {"type": "done"},
        ]
        return StreamingResponse(
            (f"data: {json.dumps(event)}\n\n" for event in events),
            media_type="text/event-stream",
        )

    commodity = str(payload.dashboard_context.get("commodity", "Tomato"))
    market = str(payload.dashboard_context.get("market", "Davanagere"))

    citations = rag_service.retrieve(
        payload.message, commodity=commodity, market=market, top_k=3
    )
    actions = build_allowlist_actions(payload.message)
    history_dicts = [{"role": h.role, "content": h.content} for h in payload.history]

    system_inst, user_prompt, tool_results = build_grounded_prompt(
        message=payload.message,
        language=payload.language,
        history=history_dicts,
        dashboard_context=payload.dashboard_context,
        rag_citations=citations,
    )

    def event_generator():
        global _last_reply
        yield f"data: {json.dumps({'type': 'citations', 'citations': citations})}\n\n"
        if actions:
            yield f"data: {json.dumps({'type': 'actions', 'actions': actions})}\n\n"
        for event in stream_gemini_response(system_inst, user_prompt, tool_results):
            if event["type"] == "meta":
                _last_reply = ((get_gemini_config()[1], time.monotonic())
                               if event.get("gemini_connected") else None)
            yield f"data: {json.dumps(event)}\n\n"

    return StreamingResponse(event_generator(), media_type="text/event-stream")
