"""Database access for planned meals."""

import datetime as dt
import logging
from typing import Optional
from uuid import UUID

from sqlalchemy.orm import Session

from models.meal_plan import DINNER, MealPlan


class MealPlanRepository:
    def get_range(self, db: Session, username: str, start: dt.date, end: dt.date) -> list[MealPlan]:
        """Plans from `start` to `end`, both included."""
        return (
            db.query(MealPlan)
            .filter(
                MealPlan.username == username,
                MealPlan.meal_type == DINNER,
                MealPlan.plan_date >= start,
                MealPlan.plan_date <= end,
            )
            .order_by(MealPlan.plan_date)
            .all()
        )

    def get_day(self, db: Session, username: str, plan_date: dt.date) -> Optional[MealPlan]:
        return (
            db.query(MealPlan)
            .filter(MealPlan.username == username, MealPlan.plan_date == plan_date, MealPlan.meal_type == DINNER)
            .first()
        )

    def upsert_day(self, db: Session, username: str, plan_date: dt.date, recipe_id: UUID) -> MealPlan:
        """Plans the day's dinner, replacing whatever was planned before."""
        try:
            plan = self.get_day(db, username, plan_date)
            if plan:
                plan.recipe_id = recipe_id
            else:
                plan = MealPlan(username=username, plan_date=plan_date, recipe_id=recipe_id, meal_type=DINNER)
                db.add(plan)
            db.commit()
            db.refresh(plan)
            return plan
        except Exception as e:
            logging.error(f"Error planning meal: {e}")
            db.rollback()
            raise e

    def delete_day(self, db: Session, username: str, plan_date: dt.date) -> bool:
        """Clears the day. False if nothing was planned."""
        try:
            plan = self.get_day(db, username, plan_date)
            if not plan:
                return False
            db.delete(plan)
            db.commit()
            return True
        except Exception as e:
            logging.error(f"Error clearing planned meal: {e}")
            db.rollback()
            raise e
