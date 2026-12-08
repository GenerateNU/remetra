"""Ask Gemini for one dinner from a chosen set of components. The recipe is not stored."""

import json
import logging
import os
import re
from typing import Sequence

from google import genai
from google.genai import types

from schemas.recipe import Recipe, RecipeIngredient
from services.meal_selector import MealSelection, MealType

logger = logging.getLogger(__name__)

MAX_AVOID_LABELS = 50
MAX_LABEL_LENGTH = 60

# A recipe with several steps runs longer than a chat reply. Kept loose so a reply cut off mid-JSON fails rarely.
MAX_OUTPUT_TOKENS = 2048

# How long to wait for Gemini before giving up, in milliseconds. A hung call must not stall the nightly pass.
GEMINI_TIMEOUT_MS = 30_000

MODEL = "gemini-3.5-flash-lite"


class RecipeError(Exception):
    """Gemini failed, or the reply was not a recipe."""


class RecipeGenerator:
    """Builds the meal prompt and parses the structured reply. No database access."""

    def __init__(self, client=None):
        self._client = client

    @property
    def client(self):
        """The Gemini client, created on the first call so constructing the generator does not need a key."""
        if self._client is None:
            self._client = genai.Client(
                api_key=os.getenv("GEMINI_API_KEY"),
                http_options=types.HttpOptions(timeout=GEMINI_TIMEOUT_MS),
            )
        return self._client

    def generate(self, selection: MealSelection, avoid: list[str], names: Sequence[str] = ()) -> Recipe:
        """Write one serving of dinner from the selection. Raises RecipeError when the reply is unusable.

        `names` are the taxonomy's ingredient names, for the recipe to name its ingredients with.
        """
        try:
            response = self.client.models.generate_content(
                model=MODEL,
                contents=build_prompt(selection, avoid, names),
                config={
                    "response_mime_type": "application/json",
                    "max_output_tokens": MAX_OUTPUT_TOKENS,
                },
            )
            return Recipe.model_validate(json.loads(response.text))
        except (json.JSONDecodeError, ValueError, TypeError) as e:
            logger.error("Failed to parse recipe response: %s", e)
            raise RecipeError("Could not understand the recipe response") from e
        except Exception as e:
            logger.error("Recipe call failed: %s", e)
            raise RecipeError("Recipe service is unavailable") from e


def build_prompt(selection: MealSelection, avoid: list[str], names: Sequence[str] = ()) -> str:
    """The full request: meal type, components, foods to leave out, ingredient names, and the JSON shape."""
    lines = [
        _purpose(selection),
        "",
        "Use these components. Do not feature any component that is not in this list:",
    ]
    for chosen in selection.components:
        component = chosen.component
        definition = component.definition or "No definition."
        lines.append(f"- {component.display_name}: {definition} {_exposure(chosen.min_exposure)}")
    lines.append("")
    labels = _clean_labels(avoid)
    if labels:
        lines.append("Do not use these foods: " + ", ".join(labels) + ".")
    else:
        lines.append("The user has no foods to leave out.")
    lines.append("Write one serving of dinner.")
    lines.append(
        "Name the dish and write the steps as a cookbook would. The title and steps must never mention "
        "rest, re-check, explore, testing or experiments."
    )
    if names:
        lines.append(
            "Use only these foods, and name each ingredient exactly as it is spelled here: " + ", ".join(names) + "."
        )
    lines.extend(
        [
            "Put the amount and any preparation in quantity, never in name: "
            'name "garlic" with quantity "2 cloves, minced", not name "2 garlic cloves, minced".',
            "",
            "Return ONLY valid JSON with no markdown or explanation:",
            "{",
            '  "title": "dish name",',
            '  "ingredients": [{"name": "ingredient", "quantity": "amount"}],',
            '  "steps": ["step one"],',
            '  "servings": 1,',
            '  "total_minutes": 30,',
            '  "effort": "Easy, Medium or Hard"',
            "}",
        ]
    )
    return "\n".join(lines)


def use_taxonomy_names(recipe: Recipe, taxonomy: Sequence[tuple[str, list[str]]]) -> Recipe:
    """The recipe with each ingredient written as an alias renamed to its taxonomy name.

    The nightly update counts an ingredient only by its exact taxonomy name, so "garlic cloves" would count for
    nothing while "garlic" counts. A name that is no taxonomy name or alias is kept as written and logged.
    """
    lookup: dict[str, str] = {}
    for name, aliases in taxonomy:
        lookup[name.lower()] = name
        for alias in aliases:
            lookup.setdefault(alias.lower(), name)
    if not lookup:
        return recipe
    ingredients = [
        RecipeIngredient(name=lookup.get(item.name.strip().lower(), item.name), quantity=item.quantity)
        for item in recipe.ingredients
    ]
    unknown = [item.name for item in ingredients if item.name.lower() not in lookup]
    if unknown:
        logger.info("recipe ingredients outside the taxonomy: %s", ", ".join(unknown))
    return recipe.model_copy(update={"ingredients": ingredients})


def _clean_labels(avoid: list[str]) -> list[str]:
    """Avoid labels as plain short text: control characters and extra spaces removed, length and count capped."""
    cleaned = (re.sub(r"\s+", " ", re.sub(r"[^\w\s,'&()/-]", "", label)).strip()[:MAX_LABEL_LENGTH] for label in avoid)
    return [label for label in cleaned if label][:MAX_AVOID_LABELS]


def _purpose(selection: MealSelection) -> str:
    """One sentence naming the meal type and what it is for."""
    if selection.meal_type is MealType.REST:
        return "This is a rest dinner, a quiet meal while recent symptoms settle."
    if selection.meal_type is MealType.RECHECK:
        target = next(chosen.component for chosen in selection.components if chosen.component.id == selection.target_id)
        return (
            f"This is a re-check dinner, to include {target.display_name} "
            "in a large amount and keep every other component low-confidence."
        )
    return "This is an explore dinner, to try the least-tested components."


def _exposure(min_exposure: float | None) -> str:
    """The amount the recipe should use, or no minimum for rest components and re-check fillers."""
    if min_exposure is None:
        return "No minimum amount."
    return f"Include enough for an exposure of at least {min_exposure:.2f}."
