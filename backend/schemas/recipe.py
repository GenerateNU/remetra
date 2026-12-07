"""Recipe Pydantic schemas for request/response validation."""

import uuid
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field


class RecipeIngredientResponse(BaseModel):
    """Single ingredient in a recipe detail response."""

    name: str
    quantity: Optional[str] = None


class RecipeListItem(BaseModel):
    """Shape returned for each recipe in a list response."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    total_minutes: Optional[int] = None
    servings: Optional[int] = None
    meal_type: Optional[str] = None
    is_favorite: bool = False
    flagged_ingredients: list[str] = Field(default=[])


class RecipeDetail(RecipeListItem):
    """Full recipe detail, adds ingredients, steps, and source URL."""

    ingredients: list[RecipeIngredientResponse] = Field(default=[])
    steps: list[str] = Field(default=[])
    source_url: Optional[str] = None


class RecipePage(BaseModel):
    """One page of the recipe list. `total` is the full filtered count, not the page length."""

    items: list[RecipeListItem]
    total: int
    limit: int
    offset: int
