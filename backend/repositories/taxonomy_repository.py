import logging
from collections import defaultdict
from datetime import datetime
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.orm import Session

from models.component import Component
from models.ingredient import Ingredient
from models.ingredient_component import IngredientComponent


class TaxonomyRepository:
    """Read access to the ingredient/component taxonomy tables."""

    def get_components_for_ingredient(self, db: Session, ingredient: str) -> list[tuple[str, int]]:
        """Return (component slug, concentration_level) pairs for an ingredient.

        Matches the ingredient's slug or canonical_name, case-insensitively. Results are ordered by component slug.
        """
        logging.info(f"Retrieving components for ingredient {ingredient!r} from database")
        key = ingredient.strip().lower()
        query = (
            sa.select(Component.slug, IngredientComponent.concentration_level)
            .join(IngredientComponent, IngredientComponent.component_id == Component.id)
            .join(Ingredient, IngredientComponent.ingredient_id == Ingredient.id)
            .where(sa.or_(sa.func.lower(Ingredient.slug) == key, sa.func.lower(Ingredient.canonical_name) == key))
            .order_by(Component.slug)
        )
        return [(slug, concentration_level) for slug, concentration_level in db.execute(query).all()]

    def get_component_levels_by_ingredient_name(
        self, db: Session, names: set[str]
    ) -> dict[str, list[tuple[UUID, int]]]:
        """(component_id, concentration_level) pairs for each named ingredient, keyed by lower-cased name.

        A name matches an ingredient's slug or canonical_name, ignoring case. Names that match no ingredient
        are left out. Level-0 pairs are included; callers decide whether to skip them.
        """
        keys = {name.strip().lower() for name in names}
        if not keys:
            return {}
        slug = sa.func.lower(Ingredient.slug)
        canonical_name = sa.func.lower(Ingredient.canonical_name)
        query = (
            sa.select(slug, canonical_name, IngredientComponent.component_id, IngredientComponent.concentration_level)
            .join(IngredientComponent, IngredientComponent.ingredient_id == Ingredient.id)
            .where(sa.or_(slug.in_(keys), canonical_name.in_(keys)))
        )
        levels: dict[str, list[tuple[UUID, int]]] = defaultdict(list)
        for ingredient_slug, ingredient_name, component_id, level in db.execute(query).all():
            for key in {ingredient_slug, ingredient_name} & keys:
                levels[key].append((component_id, level))
        return dict(levels)

    def ingredient_created_at(self, db: Session) -> dict[UUID, datetime]:
        """When each ingredient was added to the taxonomy, by id."""
        return dict(db.execute(sa.select(Ingredient.id, Ingredient.created_at)).all())

    def ingredient_ids_for(
        self,
        db: Session,
        *,
        component_slugs: set[str],
        ingredient_slugs: set[str],
    ) -> set[UUID]:
        """Ingredient ids that match any of the component slugs or ingredient slugs."""
        ids: set[UUID] = set()
        if ingredient_slugs:
            query = sa.select(Ingredient.id).where(Ingredient.slug.in_(ingredient_slugs))
            ids.update(db.execute(query).scalars().all())
        if component_slugs:
            query = (
                sa.select(Ingredient.id)
                .join(IngredientComponent, IngredientComponent.ingredient_id == Ingredient.id)
                .join(Component, Component.id == IngredientComponent.component_id)
                .where(Component.slug.in_(component_slugs))
            )
            ids.update(db.execute(query).scalars().all())
        return ids
