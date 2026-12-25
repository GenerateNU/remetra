import logging
from typing import Optional
from uuid import UUID

from sqlalchemy import or_
from sqlalchemy.orm import Session

from models.tag import FoodTag, Tag
from schemas.tag import TagCreate


class TagRepository:
    """
    Repository for handling database interactions related to tags.
    """

    def __init__(self):
        pass

    def create_tag(self, db: Session, tag: TagCreate, username: Optional[str] = None) -> Tag:
        """
        Create a new tag in the database.

        Args:
            tag: Validated data from TagCreate model
            username: The owner of a custom tag; None for a built-in tag

        Returns:
            The created tag
        """
        logging.info(f"Creating tag in database: {tag.name}")

        try:
            tag_dict = tag.model_dump()
            db_tag = Tag(**tag_dict, username=username)
            db.add(db_tag)
            db.commit()
            db.refresh(db_tag)
            return db_tag
        except Exception as e:
            logging.error(f"Error creating tag in database: {e}")
            db.rollback()
            raise e

    def get_tag_by_id(self, db: Session, tag_id: UUID) -> Optional[Tag]:
        """
        Retrieve a tag by its ID.
        """
        logging.info(f"Retrieving tag with ID {tag_id} from database")
        return db.query(Tag).filter(Tag.id == tag_id).first()

    def get_tag_by_name(self, db: Session, name: str) -> Optional[Tag]:
        """
        Retrieve a tag by its name.
        """
        logging.info(f"Retrieving tag with name {name} from database")
        return db.query(Tag).filter(Tag.name == name).first()

    def get_visible_tags(self, db: Session, username: str) -> list[Tag]:
        """
        Retrieve the built-in tags and the user's own custom tags, never another user's.
        """
        logging.info("Retrieving visible tags from database")
        return db.query(Tag).filter(_visible_to(username)).all()

    def get_visible_tag_ids(self, db: Session, username: str, tag_ids: list[UUID]) -> set[UUID]:
        """
        Return which of the given tag IDs the user may use: built-in tags and their own.
        """
        if not tag_ids:
            return set()
        rows = db.query(Tag.id).filter(Tag.id.in_(tag_ids), _visible_to(username)).all()
        return {row.id for row in rows}

    def add_tags_to_food(self, db: Session, food_id: UUID, tag_ids: list[UUID]) -> list[FoodTag]:
        """
        Add confirmed tags to a food via the FoodTag join table.
        Skips duplicates.

        Args:
            food_id: The ID of the food
            tag_ids: List of tag IDs to associate with the food

        Returns:
            List of created FoodTag entries
        """
        logging.info(f"Adding tags {tag_ids} to food {food_id}")

        try:
            food_tags = []
            for tag_id in tag_ids:
                existing = db.query(FoodTag).filter(FoodTag.food_id == food_id, FoodTag.tag_id == tag_id).first()
                if not existing:
                    food_tag = FoodTag(food_id=food_id, tag_id=tag_id)
                    db.add(food_tag)
                    food_tags.append(food_tag)
            db.commit()
            return food_tags
        except Exception as e:
            logging.error(f"Error adding tags to food: {e}")
            db.rollback()
            raise e

    def get_tags_by_food_id(self, db: Session, food_id: UUID) -> list[Tag]:
        """
        Retrieve all confirmed tags for a given food.

        Args:
            food_id: The ID of the food

        Returns:
            List of tags associated with the food
        """
        logging.info(f"Retrieving tags for food {food_id}")
        return db.query(Tag).join(FoodTag, FoodTag.tag_id == Tag.id).filter(FoodTag.food_id == food_id).all()


def _visible_to(username: str):
    """Built-in tags, plus the user's own custom tags."""
    return or_(Tag.is_system.is_(True), Tag.username == username)
