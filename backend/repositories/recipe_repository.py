"""Repository for recipe database operations."""

import logging
from typing import Optional
from uuid import UUID

from sqlalchemy.orm import Session, joinedload

from models.favorite import Favorite
from models.recipe import Recipe
from models.recipe_ingredient import RecipeIngredient


class RecipeRepository:

    def get_all(
        self,
        db: Session,
        search: Optional[str] = None,
        max_minutes: Optional[int] = None,
        meal_type: Optional[str] = None,
    ) -> list[Recipe]:
        query = db.query(Recipe)

        if search:
            query = query.filter(Recipe.title.ilike(f"%{search}%"))
        if max_minutes is not None:
            query = query.filter(Recipe.total_minutes <= max_minutes)
        if meal_type:
            query = query.filter(Recipe.meal_type == meal_type)

        return query.order_by(Recipe.title).all()

    def get_by_id(self, db: Session, recipe_id: UUID) -> Optional[Recipe]:
        return (
            db.query(Recipe)
            .options(joinedload(Recipe.recipe_ingredients).joinedload(RecipeIngredient.ingredient))
            .filter(Recipe.id == recipe_id)
            .first()
        )

    def get_many(self, db: Session, recipe_ids: set[UUID]) -> list[Recipe]:
        if not recipe_ids:
            return []
        return db.query(Recipe).filter(Recipe.id.in_(recipe_ids)).all()

    def get_favorites(self, db: Session, username: str) -> list[UUID]:
        rows = db.query(Favorite.recipe_id).filter(Favorite.username == username).all()
        return [r[0] for r in rows]

    def add_favorite(self, db: Session, username: str, recipe_id: UUID) -> Favorite:
        try:
            fav = Favorite(username=username, recipe_id=recipe_id)
            db.add(fav)
            db.commit()
            db.refresh(fav)
            return fav
        except Exception as e:
            logging.error(f"Error adding favorite: {e}")
            db.rollback()
            raise e

    def remove_favorite(self, db: Session, username: str, recipe_id: UUID) -> bool:
        fav = (
            db.query(Favorite)
            .filter(Favorite.username == username, Favorite.recipe_id == recipe_id)
            .first()
        )
        if not fav:
            return False
        db.delete(fav)
        db.commit()
        return True

    def get_by_title(self, db: Session, title: str) -> Optional[Recipe]:
        return db.query(Recipe).filter(Recipe.title == title).first()
