"""Tonight's dinner: the nightly recipe as the app shows it."""

import datetime as dt
from enum import StrEnum
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field

from schemas.recipe import Recipe


class KitchenSwap(BaseModel):
    """A common swap for one ingredient of the recipe. The app offers it; the user decides."""

    model_config = ConfigDict(from_attributes=True)

    ingredient: str = Field(..., description="The recipe's ingredient name, exactly as the recipe writes it")
    swap: str = Field(..., description="What to use instead")
    note: str = Field(..., description="One short line on why it works")


class DinnerRecipe(Recipe):
    """The generated recipe plus the swaps that apply to its ingredients."""

    swaps: list[KitchenSwap] = Field(default=[])


class NoDinnerReason(StrEnum):
    """Why there is no recipe today."""

    EXCLUDED = "excluded"  # nothing fits: every component is excluded or a confirmed trigger
    NOT_READY = "not_ready"  # not written yet, or the recipe model failed; ask again later
    NO_AI_CONSENT = "no_ai_consent"  # recipes are written by Gemini and the user hasn't agreed to that


class TonightsDinnerResponse(BaseModel):
    """Today's dinner on the user's own clock. recipe is null exactly when reason is set."""

    model_config = ConfigDict(from_attributes=True)

    date: dt.date
    recipe: Optional[DinnerRecipe] = None
    reason: Optional[NoDinnerReason] = None
