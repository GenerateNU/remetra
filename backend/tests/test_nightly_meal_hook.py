"""The nightly runner writes and stores one dinner after a user's nights are committed.

A model failure is stored as failed for the day and stays out of the failed list.
"""

import logging
from datetime import date, datetime, timezone
from types import SimpleNamespace
from unittest.mock import MagicMock
from zoneinfo import ZoneInfo

from models.daily_dinner import EXCLUDED, FAILED, READY
from schemas.recipe import Recipe, RecipeIngredient
from services.meal_choice_service import MealSuggestion
from services.meal_selector import ChosenComponent, MealSelection, MealType, SelectorComponent
from services.nightly_runner_service import NightlyRunnerService
from services.recipe_generator import RecipeError

NY = ZoneInfo("America/New_York")


def utc(text: str) -> datetime:
    return datetime.fromisoformat(text.replace("Z", "+00:00")).astimezone(timezone.utc)


def _suggestion():
    rice = SelectorComponent(
        id="rice",
        slug="rice",
        display_name="Rice",
        definition="a quiet grain",
        q=0.05,
        n=0,
    )
    selection = MealSelection(MealType.REST, [ChosenComponent(rice, None)], None)
    recipe = Recipe(
        title="Rice bowl",
        ingredients=[RecipeIngredient(name="rice", quantity="1 cup")],
        steps=["Steam the rice."],
        servings=1,
    )
    return MealSuggestion(selection=selection, recipe=recipe, avoid=[])


def _runner(last_update, suggestion=None, error=None, existing=None):
    runner = NightlyRunnerService()
    runner.dinners.repo = MagicMock()
    runner.dinners.repo.get.return_value = existing
    runner.dinners.avoided_foods = MagicMock(return_value=frozenset())  # eli avoids nothing
    runner.user_repo.get_nightly_users = MagicMock(return_value=[("eli", "America/New_York", True)])
    runner.onboarding.initialize_user_state = MagicMock()
    runner.run_repo.get = MagicMock(return_value=SimpleNamespace(last_update=last_update))
    runner.nightly.run_user_night = MagicMock()
    runner.dinners.meals.plan = MagicMock(return_value="plan")
    runner.run_logs = MagicMock()
    if error is None:
        runner.dinners.meals.write = MagicMock(return_value=suggestion or _suggestion())
    else:
        runner.dinners.meals.write = MagicMock(side_effect=error)
    return runner


def test_hook_uses_the_last_midnight_when_a_night_ran(caplog):
    """Two missed nights produce one recipe, from the 24 hours ending now, after both nights were applied."""
    runner = _runner(utc("2026-12-01T05:00Z"))
    db = MagicMock()

    with caplog.at_level(logging.INFO, logger="nightly"):
        nights = runner.run_user(db, "eli", NY, utc("2026-12-03T08:00Z"))

    assert nights == 2
    assert runner.nightly.run_user_night.call_count == 2
    runner.dinners.meals.plan.assert_called_once_with(db, "eli", utc("2026-12-03T08:00Z"))
    runner.dinners.meals.write.assert_called_once_with("plan")
    db.commit.assert_called_once()  # the read transaction ends before the model call
    assert "meal for eli: rest [rice] Rice bowl" in caplog.text
    runner.run_logs.record_applied.assert_called_once_with(db, "eli", utc("2026-12-03T08:00Z"), 2, _suggestion(), None)


def test_the_dinner_is_stored_for_the_users_local_day():
    """08:00Z on Dec 3 is 3 am in New York, so it is Dec 3's dinner. The meal type is kept with it."""
    runner = _runner(utc("2026-12-02T05:00Z"))
    db = MagicMock()

    runner.run_user(db, "eli", NY, utc("2026-12-03T08:00Z"))

    args, kwargs = runner.dinners.repo.save.call_args
    assert args == (db, "eli", date(2026, 12, 3), READY, utc("2026-12-03T08:00Z"))
    assert kwargs["meal_type"] == "rest"
    assert kwargs["recipe"]["title"] == "Rice bowl"
    assert kwargs["recipe"]["swaps"] == []


def test_a_day_that_already_has_its_dinner_keeps_it(caplog):
    """A dinner written early on request is not replaced, and the model is not called again."""
    runner = _runner(utc("2026-12-02T05:00Z"), existing=SimpleNamespace(status=READY))

    with caplog.at_level(logging.INFO, logger="nightly"):
        nights = runner.run_user(MagicMock(), "eli", NY, utc("2026-12-03T08:00Z"))

    assert nights == 1
    runner.dinners.meals.plan.assert_not_called()
    runner.dinners.repo.save.assert_not_called()
    assert "meal for eli" not in caplog.text
    _, _, _, logged_nights, suggestion, error = runner.run_logs.record_applied.call_args.args
    assert (logged_nights, suggestion, error) == (1, None, None)


def test_empty_meal_is_logged_without_a_recipe(caplog):
    """No eligible components still logs the type, and does not invent a title."""
    empty = MealSuggestion(selection=MealSelection(MealType.REST, [], None), recipe=None, avoid=[])
    runner = _runner(utc("2026-12-02T05:00Z"), suggestion=empty)

    with caplog.at_level(logging.INFO, logger="nightly"):
        runner.run_user(MagicMock(), "eli", NY, utc("2026-12-03T08:00Z"))

    assert "meal for eli: rest [none] no recipe" in caplog.text
    assert runner.dinners.repo.save.call_args.args[3] == EXCLUDED


def test_hook_skips_a_user_who_is_already_up_to_date():
    runner = _runner(utc("2026-12-03T05:00Z"))
    db = MagicMock()

    summary = runner.run_all_users(db, utc("2026-12-03T08:00Z"))

    assert summary.up_to_date == ["eli"]
    runner.dinners.meals.plan.assert_not_called()
    runner.nightly.run_user_night.assert_not_called()


def test_recipe_error_leaves_the_user_out_of_failed(caplog):
    """The nights still count. The model error is logged, and the user is not listed as failed."""
    runner = _runner(utc("2026-12-02T05:00Z"), error=RecipeError("down"))
    db = MagicMock()

    with caplog.at_level(logging.ERROR, logger="nightly"):
        summary = runner.run_all_users(db, utc("2026-12-03T08:00Z"))

    assert summary.failed == []
    assert summary.nights_by_user == {"eli": 1}
    db.rollback.assert_called_once()
    assert runner.dinners.repo.save.call_args.args[3] == FAILED
    assert "meal choice failed for eli" in caplog.text
    _, _, _, nights, suggestion, error = runner.run_logs.record_applied.call_args.args
    assert (nights, suggestion) == (1, None)
    assert "RecipeError: down" in error


def test_failed_night_is_recorded(caplog):
    runner = _runner(utc("2026-12-02T05:00Z"))
    runner.nightly.run_user_night = MagicMock(side_effect=RuntimeError("boom"))
    db = MagicMock()

    summary = runner.run_all_users(db, utc("2026-12-03T08:00Z"))

    assert summary.failed == ["eli"]
    runner.run_logs.record_failed.assert_called_once()
    assert "RuntimeError: boom" in runner.run_logs.record_failed.call_args.args[3]
    runner.run_logs.record_applied.assert_not_called()
