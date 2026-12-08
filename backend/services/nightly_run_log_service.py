"""Record what a nightly pass did for one user: nights applied, the meal choice, the recipe, any error."""

import logging
from datetime import datetime

from sqlalchemy.orm import Session

from repositories.nightly_run_log_repository import NightlyRunLogRepository
from services.meal_choice_service import MealSuggestion

logger = logging.getLogger("nightly")

STATUS_APPLIED = "applied"
STATUS_FAILED = "failed"


class NightlyRunLogService:
    """Builds the log row. Recording never raises: a log failure must not fail the nightly pass."""

    def __init__(self):
        self.repo = NightlyRunLogRepository()

    def record_applied(
        self,
        db: Session,
        username: str,
        run_at: datetime,
        nights: int,
        suggestion: MealSuggestion | None,
        error: str | None = None,
    ) -> None:
        """Nights were applied. `suggestion` is None when the meal step failed, with the reason in `error`."""
        fields = {"nights_applied": nights, "error": error}
        if suggestion is not None:
            fields.update(_meal_fields(suggestion))
        self._save(db, username, run_at, STATUS_APPLIED, fields)

    def record_failed(self, db: Session, username: str, run_at: datetime, error: str) -> None:
        self._save(db, username, run_at, STATUS_FAILED, {"nights_applied": 0, "error": error})

    def _save(self, db: Session, username: str, run_at: datetime, status: str, fields: dict) -> None:
        try:
            self.repo.create(db, username=username, run_at=run_at, status=status, **fields)
        except Exception:
            logger.exception("could not record the nightly run for %s", username)


def _meal_fields(suggestion: MealSuggestion) -> dict:
    selection = suggestion.selection
    target = next(
        (chosen.component.slug for chosen in selection.components if chosen.component.id == selection.target_id),
        None,
    )
    return {
        "meal_type": selection.meal_type.value,
        "target_slug": target,
        "components": [
            {
                "slug": chosen.component.slug,
                "display_name": chosen.component.display_name,
                "q": chosen.component.q,
                "n": chosen.component.n,
                "min_exposure": chosen.min_exposure,
            }
            for chosen in selection.components
        ],
        "avoid": list(suggestion.avoid),
        "recipe": suggestion.recipe.model_dump() if suggestion.recipe is not None else None,
    }
