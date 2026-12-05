"""Test helpers for loading the real taxonomy into the test database, which starts with none."""

import yaml

from models.component import Component
from models.ingredient import Ingredient
from models.ingredient_component import IngredientComponent
from repositories.family_confidence_repository import FamilyConfidenceRepository
from services.onboarding_service import CONDITION_FILE

COMPONENTS_FILE = CONDITION_FILE.parent / "components.yaml"


def load_components(db) -> list[Component]:
    """Load the 40 taxonomy components, unless they are already there."""
    repo = FamilyConfidenceRepository()
    existing = repo.get_all_components(db)
    if existing:
        return existing

    columns = set(Component.__table__.columns.keys())
    with open(COMPONENTS_FILE) as f:
        entries = yaml.safe_load(f)["components"]
    for entry in entries:
        values = {k: v for k, v in entry.items() if k != "id" and k in columns}
        db.add(Component(slug=entry["id"], **values))
    db.flush()
    return repo.get_all_components(db)


def add_flour(db, components: list[Component]) -> Ingredient:
    """A taxonomy entry for created_food's "flour" (gluten, level 3), so its meals move confidences."""
    gluten = next(c for c in components if c.slug == "gluten")
    ingredient = Ingredient(slug="test_flour", canonical_name="flour")
    db.add(ingredient)
    db.flush()
    db.add(
        IngredientComponent(
            ingredient_id=ingredient.id, component_id=gluten.id, concentration_level=3, confidence="high"
        )
    )
    db.flush()
    return ingredient
