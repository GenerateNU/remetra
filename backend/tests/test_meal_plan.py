"""Tests for "This week's meals": repository, service, and router."""

import datetime as dt
from datetime import datetime, timezone
from unittest.mock import MagicMock, patch
from uuid import uuid4

import pytest
from sqlalchemy.orm import Session

from models.ingredient import Ingredient
from models.meal_plan import MealPlan
from models.recipe import Recipe
from models.recipe_ingredient import RecipeIngredient
from models.user import User
from models.user_ingredient import IngredientPreference, UserIngredient
from repositories.meal_plan_repository import MealPlanRepository
from schemas.meal_plan import DayMeals, MealType
from services.meal_plan_service import (
    DayNotPlannableError,
    MealPlanService,
    RecipeNotAllowedError,
    RecipeNotFoundError,
    week_start,
)
from services.recipe_service import RecipeService

# Wednesday 2026-12-02, 02:30 UTC: still Tuesday evening in New York
NOW = datetime(2026, 12, 2, 2, 30, tzinfo=timezone.utc)
NY = "America/New_York"
TUESDAY = dt.date(2026, 12, 1)
SUNDAY = dt.date(2026, 11, 29)


def _make_recipe(db: Session, title: str = "Plan Test Curry") -> Recipe:
    recipe = Recipe(title=f"{title} {uuid4().hex[:6]}", total_minutes=40, servings=4, meal_type="Dinner", steps=[])
    db.add(recipe)
    db.flush()
    return recipe


def _avoid_ingredient_in(db: Session, recipe: Recipe, username: str) -> None:
    ingredient = Ingredient(slug=f"plan-test-{uuid4().hex[:6]}", canonical_name="plan test garlic")
    db.add(ingredient)
    db.flush()
    db.add(RecipeIngredient(recipe_id=recipe.id, ingredient_id=ingredient.id, raw_name="garlic"))
    db.add(UserIngredient(username=username, ingredient_id=ingredient.id, preference=IngredientPreference.AVOID))
    db.flush()


@pytest.fixture
def username(authenticated_user):
    return authenticated_user["username"]


class TestWeekStart:
    @pytest.mark.parametrize(
        "day, expected",
        [
            (dt.date(2026, 11, 29), dt.date(2026, 11, 29)),  # Sunday stays
            (dt.date(2026, 12, 1), dt.date(2026, 11, 29)),  # Tuesday
            (dt.date(2026, 12, 5), dt.date(2026, 11, 29)),  # Saturday
        ],
    )
    def test_weeks_start_on_sunday(self, day, expected):
        assert week_start(day) == expected


class TestMealPlanRepository:
    def test_upsert_creates_then_replaces(self, db_session, username):
        repo = MealPlanRepository()
        first, second = _make_recipe(db_session), _make_recipe(db_session)

        repo.upsert_meal(db_session, username, TUESDAY, "dinner", first.id)
        repo.upsert_meal(db_session, username, TUESDAY, "dinner", second.id)

        plans = repo.get_range(db_session, username, TUESDAY, TUESDAY)
        assert [p.recipe_id for p in plans] == [second.id]

    def test_each_meal_of_a_day_is_kept_separately(self, db_session, username):
        repo = MealPlanRepository()
        recipe = _make_recipe(db_session)
        for meal in ("breakfast", "lunch", "dinner"):
            repo.upsert_meal(db_session, username, TUESDAY, meal, recipe.id)

        plans = repo.get_range(db_session, username, TUESDAY, TUESDAY)
        assert sorted(p.meal_type for p in plans) == ["breakfast", "dinner", "lunch"]

    def test_get_range_includes_both_ends_only(self, db_session, username):
        repo = MealPlanRepository()
        recipe = _make_recipe(db_session)
        days = [SUNDAY + dt.timedelta(days=offset) for offset in (-1, 0, 6, 7)]
        for day in days:
            repo.upsert_meal(db_session, username, day, "dinner", recipe.id)

        plans = repo.get_range(db_session, username, SUNDAY, SUNDAY + dt.timedelta(days=6))
        assert [p.plan_date for p in plans] == [SUNDAY, SUNDAY + dt.timedelta(days=6)]

    def test_delete_meal_leaves_the_other_meals(self, db_session, username):
        repo = MealPlanRepository()
        recipe = _make_recipe(db_session)
        repo.upsert_meal(db_session, username, TUESDAY, "lunch", recipe.id)
        repo.upsert_meal(db_session, username, TUESDAY, "dinner", recipe.id)

        assert repo.delete_meal(db_session, username, TUESDAY, "dinner") is True
        assert repo.delete_meal(db_session, username, TUESDAY, "dinner") is False
        assert repo.get_meal(db_session, username, TUESDAY, "dinner") is None
        assert repo.get_meal(db_session, username, TUESDAY, "lunch") is not None

    @pytest.mark.parametrize("method", ["upsert_meal", "delete_meal"])
    def test_write_errors_roll_back(self, method):
        repo = MealPlanRepository()
        db = MagicMock()
        db.commit.side_effect = RuntimeError("db down")
        with patch.object(repo, "get_meal", return_value=MagicMock()):
            args = (db, "someone", TUESDAY, "dinner")
            if method == "upsert_meal":
                args += (uuid4(),)
            with pytest.raises(RuntimeError):
                getattr(repo, method)(*args)
        db.rollback.assert_called_once()

    def test_deleting_a_user_removes_their_plans(self, db_session, username):
        MealPlanRepository().upsert_meal(db_session, username, TUESDAY, "dinner", _make_recipe(db_session).id)

        db_session.delete(db_session.get(User, username))
        db_session.commit()

        assert db_session.query(MealPlan).filter(MealPlan.username == username).all() == []


