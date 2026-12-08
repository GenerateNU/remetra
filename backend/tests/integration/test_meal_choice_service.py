"""MealChoiceService against the database. The recipe model is mocked."""

import math
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock

import sqlalchemy as sa

from auth_context import current_username
from models.component import Component
from models.ingredient import Ingredient
from models.ingredient_component import IngredientComponent
from models.symptom import Symptom
from models.symptom_log import SymptomLog
from models.user import User
from models.user_component_confidence import UserComponentConfidence
from schemas.recipe import Recipe, RecipeIngredient
from schemas.user import UserIngredientLabelsUpdate
from services.meal_choice_service import MealChoiceService
from services.meal_selector import MealType
from services.onboarding_service import OnboardingService
from services.user_ingredient_service import UserIngredientService
from tests.taxonomy import load_components

AS_OF = datetime(2026, 12, 3, 5, 0, tzinfo=timezone.utc)
HIGH = math.log(0.8 / 0.2)  # one family at 80%; three of those put Q_c well above 0.15
LOW = math.log(0.001 / 0.999)
USERNAME = "meal-ada"


def _recipe():
    return Recipe(
        title="Quiet rice bowl",
        ingredients=[RecipeIngredient(name="rice", quantity="1 cup")],
        steps=["Steam the rice."],
        servings=1,
    )


def _service():
    service = MealChoiceService()
    service.generator.generate = MagicMock(return_value=_recipe())
    return service


def _ready(db):
    """A signed-in user with a confidence row per component. The caller resets the token."""
    load_components(db)
    user = User(
        username=USERNAME,
        email="meal-ada@example.com",
        disease=[],
        created_at=AS_OF - timedelta(days=30),
    )
    db.add(user)
    db.flush()
    OnboardingService().initialize_user_state(db, USERNAME)
    return current_username.set(USERNAME)


def _set_slug_log_odds(db, slug, log_odds):
    component_id = db.execute(sa.select(Component.id).where(Component.slug == slug)).scalar_one()
    db.execute(
        sa.update(UserComponentConfidence)
        .where(
            UserComponentConfidence.username == USERNAME,
            UserComponentConfidence.component_id == component_id,
        )
        .values(gi_log_odds=log_odds, skin_log_odds=log_odds, head_log_odds=log_odds)
    )
    db.flush()


def _symptom(db, location, sensation, name):
    symptom = Symptom(username=USERNAME, name=name, location=location, sensation=sensation)
    db.add(symptom)
    db.flush()
    return symptom


def _log(db, symptom, intensity, when):
    db.add(SymptomLog(username=USERNAME, symptom_id=symptom.id, intensity=intensity, timestamp=when))
    db.flush()


def test_avoid_label_drops_that_component(db_session):
    """Shellfish is the lowest Q_c, and an avoid label keeps it out of the meal and in the prompt."""
    components = load_components(db_session)
    token = _ready(db_session)
    try:
        shellfish = next(component for component in components if component.slug == "shellfish")
        shrimp = Ingredient(slug="meal_shrimp", canonical_name="meal shrimp")
        db_session.add(shrimp)
        db_session.flush()
        db_session.add(
            IngredientComponent(
                ingredient_id=shrimp.id,
                component_id=shellfish.id,
                concentration_level=3,
                confidence="high",
            )
        )
        db_session.flush()
        UserIngredientService().replace_from_labels(
            db_session, USERNAME, UserIngredientLabelsUpdate(avoid=["Shellfish"])
        )
        _set_slug_log_odds(db_session, "shellfish", LOW)

        service = _service()
        suggestion = service.suggest(db_session, USERNAME, AS_OF)
    finally:
        current_username.reset(token)

    slugs = [chosen.component.slug for chosen in suggestion.selection.components]
    assert "shellfish" not in slugs
    assert suggestion.avoid == ["Shellfish"]
    assert min(chosen.component.q for chosen in suggestion.selection.components) > 0.05
    service.generator.generate.assert_called_once()
    assert service.generator.generate.call_args.args[1] == ["Shellfish"]


def test_the_recipe_is_written_with_taxonomy_names(db_session):
    """The prompt gets the taxonomy's names, and an alias in the reply is renamed so the nightly update counts it."""
    load_components(db_session)
    db_session.add(Ingredient(slug="meal_garlic", canonical_name="meal garlic", aliases=["meal garlic cloves"]))
    db_session.flush()
    token = _ready(db_session)
    try:
        service = MealChoiceService()
        service.generator.generate = MagicMock(
            return_value=Recipe(
                title="Garlic rice",
                ingredients=[RecipeIngredient(name="Meal garlic cloves", quantity="2, minced")],
                steps=["Cook."],
                servings=1,
            )
        )
        suggestion = service.suggest(db_session, USERNAME, AS_OF)
    finally:
        current_username.reset(token)

    assert "meal garlic" in service.generator.generate.call_args.kwargs["names"]
    assert [(i.name, i.quantity) for i in suggestion.recipe.ingredients] == [("meal garlic", "2, minced")]


def test_intense_symptom_selects_rest(db_session):
    """Intensity 8 in the past 24 hours selects rest. A symptom exactly 24 hours earlier does not count."""
    token = _ready(db_session)
    try:
        _set_slug_log_odds(db_session, "gluten", HIGH)
        cramps = _symptom(db_session, "Abdomen", "Cramping", "cramps")
        _log(db_session, cramps, 8, AS_OF - timedelta(hours=24))
        _log(db_session, _symptom(db_session, "Throat", "Swelling", "allergy"), 9, AS_OF - timedelta(hours=1))
        _log(db_session, cramps, 8, AS_OF - timedelta(hours=2))

        service = _service()
        suggestion = service.suggest(db_session, USERNAME, AS_OF)
    finally:
        current_username.reset(token)

    slugs = [chosen.component.slug for chosen in suggestion.selection.components]
    assert suggestion.selection.meal_type is MealType.REST
    assert "gluten" not in slugs
    assert all(chosen.component.q <= 0.15 for chosen in suggestion.selection.components)
    service.generator.generate.assert_called_once()


def test_empty_set_skips_the_generator(db_session):
    """Rest with every component above Q_c 0.15 returns no components and does not call the model."""
    token = _ready(db_session)
    try:
        db_session.execute(
            sa.update(UserComponentConfidence)
            .where(UserComponentConfidence.username == USERNAME)
            .values(gi_log_odds=HIGH, skin_log_odds=HIGH, head_log_odds=HIGH)
        )
        db_session.flush()
        _log(db_session, _symptom(db_session, "Abdomen", "Cramping", "cramps"), 8, AS_OF - timedelta(hours=1))

        service = _service()
        suggestion = service.suggest(db_session, USERNAME, AS_OF)
    finally:
        current_username.reset(token)

    assert suggestion.selection.meal_type is MealType.REST
    assert suggestion.selection.components == []
    assert suggestion.recipe is None
    service.generator.generate.assert_not_called()


def test_allergy_like_symptom_selects_rest(db_session):
    """Throat swelling is not a modeled family, but it still turns a re-check night into rest."""
    token = _ready(db_session)
    try:
        _set_slug_log_odds(db_session, "gluten", HIGH)
        _log(db_session, _symptom(db_session, "Throat", "Swelling", "allergy"), 9, AS_OF - timedelta(hours=1))

        suggestion = _service().suggest(db_session, USERNAME, AS_OF)
    finally:
        current_username.reset(token)

    assert suggestion.selection.meal_type is MealType.REST
    assert all(chosen.component.q <= 0.15 for chosen in suggestion.selection.components)
