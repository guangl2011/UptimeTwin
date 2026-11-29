"""UserService — register, list, and read console operators."""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from uptime_api.users.models import User
from uptime_api.users.schemas import UserCreate


class UserAlreadyExists(Exception):
    """A user with this exact name is already registered."""


class UserNotFound(Exception):
    """No user with this id."""


class UserService:
    """Store and query console operators.

    Identity is attribution, not authorization: the product runs in shadow
    mode with zero control authority, so there is no permission model to
    gate. Names are unique — they appear verbatim in work-order
    confirmations and tier-override approvals.
    """

    def __init__(self, session: Session) -> None:
        self._session = session

    def create(self, payload: UserCreate) -> User:
        name = payload.name.strip()
        if not name:
            raise ValueError("user name cannot be empty or whitespace")
        user = User(name=name, role=payload.role)
        self._session.add(user)
        try:
            self._session.commit()
        except IntegrityError as cause:
            self._session.rollback()
            raise UserAlreadyExists(name) from cause
        self._session.refresh(user)
        return user

    def list(self) -> list[User]:
        rows = self._session.execute(
            select(User).order_by(User.created_at, User.id)
        ).scalars().all()
        return list(rows)

    def get(self, user_id: int) -> User:
        user = self._session.get(User, user_id)
        if user is None:
            raise UserNotFound(user_id)
        return user
