"""Seed recipes from the scraping output CSV into the database.

Links each recipe ingredient to a taxonomy ingredient by matching its words against
canonical_name and aliases (see _match_ingredient). Idempotent: re-running skips existing recipes
(matched by title). Pass --recreate to update existing recipes in place.

Requires seed_taxonomy to have been run first.

Usage inside Docker:
    python scripts/seed_recipes.py
    python scripts/seed_recipes.py --recreate
"""

import csv
import html
import re
import sys
import unicodedata
from collections.abc import Iterable
from pathlib import Path

from sqlalchemy import delete, select, text

sys.path.insert(0, str(Path(__file__).parent.parent))

from database import SessionLocal
from models.ingredient import Ingredient
from models.recipe import Recipe
from models.recipe_ingredient import RecipeIngredient

RECIPES_CSV = Path(__file__).resolve().parent.parent / "data" / "raw" / "foodrecipes" / "v1_recipe_scraping_output.csv"


def _singular(word: str) -> str:
    """Rough singular form, so "tomatoes" and "tomato" compare equal. Both sides go through it."""
    if len(word) > 3 and word.endswith(("ches", "shes", "sses", "xes", "zes")):
        return word[:-2]
    if len(word) > 3 and word.endswith("s") and not word.endswith(("ss", "us", "is")):
        word = word[:-1]
    if word.endswith("ie"):
        return word[:-2] + "y"
    if word.endswith("oe"):
        return word[:-1]
    return word


def _words(s: str) -> tuple[str, ...]:
    """Lowercase words with accents and punctuation dropped: "Jalapeños," -> ("jalapeno",)."""
    plain = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return tuple(_singular(w) for w in re.findall(r"[a-z0-9]+", plain))


def _lookup_from(named: Iterable[tuple[str, object]]) -> dict[tuple[str, ...], object]:
    """Map each name's words to its ingredient. The first ingredient to claim a name keeps it."""
    lookup = {}
    for name, ingredient in named:
        key = _words(name)
        if key:
            lookup.setdefault(key, ingredient)
    return lookup


def _build_ingredient_lookup(db) -> dict[tuple[str, ...], Ingredient]:
    """Build a lookup from the words of each canonical name and alias to its Ingredient row."""
    ingredients = db.execute(select(Ingredient).order_by(Ingredient.slug)).scalars().all()
    canonical = [(ing.canonical_name, ing) for ing in ingredients]
    aliases = [(alias, ing) for ing in ingredients for alias in ing.aliases or []]
    return _lookup_from(canonical + aliases)


def _match_ingredient(raw_name: str, lookup: dict):
    """Match a recipe's ingredient text to a taxonomy ingredient, or None.

    Names match on whole words only, so "kale" is not "ale" and "eggplants" is not "eggs".
    When several names appear, the one ending last wins (the noun comes last in English:
    "apple cider vinegar" is vinegar), then the longest ("creamy peanut butter" is peanut
    butter, not butter).
    """
    words = _words(raw_name)
    best, best_rank = None, None
    for start in range(len(words)):
        for end in range(len(words), start, -1):
            ingredient = lookup.get(words[start:end])
            if ingredient is not None:
                rank = (end, end - start)
                if best_rank is None or rank > best_rank:
                    best, best_rank = ingredient, rank
                break
    return best


def _parse_ingredients(raw: str) -> list[str]:
    """Split the comma-separated ingredient string from the CSV."""
    if not raw:
        return []
    return [s.strip() for s in raw.split(",") if s.strip()]


def _read_time(row) -> int | None:
    """Read time from CSV — supports both 'minutes' (new) and 'total_minutes' (old) column names."""
    return _optional_int(row.get("minutes")) or _optional_int(row.get("total_minutes"))


def _upsert_recipe(db, recipe, raw_ingredients, raw_quantities, lookup):
    """Set recipe ingredient join rows, clearing any old ones first."""
    db.execute(delete(RecipeIngredient).where(RecipeIngredient.recipe_id == recipe.id))
    db.flush()
    for i, raw_name in enumerate(raw_ingredients):
        matched = _match_ingredient(raw_name, lookup)
        qty = raw_quantities[i] if i < len(raw_quantities) else None
        ri = RecipeIngredient(
            recipe_id=recipe.id,
            ingredient_id=matched.id if matched else None,
            raw_name=raw_name,
            quantity=qty,
        )
        db.add(ri)


def seed(db, *, recreate: bool = False) -> dict[str, int]:
    """Insert recipes from CSV. Skips duplicates by title unless recreate=True."""
    db.execute(text("SELECT pg_advisory_xact_lock(hashtext('seed_recipes'))"))

    rows = []
    with open(RECIPES_CSV, newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))

    lookup = _build_ingredient_lookup(db)

    created = 0
    updated = 0
    skipped = 0

    for row in rows:
        title = html.unescape(row["name"].strip())
        existing = db.execute(select(Recipe).where(Recipe.title == title)).scalar_one_or_none()

        raw_ingredients = _parse_ingredients(row.get("ingredients", ""))
        raw_quantities = _parse_quantities(row.get("quantities", ""))

        if existing and recreate:
            existing.total_minutes = _read_time(row)
            existing.servings = _optional_int(row.get("servings"))
            existing.meal_type = row.get("meal_type", "").strip() or None
            existing.ingredients = [{"name": ing} for ing in raw_ingredients]
            existing.steps = _parse_steps(row.get("steps", ""))
            existing.source_url = row.get("url", "").strip() or None
            db.flush()
            _upsert_recipe(db, existing, raw_ingredients, raw_quantities, lookup)
            updated += 1
            continue

        if existing:
            skipped += 1
            continue

        recipe = Recipe(
            title=title,
            total_minutes=_read_time(row),
            servings=_optional_int(row.get("servings")),
            meal_type=row.get("meal_type", "").strip() or None,
            ingredients=[{"name": ing} for ing in raw_ingredients],
            steps=_parse_steps(row.get("steps", "")),
            source_url=row.get("url", "").strip() or None,
        )
        db.add(recipe)
        db.flush()
        _upsert_recipe(db, recipe, raw_ingredients, raw_quantities, lookup)
        created += 1

    return {"created": created, "updated": updated, "skipped": skipped}


def _optional_int(value) -> int | None:
    if not value:
        return None
    try:
        return int(float(value))
    except (ValueError, TypeError):
        return None


def _parse_quantities(raw: str) -> list[str | None]:
    """Split the comma-separated quantities string, preserving empty positions as None."""
    if not raw:
        return []
    return [s.strip() or None for s in raw.split(",")]


def _parse_steps(raw: str) -> list[str]:
    """Parse steps field — uses || as delimiter from the scraping output."""
    if not raw:
        return []
    return [s.strip() for s in raw.split("||") if s.strip()]


def main():
    if not RECIPES_CSV.exists():
        print(f"Recipe CSV not found at {RECIPES_CSV}")
        print("Run the scraping script first, or place the CSV at the expected path.")
        sys.exit(1)

    recreate = "--recreate" in sys.argv
    print(f"Seeding recipes{' (recreate mode)' if recreate else ''}...")
    with SessionLocal.begin() as db:
        counts = seed(db, recreate=recreate)
    print(f"  Created: {counts['created']}, Updated: {counts['updated']}, Skipped: {counts['skipped']}")
    print("Done.")


if __name__ == "__main__":
    main()
