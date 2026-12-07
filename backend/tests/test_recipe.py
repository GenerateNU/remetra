"""Tests for recipe repository, service, and router."""

import uuid

from sqlalchemy.orm import Session

from models.component import Component
from models.ingredient import Ingredient
from models.ingredient_component import IngredientComponent
from models.recipe import Recipe
from models.recipe_ingredient import RecipeIngredient
from models.user_component_confidence import UserComponentConfidence
from models.user_ingredient import IngredientPreference, UserIngredient
from repositories.recipe_repository import RecipeRepository
from services.recipe_service import RecipeService


def _make_recipe(db: Session, title: str = "Test Soup", **kwargs) -> Recipe:
    recipe = Recipe(
        title=title,
        total_minutes=kwargs.get("total_minutes", 30),
        servings=kwargs.get("servings", 4),
        meal_type=kwargs.get("meal_type", "Lunch"),
        ingredients=kwargs.get("ingredients", [{"name": "kale"}, {"name": "garlic"}]),
        steps=kwargs.get("steps", ["Chop.", "Cook."]),
        source_url=kwargs.get("source_url"),
    )
    db.add(recipe)
    db.flush()
    return recipe


def _make_ingredient(db: Session, slug: str, canonical_name: str, **kwargs) -> Ingredient:
    ing = Ingredient(slug=slug, canonical_name=canonical_name, **kwargs)
    db.add(ing)
    db.flush()
    return ing


def _make_component(db: Session, slug: str, display_name: str) -> Component:
    comp = Component(
        slug=slug,
        display_name=display_name,
        category="test",
        inclusion_confidence="high",
        prior_tier="T1",
    )
    db.add(comp)
    db.flush()
    return comp


def _link_recipe_ingredient(
    db: Session, recipe: Recipe, ingredient: Ingredient | None, raw_name: str, quantity: str | None = None
) -> RecipeIngredient:
    ri = RecipeIngredient(
        recipe_id=recipe.id,
        ingredient_id=ingredient.id if ingredient else None,
        raw_name=raw_name,
        quantity=quantity,
    )
    db.add(ri)
    db.flush()
    return ri


# ---------------------------------------------------------------------------
# Repository tests
# ---------------------------------------------------------------------------


class TestRecipeRepository:

    def test_get_all_returns_recipes(self, db_session):
        _make_recipe(db_session, "ZZTestAlpha Soup")
        _make_recipe(db_session, "ZZTestBeta Stew")
        repo = RecipeRepository()

        results = repo.get_all(db_session)
        titles = [r.title for r in results]

        assert "ZZTestAlpha Soup" in titles
        assert "ZZTestBeta Stew" in titles

    def test_get_all_search_filter(self, db_session):
        _make_recipe(db_session, "ZZTestUniqueKaleXyz")
        _make_recipe(db_session, "ZZTestChickenStew")
        repo = RecipeRepository()

        results = repo.get_all(db_session, search="ZZTestUniqueKaleXyz")

        assert len(results) == 1
        assert results[0].title == "ZZTestUniqueKaleXyz"

    def test_get_all_max_minutes_filter(self, db_session):
        _make_recipe(db_session, "ZZTestQuick", total_minutes=1)
        _make_recipe(db_session, "ZZTestSlow", total_minutes=99999)
        repo = RecipeRepository()

        results = repo.get_all(db_session, max_minutes=2)
        titles = [r.title for r in results]

        assert "ZZTestQuick" in titles
        assert "ZZTestSlow" not in titles

    def test_get_all_meal_type_filter(self, db_session):
        _make_recipe(db_session, "Morning Oats", meal_type="Breakfast")
        _make_recipe(db_session, "Dinner Steak", meal_type="Dinner")
        repo = RecipeRepository()

        results = repo.get_all(db_session, meal_type="Breakfast")

        assert len(results) == 1
        assert results[0].title == "Morning Oats"

    def test_get_by_id_found(self, db_session):
        recipe = _make_recipe(db_session)
        repo = RecipeRepository()

        result = repo.get_by_id(db_session, recipe.id)

        assert result is not None
        assert result.title == recipe.title

    def test_get_by_id_not_found(self, db_session):
        repo = RecipeRepository()

        result = repo.get_by_id(db_session, uuid.uuid4())

        assert result is None

    def test_get_favorites_empty(self, db_session, authenticated_user):
        repo = RecipeRepository()

        result = repo.get_favorites(db_session, authenticated_user["username"])

        assert result == []

    def test_add_and_get_favorites(self, db_session, authenticated_user):
        recipe = _make_recipe(db_session)
        repo = RecipeRepository()

        repo.add_favorite(db_session, authenticated_user["username"], recipe.id)
        favs = repo.get_favorites(db_session, authenticated_user["username"])

        assert recipe.id in favs

    def test_remove_favorite(self, db_session, authenticated_user):
        recipe = _make_recipe(db_session)
        repo = RecipeRepository()
        repo.add_favorite(db_session, authenticated_user["username"], recipe.id)

        removed = repo.remove_favorite(db_session, authenticated_user["username"], recipe.id)

        assert removed is True
        assert repo.get_favorites(db_session, authenticated_user["username"]) == []

    def test_remove_favorite_not_found(self, db_session, authenticated_user):
        repo = RecipeRepository()

        removed = repo.remove_favorite(db_session, authenticated_user["username"], uuid.uuid4())

        assert removed is False

    def test_get_by_title(self, db_session):
        recipe = _make_recipe(db_session, "Unique Title")
        repo = RecipeRepository()

        result = repo.get_by_title(db_session, "Unique Title")

        assert result is not None
        assert result.id == recipe.id

    def test_get_by_title_not_found(self, db_session):
        repo = RecipeRepository()

        result = repo.get_by_title(db_session, "Nope")

        assert result is None


