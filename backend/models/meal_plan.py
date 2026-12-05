"""A recipe a user has planned for a meal on a day ("This week's meals")."""

import uuid

from sqlalchemy import Column, Date, DateTime, ForeignKey, String, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.sql import func

from database import Base

BREAKFAST = "breakfast"
LUNCH = "lunch"
DINNER = "dinner"
MEAL_TYPES = (BREAKFAST, LUNCH, DINNER)


class MealPlan(Base):
    """One planned recipe per user, day, and meal (breakfast, lunch, or dinner)."""

    __tablename__ = "meal_plans"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    username = Column(String, ForeignKey("users.username", ondelete="CASCADE"), nullable=False, index=True)
    recipe_id = Column(UUID(as_uuid=True), ForeignKey("recipes.id", ondelete="CASCADE"), nullable=False)
    plan_date = Column(Date, nullable=False)
    meal_type = Column(String, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    __table_args__ = (UniqueConstraint("username", "plan_date", "meal_type", name="uq_meal_plan_user_day_meal"),)
