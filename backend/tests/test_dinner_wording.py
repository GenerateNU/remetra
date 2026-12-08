"""Tonight's dinner never says why it was chosen. Pure functions, no database."""

import pytest

from schemas.recipe import Recipe, RecipeIngredient
from services.dinner_service import meal_type_mentions


def _recipe(title: str, *steps: str) -> Recipe:
    return Recipe(
        title=title,
        ingredients=[RecipeIngredient(name="white rice", quantity="1 cup")],
        steps=list(steps) or ["Cook."],
        servings=1,
    )


@pytest.mark.parametrize(
    "title",
    [
        "Exploratory Test Dish",
        "Explore Dinner",
        "Re-check Rice Bowl",
        "Recheck Supper",
        "Rest Day Soup",
        "Experimental Stew",
    ],
)
def test_a_title_that_names_the_meal_type_fails(title):
    assert meal_type_mentions(_recipe(title)) == [f'title "{title}"']


@pytest.mark.parametrize(
    "title",
    ["Zesty Citrus Tequila Glazed Chicken", "Restorative Ginger Broth", "Forest Mushroom Risotto", "Testaroli Pesto"],
)
def test_an_ordinary_title_passes(title):
    assert meal_type_mentions(_recipe(title)) == []


def test_a_step_that_names_the_meal_type_fails():
    recipe = _recipe("Lemon Chicken", "Sear the chicken.", "Serve immediately as an exploratory shot.")

    assert meal_type_mentions(recipe) == ['step "Serve immediately as an exploratory shot."']


def test_ordinary_cooking_words_in_steps_pass():
    recipe = _recipe(
        "Lemon Chicken",
        "Let the chicken rest for 5 minutes.",
        "Test the center with a thermometer.",
        "Recheck the seasoning before serving.",
    )

    assert meal_type_mentions(recipe) == []
