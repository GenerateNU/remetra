"""Database access for planned meals."""

import datetime as dt
import logging
from typing import Optional
from uuid import UUID

from sqlalchemy.orm import Session

from models.meal_plan import MealPlan


class MealPlanRepository:
    def get_range(self, db: Session, username: str, start: dt.date, end: dt.date) -> list[MealPlan]:
        """Plans for every meal from `start` to `end`, both included."""
        return (
            db.query(MealPlan)
            .filter(MealPlan.username == username, MealPlan.plan_date >= start, MealPlan.plan_date <= end)
            .order_by(MealPlan.plan_date)
            .all()
        )

    def get_meal(self, db: Session, username: str, plan_date: dt.date, meal_type: str) -> Optional[MealPlan]:
        return (
            db.query(MealPlan)
            .filter(
                MealPlan.username == username,
                MealPlan.plan_date == plan_date,
                MealPlan.meal_type == meal_type,
            )
            .first()
        )

    def upsert_meal(self, db: Session, username: str, plan_date: dt.date, meal_type: str, recipe_id: UUID) -> MealPlan:
        """Plans one meal on a day, replacing whatever was planned for it before."""
        try:
            plan = self.get_meal(db, username, plan_date, meal_type)
            if plan:
                plan.recipe_id = recipe_id
            else:
                plan = MealPlan(username=username, plan_date=plan_date, meal_type=meal_type, recipe_id=recipe_id)
                db.add(plan)
            db.commit()
            db.refresh(plan)
            return plan
        except Exception as e:
            logging.error(f"Error planning meal: {e}")
            db.rollback()
            raise e

    def delete_meal(self, db: Session, username: str, plan_date: dt.date, meal_type: str) -> bool:
        """Clears one meal on a day. False if nothing was planned for it."""
        try:
            plan = self.get_meal(db, username, plan_date, meal_type)
            if not plan:
                return False
            db.delete(plan)
            db.commit()
            return True
        except Exception as e:
            logging.error(f"Error clearing planned meal: {e}")
            db.rollback()
            raise e
