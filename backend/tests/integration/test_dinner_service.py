"""Tonight's dinner against the database: storing, claiming, serving and writing it. The recipe model is mocked.

Tests that roll back (a model failure) use their own session on a SAVEPOINT of the test's connection, like the
nightly runner tests, so the rollback leaves the test's user in place.
"""

from datetime import date, datetime, timedelta, timezone
from unittest.mock import MagicMock

import pytest
from sqlalchemy.orm import Session

from auth_context import current_username, system_access
from local_day import DEFAULT_ZONE, to_local_date
from models.component import Component
from models.daily_dinner import EXCLUDED, FAILED, PENDING, READY, DailyDinner
from models.ingredient import Ingredient
from models.ingredient_component import IngredientComponent
from models.user import User
from models.user_ingredient import IngredientPreference, UserIngredient
from repositories.daily_dinner_repository import DailyDinnerRepository
from schemas.recipe import Recipe, RecipeIngredient
from schemas.user import UserIngredientLabelsUpdate
from services.dinner_service import (
    MAX_RECIPE_ATTEMPTS,
    RETRY_AFTER,
    DinnerService,
    UnsafeRecipeError,
    make_dinner_in_background,
)
from services.meal_choice_service import MealSuggestion
from services.meal_selector import MealSelection, MealType
from services.recipe_generator import RecipeError
from services.user_ingredient_service import UserIngredientService
from tests.taxonomy import load_components

NOW = datetime(2026, 12, 3, 23, 30, tzinfo=timezone.utc)  # 6:30 pm in New York
DAY = date(2026, 12, 3)
USERNAME = "dinner-ada"


def _recipe(title="Garlic rice bowl"):
    return Recipe(
        title=title,
        ingredients=[
            RecipeIngredient(name="Rice", quantity="1 cup"),
            RecipeIngredient(name="2 garlic cloves", quantity="2"),
        ],
        steps=["Steam the rice.", "Fry the garlic."],
        servings=1,
        total_minutes=25,
        effort="Easy",
    )


@pytest.fixture
def own_db(db_session):
    session = Session(bind=db_session.connection(), join_transaction_mode="create_savepoint")
    yield session
    session.close()


def _user(db, disease=(), tz="America/Chicago"):
    """A user. disease=None is a user who hasn't finished onboarding."""
    user = User(
        username=USERNAME,
        email="dinner-ada@example.com",
        disease=list(disease) if disease is not None else None,
        timezone=tz,
        created_at=NOW - timedelta(days=30),
    )
    db.add(user)
    db.flush()
    return user


def _seeded(db):
    """An onboarded user with model state, and the generator mocked."""
    load_components(db)
    _user(db)
    service = DinnerService()
    service.onboarding.initialize_user_state(db, USERNAME)
    service.meals.generator.generate = MagicMock(return_value=_recipe())
    return service


# --- repository ---


def test_save_never_replaces_a_finished_dinner(db_session):
    _user(db_session)
    repo = DailyDinnerRepository()

    repo.save(db_session, USERNAME, DAY, READY, NOW, meal_type="rest", recipe={"title": "First"})
    kept = repo.save(db_session, USERNAME, DAY, FAILED, NOW)

    assert kept.status == READY
    assert kept.recipe == {"title": "First"}


def test_save_replaces_a_pending_or_failed_day(db_session):
    _user(db_session)
    repo = DailyDinnerRepository()
    repo.save(db_session, USERNAME, DAY, FAILED, NOW)

    dinner = repo.save(db_session, USERNAME, DAY, EXCLUDED, NOW + timedelta(minutes=1), meal_type="rest")

    assert (dinner.status, dinner.meal_type, dinner.recipe) == (EXCLUDED, "rest", None)
    assert dinner.updated_at == NOW + timedelta(minutes=1)


