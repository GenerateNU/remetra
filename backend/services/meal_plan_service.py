"""Business rules for "This week's meals".

Each day has three meals (breakfast, lunch, dinner), each with at most one recipe. Weeks run
Sunday to Saturday on the user's own clock (the timezone the device sends), so a plan made late on
Saturday night belongs to that Saturday. Users can plan today and the rest of the current week;
earlier days are read-only.
"""

import datetime as dt
from datetime import datetime, timezone
from typing import Optional
from uuid import UUID

from sqlalchemy.orm import Session

from local_day import parse_timezone, to_local_date
from repositories.meal_plan_repository import MealPlanRepository
from schemas.meal_plan import DayMeals, MealType, PlannedDay, PlannedMeal, WeekPlanResponse
from schemas.recipe import RecipeListItem
from services.recipe_service import RecipeService

DAYS_IN_WEEK = 7


class RecipeNotFoundError(Exception):
    """No recipe with that id."""


class RecipeNotAllowedError(Exception):
    """The recipe contains something the user avoids, so it can't be planned."""


class DayNotPlannableError(Exception):
    """The day is before today or outside the current week."""


def week_start(day: dt.date) -> dt.date:
    """The Sunday on or before `day`."""
    return day - dt.timedelta(days=(day.weekday() + 1) % DAYS_IN_WEEK)


class MealPlanService:
    def __init__(self):
        self.repo = MealPlanRepository()
        self.recipes = RecipeService()

    def today(self, tz: str, now: Optional[datetime] = None) -> dt.date:
        """The user's local date. Raises ValueError for an unknown timezone."""
        return to_local_date(now or datetime.now(timezone.utc), parse_timezone(tz))

    def get_week(self, db: Session, username: str, tz: str, now: Optional[datetime] = None) -> WeekPlanResponse:
        today = self.today(tz, now)
        start = week_start(today)
        end = start + dt.timedelta(days=DAYS_IN_WEEK - 1)

        plans = self.repo.get_range(db, username, start, end)
        # Recipes the user now avoids drop out of the week, the same way they drop out of the Cookbook
        summaries = self.recipes.summaries_for(db, username, {plan.recipe_id for plan in plans})
        by_day: dict[dt.date, dict[str, RecipeListItem]] = {}
        for plan in plans:
            if plan.recipe_id in summaries:
                by_day.setdefault(plan.plan_date, {})[plan.meal_type] = summaries[plan.recipe_id]

        days = []
        for offset in range(DAYS_IN_WEEK):
            day = start + dt.timedelta(days=offset)
            days.append(PlannedDay(date=day, meals=DayMeals(**by_day.get(day, {}))))
        return WeekPlanResponse(start=start, today=today, days=days)

    def plan_meal(
        self,
        db: Session,
        username: str,
        plan_date: dt.date,
        meal: MealType,
        recipe_id: UUID,
        tz: str,
        now: Optional[datetime] = None,
    ) -> PlannedMeal:
        self._check_plannable(plan_date, tz, now)
        if not self.recipes.repo.get_by_id(db, recipe_id):
            raise RecipeNotFoundError()
        summary = self.recipes.summaries_for(db, username, {recipe_id}).get(recipe_id)
        if not summary:
            raise RecipeNotAllowedError()

        self.repo.upsert_meal(db, username, plan_date, meal.value, recipe_id)
        return PlannedMeal(date=plan_date, meal=meal, recipe=summary)

    def clear_meal(self, db: Session, username: str, plan_date: dt.date, meal: MealType) -> bool:
        return self.repo.delete_meal(db, username, plan_date, meal.value)

    def _check_plannable(self, plan_date: dt.date, tz: str, now: Optional[datetime]) -> None:
        today = self.today(tz, now)
        week_end = week_start(today) + dt.timedelta(days=DAYS_IN_WEEK - 1)
        if not today <= plan_date <= week_end:
            raise DayNotPlannableError()
