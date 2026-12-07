"""Tests for IngredientRepository."""

from models.ingredient import Ingredient
from repositories.ingredient_repository import IngredientRepository


def test_get_names_and_aliases_returns_sorted_taxonomy(db_session):
    """Every ingredient comes back as (canonical_name, aliases), ordered by name."""
    db_session.add_all(
        [
            Ingredient(slug="zz-test-potato", canonical_name="zz test potato", aliases=["zz fries"]),
            Ingredient(slug="aa-test-beef", canonical_name="aa test beef", aliases=None),
        ]
    )
    db_session.flush()

    rows = IngredientRepository().get_names_and_aliases(db_session)

    names = [name for name, _ in rows]
    assert names.index("aa test beef") < names.index("zz test potato")
    assert ("aa test beef", []) in rows
    assert ("zz test potato", ["zz fries"]) in rows
