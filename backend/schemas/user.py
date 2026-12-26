"""User Pydantic schemas for request/response validation."""

from datetime import date, datetime
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, field_validator, model_validator

from local_day import parse_timezone


class UserUpdate(BaseModel):
    """Schema for updating user information."""

    dob: Optional[date] = None
    disease: Optional[list[str]] = None
    weight: Optional[float] = None
    gender: Optional[str] = None
    medication: Optional[list[str]] = None
    timezone: Optional[str] = None

    @field_validator("timezone")
    @classmethod
    def check_timezone(cls, value: Optional[str]) -> Optional[str]:
        if value is not None:
            parse_timezone(value)
        return value


class UserResponse(BaseModel):
    """Public user data (excludes password_hash). Not sure if this will be useful atm"""

    username: str
    email: str
    dob: Optional[date] = None
    disease: Optional[list[str]] = None
    weight: Optional[float] = None
    gender: Optional[str] = None
    medication: Optional[list[str]] = None
    timezone: Optional[str] = None
    ai_consent_at: Optional[datetime] = None
    created_at: datetime
    updated_at: Optional[datetime] = None

    class Config:
        from_attributes = True  # Allow conversion from ORM models (e.g., SQLAlchemy User) to Pydantic schema


class IngredientSummary(BaseModel):
    """An ingredient as shown in the user's preference lists."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    canonical_name: str


class UserIngredientsUpdate(BaseModel):
    """The user's full set of ingredient preferences. Replaces whatever was saved before."""

    avoid: list[UUID] = []
    suspect: list[UUID] = []
    safe: list[UUID] = []

    @model_validator(mode="after")
    def check_lists(self):
        self.avoid = list(dict.fromkeys(self.avoid))
        self.suspect = list(dict.fromkeys(self.suspect))
        self.safe = list(dict.fromkeys(self.safe))

        avoid, suspect, safe = set(self.avoid), set(self.suspect), set(self.safe)
        if (avoid & suspect) or (avoid & safe) or (suspect & safe):
            raise ValueError("Each ingredient can only be in one list")
        return self


class UserIngredientLabelsUpdate(BaseModel):
    """Onboarding food-group labels. Replaces the user's ingredient preferences.

    The same label may appear in more than one list. Avoid wins over suspect, and suspect wins over safe.
    """

    avoid: list[str] = []
    suspect: list[str] = []
    safe: list[str] = []

    @model_validator(mode="after")
    def dedupe(self):
        self.avoid = list(dict.fromkeys(self.avoid))
        self.suspect = list(dict.fromkeys(self.suspect))
        self.safe = list(dict.fromkeys(self.safe))
        return self


class UserIngredientLabelsResponse(BaseModel):
    """Onboarding food-group labels that the user's saved ingredients add up to, for each list.

    Lets the app show the same chips as onboarding when editing. A label is listed when every
    ingredient in its group is saved in that list, or in a list that outranks it (avoid, then suspect).
    """

    model_config = ConfigDict(from_attributes=True)

    avoid: list[str] = []
    suspect: list[str] = []
    safe: list[str] = []


class UserIngredientsResponse(BaseModel):
    """The user's ingredient preferences, grouped by category. All three lists are always present."""

    avoid: list[IngredientSummary] = []
    suspect: list[IngredientSummary] = []
    safe: list[IngredientSummary] = []
