import sqlalchemy as sa
from sqlalchemy.orm import Session

from models.ingredient import Ingredient


class IngredientRepository:
    def get_names_and_aliases(self, db: Session) -> list[tuple[str, list[str]]]:
        """Return (canonical_name, aliases) for every ingredient in the taxonomy, ordered by name."""
        query = sa.select(Ingredient.canonical_name, Ingredient.aliases).order_by(Ingredient.canonical_name)
        return [(name, list(aliases or [])) for name, aliases in db.execute(query).all()]
