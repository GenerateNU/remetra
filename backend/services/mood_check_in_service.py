"""Business rules for quick mood check-ins ("How are you feeling right now?").

Check-ins come from the lock-screen notification an hour after a meal, or from the Today card.
A check-in can point at the meal it followed up on, but only one of the user's own meals.
"""

import datetime as dt
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy.orm import Session

from local_day import parse_timezone
from repositories.food_log_repository import FoodLogRepository
from repositories.mood_check_in_repository import MoodCheckInRepository
from schemas.mood_check_in import MoodCheckInCreate, MoodCheckInResponse


class FoodLogNotFoundError(Exception):
    """The food log doesn't exist or belongs to someone else."""


class MoodCheckInService:
    def __init__(self):
        self.repo = MoodCheckInRepository()
        self.food_logs = FoodLogRepository()

    def create(
        self, db: Session, username: str, data: MoodCheckInCreate, now: Optional[datetime] = None
    ) -> MoodCheckInResponse:
        if data.food_log_id is not None:
            food_log = self.food_logs.get_food_log_by_id(db, data.food_log_id)
            if not food_log or food_log.username != username:
                raise FoodLogNotFoundError()

        check_in = self.repo.create(
            db,
            username=username,
            choice=data.choice.value,
            checked_in_at=data.checked_in_at or now or datetime.now(timezone.utc),
            source=data.source.value,
            food_log_id=data.food_log_id,
        )
        return MoodCheckInResponse.model_validate(check_in)

    def list_for_day(self, db: Session, username: str, day: dt.date, tz: str) -> list[MoodCheckInResponse]:
        """The day's check-ins on the user's clock. Raises ValueError for an unknown timezone."""
        parse_timezone(tz)
        return [MoodCheckInResponse.model_validate(c) for c in self.repo.get_for_local_day(db, username, day, tz)]
