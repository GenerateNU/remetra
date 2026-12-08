"""A quick "how are you feeling?" answer, from the lock-screen notification or the Today card."""

import uuid

from sqlalchemy import Column, DateTime, ForeignKey, String
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.sql import func

from database import Base


class MoodCheckIn(Base):
    """One check-in: how the user felt (good, okay, not great) at a moment, optionally after a meal."""

    __tablename__ = "mood_check_ins"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    username = Column(String, ForeignKey("users.username", ondelete="CASCADE"), nullable=False, index=True)
    choice = Column(String, nullable=False)
    checked_in_at = Column(DateTime(timezone=True), nullable=False)
    # The meal the check-in followed up on; kept even if that log is deleted later
    food_log_id = Column(UUID(as_uuid=True), ForeignKey("food_logs.id", ondelete="SET NULL"), nullable=True)
    source = Column(String, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
