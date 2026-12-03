from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, Field


WorkshopTopic = Literal[
    "variables_fstring",
    "conditionals",
    "loops",
    "list_dict",
    "functions",
    "json_try_except",
]


class OfflineHints(BaseModel):
    lv1: str
    lv2: str
    lv3: str


class MentorHintRequest(BaseModel):
    level_id: str = Field(..., min_length=1, max_length=64)
    level_title: str = Field(..., min_length=1, max_length=120)
    objective: str = Field(default="", max_length=600)
    concepts: list[str] = Field(default_factory=list)
    user_code: str = Field(default="", max_length=6000)
    error_type: str | None = None
    error_message: str | None = None
    error_line: int | None = None
    trace_summary: str | None = Field(default=None, max_length=1000)
    hint_level: Literal[1, 2, 3] = 1
    question: str | None = Field(default=None, max_length=500)
    offline_hints: OfflineHints | None = None


class WorkshopGenerateRequest(BaseModel):
    topic: WorkshopTopic
    difficulty: Literal["easy", "normal"] = "easy"
    theme_hint: str | None = Field(default=None, max_length=120)


class WorkshopVerificationInfo(BaseModel):
    verified: bool
    action_steps: int
    stars: int
    reason: str = "ok"


class WorkshopGenerateResponse(BaseModel):
    level: dict[str, Any]
    source: Literal["ai_generated", "procedural_fallback"]
    verification: WorkshopVerificationInfo


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    ai_mode: Literal["online", "offline"]
    model: str
    levels_count: int