# ---------------------------------------------------------------------------
# Service tests
# ---------------------------------------------------------------------------


class TestRecipeService:

    def test_list_recipes_basic(self, db_session, authenticated_user):
        _make_recipe(db_session, "ZZTestSoupA")
        _make_recipe(db_session, "ZZTestSoupB")
        service = RecipeService()

        results = service.list_recipes(db_session, authenticated_user["username"]).items
        titles = [r.title for r in results]

        assert "ZZTestSoupA" in titles
        assert "ZZTestSoupB" in titles

    def test_list_recipes_search(self, db_session, authenticated_user):
        _make_recipe(db_session, "ZZTestUniqueKaleSvc")
        _make_recipe(db_session, "ZZTestChickenRiceSvc")
        service = RecipeService()

        results = service.list_recipes(db_session, authenticated_user["username"], search="ZZTestUniqueKaleSvc").items

        assert len(results) == 1
        assert results[0].title == "ZZTestUniqueKaleSvc"

    def test_list_recipes_favorites_only(self, db_session, authenticated_user):
        r1 = _make_recipe(db_session, "Fav Recipe")
        _make_recipe(db_session, "Not Fav Recipe")
        repo = RecipeRepository()
        repo.add_favorite(db_session, authenticated_user["username"], r1.id)
        service = RecipeService()

        results = service.list_recipes(db_session, authenticated_user["username"], favorites_only=True).items

        assert len(results) == 1
        assert results[0].title == "Fav Recipe"
        assert results[0].is_favorite is True

    def test_list_recipes_avoid_filtering(self, db_session, authenticated_user):
        ing = _make_ingredient(db_session, "gluten_wheat", "Wheat Flour")
        recipe = _make_recipe(db_session, "Wheat Bread")
        _link_recipe_ingredient(db_session, recipe, ing, "wheat flour")

        _make_recipe(db_session, "Safe Salad")

        db_session.add(UserIngredient(
            username=authenticated_user["username"],
            ingredient_id=ing.id,
            preference=IngredientPreference.AVOID,
        ))
        db_session.flush()

        service = RecipeService()
        results = service.list_recipes(db_session, authenticated_user["username"]).items

        titles = [r.title for r in results]
        assert "Wheat Bread" not in titles
        assert "Safe Salad" in titles

    def test_list_recipes_trigger_flagging(self, db_session, authenticated_user):
        ing = _make_ingredient(db_session, "zztest_milk", "ZZTest Whole Milk")
        comp = _make_component(db_session, "zztest_lactose", "ZZTest Lactose")
        db_session.add(IngredientComponent(
            ingredient_id=ing.id,
            component_id=comp.id,
            concentration_level=3,
            confidence="high",
        ))
        db_session.flush()

        recipe = _make_recipe(db_session, "ZZTestCreamyPasta")
        _link_recipe_ingredient(db_session, recipe, ing, "whole milk")

        db_session.add(UserComponentConfidence(
            username=authenticated_user["username"],
            component_id=comp.id,
            gi_log_odds=2.0,
            skin_log_odds=-5.0,
            head_log_odds=-5.0,
        ))
        db_session.flush()

        service = RecipeService()
        results = service.list_recipes(db_session, authenticated_user["username"], search="ZZTestCreamyPasta").items

        assert len(results) == 1
        assert "whole milk" in results[0].flagged_ingredients

    def test_list_recipes_no_trigger_below_threshold(self, db_session, authenticated_user):
        ing = _make_ingredient(db_session, "zztest_rice", "ZZTest White Rice")
        comp = _make_component(db_session, "zztest_starch", "ZZTest Starch")
        db_session.add(IngredientComponent(
            ingredient_id=ing.id,
            component_id=comp.id,
            concentration_level=1,
            confidence="medium",
        ))
        db_session.flush()

        recipe = _make_recipe(db_session, "ZZTestRiceBowl")
        _link_recipe_ingredient(db_session, recipe, ing, "white rice")

        db_session.add(UserComponentConfidence(
            username=authenticated_user["username"],
            component_id=comp.id,
            gi_log_odds=-5.0,
            skin_log_odds=-5.0,
            head_log_odds=-5.0,
        ))
        db_session.flush()

        service = RecipeService()
        results = service.list_recipes(db_session, authenticated_user["username"], search="ZZTestRiceBowl").items

        assert len(results) == 1
        assert results[0].flagged_ingredients == []

    def test_get_recipe_detail(self, db_session, authenticated_user):
        ing = _make_ingredient(db_session, "kale", "Kale")
        recipe = _make_recipe(db_session, "Kale Stir Fry", steps=["Heat pan.", "Add kale."])
        _link_recipe_ingredient(db_session, recipe, ing, "fresh kale", quantity="2 cups")

        service = RecipeService()
        result = service.get_recipe(db_session, authenticated_user["username"], recipe.id)

        assert result is not None
        assert result.title == "Kale Stir Fry"
        assert len(result.ingredients) == 1
        assert result.ingredients[0].name == "fresh kale"
        assert result.ingredients[0].quantity == "2 cups"
        assert result.steps == ["Heat pan.", "Add kale."]

    def test_get_recipe_not_found(self, db_session, authenticated_user):
        service = RecipeService()

        result = service.get_recipe(db_session, authenticated_user["username"], uuid.uuid4())

        assert result is None

    def test_get_recipe_shows_favorite_status(self, db_session, authenticated_user):
        recipe = _make_recipe(db_session, "Fav Detail")
        RecipeRepository().add_favorite(db_session, authenticated_user["username"], recipe.id)
        service = RecipeService()

        result = service.get_recipe(db_session, authenticated_user["username"], recipe.id)

        assert result.is_favorite is True

    def test_add_favorite(self, db_session, authenticated_user):
        recipe = _make_recipe(db_session)
        service = RecipeService()

        ok = service.add_favorite(db_session, authenticated_user["username"], recipe.id)

        assert ok is True
        favs = RecipeRepository().get_favorites(db_session, authenticated_user["username"])
        assert recipe.id in favs

    def test_add_favorite_recipe_not_found(self, db_session, authenticated_user):
        service = RecipeService()

        ok = service.add_favorite(db_session, authenticated_user["username"], uuid.uuid4())

        assert ok is False

    def test_remove_favorite(self, db_session, authenticated_user):
        recipe = _make_recipe(db_session)
        service = RecipeService()
        service.add_favorite(db_session, authenticated_user["username"], recipe.id)

        ok = service.remove_favorite(db_session, authenticated_user["username"], recipe.id)

        assert ok is True
        favs = RecipeRepository().get_favorites(db_session, authenticated_user["username"])
        assert recipe.id not in favs

    def test_remove_favorite_not_found(self, db_session, authenticated_user):
        service = RecipeService()

        ok = service.remove_favorite(db_session, authenticated_user["username"], uuid.uuid4())

        assert ok is False

    def test_list_recipes_pages_after_filtering(self, db_session, authenticated_user):
        for index in range(3):
            _make_recipe(db_session, f"ZZPageRecipe{index}")
        service = RecipeService()

        first = service.list_recipes(db_session, authenticated_user["username"], search="ZZPageRecipe", limit=2)
        second = service.list_recipes(
            db_session, authenticated_user["username"], search="ZZPageRecipe", limit=2, offset=2
        )

        assert first.total == 3
        assert [item.title for item in first.items] == ["ZZPageRecipe0", "ZZPageRecipe1"]
        assert [item.title for item in second.items] == ["ZZPageRecipe2"]

    def test_prefer_meal_puts_favorites_and_that_meal_first(self, db_session, authenticated_user):
        dinner = _make_recipe(db_session, "ZZPreferDinner", meal_type="Dinner")
        _make_recipe(db_session, "ZZPreferLunch", meal_type="Lunch")
        favorite = _make_recipe(db_session, "ZZPreferFavorite", meal_type="Breakfast")
        RecipeRepository().add_favorite(db_session, authenticated_user["username"], favorite.id)
        service = RecipeService()

        page = service.list_recipes(
            db_session, authenticated_user["username"], search="ZZPrefer", prefer_meal="dinner"
        )

        assert [item.title for item in page.items] == ["ZZPreferFavorite", "ZZPreferDinner", "ZZPreferLunch"]
        assert page.items[0].id == favorite.id
        assert dinner.id == page.items[1].id


