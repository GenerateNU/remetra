"""Service layer for tag operations."""

import logging
from typing import Optional
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from repositories.food_repository import FoodRepository
from repositories.tag_repository import TagRepository
from schemas.tag import TagCreate, TagResponse

logger = logging.getLogger(__name__)


class TagService:
    def create_tag(self, db: Session, tag: TagCreate, username: str) -> TagResponse:
        """Create a custom tag owned by the user. Only built-in tags are system tags, so is_system is ignored."""
        tag_repo = TagRepository()
        custom = tag.model_copy(update={"is_system": False})
        try:
            created = tag_repo.create_tag(db, custom, username=username)
        except IntegrityError:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A tag with this name already exists",
            )
        return TagResponse.model_validate(created)

    def get_all_tags(self, db: Session, username: str) -> list[TagResponse]:
        """Return the built-in tags and the user's own custom tags."""
        tag_repo = TagRepository()
        tags = tag_repo.get_visible_tags(db, username)
        return [TagResponse.model_validate(t) for t in tags]

    def get_tag_by_id(self, db: Session, tag_id: UUID) -> Optional[TagResponse]:
        """Return a single tag by ID, or None if not found."""
        tag_repo = TagRepository()
        tag = tag_repo.get_tag_by_id(db, tag_id)
        if not tag:
            return None
        return TagResponse.model_validate(tag)

    def add_tags_to_food(self, db: Session, food_id: UUID, tag_ids: list[UUID], username: str) -> list[TagResponse]:
        """Persist confirmed tags to a food, then return the full tag objects.

        Only built-in tags and the user's own can be attached; another user's tag looks missing.
        """
        self._require_owned_food(db, food_id)
        tag_repo = TagRepository()
        missing = set(tag_ids) - tag_repo.get_visible_tag_ids(db, username, tag_ids)
        if missing:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"tag with ID {sorted(missing, key=str)[0]} not found",
            )
        tag_repo.add_tags_to_food(db, food_id, tag_ids)
        tags = tag_repo.get_tags_by_food_id(db, food_id)
        return [TagResponse.model_validate(t) for t in tags]

    def get_tags_by_food_id(self, db: Session, food_id: UUID) -> list[TagResponse]:
        """Return all confirmed tags for a food."""
        self._require_owned_food(db, food_id)
        tag_repo = TagRepository()
        tags = tag_repo.get_tags_by_food_id(db, food_id)
        return [TagResponse.model_validate(t) for t in tags]

    def _require_owned_food(self, db: Session, food_id: UUID) -> None:
        """404 when the food is missing or belongs to someone else.

        FoodRepository.get_food_by_id runs through the ownership filter, so another
        user's food looks the same as a missing one.
        """
        food = FoodRepository().get_food_by_id(db, food_id)
        if food is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"food with ID {food_id} not found",
            )
