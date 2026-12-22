"""FastAPI dependency that refuses AI routes to users who haven't agreed to their data going to Gemini."""

from fastapi import Depends, HTTPException, status

from routers.auth import get_current_user
from schemas.user import UserResponse
from services.ai_consent_service import AI_CONSENT_REQUIRED, allows_ai


async def require_ai_consent(current_user: UserResponse = Depends(get_current_user)) -> None:
    """403 with detail "ai_consent_required" when consent is enforced and the user hasn't given it."""
    if not allows_ai(current_user.ai_consent_at):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=AI_CONSENT_REQUIRED)
