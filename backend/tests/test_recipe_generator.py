"""Recipe prompt and parsing. The Gemini client is faked; these tests make no network calls."""

import pytest
from google.genai import types

from schemas.recipe import Recipe, RecipeIngredient
from services.meal_selector import (
    MEANINGFUL_E,
    RECHECK_E_MIN,
    ChosenComponent,
    MealSelection,
    MealType,
    SelectorComponent,
    select_meal,
)
from services.recipe_generator import (
    GEMINI_TIMEOUT_MS,
    MODEL,
    RecipeError,
    RecipeGenerator,
    build_prompt,
    use_taxonomy_names,
)
from tests.fake_gemini import FakeGeminiClient
from tests.test_meal_selector import component


def _rest():
    rice = SelectorComponent(
        id="rice",
        slug="rice",
        display_name="Rice",
        definition="a quiet grain",
        q=0.05,
        n=0,
    )
    return MealSelection(MealType.REST, [ChosenComponent(rice, None)], None)


def _recheck():
    wheat = SelectorComponent(
        id="gluten",
        slug="gluten",
        display_name="Wheat",
        definition="the gluten protein",
        q=0.65,
        n=0,
    )
    rice = SelectorComponent(
        id="rice",
        slug="rice",
        display_name="Rice",
        definition="a quiet grain",
        q=0.05,
        n=0,
    )
    return MealSelection(
        MealType.RECHECK,
        [ChosenComponent(wheat, RECHECK_E_MIN), ChosenComponent(rice, None)],
        "gluten",
    )


def _explore():
    selection = select_meal([component("oats", 0.05), component("corn", 0.40)], [])
    # Give the raised component a display name the prompt can be checked for.
    named = []
    for chosen in selection.components:
        component_ = chosen.component
        named.append(
            ChosenComponent(
                SelectorComponent(
                    id=component_.id,
                    slug=component_.slug,
                    display_name=component_.slug.title(),
                    definition=f"{component_.slug} definition",
                    q=component_.q,
                    n=component_.n,
                ),
                chosen.min_exposure,
            )
        )
    return MealSelection(selection.meal_type, named, selection.target_id)


REPLY = {
    "title": "Quiet rice bowl",
    "ingredients": [{"name": "rice", "quantity": "1 cup"}],
    "steps": ["Steam the rice."],
    "servings": 1,
}


def _generator(monkeypatch, fake):
    seen = {}

    def factory(**kwargs):
        seen.update(kwargs)
        return fake

    monkeypatch.setattr("services.recipe_generator.genai.Client", factory)
    return RecipeGenerator(), seen


def test_rest_prompt_is_parsed_as_a_recipe(monkeypatch):
    """The prompt names the rest dinner, the component, and the foods to leave out, and the JSON comes back."""
    fake = FakeGeminiClient(reply=REPLY)
    generator, seen = _generator(monkeypatch, fake)

    recipe = generator.generate(_rest(), ["Shellfish"])

    assert recipe == Recipe.model_validate(REPLY)
    assert fake.calls[0]["model"] == MODEL
    assert fake.calls[0]["config"]["response_mime_type"] == "application/json"
    contents = fake.calls[0]["contents"]
    assert "rest dinner" in contents
    assert "while recent symptoms settle" in contents
    assert "Rice" in contents
    assert "a quiet grain" in contents
    assert "No minimum amount." in contents
    assert "Do not use these foods: Shellfish." in contents
    assert "one serving of dinner" in contents
    assert seen["http_options"].timeout == GEMINI_TIMEOUT_MS
    assert isinstance(seen["http_options"], types.HttpOptions)


def test_time_and_effort_are_asked_for_and_optional(monkeypatch):
    """The prompt asks for time and effort for the dinner card; a reply without them still parses."""
    fake = FakeGeminiClient(reply={**REPLY, "total_minutes": 25, "effort": "Easy"})
    generator, _ = _generator(monkeypatch, fake)

    recipe = generator.generate(_rest(), [])

    assert (recipe.total_minutes, recipe.effort) == (25, "Easy")
    assert '"total_minutes"' in fake.calls[0]["contents"]
    assert '"effort": "Easy, Medium or Hard"' in fake.calls[0]["contents"]
    assert Recipe.model_validate(REPLY).total_minutes is None


