from typing import Any, Literal
from pydantic import BaseModel, Field


class ChatHistoryItem(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., max_length=4000)


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    language: Literal["auto", "en", "kn", "hi", "hinglish"] = "auto"
    history: list[ChatHistoryItem] = Field(default_factory=list)
    dashboard_context: dict[str, Any] = Field(default_factory=dict)


class HealthResponse(BaseModel):
    status: str
    gemini_connected: bool
    rag_ready: bool
    indexed_chunks: int
    model: str | None
    message: str
