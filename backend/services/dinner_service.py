"""Tonight's dinner: write each user's dinner for the day, store it, and serve it.

The nightly job writes a user's dinner right after their model update. Asking before one exists (a new user on
their first day, or after the recipe model failed) answers "not ready" and writes one in the background.
The meal type stays on the server: the app never says what a dinner is testing.

Every recipe is checked against what the user avoids before it is stored (avoided_foods, recipe_problems), and
for wording that gives away the meal type (meal_type_mentions).
"""

import datetime as dt
import logging
import re
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Callable, Optional

from sqlalchemy.orm import Session

from auth_context import current_username, system_access
from database import SessionLocal
from local_day import to_local_date, user_zone
from models.daily_dinner import EXCLUDED, FAILED, FINISHED, READY
from models.user_ingredient import IngredientPreference
from repositories.daily_dinner_repository import DailyDinnerRepository
from repositories.user_ingredient_repository import UserIngredientRepository
from repositories.user_repository import UserRepository
from schemas.dinner import DinnerRecipe, KitchenSwap, NoDinnerReason, TonightsDinnerResponse
from schemas.recipe import Recipe
from services.ai_consent_service import allows_ai
from services.meal_choice_service import MealChoiceService, MealSuggestion
from services.meal_selector import MealSelection
from services.onboarding_service import OnboardingService

logger = logging.getLogger(__name__)

# A dinner left pending or failed for this long is written again on the next request.
RETRY_AFTER = timedelta(minutes=15)

# Recipes written before giving up on the day when each one fails a check
MAX_RECIPE_ATTEMPTS = 3

# Words that give away why the dinner was chosen. Titles are checked strictly. Steps only for phrases, since
# "let it rest" and "test with a thermometer" are ordinary cooking.
TITLE_MEAL_TYPE = re.compile(r"\b(explor\w*|experiment\w*|test(?:s|ing)?|re-?check\w*|rest)\b", re.IGNORECASE)
STEP_MEAL_TYPE = re.compile(
    r"\b(explor\w*|experiment\w*|(?:test|re-?check|rest) (?:dinner|meal|dish))\b",
    re.IGNORECASE,
)


class UnsafeRecipeError(Exception):
    """Every recipe written contained something the user avoids, a food that could not be checked, or wording
    that gives away the meal type."""


def recipe_problems(recipe: Recipe, known: set[str], avoided: frozenset[str]) -> list[str]:
    """The recipe's ingredients the user must not be served, each with why. Empty means the recipe is safe.

    `avoided` holds the lower-cased taxonomy names of every food the user avoids (choosing a group in onboarding
    saves each food in it). `known` is every taxonomy name, lower-cased: a food outside it can't be checked, so it
    fails too.
    """
    problems = []
    for ingredient in recipe.ingredients:
        name = ingredient.name.strip().lower()
        if name not in known:
            problems.append(f"{ingredient.name} (not in the food list, so it can't be checked)")
        elif name in avoided:
            problems.append(f"{ingredient.name} (avoided)")
    return problems


def meal_type_mentions(recipe: Recipe) -> list[str]:
    """Where the recipe gives away the meal type, such as "Exploratory Test Dish". Empty means the wording is fine."""
    problems = [f'title "{recipe.title}"'] if TITLE_MEAL_TYPE.search(recipe.title) else []
    problems += [f'step "{step}"' for step in recipe.steps if STEP_MEAL_TYPE.search(step)]
    return problems


@dataclass(frozen=True)
class SwapRule:
    """A common kitchen swap, offered when an ingredient's name contains one of `matches`.

    `already` marks names that are the swap already (garlic-infused oil is not garlic). `removes` is the
    component the swap takes out, so it is not offered on a re-check of that component.
    """

    matches: tuple[str, ...]
    already: tuple[str, ...]
    swap: str
    note: str
    removes: str


