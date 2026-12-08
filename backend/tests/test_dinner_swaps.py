"""Kitchen swaps for tonight's dinner. Pure functions, no database."""

from schemas.recipe import Recipe, RecipeIngredient
from services.dinner_service import _target_slug, kitchen_swaps
from services.meal_selector import ChosenComponent, MealSelection, MealType, SelectorComponent


def _recipe(*names: str) -> Recipe:
    return Recipe(
        title="Stir fry",
        ingredients=[RecipeIngredient(name=name, quantity="1") for name in names],
        steps=["Cook."],
        servings=1,
    )


def _component(slug: str) -> SelectorComponent:
    return SelectorComponent(id=f"id-{slug}", slug=slug, display_name=slug, definition="", q=0.7, n=3)


def test_swaps_match_ingredient_names_as_the_model_writes_them():
    """A swap keeps the recipe's own name, so the app can match it exactly."""
    swaps = kitchen_swaps(_recipe("2 Garlic cloves, minced", "Low-sodium soy sauce", "Yellow onion", "Rice"))

    assert [(s.ingredient, s.swap) for s in swaps] == [
        ("2 Garlic cloves, minced", "Garlic-infused oil"),
        ("Low-sodium soy sauce", "Tamari"),
        ("Yellow onion", "Green onion tops"),
    ]
    assert swaps[0].note == "Same flavor, cooked into the oil"


def test_an_ingredient_that_is_already_the_swap_gets_none():
    assert kitchen_swaps(_recipe("Garlic-infused oil", "Tamari", "Green onion tops", "Gluten-free soy sauce")) == []


def test_one_swap_per_ingredient():
    swaps = kitchen_swaps(_recipe("Garlic and onion paste"))

    assert [s.swap for s in swaps] == ["Garlic-infused oil"]


def test_a_recheck_keeps_its_target():
    """Re-checking garlic and onion: their swaps would take the target out, so only the soy sauce swap is left."""
    swaps = kitchen_swaps(_recipe("Garlic", "Onion", "Soy sauce"), keep="fructans_allium")

    assert [s.swap for s in swaps] == ["Tamari"]


def test_target_slug_is_the_recheck_target_only():
    allium, rice = _component("fructans_allium"), _component("rice")
    recheck = MealSelection(MealType.RECHECK, [ChosenComponent(rice, None), ChosenComponent(allium, 0.7)], allium.id)
    rest = MealSelection(MealType.REST, [ChosenComponent(rice, None)], None)
    missing = MealSelection(MealType.RECHECK, [ChosenComponent(rice, None)], "id-gone")

    assert _target_slug(recheck) == "fructans_allium"
    assert _target_slug(rest) is None
    assert _target_slug(missing) is None
