"""Routes for recipe listing, detail, and favorites."""

from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from database import get_db
from routers.auth import get_current_user
from schemas.recipe import RecipeDetail, RecipeListItem
from schemas.user import UserResponse
from services.recipe_service import RecipeService

router = APIRouter(prefix="/recipes", tags=["Recipes"], dependencies=[Depends(get_current_user)])


@router.get("/", response_model=list[RecipeListItem])
async def list_recipes(
    search: Optional[str] = None,
    max_minutes: Optional[int] = None,
    meal_type: Optional[str] = None,
    favorites_only: bool = False,
    db: Session = Depends(get_db),
    current_user: UserResponse = Depends(get_current_user),
) -> list[RecipeListItem]:
    service = RecipeService()
    return service.list_recipes(
        db,
        username=current_user.username,
        search=search,
        max_minutes=max_minutes,
        meal_type=meal_type,
        favorites_only=favorites_only,
    )


@router.get("/{recipe_id}", response_model=RecipeDetail)
async def get_recipe(
    recipe_id: UUID,
    db: Session = Depends(get_db),
    current_user: UserResponse = Depends(get_current_user),
) -> RecipeDetail:
    service = RecipeService()
    recipe = service.get_recipe(db, current_user.username, recipe_id)
    if not recipe:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Recipe not found")
    return recipe


@router.post("/{recipe_id}/favorite", status_code=status.HTTP_201_CREATED)
async def add_favorite(
    recipe_id: UUID,
    db: Session = Depends(get_db),
    current_user: UserResponse = Depends(get_current_user),
):
    service = RecipeService()
    if not service.add_favorite(db, current_user.username, recipe_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Recipe not found")
    return {"status": "favorited"}


@router.delete("/{recipe_id}/favorite", status_code=status.HTTP_200_OK)
async def remove_favorite(
    recipe_id: UUID,
    db: Session = Depends(get_db),
    current_user: UserResponse = Depends(get_current_user),
):
    service = RecipeService()
    if not service.remove_favorite(db, current_user.username, recipe_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Favorite not found")
    return {"status": "removed"}
