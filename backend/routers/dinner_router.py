"""Route for tonight's dinner on the Today screen."""

from datetime import datetime, timezone

from fastapi import APIRouter, BackgroundTasks, Depends
from sqlalchemy.orm import Session

from database import get_db
from routers.auth import get_current_user
from schemas.dinner import TonightsDinnerResponse
from schemas.user import UserResponse
from services.dinner_service import DinnerService, make_dinner_in_background

router = APIRouter(prefix="/dinner", tags=["Dinner"], dependencies=[Depends(get_current_user)])


@router.get("/tonight", response_model=TonightsDinnerResponse)
async def get_tonights_dinner(
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: UserResponse = Depends(get_current_user),
) -> TonightsDinnerResponse:
    """Today's dinner. With no recipe, `reason` says whether nothing fits or it isn't written yet."""
    service = DinnerService()
    now = datetime.now(timezone.utc)
    dinner, write = service.tonight(db, current_user.username, now)
    if write:
        background_tasks.add_task(make_dinner_in_background, current_user.username, dinner.date, now)
    return dinner
