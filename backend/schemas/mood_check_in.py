"""Schemas for quick mood check-ins."""

import uuid
from datetime import datetime
from enum import Enum
from typing import Optional

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field


class CheckInChoice(str, Enum):
    """The three answers to "How are you feeling right now?"."""

    GOOD = "good"
    OKAY = "okay"
    NOT_GREAT = "not_great"


class CheckInSource(str, Enum):
    """Where the check-in was answered."""

    NOTIFICATION = "notification"
    IN_APP = "in_app"


class MoodCheckInCreate(BaseModel):
    """Body for saving a check-in."""

    choice: CheckInChoice
    checked_in_at: Optional[AwareDatetime] = Field(
        default=None, description="When the user answered; defaults to now. Must include a timezone offset."
    )
    food_log_id: Optional[uuid.UUID] = Field(default=None, description="The meal this check-in followed up on")
    source: CheckInSource = CheckInSource.IN_APP


class MoodCheckInResponse(BaseModel):
    """A saved check-in."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    choice: CheckInChoice
    checked_in_at: datetime
    food_log_id: Optional[uuid.UUID] = None
    source: CheckInSource