def test_claim_once_per_day_until_a_pending_or_failed_day_goes_stale(db_session):
    _user(db_session)
    repo = DailyDinnerRepository()
    cutoff = NOW - RETRY_AFTER

    assert repo.claim(db_session, USERNAME, DAY, NOW, cutoff) is True
    assert repo.get(db_session, USERNAME, DAY).status == PENDING
    assert repo.claim(db_session, USERNAME, DAY, NOW, cutoff) is False  # someone is already writing it

    later = NOW + RETRY_AFTER + timedelta(seconds=1)
    assert repo.claim(db_session, USERNAME, DAY, later, later - RETRY_AFTER) is True  # the writer died

    repo.save(db_session, USERNAME, DAY, READY, later, recipe={"title": "x"})
    much_later = later + timedelta(hours=2)
    assert repo.claim(db_session, USERNAME, DAY, much_later, much_later - RETRY_AFTER) is False


def test_a_claim_that_loses_the_insert_race_is_refused(db_session, own_db):
    """Two first requests at once: the second insert hits the unique key and does not claim."""
    _user(db_session)
    repo = DailyDinnerRepository()
    repo.get = MagicMock(return_value=None)  # both callers saw no row
    assert repo.claim(own_db, USERNAME, DAY, NOW, NOW - RETRY_AFTER) is True

    assert repo.claim(own_db, USERNAME, DAY, NOW, NOW - RETRY_AFTER) is False


def test_repository_write_errors_roll_back_and_raise():
    db = MagicMock()
    db.query.side_effect = RuntimeError("db down")
    repo = DailyDinnerRepository()

    with pytest.raises(RuntimeError):
        repo.claim(db, USERNAME, DAY, NOW, NOW)
    with pytest.raises(RuntimeError):
        repo.save(db, USERNAME, DAY, READY, NOW)
    assert db.rollback.call_count == 2


# --- serving ---


def test_tonight_serves_a_ready_dinner_on_the_users_own_day(db_session):
    """23:30Z is still Dec 3 in Chicago, where the user lives."""
    _user(db_session)
    recipe = {**_recipe().model_dump(), "swaps": [{"ingredient": "2 garlic cloves", "swap": "x", "note": "y"}]}
    DailyDinnerRepository().save(db_session, USERNAME, DAY, READY, NOW, meal_type="recheck", recipe=recipe)

    dinner, write = DinnerService().tonight(db_session, USERNAME, NOW)

    assert write is False
    assert (dinner.date, dinner.reason) == (DAY, None)
    assert dinner.recipe.title == "Garlic rice bowl"
    assert dinner.recipe.swaps[0].ingredient == "2 garlic cloves"
    assert "meal_type" not in dinner.model_dump()  # what the dinner tests is never sent


def test_tonight_says_when_nothing_fits(db_session):
    _user(db_session)
    DailyDinnerRepository().save(db_session, USERNAME, DAY, EXCLUDED, NOW, meal_type="rest")

    dinner, write = DinnerService().tonight(db_session, USERNAME, NOW)

    assert (dinner.recipe, dinner.reason, write) == (None, "excluded", False)


def test_the_first_request_of_the_day_claims_it_and_the_next_waits(db_session):
    _user(db_session)
    service = DinnerService()

    first, write_first = service.tonight(db_session, USERNAME, NOW)
    second, write_second = service.tonight(db_session, USERNAME, NOW + timedelta(seconds=5))

    assert (first.reason, write_first) == ("not_ready", True)
    assert (second.reason, write_second) == ("not_ready", False)


def test_a_user_still_onboarding_gets_no_dinner_written(db_session):
    _user(db_session, disease=None)

    dinner, write = DinnerService().tonight(db_session, USERNAME, NOW)

    assert (dinner.reason, write) == ("not_ready", False)
    assert DailyDinnerRepository().get(db_session, USERNAME, DAY) is None


def test_a_user_with_no_timezone_uses_the_default(db_session):
    _user(db_session, tz=None)

    dinner, _ = DinnerService().tonight(db_session, USERNAME, NOW)

    assert dinner.date == to_local_date(NOW, DEFAULT_ZONE)