class TestMealPlanService:
    def test_today_uses_the_users_clock(self):
        assert MealPlanService().today(NY, NOW) == TUESDAY
        assert MealPlanService().today("UTC", NOW) == TUESDAY + dt.timedelta(days=1)

    def test_unknown_timezone_is_a_value_error(self):
        with pytest.raises(ValueError):
            MealPlanService().today("Not/AZone", NOW)

    def test_week_has_seven_days_with_each_meal(self, db_session, username):
        service = MealPlanService()
        oats, curry = _make_recipe(db_session, "Overnight oats"), _make_recipe(db_session, "Coconut lentil curry")
        service.plan_meal(db_session, username, TUESDAY, MealType.BREAKFAST, oats.id, NY, NOW)
        service.plan_meal(db_session, username, TUESDAY, MealType.DINNER, curry.id, NY, NOW)

        week = service.get_week(db_session, username, NY, NOW)

        assert week.start == SUNDAY
        assert week.today == TUESDAY
        assert [d.date for d in week.days] == [SUNDAY + dt.timedelta(days=i) for i in range(7)]
        tuesday = next(d for d in week.days if d.date == TUESDAY).meals
        assert (tuesday.breakfast.id, tuesday.lunch, tuesday.dinner.id) == (oats.id, None, curry.id)
        assert all(d.meals == DayMeals() for d in week.days if d.date != TUESDAY)

    def test_week_skips_a_recipe_the_user_now_avoids(self, db_session, username):
        service = MealPlanService()
        recipe = _make_recipe(db_session)
        service.plan_meal(db_session, username, TUESDAY, MealType.LUNCH, recipe.id, NY, NOW)

        _avoid_ingredient_in(db_session, recipe, username)

        week = service.get_week(db_session, username, NY, NOW)
        assert all(d.meals == DayMeals() for d in week.days)

    def test_can_plan_today_and_later_this_week(self, db_session, username):
        service = MealPlanService()
        recipe = _make_recipe(db_session)

        planned = service.plan_meal(db_session, username, TUESDAY, MealType.DINNER, recipe.id, NY, NOW)
        assert (planned.meal, planned.recipe.id) == (MealType.DINNER, recipe.id)
        saturday = SUNDAY + dt.timedelta(days=6)
        assert service.plan_meal(db_session, username, saturday, MealType.LUNCH, recipe.id, NY, NOW).date == saturday

    @pytest.mark.parametrize("day", [TUESDAY - dt.timedelta(days=1), SUNDAY + dt.timedelta(days=7)])
    def test_cannot_plan_earlier_days_or_next_week(self, db_session, username, day):
        with pytest.raises(DayNotPlannableError):
            MealPlanService().plan_meal(
                db_session, username, day, MealType.DINNER, _make_recipe(db_session).id, NY, NOW
            )

    def test_unknown_recipe(self, db_session, username):
        with pytest.raises(RecipeNotFoundError):
            MealPlanService().plan_meal(db_session, username, TUESDAY, MealType.DINNER, uuid4(), NY, NOW)

    def test_recipe_with_an_avoided_ingredient_is_rejected(self, db_session, username):
        recipe = _make_recipe(db_session)
        _avoid_ingredient_in(db_session, recipe, username)

        with pytest.raises(RecipeNotAllowedError):
            MealPlanService().plan_meal(db_session, username, TUESDAY, MealType.DINNER, recipe.id, NY, NOW)
        assert MealPlanRepository().get_meal(db_session, username, TUESDAY, "dinner") is None

    def test_clear_meal(self, db_session, username):
        service = MealPlanService()
        service.plan_meal(db_session, username, TUESDAY, MealType.BREAKFAST, _make_recipe(db_session).id, NY, NOW)
        assert service.clear_meal(db_session, username, TUESDAY, MealType.BREAKFAST) is True
        assert service.clear_meal(db_session, username, TUESDAY, MealType.BREAKFAST) is False


