"""User API contracts."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, Field


class UserCreate(BaseModel):
    """Payload to register a console operator."""

    name: str = Field(min_length=1, max_length=120)
    role: str | None = Field(default=None, max_length=80)


class UserOut(BaseModel):
    """One console operator."""

    model_config = {"from_attributes": True}

    id: int
    name: str
    role: str | None
    created_at: datetime
