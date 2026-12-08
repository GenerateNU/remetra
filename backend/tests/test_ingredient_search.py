"""Tests for ingredient search repository and router."""

from models.ingredient import Ingredient
from repositories.ingredient_repository import IngredientRepository


def _seed(db, name, aliases=None):
    ing = Ingredient(slug=name.replace(" ", "-"), canonical_name=name, aliases=aliases or [])
    db.add(ing)
    db.flush()
    return ing


class TestIngredientRepository:
    def test_search_by_canonical_name(self, db_session):
        _seed(db_session, "ZZTest spudroot")
        _seed(db_session, "ZZTest sweet spudroot")
        _seed(db_session, "ZZTest carrot")

        results = IngredientRepository().search(db_session, "spudroot")

        assert "ZZTest spudroot" in results
        assert "ZZTest sweet spudroot" in results
        assert "ZZTest carrot" not in results

    def test_search_by_alias(self, db_session):
        _seed(db_session, "ZZTest potato", aliases=["russet potato", "yukon gold"])

        results = IngredientRepository().search(db_session, "russet")

        assert "ZZTest potato" in results

    def test_search_case_insensitive(self, db_session):
        _seed(db_session, "ZZTest Chicken Breast")

        results = IngredientRepository().search(db_session, "chicken")

        assert "ZZTest Chicken Breast" in results

    def test_search_whitespace_only_returns_nothing(self, db_session):
        _seed(db_session, "ZZTest potato")

        results = IngredientRepository().search(db_session, "   ")

        assert results == []

    def test_search_no_match(self, db_session):
        _seed(db_session, "ZZTest potato")

        results = IngredientRepository().search(db_session, "zzxylophonezz")

        assert results == []

    def test_search_respects_limit(self, db_session):
        for i in range(5):
            _seed(db_session, f"ZZTest item {i}")

        results = IngredientRepository().search(db_session, "ZZTest item", limit=3)

        assert len(results) == 3


class TestIngredientRouter:
    def test_search_returns_results(self, test_client, authenticated_user, db_session):
        _seed(db_session, "ZZTest garlic")
        _seed(db_session, "ZZTest garlic powder")

        response = test_client.get("/ingredients/search", params={"q": "ZZTest garlic"})

        assert response.status_code == 200
        names = response.json()
        assert "ZZTest garlic" in names
        assert "ZZTest garlic powder" in names

    def test_search_requires_query(self, test_client, authenticated_user):
        response = test_client.get("/ingredients/search")

        assert response.status_code == 422

    def test_search_requires_auth(self, test_client):
        response = test_client.get("/ingredients/search", params={"q": "potato"})

        assert response.status_code in (401, 403)