class TestRecipeSummaries:
    def test_summaries_for_nothing_is_empty(self, db_session, username):
        assert RecipeService().summaries_for(db_session, username, set()) == {}

    def test_summaries_skip_unknown_and_avoided_recipes(self, db_session, username):
        ok, avoided = _make_recipe(db_session), _make_recipe(db_session)
        _avoid_ingredient_in(db_session, avoided, username)

        summaries = RecipeService().summaries_for(db_session, username, {ok.id, avoided.id, uuid4()})

        assert set(summaries) == {ok.id}
        assert summaries[ok.id].title == ok.title


class TestMealPlanRouter:
    def _today(self) -> dt.date:
        return MealPlanService().today("UTC")

    def _put(self, test_client, day: dt.date, meal: str, recipe_id, tz: str = "UTC"):
        return test_client.put(
            f"/meal-plans/{day.isoformat()}/{meal}", params={"tz": tz}, json={"recipe_id": str(recipe_id)}
        )

    def test_week_starts_empty(self, test_client, authenticated_user):
        response = test_client.get("/meal-plans/week", params={"tz": "UTC"})

        assert response.status_code == 200, response.text
        body = response.json()
        assert len(body["days"]) == 7
        assert all(day["meals"] == {"breakfast": None, "lunch": None, "dinner": None} for day in body["days"])
        assert body["today"] == self._today().isoformat()

    def test_plan_then_read_then_clear(self, test_client, db_session, authenticated_user):
        recipe = _make_recipe(db_session)
        today = self._today()

        put = self._put(test_client, today, "lunch", recipe.id)
        assert put.status_code == 200, put.text
        assert put.json()["meal"] == "lunch"
        assert put.json()["recipe"]["title"] == recipe.title

        week = test_client.get("/meal-plans/week", params={"tz": "UTC"}).json()
        planned = [(d["date"], meal) for d in week["days"] for meal, r in d["meals"].items() if r]
        assert planned == [(today.isoformat(), "lunch")]

        assert test_client.delete(f"/meal-plans/{today.isoformat()}/lunch").status_code == 204
        week = test_client.get("/meal-plans/week", params={"tz": "UTC"}).json()
        assert all(not any(d["meals"].values()) for d in week["days"])

    def test_clearing_an_open_meal_still_succeeds(self, test_client, authenticated_user):
        assert test_client.delete(f"/meal-plans/{self._today().isoformat()}/breakfast").status_code == 204

    def test_unknown_meal_is_422(self, test_client, db_session, authenticated_user):
        assert self._put(test_client, self._today(), "brunch", _make_recipe(db_session).id).status_code == 422
        assert test_client.delete(f"/meal-plans/{self._today().isoformat()}/brunch").status_code == 422

    def test_past_day_is_rejected(self, test_client, db_session, authenticated_user):
        yesterday = self._today() - dt.timedelta(days=1)
        assert self._put(test_client, yesterday, "dinner", _make_recipe(db_session).id).status_code == 422

    def test_unknown_recipe_is_404(self, test_client, authenticated_user):
        assert self._put(test_client, self._today(), "dinner", uuid4()).status_code == 404

    def test_avoided_recipe_is_422(self, test_client, db_session, authenticated_user):
        recipe = _make_recipe(db_session)
        _avoid_ingredient_in(db_session, recipe, authenticated_user["username"])
        response = self._put(test_client, self._today(), "dinner", recipe.id)
        assert response.status_code == 422
        assert "avoid" in response.json()["detail"]

    def test_bad_timezone_is_422(self, test_client, db_session, authenticated_user):
        assert test_client.get("/meal-plans/week", params={"tz": "Not/AZone"}).status_code == 422
        response = self._put(test_client, self._today(), "dinner", _make_recipe(db_session).id, tz="Not/AZone")
        assert response.status_code == 422

    def test_timezone_is_required(self, test_client, authenticated_user):
        assert test_client.get("/meal-plans/week").status_code == 422
