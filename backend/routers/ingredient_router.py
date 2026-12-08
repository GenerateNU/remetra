from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from database import get_db
from repositories.ingredient_repository import IngredientRepository
from routers.auth import get_current_user

router = APIRouter(
    prefix="/ingredients",
    tags=["Ingredients"],
    dependencies=[Depends(get_current_user)],
)


@router.get("/search")
async def search_ingredients(
    q: str = Query(..., min_length=1, max_length=100),
    db: Session = Depends(get_db),
) -> list[str]:
    """Search taxonomy ingredients by canonical name or alias."""
    return IngredientRepository().search(db, q)
