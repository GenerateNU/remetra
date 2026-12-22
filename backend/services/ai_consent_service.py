"""Consent to sending the user's data to Google Gemini for the AI features.

The AI features are Ask Remetra (/chat), Say it (/voice/parse), food tag suggestions (/food/suggestions) and
tonight's dinner. App Store guideline 5.1.2(i) requires explicit permission before personal data goes to a
third-party AI. Users give it in the app, and the time they agreed is stored in users.ai_consent_at.

Enforcement is switched on with AI_CONSENT_REQUIRED=true. It is off by default so the app keeps working until the
consent prompt ships. Recording consent works either way.
"""

import os
from datetime import datetime
from typing import Optional

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from repositories.user_repository import UserRepository
from schemas.user import UserResponse

# The 403 detail for an AI request without consent. The app matches on it to show the consent prompt.
AI_CONSENT_REQUIRED = "ai_consent_required"


def consent_required() -> bool:
    """True when AI_CONSENT_REQUIRED is set to true, 1 or yes."""
    return os.getenv("AI_CONSENT_REQUIRED", "").strip().lower() in {"true", "1", "yes"}


def allows_ai(ai_consent_at: Optional[datetime]) -> bool:
    """Whether a user with this ai_consent_at may use the AI features right now."""
    return ai_consent_at is not None or not consent_required()


class AiConsentService:
    """Records and withdraws a user's AI consent."""

    def __init__(self):
        self.user_repo = UserRepository()

    def give(self, db: Session, username: str, now: datetime) -> UserResponse:
        """Record that the user agreed at `now`. Agreeing again keeps the first time."""
        user = self.user_repo.get_by_username(db, username)
        if not user:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
        if user.ai_consent_at is not None:
            return UserResponse.model_validate(user)
        return UserResponse.model_validate(self.user_repo.set_ai_consent(db, username, now))

    def withdraw(self, db: Session, username: str) -> UserResponse:
        """Clear the user's consent. Their data stops going to Gemini once enforcement is on."""
        user = self.user_repo.set_ai_consent(db, username, None)
        if not user:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
        return UserResponse.model_validate(user)
