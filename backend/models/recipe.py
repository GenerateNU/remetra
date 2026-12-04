"""Recipe database model."""

import uuid

from sqlalchemy import Column, DateTime, Integer, String
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from database import Base


class Recipe(Base):
    """Recipe ORM model."""

    __tablename__ = "recipes"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    title = Column(String, nullable=False, unique=True)
    total_minutes = Column(Integer, nullable=True)
    servings = Column(Integer, nullable=True)
    meal_type = Column(String, nullable=True)
    ingredients = Column(JSONB, nullable=False, default=list)
    steps = Column(JSONB, nullable=False, default=list)
    source_url = Column(String, nullable=True, unique=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    recipe_ingredients = relationship("RecipeIngredient", back_populates="recipe", cascade="all, delete-orphan")
    favorites = relationship("Favorite", back_populates="recipe", cascade="all, delete-orphan")
