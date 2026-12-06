"""Integration tests for scripts/seed_taxonomy.py.

The seed runs on every container start, so a second run must keep the ingredient and component rows that
user rows point at, while still applying edits and removals from the data files.
"""

import csv

import pytest
import yaml
from sqlalchemy import delete, select

from models.component import Component
from models.ingredient import Ingredient
from models.ingredient_component import IngredientComponent
from models.user import User
from models.user_component_confidence import UserComponentConfidence
from models.user_ingredient import IngredientPreference, UserIngredient
from scripts import seed_taxonomy

USERNAME = "testuser"


def _ingredient(slug: str, canonical_name: str, aliases: str = "") -> dict:
    return {
        "id": slug,
        "canonical_name": canonical_name,
        "aliases": aliases,
        "std_serving_g": "",
        "fat_g_per_100g": "",
        "fiber_g_per_100g": "",
        "elimination_base": "false",
        "mapping_confidence": "high",
        "notes": "",
    }


def _component(slug: str, display_name: str) -> dict:
    return {
        "id": slug,
        "display_name": display_name,
        "category": "fodmap",
        "inclusion_confidence": "high",
        "prior_tier": "high",
    }


def _mapping(ingredient: str, component: str, level: int) -> dict:
    return {
        "ingredient_id": ingredient,
        "component": component,
        "concentration_level": str(level),
        "confidence": "high",
        "rationale": "",
        "source": "",
        "concentration_basis": "",
        "notes": "",
    }


INGREDIENTS = [
    _ingredient("wheat_bread", "wheat bread"),
    _ingredient("milk", "milk"),
    _ingredient("rye_bread", "rye bread"),
]
COMPONENTS = [
    _component("gluten", "Gluten"),
    _component("lactose", "Lactose"),
    _component("fructans_grain", "Grain fructans"),
]
MAPPINGS = [
    _mapping("wheat_bread", "gluten", 3),
    _mapping("milk", "lactose", 3),
    _mapping("rye_bread", "gluten", 2),
    _mapping("rye_bread", "fructans_grain", 3),
]


def _write_csv(path, rows: list[dict]) -> None:
    with open(path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)


@pytest.fixture
def username(db_session):
    """An existing user, starting from empty taxonomy tables (rolled back after the test)."""
    for model in (IngredientComponent, Ingredient, Component):
        db_session.execute(delete(model))
    if db_session.get(User, USERNAME) is None:
        db_session.add(User(username=USERNAME, email="test@example.com"))
        db_session.flush()
    return USERNAME


@pytest.fixture
def write_taxonomy(tmp_path, monkeypatch):
    """Point seed() at data files in tmp_path. Returns a function that (re)writes them."""
    ingredients_csv = tmp_path / "ingredients.csv"
    components_yaml = tmp_path / "components.yaml"
    mappings_csv = tmp_path / "ingredient_components.csv"
    monkeypatch.setattr(seed_taxonomy, "INGREDIENTS_CSV", ingredients_csv)
    monkeypatch.setattr(seed_taxonomy, "COMPONENTS_YAML", components_yaml)
    monkeypatch.setattr(seed_taxonomy, "INGREDIENT_COMPONENTS_CSV", mappings_csv)

    def write(ingredients: list[dict], components: list[dict], mappings: list[dict]) -> None:
        _write_csv(ingredients_csv, ingredients)
        components_yaml.write_text(yaml.safe_dump({"components": components}))
        _write_csv(mappings_csv, mappings)

    return write


@pytest.fixture
def seeded(db_session, username, write_taxonomy):
    """The base taxonomy files, seeded once."""
    write_taxonomy(INGREDIENTS, COMPONENTS, MAPPINGS)
    seed_taxonomy.seed(db_session)


def _id(db_session, model, slug: str):
    return db_session.scalar(select(model.id).where(model.slug == slug))


def _slugs(db_session, model) -> set[str]:
    return set(db_session.scalars(select(model.slug)))


