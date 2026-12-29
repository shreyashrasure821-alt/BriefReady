from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class BriefCreate(BaseModel):
    title: str = Field(min_length=1, max_length=180)
    request: str = Field(default="", max_length=10000)
    analysis: dict[str, Any] | None = None
    answers: dict[str, str] = Field(default_factory=dict)
    refined: str = Field(default="", max_length=50000)
    notes: str = Field(default="", max_length=20000)
    checklist: list[dict[str, Any]] = Field(default_factory=list)


class BriefUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=180)
    request: str | None = Field(default=None, max_length=10000)
    analysis: dict[str, Any] | None = None
    answers: dict[str, str] | None = None
    refined: str | None = Field(default=None, max_length=50000)
    notes: str | None = Field(default=None, max_length=20000)
    checklist: list[dict[str, Any]] | None = None


class BriefResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    request: str
    analysis: dict[str, Any] | None
    answers: dict[str, str]
    refined: str
    notes: str
    checklist: list[dict[str, Any]]
    created_at: datetime
    updated_at: datetime