def test_without_ai_consent_no_dinner_is_written(db_session, monkeypatch):
    monkeypatch.setenv("AI_CONSENT_REQUIRED", "true")
    _user(db_session)

    dinner, write = DinnerService().tonight(db_session, USERNAME, NOW)

    assert (dinner.recipe, dinner.reason, write) == (None, "no_ai_consent", False)
    assert DailyDinnerRepository().get(db_session, USERNAME, DAY) is None  # the day was not claimed


def test_with_ai_consent_the_day_is_claimed(db_session, monkeypatch):
    monkeypatch.setenv("AI_CONSENT_REQUIRED", "true")
    _user(db_session).ai_consent_at = NOW
    db_session.flush()

    dinner, write = DinnerService().tonight(db_session, USERNAME, NOW)

    assert (dinner.reason, write) == ("not_ready", True)


def test_a_dinner_written_before_consent_was_withdrawn_is_still_served(db_session, monkeypatch):
    """Showing a stored recipe sends nothing to Gemini."""
    monkeypatch.setenv("AI_CONSENT_REQUIRED", "true")
    _user(db_session)
    DailyDinnerRepository().save(db_session, USERNAME, DAY, READY, NOW, meal_type="rest", recipe=_recipe().model_dump())

    dinner, _ = DinnerService().tonight(db_session, USERNAME, NOW)

    assert dinner.recipe.title == "Garlic rice bowl"


# --- writing ---


def test_make_dinner_stores_the_recipe_with_its_swaps(db_session):
    service = _seeded(db_session)

    with system_access():
        suggestion = service.make_dinner(db_session, USERNAME, DAY, NOW)

    stored = DailyDinnerRepository().get(db_session, USERNAME, DAY)
    assert stored.status == READY
    assert stored.meal_type == suggestion.selection.meal_type.value
    assert stored.recipe["title"] == "Garlic rice bowl"
    assert (stored.recipe["total_minutes"], stored.recipe["effort"]) == (25, "Easy")
    assert [s["swap"] for s in stored.recipe["swaps"]] == ["Garlic-infused oil"]


def test_make_dinner_skips_a_day_that_already_has_its_dinner(db_session):
    service = _seeded(db_session)
    DailyDinnerRepository().save(db_session, USERNAME, DAY, READY, NOW, recipe=_recipe("Kept").model_dump())

    with system_access():
        assert service.make_dinner(db_session, USERNAME, DAY, NOW) is None

    service.meals.generator.generate.assert_not_called()


def test_make_dinner_without_ai_consent_never_calls_the_model(db_session, monkeypatch):
    monkeypatch.setenv("AI_CONSENT_REQUIRED", "true")
    service = _seeded(db_session)

    with system_access():
        assert service.make_dinner(db_session, USERNAME, DAY, NOW) is None

    service.meals.generator.generate.assert_not_called()
    assert DailyDinnerRepository().get(db_session, USERNAME, DAY) is None


def test_make_dinner_stores_excluded_when_nothing_is_left(db_session):
    _user(db_session)
    service = DinnerService()
    empty = MealSuggestion(selection=MealSelection(MealType.REST, [], None), recipe=None, avoid=[])
    service.meals.plan = MagicMock(return_value=empty)

    service.make_dinner(db_session, USERNAME, DAY, NOW)

    assert DailyDinnerRepository().get(db_session, USERNAME, DAY).status == EXCLUDED


def test_a_model_failure_is_stored_as_failed_and_raised(db_session, own_db):
    service = _seeded(db_session)
    service.meals.generator.generate = MagicMock(side_effect=RecipeError("down"))

    with system_access(), pytest.raises(RecipeError):
        service.make_dinner(own_db, USERNAME, DAY, NOW)

    assert DailyDinnerRepository().get(own_db, USERNAME, DAY).status == FAILED


