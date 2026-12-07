"""Schemas for "This week's meals"."""

import datetime as dt
import uuid
from enum import Enum
from typing import Optional

from pydantic import BaseModel, ConfigDict

from models.meal_plan import BREAKFAST, DINNER, LUNCH
from schemas.recipe import RecipeListItem


class MealType(str, Enum):
    """The meals a day can be planned for, in the order they're eaten."""

    BREAKFAST = BREAKFAST
    LUNCH = LUNCH
    DINNER = DINNER


class PlanMealRequest(BaseModel):
    """Body for planning (or replacing) one meal on a day."""

    recipe_id: uuid.UUID


class PlannedMeal(BaseModel):
    """One meal on one day and the recipe planned for it."""

    model_config = ConfigDict(from_attributes=True)

    date: dt.date
    meal: MealType
    recipe: RecipeListItem


class DayMeals(BaseModel):
    """The recipe planned for each meal of a day; None means that meal is open."""

    model_config = ConfigDict(from_attributes=True)

    breakfast: Optional[RecipeListItem] = None
    lunch: Optional[RecipeListItem] = None
    dinner: Optional[RecipeListItem] = None


class PlannedDay(BaseModel):
    """One day of the week and its planned meals."""

    model_config = ConfigDict(from_attributes=True)

    date: dt.date
    meals: DayMeals


class WeekPlanResponse(BaseModel):
    """The user's current week, Sunday to Saturday on their own clock."""

    model_config = ConfigDict(from_attributes=True)

    start: dt.date
    today: dt.date
    days: list[PlannedDay]
