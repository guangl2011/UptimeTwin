"""Console users — who operates the console and signs off work orders.

Identity only: a name, an optional role, a creation time. No passwords, no
sessions, no permissions system — the product is read-only shadow mode, so
there is nothing to authorize yet. What identity does buy is attribution:
work-order drafts and confirmations, tier-override approvals, and any other
human action record a name that should belong to a real person.
"""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import DateTime, String
from sqlalchemy.orm import Mapped, mapped_column

from uptime_api.graph.models import Base, utcnow


class User(Base):
    """One console operator, referenced by name in audit-bearing fields."""

    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), unique=True, index=True)
    role: Mapped[str | None] = mapped_column(String(80), default=None)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<User id={self.id} name={self.name!r}>"
