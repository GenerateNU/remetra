"""The dinner chosen for a user on one local day ("Tonight's dinner")."""

import uuid

from sqlalchemy import Column, Date, DateTime, ForeignKey, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.sql import func

from database import Base

# What happened to the day's dinner.
PENDING = "pending"  # a recipe is being written
READY = "ready"  # recipe holds the dinner
EXCLUDED = "excluded"  # nothing was left to choose: every component is excluded or a confirmed trigger
FAILED = "failed"  # the recipe model failed; it is tried again later

FINISHED = (READY, EXCLUDED)


class DailyDinner(Base):
    """One dinner per user and local day. The first finished dinner of the day is kept."""

    __tablename__ = "daily_dinners"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    username = Column(String, ForeignKey("users.username", ondelete="CASCADE"), nullable=False, index=True)
    dinner_date = Column(Date, nullable=False)
    status = Column(String, nullable=False)
    # rest, recheck or explore. Kept on the server: the app never says what a dinner is testing.
    meal_type = Column(String, nullable=True)
    recipe = Column(JSONB, nullable=True)  # a DinnerRecipe, set when status is ready
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), nullable=False)  # set by the code, so retries can be timed

    __table_args__ = (UniqueConstraint("username", "dinner_date", name="uq_daily_dinner_user_day"),)
