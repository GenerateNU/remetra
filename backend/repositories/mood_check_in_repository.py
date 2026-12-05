"""Database access for quick mood check-ins."""

import datetime as dt
import logging
from typing import Optional
from uuid import UUID

from sqlalchemy.orm import Session

from local_day import local_date_column
from models.mood_check_in import MoodCheckIn


class MoodCheckInRepository:
    def create(
        self,
        db: Session,
        username: str,
        choice: str,
        checked_in_at: dt.datetime,
        source: str,
        food_log_id: Optional[UUID] = None,
    ) -> MoodCheckIn:
        try:
            check_in = MoodCheckIn(
                username=username,
                choice=choice,
                checked_in_at=checked_in_at,
                source=source,
                food_log_id=food_log_id,
            )
            db.add(check_in)
            db.commit()
            db.refresh(check_in)
            return check_in
        except Exception as e:
            logging.error(f"Error saving check-in: {e}")
            db.rollback()
            raise e

    def get_for_local_day(self, db: Session, username: str, day: dt.date, tz: str) -> list[MoodCheckIn]:
        """Check-ins whose time falls on `day` on the user's clock, oldest first."""
        return (
            db.query(MoodCheckIn)
            .filter(MoodCheckIn.username == username, local_date_column(MoodCheckIn.checked_in_at, tz) == day)
            .order_by(MoodCheckIn.checked_in_at)
            .all()
        )