def test_a_failure_that_cannot_be_recorded_still_raises_the_original_error(caplog):
    service = DinnerService()
    service.repo = MagicMock()
    service.repo.get.return_value = None
    service.repo.save.side_effect = RuntimeError("db down")
    service.meals.plan = MagicMock(side_effect=ValueError("bad read"))

    with pytest.raises(ValueError):
        service.make_dinner(MagicMock(), USERNAME, DAY, NOW)
    assert "could not record a failed dinner" in caplog.text


def test_background_writer_seeds_a_new_user_then_writes_their_first_dinner(db_session, own_db, monkeypatch):
    """A user who just onboarded has no model state yet; the background writer seeds it before choosing."""
    load_components(db_session)
    _user(db_session)
    monkeypatch.setattr("services.meal_choice_service.RecipeGenerator.generate", lambda self, s, a, names=(): _recipe())
    signed_in = current_username.set("someone-else")

    try:
        make_dinner_in_background(USERNAME, DAY, NOW, session_factory=lambda: own_db)
        assert current_username.get() == "someone-else"  # restored afterwards
    finally:
        current_username.reset(signed_in)

    assert DailyDinnerRepository().get(own_db, USERNAME, DAY).status == READY


def test_background_writer_logs_instead_of_raising(own_db, caplog):
    make_dinner_in_background("nobody", DAY, NOW, session_factory=lambda: own_db)

    assert "tonight's dinner failed for nobody" in caplog.text


# --- allergy check ---


def _food(db, name, components=()):
    """A taxonomy food, with (component slug, level) pairs."""
    food = Ingredient(slug=name.replace(" ", "_"), canonical_name=name)
    db.add(food)
    db.flush()
    for slug, level in components:
        component_id = db.query(Component.id).filter(Component.slug == slug).scalar()
        db.add(
            IngredientComponent(
                ingredient_id=food.id, component_id=component_id, concentration_level=level, confidence="high"
            )
        )
    db.flush()
    return food


def _dish(*names):
    return Recipe(
        title=" and ".join(names),
        ingredients=[RecipeIngredient(name=name, quantity="1 cup") for name in names],
        steps=["Cook."],
        servings=1,
    )


def _avoiding(db):
    """An onboarded user who avoids peanuts, with a few taxonomy foods to cook with."""
    service = _seeded(db)
    _food(db, "dinner rice")
    _food(db, "dinner greens")
    peanuts = _food(db, "dinner peanuts", [("peanut", 3)])
    db.add(UserIngredient(username=USERNAME, ingredient_id=peanuts.id, preference=IngredientPreference.AVOID))
    db.flush()
    return service


def test_a_recipe_with_an_avoided_food_is_written_again(db_session, caplog):
    service = _avoiding(db_session)
    service.meals.generator.generate = MagicMock(
        side_effect=[_dish("dinner rice", "dinner peanuts"), _dish("dinner rice", "dinner greens")]
    )

    with system_access():
        service.make_dinner(db_session, USERNAME, DAY, NOW)

    stored = DailyDinnerRepository().get(db_session, USERNAME, DAY)
    assert stored.status == READY
    assert [i["name"] for i in stored.recipe["ingredients"]] == ["dinner rice", "dinner greens"]
    assert service.meals.generator.generate.call_count == 2
    assert "dinner peanuts (avoided)" in caplog.text


def test_foods_avoided_through_an_onboarding_group_are_caught(db_session):
    """Avoiding Gluten in onboarding saves each gluten food, so a recipe with one is written again."""
    service = _seeded(db_session)
    _food(db_session, "dinner rice")
    _food(db_session, "dinner noodles", [("gluten", 3)])
    UserIngredientService().replace_from_labels(db_session, USERNAME, UserIngredientLabelsUpdate(avoid=["Gluten"]))
    service.meals.generator.generate = MagicMock(
        side_effect=[_dish("dinner rice", "dinner noodles"), _dish("dinner rice")]
    )

    with system_access():
        service.make_dinner(db_session, USERNAME, DAY, NOW)

    stored = DailyDinnerRepository().get(db_session, USERNAME, DAY)
    assert [i["name"] for i in stored.recipe["ingredients"]] == ["dinner rice"]


