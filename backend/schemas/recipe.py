"""Recipe Pydantic schemas.

Generated dinners (`Recipe`, `RecipeIngredient`) come back from the meal generator and are not stored.
Cookbook responses (`RecipeListItem`, `RecipeDetail`, `RecipePage`) describe persisted recipes.
"""

import uuid
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field


class RecipeIngredient(BaseModel):
    """One ingredient line in a generated dinner."""

    model_config = ConfigDict(from_attributes=True)

    name: str = Field(..., description="Ingredient name")
    quantity: str = Field(..., description="Amount for one serving, as the model wrote it")


class Recipe(BaseModel):
    """One serving of dinner. Returned to the caller and not persisted."""

    model_config = ConfigDict(from_attributes=True)

    title: str = Field(..., description="Name of the dish")
    ingredients: list[RecipeIngredient] = Field(..., description="Ingredients and quantities")
    steps: list[str] = Field(..., description="Cooking steps, in order")
    servings: int = Field(..., description="How many people the recipe serves")
    total_minutes: Optional[int] = Field(None, description="Total cooking time in minutes, as the model estimated it")
    effort: Optional[str] = Field(None, description="Easy, Medium or Hard")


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
