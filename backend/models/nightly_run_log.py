"""Database model for the record of each nightly run that did something for a user."""

import uuid

from sqlalchemy import Column, DateTime, ForeignKey, Index, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.sql import func

from database import Base


class NightlyRunLog(Base):
    """One row per user per nightly pass that applied nights or failed.

    Passes that find the user up to date or still onboarding write nothing: they would add a row an hour.
    Operational record only, so it is not an owned model and no endpoint reads it.
    """

    __tablename__ = "nightly_run_logs"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    username = Column(String, ForeignKey("users.username", ondelete="CASCADE"), nullable=False)
    run_at = Column(DateTime(timezone=True), nullable=False)  # the `now` the pass ran at
    status = Column(String, nullable=False)  # "applied" or "failed"
    nights_applied = Column(Integer, nullable=False, default=0)
    meal_type = Column(String, nullable=True)  # rest / recheck / explore, null when no meal was chosen
    target_slug = Column(String, nullable=True)  # the re-check target
    components = Column(JSONB, nullable=True)  # chosen components: slug, display_name, q, n, min_exposure
    avoid = Column(JSONB, nullable=True)  # the user's avoid labels at the time
    recipe = Column(JSONB, nullable=True)  # the generated Recipe, null when no recipe was written
    error = Column(Text, nullable=True)  # the failure traceback, or why the meal step failed
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (Index("ix_nightly_run_logs_username_run_at", "username", "run_at"),)