def test_no_safe_recipe_stores_the_day_as_failed(db_session, own_db):
    """A food the taxonomy doesn't know can't be checked, so for someone who avoids foods it never passes."""
    service = _avoiding(db_session)
    service.meals.generator.generate = MagicMock(return_value=_dish("dinner rice", "pesto"))

    with system_access(), pytest.raises(UnsafeRecipeError):
        service.make_dinner(own_db, USERNAME, DAY, NOW)

    assert service.meals.generator.generate.call_count == MAX_RECIPE_ATTEMPTS
    assert DailyDinnerRepository().get(own_db, USERNAME, DAY).status == FAILED


def test_a_recipe_that_names_the_meal_type_is_written_again(db_session, caplog):
    """Checked for everyone, including a user who avoids nothing."""
    service = _seeded(db_session)
    service.meals.generator.generate = MagicMock(side_effect=[_recipe("Exploratory Test Dish"), _recipe()])

    with system_access():
        service.make_dinner(db_session, USERNAME, DAY, NOW)

    stored = DailyDinnerRepository().get(db_session, USERNAME, DAY)
    assert stored.recipe["title"] == "Garlic rice bowl"
    assert service.meals.generator.generate.call_count == 2
    assert 'title "Exploratory Test Dish"' in caplog.text


def test_someone_who_avoids_nothing_is_not_checked(db_session):
    service = _seeded(db_session)
    service.meals.generator.generate = MagicMock(return_value=_dish("pesto"))

    with system_access():
        service.make_dinner(db_session, USERNAME, DAY, NOW)

    assert service.meals.generator.generate.call_count == 1
    assert DailyDinnerRepository().get(db_session, USERNAME, DAY).status == READY


# --- route ---


def test_route_serves_a_stored_dinner(test_client, authenticated_user, db_session):
    today = to_local_date(datetime.now(timezone.utc), DEFAULT_ZONE)
    recipe = _recipe().model_dump()
    DailyDinnerRepository().save(db_session, authenticated_user["username"], today, READY, NOW, recipe=recipe)

    response = test_client.get("/dinner/tonight")

    assert response.status_code == 200
    body = response.json()
    assert body["date"] == today.isoformat()
    assert body["reason"] is None
    assert body["recipe"]["title"] == "Garlic rice bowl"
    assert body["recipe"]["swaps"] == []


def test_route_starts_a_background_dinner_when_none_is_ready(test_client, authenticated_user, db_session, monkeypatch):
    user = db_session.query(User).filter(User.username == authenticated_user["username"]).one()
    user.disease = []
    db_session.flush()
    writer = MagicMock()
    monkeypatch.setattr("routers.dinner_router.make_dinner_in_background", writer)

    response = test_client.get("/dinner/tonight")

    assert response.status_code == 200
    assert response.json()["reason"] == "not_ready"
    assert response.json()["recipe"] is None
    username, day, _ = writer.call_args.args
    assert username == authenticated_user["username"]
    assert day.isoformat() == response.json()["date"]


def test_route_writes_nothing_for_a_user_still_onboarding(test_client, authenticated_user, monkeypatch):
    writer = MagicMock()
    monkeypatch.setattr("routers.dinner_router.make_dinner_in_background", writer)

    response = test_client.get("/dinner/tonight")

    assert response.json()["reason"] == "not_ready"
    writer.assert_not_called()


def test_stored_dinner_rows_belong_to_their_user(db_session):
    """Deleting the user removes their dinners."""
    user = _user(db_session)
    DailyDinnerRepository().save(db_session, USERNAME, DAY, EXCLUDED, NOW)

    db_session.delete(user)
    db_session.flush()

    assert db_session.query(DailyDinner).filter(DailyDinner.username == USERNAME).count() == 0
