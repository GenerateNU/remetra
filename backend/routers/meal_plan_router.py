"""Routes for "This week's meals": read the week, plan a meal, leave a meal open."""

import datetime as dt

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from database import get_db
from routers.auth import get_current_user
from schemas.meal_plan import MealType, PlanMealRequest, PlannedMeal, WeekPlanResponse
from schemas.user import UserResponse
from services.meal_plan_service import (
    DayNotPlannableError,
    MealPlanService,
    RecipeNotAllowedError,
    RecipeNotFoundError,
)

router = APIRouter(prefix="/meal-plans", tags=["Meal plans"], dependencies=[Depends(get_current_user)])

TZ_QUERY = Query(..., description="IANA timezone of the device, e.g. America/New_York")


@router.get("/week", response_model=WeekPlanResponse)
async def get_week(
    tz: str = TZ_QUERY,
    db: Session = Depends(get_db),
    current_user: UserResponse = Depends(get_current_user),
) -> WeekPlanResponse:
    service = MealPlanService()
    try:
        return service.get_week(db, current_user.username, tz)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(e))


@router.put("/{plan_date}/{meal}", response_model=PlannedMeal)
async def plan_meal(
    plan_date: dt.date,
    meal: MealType,
    body: PlanMealRequest,
    tz: str = TZ_QUERY,
    db: Session = Depends(get_db),
    current_user: UserResponse = Depends(get_current_user),
) -> PlannedMeal:
    service = MealPlanService()
    try:
        return service.plan_meal(db, current_user.username, plan_date, meal, body.recipe_id, tz)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(e))
    except DayNotPlannableError:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="You can plan today or a later day this week.",
        )
    except RecipeNotFoundError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Recipe not found")
    except RecipeNotAllowedError:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="This recipe has something you avoid, so it can't be planned.",
        )


@router.delete("/{plan_date}/{meal}", status_code=status.HTTP_204_NO_CONTENT)
async def clear_meal(
    plan_date: dt.date,
    meal: MealType,
    db: Session = Depends(get_db),
    current_user: UserResponse = Depends(get_current_user),
) -> Response:
    # Leaving a meal open is the same whether or not something was planned, so this always succeeds
    MealPlanService().clear_meal(db, current_user.username, plan_date, meal)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
