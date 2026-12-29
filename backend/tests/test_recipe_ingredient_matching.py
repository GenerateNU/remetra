"""Recipe ingredients must link to the right taxonomy ingredient.

The Cookbook's avoid filter, the meal plan check and the trigger flags only see recipe
ingredients that matched one, so a wrong or missing match can show a peanut recipe to
someone avoiding peanuts. These tests read the shipped data files; no database needed.
"""

import csv
from collections import defaultdict

import pytest

from scripts.seed_recipes import RECIPES_CSV, _lookup_from, _match_ingredient, _parse_ingredients, _words
from scripts.seed_taxonomy import INGREDIENTS_CSV, _split

# Recipe ingredients that may stay unmatched: none of them carries an allergen or a
# tracked trigger. Anything else unmatched fails, so add it to the taxonomy instead.
HARMLESS_UNMATCHED = {
    "amchoor powder",
    "boiling water",
    "cabbage",
    "canola oil",
    "chives",
    "cilantro",
    "cold water",
    "dried marjoram",
    "dried oregano",
    "fresh cilantro",
    "fresh herb",
    "fresh oregano",
    "green cabbage",
    "kale",
    "marjoram",
    "nutmeg",
    "oregano",
    "pepper",
    "poppy seeds",
    "saffron",
    "water",
}


def _taxonomy_rows() -> list[dict]:
    with open(INGREDIENTS_CSV, newline="", encoding="utf-8") as f:
        return sorted(csv.DictReader(f), key=lambda row: row["id"])


def _lookup() -> dict:
    """Same order as _build_ingredient_lookup: every canonical name, then aliases, by slug."""
    rows = _taxonomy_rows()
    canonical = [(row["canonical_name"], row["id"]) for row in rows]
    aliases = [(alias, row["id"]) for row in rows for alias in _split(row["aliases"])]
    return _lookup_from(canonical + aliases)


def _recipe_ingredient_names() -> set[str]:
    with open(RECIPES_CSV, newline="", encoding="utf-8") as f:
        return {name.lower() for row in csv.DictReader(f) for name in _parse_ingredients(row.get("ingredients") or "")}


@pytest.mark.parametrize(
    "raw_name, slug",
    [
        # Whole words only: these used to match a name hidden inside another word.
        ("creamy peanut butter", "peanut_butter"),
        ("eggplants", "eggplant"),
        ("ground ginger", "fresh_ginger"),
        ("crushed pineapple", "pineapple"),
        ("corned beef brisket", "beef"),
        ("peppercorn", "black_pepper"),
        ("cornflour", "cornstarch"),
        ("kale", None),
        ("water", None),
        ("poppy seeds", None),
        # The noun at the end decides.
        ("apple cider vinegar", "vinegar"),
        ("corn tortilla chips", "corn_tortillas"),
        ("unsweetened coconut milk", "coconut_milk"),
        ("splenda sugar substitute", "sucralose"),
        ("jalapeno pepper", "jalapeno"),
        ("baking soda", "baking_soda"),
        ("sugar", "sugar"),
        # Plurals, accents and punctuation.
        ("Jalapeños", "jalapeno"),
        ("half-and-half", "half_and_half"),
        ("red capsicums", "bell_pepper"),
        ("plum tomatoes", "tomato"),
        # Names that went unmatched before, each hiding an allergen or a trigger.
        ("pine nuts", "pine_nuts"),
        ("hoisin sauce", "hoisin_sauce"),
        ("wonton wrappers", "wonton_wrappers"),
        ("linguine", "pasta"),
        ("tabasco sauce", "hot_sauce"),
        ("chipotle pepper", "chili_pepper"),
        ("red curry paste", "red_curry_paste"),
        ("smoked kielbasa", "sausage"),
    ],
)
def test_recipe_ingredient_matches(raw_name, slug):
    assert _match_ingredient(raw_name, _lookup()) == slug


def test_every_recipe_ingredient_matches_or_is_known_harmless():
    lookup = _lookup()
    unmatched = {name for name in _recipe_ingredient_names() if _match_ingredient(name, lookup) is None}

    assert unmatched <= HARMLESS_UNMATCHED, f"add these to the taxonomy: {sorted(unmatched - HARMLESS_UNMATCHED)}"


def test_harmless_list_has_no_names_that_now_match():
    lookup = _lookup()
    matched = {name for name in HARMLESS_UNMATCHED if _match_ingredient(name, lookup) is not None}

    assert not matched, f"remove these from HARMLESS_UNMATCHED: {sorted(matched)}"


def test_no_name_belongs_to_two_ingredients():
    canonical = {_words(row["canonical_name"]): row["id"] for row in _taxonomy_rows()}
    claims = defaultdict(set)
    for row in _taxonomy_rows():
        for name in [row["canonical_name"], *_split(row["aliases"])]:
            claims[_words(name)].add(row["id"])

    # A canonical name beats an alias, so that clash is settled; any other clash isn't.
    clashes = {name: ids for name, ids in claims.items() if len(ids) > 1 and name not in canonical}

    assert not clashes