KITCHEN_SWAPS = (
    SwapRule(("garlic",), ("infused",), "Garlic-infused oil", "Same flavor, cooked into the oil", "fructans_allium"),
    SwapRule(("soy sauce",), ("tamari", "gluten-free", "gluten free"), "Tamari", "Same savory depth", "gluten"),
    SwapRule(
        ("onion",),
        ("green onion", "spring onion", "onion tops", "scallion"),
        "Green onion tops",
        "Milder, still fresh",
        "fructans_allium",
    ),
)


def kitchen_swaps(
    recipe: Recipe, keep: Optional[str] = None, avoided: frozenset[str] = frozenset()
) -> list[KitchenSwap]:
    """The swaps for this recipe's ingredients, at most one per ingredient, in recipe order.

    `keep` is a component slug the dinner must keep (a re-check target): swaps that take it out are left off.
    A swap to a food in `avoided` (lower-cased names) is never offered.
    """
    swaps = []
    for ingredient in recipe.ingredients:
        name = ingredient.name.lower()
        rule = next(
            (
                rule
                for rule in KITCHEN_SWAPS
                if rule.removes != keep
                and rule.swap.lower() not in avoided
                and any(word in name for word in rule.matches)
                and not any(word in name for word in rule.already)
            ),
            None,
        )
        if rule is not None:
            swaps.append(KitchenSwap(ingredient=ingredient.name, swap=rule.swap, note=rule.note))
    return swaps


def _target_slug(selection: MealSelection) -> Optional[str]:
    """The re-check target's slug, or None for rest and explore dinners."""
    if selection.target_id is None:
        return None
    return next(
        (chosen.component.slug for chosen in selection.components if chosen.component.id == selection.target_id),
        None,
    )