# ---------------------------------------------------------------------------
# Router tests
# ---------------------------------------------------------------------------


class TestRecipeRouter:

    def test_list_recipes(self, test_client, db_session, authenticated_user):
        _make_recipe(db_session, "Router Soup")

        resp = test_client.get("/recipes/", params={"search": "Router Soup"})

        assert resp.status_code == 200
        data = resp.json()["items"]
        assert len(data) >= 1
        assert any(r["title"] == "Router Soup" for r in data)

    def test_list_recipes_with_search(self, test_client, db_session, authenticated_user):
        _make_recipe(db_session, "ZZTestRouterLentilXyz")
        _make_recipe(db_session, "ZZTestRouterChicken")

        resp = test_client.get("/recipes/", params={"search": "ZZTestRouterLentilXyz"})

        assert resp.status_code == 200
        data = resp.json()
        assert data["total"] == 1
        assert data["items"][0]["title"] == "ZZTestRouterLentilXyz"

    def test_list_recipes_rejects_a_huge_page(self, test_client, authenticated_user):
        assert test_client.get("/recipes/", params={"limit": 100}).status_code == 422

    def test_get_recipe_detail(self, test_client, db_session, authenticated_user):
        recipe = _make_recipe(db_session, "Detail Test")
        _link_recipe_ingredient(db_session, recipe, None, "garlic", "3 cloves")

        resp = test_client.get(f"/recipes/{recipe.id}")

        assert resp.status_code == 200
        data = resp.json()
        assert data["title"] == "Detail Test"
        assert len(data["ingredients"]) == 1
        assert data["ingredients"][0]["name"] == "garlic"
        assert data["ingredients"][0]["quantity"] == "3 cloves"

    def test_get_recipe_not_found(self, test_client, db_session, authenticated_user):
        resp = test_client.get(f"/recipes/{uuid.uuid4()}")

        assert resp.status_code == 404

    def test_add_favorite(self, test_client, db_session, authenticated_user):
        recipe = _make_recipe(db_session, "Fav Router")

        resp = test_client.post(f"/recipes/{recipe.id}/favorite")

        assert resp.status_code == 201
        assert resp.json()["status"] == "favorited"

    def test_add_favorite_recipe_not_found(self, test_client, db_session, authenticated_user):
        resp = test_client.post(f"/recipes/{uuid.uuid4()}/favorite")

        assert resp.status_code == 404

    def test_remove_favorite(self, test_client, db_session, authenticated_user):
        recipe = _make_recipe(db_session, "Remove Fav")
        test_client.post(f"/recipes/{recipe.id}/favorite")

        resp = test_client.delete(f"/recipes/{recipe.id}/favorite")

        assert resp.status_code == 200
        assert resp.json()["status"] == "removed"

    def test_remove_favorite_not_found(self, test_client, db_session, authenticated_user):
        resp = test_client.delete(f"/recipes/{uuid.uuid4()}/favorite")

        assert resp.status_code == 404