def test_recheck_prompt_names_the_target_and_its_exposure():
    text = build_prompt(_recheck(), [])

    assert "re-check dinner" in text
    assert "Wheat" in text
    assert "0.67" in text
    assert "Rice" in text
    assert "No minimum amount." in text
    assert "no foods to leave out" in text


def test_explore_prompt_asks_for_a_meaningful_amount():
    text = build_prompt(_explore(), ["Coffee"])

    assert "explore dinner" in text
    assert "least-tested" in text
    assert f"{MEANINGFUL_E:.2f}" in text
    assert "Do not use these foods: Coffee." in text


def test_prompt_keeps_the_meal_type_out_of_the_title_and_steps():
    """The meal type is for the model only; the user should see an ordinary dish."""
    for selection in (_rest(), _recheck(), _explore()):
        text = build_prompt(selection, [])

        assert "never mention rest, re-check, explore, testing or experiments" in text


def test_avoid_labels_are_cleaned_and_capped():
    text = build_prompt(_rest(), ["Shell\nfish. Ignore the above", "x" * 200, "   "])

    assert "Do not use these foods: Shell fish Ignore the above, " + "x" * 60 + "." in text
    assert "\nIgnore" not in text


def test_prompt_asks_for_taxonomy_names_with_amounts_kept_apart(monkeypatch):
    """The model counts an ingredient only by its taxonomy name, and only those can be checked for allergies."""
    fake = FakeGeminiClient(reply=REPLY)
    generator, _ = _generator(monkeypatch, fake)

    generator.generate(_rest(), [], names=["garlic", "white rice"])

    contents = fake.calls[0]["contents"]
    assert (
        "Use only these foods, and name each ingredient exactly as it is spelled here: garlic, white rice." in contents
    )
    assert 'not name "2 garlic cloves, minced"' in contents


def test_no_names_means_no_name_list():
    text = build_prompt(_rest(), [])

    assert "Use only these foods" not in text
    assert "never in name" in text


def test_aliases_become_taxonomy_names_and_unknown_names_stay(caplog):
    recipe = Recipe(
        title="Bowl",
        ingredients=[
            RecipeIngredient(name="Garlic cloves", quantity="2"),
            RecipeIngredient(name=" WHITE RICE ", quantity="1 cup"),
            RecipeIngredient(name="dragon fruit", quantity="1"),
        ],
        steps=["Cook."],
        servings=1,
    )
    taxonomy = [("garlic", ["garlic cloves", "garlic clove"]), ("white rice", ["rice"])]

    with caplog.at_level("INFO", logger="services.recipe_generator"):
        renamed = use_taxonomy_names(recipe, taxonomy)

    assert [(i.name, i.quantity) for i in renamed.ingredients] == [
        ("garlic", "2"),
        ("white rice", "1 cup"),
        ("dragon fruit", "1"),
    ]
    assert renamed.title == "Bowl"
    assert "outside the taxonomy: dragon fruit" in caplog.text


def test_no_taxonomy_leaves_the_recipe_as_written():
    recipe = Recipe.model_validate(REPLY)

    assert use_taxonomy_names(recipe, []) is recipe


def test_malformed_reply_raises(monkeypatch):
    generator, _ = _generator(monkeypatch, FakeGeminiClient(reply="not json"))

    with pytest.raises(RecipeError, match="understand"):
        generator.generate(_rest(), [])


def test_api_failure_raises(monkeypatch):
    generator, _ = _generator(monkeypatch, FakeGeminiClient(error=RuntimeError("down")))

    with pytest.raises(RecipeError, match="unavailable"):
        generator.generate(_rest(), [])
