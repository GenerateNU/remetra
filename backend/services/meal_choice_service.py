"""Load one user's meal inputs and ask for a dinner. The recipe is returned, not stored."""

import math
from dataclasses import dataclass, field
from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from models.symptom_family import MODELED_FAMILIES
from repositories.family_confidence_repository import ComponentConfidence, FamilyConfidenceRepository
from repositories.ingredient_repository import IngredientRepository
from repositories.symptom_log_repository import SymptomLogRepository
from schemas.recipe import Recipe
from schemas.symptom_log import SymptomRouteType
from services.meal_selector import MealSelection, SelectorComponent, SymptomSignal, select_meal
from services.onboarding_groups import ONBOARDING_GROUPS
from services.recipe_generator import RecipeGenerator, use_taxonomy_names
from services.symptom_routing import route_symptom
from services.user_ingredient_service import UserIngredientService


@dataclass(frozen=True)
class MealSuggestion:
    """What the nightly job logs: the choice, the recipe when one was written, and the foods left out.

    taxonomy holds every ingredient's (name, aliases), so the recipe names its ingredients the way the model counts.
    """

    selection: MealSelection
    recipe: Recipe | None
    avoid: list[str]
    taxonomy: list[tuple[str, list[str]]] = field(default_factory=list)


class MealChoiceService:
    """Reads confidences, the past 24 hours of symptoms and avoid labels, then selects and generates."""

    def __init__(self):
        self.confidence_repo = FamilyConfidenceRepository()
        self.symptom_repo = SymptomLogRepository()
        self.ingredients = UserIngredientService()
        self.ingredient_repo = IngredientRepository()
        self.generator = RecipeGenerator()

    def suggest(self, db: Session, username: str, as_of: datetime) -> MealSuggestion:
        """Choose a meal using the 24 hours ending at as_of and, when the set is not empty, write a recipe.

        Completed re-checks are not stored yet, so every component is passed with a count of 0.
        An empty set skips the model.
        """
        return self.write(self.plan(db, username, as_of))

    def plan(self, db: Session, username: str, as_of: datetime) -> MealSuggestion:
        """The database half: select the meal. Only reads, so a caller may end its transaction before write()."""
        avoid = self.ingredients.get_labels(db, username).avoid
        components = self._components(db, username, _excluded_slugs(avoid))
        selection = select_meal(components, self._symptoms(db, username, as_of))
        taxonomy = self.ingredient_repo.get_names_and_aliases(db) if selection.components else []
        return MealSuggestion(selection=selection, recipe=None, avoid=avoid, taxonomy=taxonomy)

    def write(self, plan: MealSuggestion) -> MealSuggestion:
        """The model half: no database access. An empty selection returns the plan unchanged.

        The recipe names its ingredients with taxonomy names; any it writes as an alias are renamed after.
        """
        if not plan.selection.components:
            return plan
        names = [name for name, _ in plan.taxonomy]
        recipe = self.generator.generate(plan.selection, plan.avoid, names=names)
        return MealSuggestion(
            selection=plan.selection,
            recipe=use_taxonomy_names(recipe, plan.taxonomy),
            avoid=plan.avoid,
            taxonomy=plan.taxonomy,
        )

    def _components(self, db: Session, username: str, excluded: set[str]) -> list[SelectorComponent]:
        """Q_c from the three family log-odds, n_c from exposure_count, re-checks fixed at 0."""
        return [
            SelectorComponent(
                id=str(row.component_id),
                slug=row.component_slug,
                display_name=row.display_name,
                definition=row.definition or "",
                q=_component_q(row),
                n=row.exposure_count,
                rechecks_completed=0,
                excluded=row.component_slug in excluded,
            )
            for row in self.confidence_repo.get_component_confidences(db, username)
        ]

    def _symptoms(self, db: Session, username: str, as_of: datetime) -> list[SymptomSignal]:
        """Symptoms in (as_of - 24h, as_of]. Red-flag and allergy-like ones become safety signals; OTHER is left out."""
        start = as_of - timedelta(hours=24)
        signals = []
        for log in self.symptom_repo.get_by_username_between(db, username, start, as_of):
            if log.timestamp <= start:
                continue
            route = route_symptom(log.symptom.sensation, log.symptom.location)
            if route.route != SymptomRouteType.MODEL:
                signals.append(SymptomSignal(family="other", intensity=log.intensity, safety=True))
            elif route.family in MODELED_FAMILIES:
                signals.append(SymptomSignal(family=route.family, intensity=log.intensity))
        return signals


def _excluded_slugs(avoid_labels: list[str]) -> set[str]:
    """Component slugs named by the user's avoid labels. Ingredient-only labels name no component."""
    slugs: set[str] = set()
    for label in avoid_labels:
        group = ONBOARDING_GROUPS.get(label)
        if group is not None:
            slugs.update(group.components)
    return slugs


def _component_q(row: ComponentConfidence) -> float:
    """Q_c = 1 - prod_f(1 - q_{c,f}), the same combination FamilyConfidenceService uses."""
    product = 1.0
    for confidence in row.families.values():
        product *= 1.0 - _sigmoid(confidence.log_odds)
    return 1.0 - product


def _sigmoid(x: float) -> float:
    """Logistic function that does not overflow for large negative x."""
    if x >= 0:
        return 1.0 / (1.0 + math.exp(-x))
    z = math.exp(x)
    return z / (1.0 + z)
