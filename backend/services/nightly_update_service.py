"""Runs one user's nightly model v2 update: load the night's logs and stored state, update, store."""

from collections import defaultdict
from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from analysis.model_constants import MAX_LOOKBACK_HOURS
from analysis.nightly_refresh import (
    MealEvent,
    NightState,
    NightUpdate,
    ingredient_exposures,
    meal_exposures,
    nightly_refresh,
    prepare_symptoms,
)
from models.food import Food
from models.food_log import FoodLog
from models.symptom_family import MODELED_FAMILIES, SymptomFamily
from repositories.family_confidence_repository import FamilyConfidenceRepository
from repositories.food_log_repository import FoodLogRepository
from repositories.symptom_log_repository import SymptomLogRepository
from repositories.taxonomy_repository import TaxonomyRepository
from repositories.user_model_run_repository import UserModelRunRepository
from repositories.user_repository import UserRepository
from schemas.symptom_log import SymptomLogResponse
from services.onboarding_service import OnboardingService
from services.symptom_log_service import to_symptom_log_response


class NightlyUpdateService:
    """Applies each night's meals and symptoms to a user's family confidences and background totals."""

    def __init__(self):
        self.confidence_repo = FamilyConfidenceRepository()
        self.run_repo = UserModelRunRepository()
        self.user_repo = UserRepository()
        self.food_repo = FoodLogRepository()
        self.symptom_repo = SymptomLogRepository()
        self.taxonomy_repo = TaxonomyRepository()
        self.onboarding = OnboardingService()

    def collect_night_logs(
        self, db: Session, username: str, last_update: datetime, as_of: datetime
    ) -> tuple[list[FoodLog], list[SymptomLogResponse]]:
        """Logs a nightly run needs for the window (last_update, as_of].

        Symptoms: every modeled-family symptom with its onset in the window. A late entry whose onset falls
        in a night that already ran is not picked up (spec open item 8).
        Meals: every meal from the longest lookback (48 h) before last_update up to as_of. Those meals' windows
        can still overlap tonight, and they cover every new symptom's lookback.
        """
        symptoms = [
            to_symptom_log_response(log)
            for log in self.symptom_repo.get_by_username_between(db, username, last_update, as_of)
            if log.timestamp > last_update
        ]
        symptoms = [s for s in symptoms if s.family in MODELED_FAMILIES]
        meal_start = last_update - timedelta(hours=MAX_LOOKBACK_HOURS)
        meals = self.food_repo.get_food_logs_by_username_between(db, username, meal_start, as_of)
        return meals, symptoms

    def run_user_night(self, db: Session, username: str, as_of: datetime) -> None:
        """Apply everything logged since the user's last nightly run, then move last_update to as_of.

        A user with no state is seeded first, and their first night starts at seeding. The whole night (every
        decrease, every symptom's evidence, the background totals and the new last_update) is one transaction:
        it is all stored, or none of it is. Runs outside a request, so callers must wrap it in
        auth_context.system_access().
        """
        self.onboarding.initialize_user_state(db, username)
        run = self.run_repo.get(db, username, for_update=True)
        last_update = run.last_update
        if as_of <= last_update:
            db.commit()  # nothing to do; ends the transaction and releases the row lock
            return

        user = self.user_repo.get_by_username(db, username)
        food_logs, symptom_logs = self.collect_night_logs(db, username, last_update, as_of)
        state = self._night_state(db, username, hours_observed=_hours_between(user.created_at, as_of))
        update = nightly_refresh(state, self._meals(db, food_logs), prepare_symptoms(symptom_logs), last_update, as_of)

        try:
            self._store(db, username, update)
            self.run_repo.set_last_update(db, run, as_of, commit=False)
            db.commit()
        except Exception:
            db.rollback()
            raise

    def _meals(self, db: Session, food_logs: list[FoodLog]) -> list[MealEvent]:
        """One meal per eating time: food logs with the same timestamp are one meal.

        Every logged ingredient counts as one standard serving (food_log.quantity is ignored, spec open item 9).
        A food with no ingredient list counts as one ingredient named after the food. Ingredient names that
        match nothing in the taxonomy add no exposure.
        """
        names_by_log = {log.id: _ingredient_names(log.food) for log in food_logs}
        all_names = {name for names in names_by_log.values() for name in names}
        levels = self.taxonomy_repo.get_component_levels_by_ingredient_name(db, all_names)

        ingredients_by_time = defaultdict(list)
        for log in food_logs:
            for name in names_by_log[log.id]:
                ingredients_by_time[log.timestamp].append(ingredient_exposures(levels.get(name, [])))
        return [
            MealEvent(time=time, exposures=meal_exposures(ingredients))
            for time, ingredients in sorted(ingredients_by_time.items())
        ]

    def _night_state(self, db: Session, username: str, hours_observed: float) -> NightState:
        rows = self.confidence_repo.get_all_confidences(db, username)
        return NightState(
            log_odds={(row.component_id, SymptomFamily(row.family)): row.log_odds for row in rows},
            background_totals={
                family: self.confidence_repo.get_background_total(db, username, family) for family in MODELED_FAMILIES
            },
            hours_observed=hours_observed,
        )

    def _store(self, db: Session, username: str, update: NightUpdate) -> None:
        """Write a night's changes without committing; run_user_night commits them with the run record."""
        for family in MODELED_FAMILIES:
            log_odds = {c: delta for (c, f), delta in update.log_odds.items() if f == family}
            expected = {c: amount for (c, f), amount in update.expected_reactions.items() if f == family}
            self.confidence_repo.update_log_odds(db, username, family, log_odds, commit=False)
            self.confidence_repo.add_expected_reactions(db, username, family, expected, commit=False)
            if family in update.background_totals:
                self.confidence_repo.add_background_total(
                    db, username, family, update.background_totals[family], commit=False
                )


def _ingredient_names(food: Food) -> list[str]:
    """The food's ingredient names, lower-cased; its own name if it lists none."""
    names = food.ingredients or [food.name]
    return [str(name).strip().lower() for name in names if str(name).strip()]


def _hours_between(start: datetime, end: datetime) -> float:
    """H: hours from sign-up to the end of the night, never negative (backdated logs can predate sign-up)."""
    return max(0.0, (end - start).total_seconds() / 3600.0)
