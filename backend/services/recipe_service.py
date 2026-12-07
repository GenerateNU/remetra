"""Service for recipe listing, favorites, AVOID filtering, and trigger flagging."""

import math
from typing import Optional
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.orm import Session

from models.ingredient_component import IngredientComponent
from models.recipe_ingredient import RecipeIngredient
from models.user_component_confidence import FAMILY_COLUMNS, UserComponentConfidence
from models.user_ingredient import IngredientPreference, UserIngredient
from repositories.recipe_repository import RecipeRepository
from schemas.recipe import RecipeDetail, RecipeIngredientResponse, RecipeListItem, RecipePage

RECHECK_THRESHOLD = 0.60


class RecipeService:

    def __init__(self):
        self.repo = RecipeRepository()

    def list_recipes(
        self,
        db: Session,
        username: str,
        search: Optional[str] = None,
        max_minutes: Optional[int] = None,
        meal_type: Optional[str] = None,
        favorites_only: bool = False,
        prefer_meal: Optional[str] = None,
        limit: Optional[int] = None,
        offset: int = 0,
    ) -> RecipePage:
        """Filtered recipes, favorites and the requested meal first when `prefer_meal` is set.

        `limit` None returns every match. The page is taken after AVOID filtering, so a page is
        never short because a hidden recipe used up a slot.
        """
        recipes = self.repo.get_all(db, search=search, max_minutes=max_minutes, meal_type=meal_type)
        favorite_ids = set(self.repo.get_favorites(db, username))
        avoid_ids = self._get_avoid_ingredient_ids(db, username)
        trigger_map = self._get_trigger_ingredient_names(db, username)

        results = []
        for recipe in recipes:
            if favorites_only and recipe.id not in favorite_ids:
                continue

            recipe_ingredient_ids = self._get_recipe_ingredient_ids(db, recipe.id)
            if avoid_ids & recipe_ingredient_ids:
                continue

            flagged = [
                name for ing_id, name in trigger_map.items()
                if ing_id in recipe_ingredient_ids
            ]

            results.append(RecipeListItem(
                id=recipe.id,
                title=recipe.title,
                total_minutes=recipe.total_minutes,
                servings=recipe.servings,
                meal_type=recipe.meal_type,
                is_favorite=recipe.id in favorite_ids,
                flagged_ingredients=flagged,
            ))

        if prefer_meal:
            wanted = prefer_meal.lower()

            def rank(item: RecipeListItem) -> int:
                if item.is_favorite:
                    return 0
                if (item.meal_type or "").lower() == wanted:
                    return 1
                return 2

            results.sort(key=rank)

        total = len(results)
        page = results[max(offset, 0) :]
        if limit is not None:
            page = page[:limit]
        return RecipePage(items=page, total=total, limit=limit if limit is not None else total, offset=offset)

    def get_recipe(self, db: Session, username: str, recipe_id: UUID) -> Optional[RecipeDetail]:
        recipe = self.repo.get_by_id(db, recipe_id)
        if not recipe:
            return None

        favorite_ids = set(self.repo.get_favorites(db, username))
        trigger_map = self._get_trigger_ingredient_names(db, username)
        recipe_ingredient_ids = {
            ri.ingredient_id for ri in recipe.recipe_ingredients if ri.ingredient_id
        }

        flagged = [
            name for ing_id, name in trigger_map.items()
            if ing_id in recipe_ingredient_ids
        ]

        ingredients = [
            RecipeIngredientResponse(name=ri.raw_name, quantity=ri.quantity)
            for ri in recipe.recipe_ingredients
        ]

        return RecipeDetail(
            id=recipe.id,
            title=recipe.title,
            total_minutes=recipe.total_minutes,
            servings=recipe.servings,
            meal_type=recipe.meal_type,
            is_favorite=recipe.id in favorite_ids,
            flagged_ingredients=flagged,
            ingredients=ingredients,
            steps=recipe.steps or [],
            source_url=recipe.source_url,
        )

    def summaries_for(self, db: Session, username: str, recipe_ids: set[UUID]) -> dict[UUID, RecipeListItem]:
        """List-style summaries for specific recipes, keyed by id.

        Same rules as list_recipes: recipes with an ingredient the user avoids are left out, and
        likely triggers are flagged. Unknown ids are left out too.
        """
        if not recipe_ids:
            return {}
        recipes = self.repo.get_many(db, recipe_ids)
        favorite_ids = set(self.repo.get_favorites(db, username))
        avoid_ids = self._get_avoid_ingredient_ids(db, username)
        trigger_map = self._get_trigger_ingredient_names(db, username)

        summaries = {}
        for recipe in recipes:
            recipe_ingredient_ids = self._get_recipe_ingredient_ids(db, recipe.id)
            if avoid_ids & recipe_ingredient_ids:
                continue
            summaries[recipe.id] = RecipeListItem(
                id=recipe.id,
                title=recipe.title,
                total_minutes=recipe.total_minutes,
                servings=recipe.servings,
                meal_type=recipe.meal_type,
                is_favorite=recipe.id in favorite_ids,
                flagged_ingredients=[name for ing_id, name in trigger_map.items() if ing_id in recipe_ingredient_ids],
            )
        return summaries

    def add_favorite(self, db: Session, username: str, recipe_id: UUID) -> bool:
        recipe = self.repo.get_by_id(db, recipe_id)
        if not recipe:
            return False
        self.repo.add_favorite(db, username, recipe_id)
        return True

    def remove_favorite(self, db: Session, username: str, recipe_id: UUID) -> bool:
        return self.repo.remove_favorite(db, username, recipe_id)

    def _get_avoid_ingredient_ids(self, db: Session, username: str) -> set[UUID]:
        rows = (
            db.query(UserIngredient.ingredient_id)
            .filter(
                UserIngredient.username == username,
                UserIngredient.preference == IngredientPreference.AVOID,
            )
            .all()
        )
        return {r[0] for r in rows}

    def _get_recipe_ingredient_ids(self, db: Session, recipe_id: UUID) -> set[UUID]:
        rows = (
            db.query(RecipeIngredient.ingredient_id)
            .filter(
                RecipeIngredient.recipe_id == recipe_id,
                RecipeIngredient.ingredient_id.isnot(None),
            )
            .all()
        )
        return {r[0] for r in rows}

    def _get_trigger_ingredient_names(self, db: Session, username: str) -> dict[UUID, str]:
        """Return {ingredient_id: raw_name} for ingredients linked to likely-trigger components."""
        trigger_component_ids = self._get_trigger_component_ids(db, username)
        if not trigger_component_ids:
            return {}

        rows = (
            db.query(IngredientComponent.ingredient_id, sa.func.min(RecipeIngredient.raw_name))
            .join(RecipeIngredient, RecipeIngredient.ingredient_id == IngredientComponent.ingredient_id)
            .filter(IngredientComponent.component_id.in_(trigger_component_ids))
            .group_by(IngredientComponent.ingredient_id)
            .all()
        )
        return {r[0]: r[1] for r in rows}

    def _get_trigger_component_ids(self, db: Session, username: str) -> set[UUID]:
        """Return component IDs where Q_c >= RECHECK_THRESHOLD (spec §Labels / §Meal choice)."""
        rows = db.query(UserComponentConfidence).filter(
            UserComponentConfidence.username == username
        ).all()

        trigger_ids = set()
        for row in rows:
            q_c = 1.0
            for family, cols in FAMILY_COLUMNS.items():
                log_odds = getattr(row, cols.log_odds)
                q_f = 1.0 / (1.0 + math.exp(-log_odds))
                q_c *= (1.0 - q_f)
            q_c = 1.0 - q_c
            if q_c >= RECHECK_THRESHOLD:
                trigger_ids.add(row.component_id)

        return trigger_ids
