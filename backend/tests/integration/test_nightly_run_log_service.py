"""NightlyRunLogService against the database: the row holds the meal choice, the recipe and any error."""

from datetime import datetime, timezone
from unittest.mock import patch

from models.user import User
from repositories.nightly_run_log_repository import NightlyRunLogRepository
from schemas.recipe import Recipe, RecipeIngredient
from services.meal_choice_service import MealSuggestion
from services.meal_selector import ChosenComponent, MealSelection, MealType, SelectorComponent
from services.nightly_run_log_service import NightlyRunLogService

RUN_AT = datetime(2026, 12, 3, 8, 0, tzinfo=timezone.utc)


def _user(db):
    db.add(User(username="log-ada", email="log-ada@example.com", disease=[]))
    db.flush()


def _component(slug, q):
    return SelectorComponent(id=slug, slug=slug, display_name=slug.title(), definition="", q=q, n=2)


def _suggestion():
    target = _component("gluten", 0.7)
    filler = _component("rice", 0.05)
    selection = MealSelection(
        MealType.RECHECK, [ChosenComponent(target, 0.67), ChosenComponent(filler, None)], "gluten"
    )
    recipe = Recipe(
        title="Bread bowl",
        ingredients=[RecipeIngredient(name="flour", quantity="1 cup")],
        steps=["Bake."],
        servings=1,
    )
    return MealSuggestion(selection=selection, recipe=recipe, avoid=["Shellfish"])


def test_applied_run_stores_the_meal_and_recipe(db_session):
    _user(db_session)

    NightlyRunLogService().record_applied(db_session, "log-ada", RUN_AT, 2, _suggestion())

    (entry,) = NightlyRunLogRepository().list_for_user(db_session, "log-ada")
    assert (entry.status, entry.nights_applied, entry.run_at) == ("applied", 2, RUN_AT)
    assert (entry.meal_type, entry.target_slug, entry.avoid, entry.error) == ("recheck", "gluten", ["Shellfish"], None)
    assert [c["slug"] for c in entry.components] == ["gluten", "rice"]
    assert entry.components[0]["min_exposure"] == 0.67
    assert entry.components[1]["min_exposure"] is None
    assert entry.recipe["title"] == "Bread bowl"
    assert entry.recipe["ingredients"] == [{"name": "flour", "quantity": "1 cup"}]


def test_applied_run_without_a_recipe_or_with_a_meal_error(db_session):
    _user(db_session)
    service = NightlyRunLogService()
    empty = MealSuggestion(selection=MealSelection(MealType.REST, [], None), recipe=None, avoid=[])

    service.record_applied(db_session, "log-ada", RUN_AT, 1, empty)
    service.record_applied(db_session, "log-ada", RUN_AT, 1, None, "RecipeError: down")

    empty_entry, error_entry = NightlyRunLogRepository().list_for_user(db_session, "log-ada")
    assert (empty_entry.meal_type, empty_entry.components, empty_entry.recipe) == ("rest", [], None)
    assert (error_entry.meal_type, error_entry.recipe, error_entry.error) == (None, None, "RecipeError: down")


def test_failed_run_stores_the_error(db_session):
    _user(db_session)

    NightlyRunLogService().record_failed(db_session, "log-ada", RUN_AT, "Traceback ... boom")

    (entry,) = NightlyRunLogRepository().list_for_user(db_session, "log-ada")
    assert (entry.status, entry.nights_applied, entry.error) == ("failed", 0, "Traceback ... boom")


def test_a_failed_write_is_logged_and_not_raised(db_session, caplog):
    service = NightlyRunLogService()

    with patch.object(service.repo, "create", side_effect=RuntimeError("db down")):
        service.record_failed(db_session, "nobody", RUN_AT, "x")

    assert "could not record the nightly run for nobody" in caplog.text
