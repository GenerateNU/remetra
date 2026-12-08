"""Database access for each user's daily dinner."""

import datetime as dt
import logging
from datetime import datetime
from typing import Optional

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from models.daily_dinner import FAILED, FINISHED, PENDING, DailyDinner


class DailyDinnerRepository:
    def get(self, db: Session, username: str, day: dt.date) -> Optional[DailyDinner]:
        return db.query(DailyDinner).filter(DailyDinner.username == username, DailyDinner.dinner_date == day).first()

    def claim(self, db: Session, username: str, day: dt.date, now: datetime, retry_before: datetime) -> bool:
        """Mark the day's dinner as being written. True if this caller should write it.

        Claims a day with no row, or one left pending or failed since before `retry_before`. Two callers
        racing for the same day cannot both win: the insert hits the unique key, and the update is conditional.
        """
        try:
            if self.get(db, username, day) is None:
                db.add(DailyDinner(username=username, dinner_date=day, status=PENDING, updated_at=now))
                db.commit()
                return True
            claimed = (
                db.query(DailyDinner)
                .filter(
                    DailyDinner.username == username,
                    DailyDinner.dinner_date == day,
                    DailyDinner.status.in_((PENDING, FAILED)),
                    DailyDinner.updated_at < retry_before,
                )
                .update({DailyDinner.status: PENDING, DailyDinner.updated_at: now}, synchronize_session=False)
            )
            db.commit()
            return claimed == 1
        except IntegrityError:
            db.rollback()  # someone else inserted the day first
            return False
        except Exception as e:
            logging.error(f"Error claiming daily dinner: {e}")
            db.rollback()
            raise e

    def save(
        self,
        db: Session,
        username: str,
        day: dt.date,
        status: str,
        now: datetime,
        meal_type: Optional[str] = None,
        recipe: Optional[dict] = None,
    ) -> DailyDinner:
        """Store the day's outcome. A finished dinner (ready or excluded) is never replaced."""
        try:
            dinner = self.get(db, username, day)
            if dinner is None:
                dinner = DailyDinner(username=username, dinner_date=day)
                db.add(dinner)
            elif dinner.status in FINISHED:
                return dinner
            dinner.status = status
            dinner.meal_type = meal_type
            dinner.recipe = recipe
            dinner.updated_at = now
            db.commit()
            db.refresh(dinner)
            return dinner
        except Exception as e:
            logging.error(f"Error saving daily dinner: {e}")
            db.rollback()
            raise e