def _add_confidence(db_session, component_id, gi_log_odds: float = 0.0) -> None:
    db_session.add(
        UserComponentConfidence(
            username=USERNAME,
            component_id=component_id,
            gi_log_odds=gi_log_odds,
            skin_log_odds=0.0,
            head_log_odds=0.0,
        )
    )


def _add_user_ingredient(db_session, ingredient_id, preference: IngredientPreference) -> None:
    db_session.add(UserIngredient(username=USERNAME, ingredient_id=ingredient_id, preference=preference))


def _confidences(db_session) -> list[tuple]:
    query = select(UserComponentConfidence.component_id, UserComponentConfidence.gi_log_odds).where(
        UserComponentConfidence.username == USERNAME
    )
    return db_session.execute(query).all()


def _user_ingredients(db_session) -> list[tuple]:
    query = select(UserIngredient.ingredient_id, UserIngredient.preference).where(UserIngredient.username == USERNAME)
    return db_session.execute(query).all()


class TestReseedKeepsUserRows:
    def test_user_component_confidences_survive_a_reseed(self, db_session, seeded):
        # Arrange
        gluten_id = _id(db_session, Component, "gluten")
        _add_confidence(db_session, gluten_id, gi_log_odds=1.25)
        db_session.flush()

        # Act
        seed_taxonomy.seed(db_session)

        # Assert
        assert _id(db_session, Component, "gluten") == gluten_id
        assert _confidences(db_session) == [(gluten_id, 1.25)]

    def test_user_ingredients_survive_a_reseed(self, db_session, seeded):
        # Arrange
        milk_id = _id(db_session, Ingredient, "milk")
        _add_user_ingredient(db_session, milk_id, IngredientPreference.SUSPECT)
        db_session.flush()

        # Act
        seed_taxonomy.seed(db_session)

        # Assert
        assert _id(db_session, Ingredient, "milk") == milk_id
        assert _user_ingredients(db_session) == [(milk_id, IngredientPreference.SUSPECT)]

    def test_shipped_taxonomy_reseeds_without_losing_user_rows(self, db_session, username):
        # Arrange: the real data files, seeded the way scripts/start.sh does on each container start
        seed_taxonomy.seed(db_session)
        gluten_id = _id(db_session, Component, "gluten")
        bread_id = _id(db_session, Ingredient, "wheat_bread")
        _add_confidence(db_session, gluten_id, gi_log_odds=-0.75)
        _add_user_ingredient(db_session, bread_id, IngredientPreference.AVOID)
        db_session.flush()

        # Act
        seed_taxonomy.seed(db_session)

        # Assert
        assert _confidences(db_session) == [(gluten_id, -0.75)]
        assert _user_ingredients(db_session) == [(bread_id, IngredientPreference.AVOID)]