class DinnerService:
    def __init__(self):
        self.repo = DailyDinnerRepository()
        self.user_repo = UserRepository()
        self.meals = MealChoiceService()
        self.onboarding = OnboardingService()
        self.user_ingredients = UserIngredientRepository()

    def tonight(self, db: Session, username: str, now: datetime) -> tuple[TonightsDinnerResponse, bool]:
        """Today's dinner on the user's stored clock, and whether the caller should write it now.

        True means this call claimed the day: pass it to make_dinner_in_background. A user who hasn't finished
        onboarding gets "not ready" and no dinner is written, the same as the nightly job. A user who hasn't agreed to
        the AI features (when that's enforced) gets "no AI consent" and no dinner is written, since Gemini writes it.
        """
        user = self.user_repo.get_by_username(db, username)
        day = to_local_date(now, user_zone(user.timezone if user else None))
        dinner = self.repo.get(db, username, day)
        if dinner is not None and dinner.status == READY:
            return TonightsDinnerResponse(date=day, recipe=DinnerRecipe.model_validate(dinner.recipe)), False
        if dinner is not None and dinner.status == EXCLUDED:
            return TonightsDinnerResponse(date=day, reason=NoDinnerReason.EXCLUDED), False
        if user is not None and not allows_ai(user.ai_consent_at):
            return TonightsDinnerResponse(date=day, reason=NoDinnerReason.NO_AI_CONSENT), False
        onboarded = user is not None and user.disease is not None
        write = onboarded and self.repo.claim(db, username, day, now, now - RETRY_AFTER)
        return TonightsDinnerResponse(date=day, reason=NoDinnerReason.NOT_READY), write

    def make_dinner(self, db: Session, username: str, day: dt.date, as_of: datetime) -> Optional[MealSuggestion]:
        """Choose and write the dinner for `day` from the 24 hours ending at as_of, and store it.

        Returns None, without calling the model, when the day already has a finished dinner or the user hasn't agreed
        to the AI features (when that's enforced). A recipe with anything
        the user avoids is written again, up to MAX_RECIPE_ATTEMPTS times. On a failure, including no safe recipe,
        the day is stored as failed, so a later request tries again, and the error is raised.
        Callers must wrap it in auth_context.system_access().
        """
        try:
            existing = self.repo.get(db, username, day)
            if existing is not None and existing.status in FINISHED:
                return None
            user = self.user_repo.get_by_username(db, username)
            if user is not None and not allows_ai(user.ai_consent_at):
                return None
            plan = self.meals.plan(db, username, as_of)
            avoided = self.avoided_foods(db, username)
            db.commit()  # plan only read: end the transaction so no connection is held during the model call
            suggestion = self._write_safe(username, plan, avoided)
        except Exception:
            db.rollback()  # a failed read leaves the transaction aborted
            self._record_failure(db, username, day, as_of)
            raise
        meal_type = suggestion.selection.meal_type.value
        if suggestion.recipe is None:
            self.repo.save(db, username, day, EXCLUDED, as_of, meal_type=meal_type)
        else:
            recipe = DinnerRecipe(
                **suggestion.recipe.model_dump(),
                swaps=kitchen_swaps(suggestion.recipe, keep=_target_slug(suggestion.selection), avoided=avoided),
            )
            self.repo.save(db, username, day, READY, as_of, meal_type=meal_type, recipe=recipe.model_dump(mode="json"))
        return suggestion

    def avoided_foods(self, db: Session, username: str) -> frozenset[str]:
        """The lower-cased taxonomy names of every food the user avoids, allergies included.

        Onboarding asks which avoided foods are allergies but saves only the names, so every avoided food is
        treated as one.
        """
        return frozenset(
            ingredient.canonical_name.lower()
            for preference, ingredient in self.user_ingredients.get_with_ingredients(db, username)
            if preference == IngredientPreference.AVOID
        )

    def _write_safe(self, username: str, plan: MealSuggestion, avoided: frozenset[str]) -> MealSuggestion:
        """Write the recipe, writing it again while it contains anything the user avoids or gives away the meal type.

        The foods of a user who avoids nothing aren't checked. Raises UnsafeRecipeError when no attempt passes.
        """
        for attempt in range(1, MAX_RECIPE_ATTEMPTS + 1):
            suggestion = self.meals.write(plan)
            if suggestion.recipe is None:
                return suggestion
            problems = meal_type_mentions(suggestion.recipe)
            if avoided:
                known = {name.lower() for name, _ in suggestion.taxonomy}
                problems += recipe_problems(suggestion.recipe, known, avoided)
            if not problems:
                return suggestion
            logger.warning(
                "recipe %d of %d for %s rejected: %s", attempt, MAX_RECIPE_ATTEMPTS, username, "; ".join(problems)
            )
        raise UnsafeRecipeError(f"No recipe passed the checks after {MAX_RECIPE_ATTEMPTS} tries")

    def _record_failure(self, db: Session, username: str, day: dt.date, at: datetime) -> None:
        """Store the day as failed. Logged, not raised, so the original error is the one the caller sees."""
        try:
            self.repo.save(db, username, day, FAILED, at)
        except Exception:
            logger.exception("could not record a failed dinner for %s", username)


def make_dinner_in_background(
    username: str,
    day: dt.date,
    as_of: datetime,
    session_factory: Optional[Callable[[], Session]] = None,
) -> None:
    """Write a claimed day's dinner after the response, in its own session. Failures are logged, not raised.

    Seeds the user's model state first: a new user has none until their first nightly pass, and without it every
    component would look missing and the day would be stored as "nothing fits".
    """
    db = (session_factory or SessionLocal)()
    signed_in = current_username.set(None)  # like the nightly job: no request user once the response is sent
    try:
        with system_access():
            service = DinnerService()
            service.onboarding.initialize_user_state(db, username)
            service.make_dinner(db, username, day, as_of)
    except Exception:
        db.rollback()
        logger.exception("tonight's dinner failed for %s", username)
    finally:
        current_username.reset(signed_in)
        db.close()
