"""Routes for quick mood check-ins: save one, list a day's."""

import datetime as dt

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from database import get_db
from routers.auth import get_current_user
from schemas.mood_check_in import MoodCheckInCreate, MoodCheckInResponse
from schemas.user import UserResponse
from services.mood_check_in_service import FoodLogNotFoundError, MoodCheckInService

router = APIRouter(prefix="/check-ins", tags=["Check-ins"], dependencies=[Depends(get_current_user)])


@router.post("", response_model=MoodCheckInResponse, status_code=status.HTTP_201_CREATED)
async def create_check_in(
    body: MoodCheckInCreate,
    db: Session = Depends(get_db),
    current_user: UserResponse = Depends(get_current_user),
) -> MoodCheckInResponse:
    """Save how the user is feeling: good, okay, or not great."""
    try:
        return MoodCheckInService().create(db, current_user.username, body)
    except FoodLogNotFoundError:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Food log not found")


@router.get("", response_model=list[MoodCheckInResponse])
async def list_check_ins(
    day: dt.date = Query(..., alias="date", description="Local day in YYYY-MM-DD format"),
    tz: str = Query(..., description="IANA timezone of the device, e.g. America/New_York"),
    db: Session = Depends(get_db),
    current_user: UserResponse = Depends(get_current_user),
) -> list[MoodCheckInResponse]:
    """The day's check-ins on the user's clock, oldest first."""
    try:
        return MoodCheckInService().list_for_day(db, current_user.username, day, tz)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(e))