class TestReseedAppliesFileChanges:
    def test_edited_component_is_updated_in_place(self, db_session, seeded, write_taxonomy):
        # Arrange
        gluten_id = _id(db_session, Component, "gluten")
        edited = [_component("gluten", "Gluten (wheat, rye, barley)"), *COMPONENTS[1:]]
        write_taxonomy(INGREDIENTS, edited, MAPPINGS)

        # Act
        seed_taxonomy.seed(db_session)

        # Assert
        row = db_session.execute(select(Component.id, Component.display_name).where(Component.slug == "gluten")).one()
        assert row == (gluten_id, "Gluten (wheat, rye, barley)")

    def test_edited_ingredient_is_updated_in_place(self, db_session, seeded, write_taxonomy):
        # Arrange
        bread_id = _id(db_session, Ingredient, "wheat_bread")
        edited = [_ingredient("wheat_bread", "white bread", aliases="sandwich bread;toast"), *INGREDIENTS[1:]]
        write_taxonomy(edited, COMPONENTS, MAPPINGS)

        # Act
        seed_taxonomy.seed(db_session)

        # Assert
        query = select(Ingredient.id, Ingredient.canonical_name, Ingredient.aliases).where(
            Ingredient.slug == "wheat_bread"
        )
        assert db_session.execute(query).one() == (bread_id, "white bread", ["sandwich bread", "toast"])

    def test_new_slugs_are_inserted(self, db_session, seeded, write_taxonomy):
        # Arrange
        write_taxonomy(
            [*INGREDIENTS, _ingredient("oat_milk", "oat milk")],
            [*COMPONENTS, _component("beta_glucan", "Oat fiber")],
            [*MAPPINGS, _mapping("oat_milk", "beta_glucan", 2)],
        )

        # Act
        seed_taxonomy.seed(db_session)

        # Assert
        assert _slugs(db_session, Ingredient) == {"wheat_bread", "milk", "rye_bread", "oat_milk"}
        assert _slugs(db_session, Component) == {"gluten", "lactose", "fructans_grain", "beta_glucan"}

    def test_removed_component_is_deleted_with_only_its_user_rows(self, db_session, seeded, write_taxonomy):
        # Arrange: the user has learned state on gluten and fructans_grain, then fructans_grain leaves the files
        gluten_id = _id(db_session, Component, "gluten")
        _add_confidence(db_session, gluten_id)
        _add_confidence(db_session, _id(db_session, Component, "fructans_grain"))
        db_session.flush()
        write_taxonomy(INGREDIENTS, COMPONENTS[:2], MAPPINGS[:3])

        # Act
        seed_taxonomy.seed(db_session)

        # Assert
        assert _slugs(db_session, Component) == {"gluten", "lactose"}
        assert _confidences(db_session) == [(gluten_id, 0.0)]

    def test_removed_ingredient_is_deleted_with_only_its_user_rows(self, db_session, seeded, write_taxonomy):
        # Arrange: the user labelled milk and rye bread, then rye bread leaves the files
        milk_id = _id(db_session, Ingredient, "milk")
        _add_user_ingredient(db_session, milk_id, IngredientPreference.SAFE)
        _add_user_ingredient(db_session, _id(db_session, Ingredient, "rye_bread"), IngredientPreference.AVOID)
        db_session.flush()
        write_taxonomy(INGREDIENTS[:2], COMPONENTS, MAPPINGS[:2])

        # Act
        seed_taxonomy.seed(db_session)

        # Assert
        assert _slugs(db_session, Ingredient) == {"wheat_bread", "milk"}
        assert _user_ingredients(db_session) == [(milk_id, IngredientPreference.SAFE)]

    def test_mappings_are_replaced_by_the_files(self, db_session, seeded, write_taxonomy):
        # Arrange: wheat bread's gluten level drops to 2 and the milk-lactose mapping is removed
        edited = [_mapping("wheat_bread", "gluten", 2), *MAPPINGS[2:]]
        write_taxonomy(INGREDIENTS, COMPONENTS, edited)

        # Act
        seed_taxonomy.seed(db_session)

        # Assert
        query = (
            select(Ingredient.slug, Component.slug, IngredientComponent.concentration_level)
            .join(Ingredient, IngredientComponent.ingredient_id == Ingredient.id)
            .join(Component, IngredientComponent.component_id == Component.id)
        )
        assert set(db_session.execute(query).all()) == {
            ("wheat_bread", "gluten", 2),
            ("rye_bread", "gluten", 2),
            ("rye_bread", "fructans_grain", 3),
        }

    def test_mapping_with_unknown_slug_raises(self, db_session, seeded, write_taxonomy):
        # Arrange
        write_taxonomy(INGREDIENTS, COMPONENTS, [*MAPPINGS, _mapping("wheat_bread", "no_such_component", 1)])

        # Act / Assert
        with pytest.raises(ValueError, match="unknown slug 'no_such_component'"):
            seed_taxonomy.seed(db_session)
