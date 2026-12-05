"""Schemas for "This week's meals"."""

import datetime as dt
import uuid
from typing import Optional

from pydantic import BaseModel, ConfigDict

from schemas.recipe import RecipeListItem


class PlanDayRequest(BaseModel):
    """Body for planning (or replacing) a day's dinner."""

    recipe_id: uuid.UUID


class PlannedDay(BaseModel):
    """One day of the week and the recipe planned for it, if any."""

    model_config = ConfigDict(from_attributes=True)

    date: dt.date
    recipe: Optional[RecipeListItem] = None


class WeekPlanResponse(BaseModel):
    """The user's current week, Sunday to Saturday on their own clock."""

    model_config = ConfigDict(from_attributes=True)

    start: dt.date
    today: dt.date
    days: list[PlannedDay]
