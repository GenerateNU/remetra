import sqlalchemy as sa
from sqlalchemy.orm import Session

from models.ingredient import Ingredient

MAX_SEARCH_RESULTS = 20


class IngredientRepository:
    def get_names_and_aliases(self, db: Session) -> list[tuple[str, list[str]]]:
        """Return (canonical_name, aliases) for every ingredient in the taxonomy, ordered by name."""
        query = sa.select(Ingredient.canonical_name, Ingredient.aliases).order_by(Ingredient.canonical_name)
        return [(name, list(aliases or [])) for name, aliases in db.execute(query).all()]

    def search(self, db: Session, q: str, limit: int = MAX_SEARCH_RESULTS) -> list[str]:
        """Return canonical names matching the query by name or alias. A blank query matches nothing."""
        term = q.strip().lower()
        if not term:
            return []
        pattern = f"%{term}%"
        query = (
            sa.select(Ingredient.canonical_name)
            .where(
                sa.or_(
                    sa.func.lower(Ingredient.canonical_name).like(pattern),
                    Ingredient.aliases.cast(sa.Text).ilike(pattern),
                )
            )
            .order_by(Ingredient.canonical_name)
            .limit(limit)
        )
        return [row[0] for row in db.execute(query).all()]
