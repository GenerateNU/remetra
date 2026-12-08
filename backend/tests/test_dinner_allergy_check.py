"""The allergy check on tonight's dinner, and swaps to avoided foods. Pure functions, no database."""

from schemas.recipe import Recipe, RecipeIngredient
from services.dinner_service import kitchen_swaps, recipe_problems

KNOWN = {"white rice", "peanuts", "garlic"}
AVOIDED = frozenset({"peanuts"})


def _recipe(*names: str) -> Recipe:
    return Recipe(
        title="Dinner",
        ingredients=[RecipeIngredient(name=name, quantity="1") for name in names],
        steps=["Cook."],
        servings=1,
    )


def test_a_recipe_with_nothing_avoided_is_safe():
    assert recipe_problems(_recipe("White rice", "garlic"), KNOWN, AVOIDED) == []


def test_an_avoided_food_fails():
    assert recipe_problems(_recipe("garlic", "Peanuts"), KNOWN, AVOIDED) == ["Peanuts (avoided)"]


def test_a_food_the_taxonomy_doesnt_know_fails_because_it_cant_be_checked():
    assert recipe_problems(_recipe("pesto"), KNOWN, AVOIDED) == ["pesto (not in the food list, so it can't be checked)"]


def test_a_swap_to_an_avoided_food_is_never_offered():
    assert [s.swap for s in kitchen_swaps(_recipe("garlic"))] == ["Garlic-infused oil"]
    assert kitchen_swaps(_recipe("garlic"), avoided=frozenset({"garlic-infused oil"})) == []
