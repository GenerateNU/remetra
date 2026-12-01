"""Business logic for a user's per-family component confidences."""

import math
from datetime import datetime

from sqlalchemy.orm import Session

from analysis.model_constants import background_rate
from models.symptom_family import SymptomFamily
from repositories.family_confidence_repository import FamilyConfidence, FamilyConfidenceRepository
from repositories.user_repository import UserRepository
from schemas.family_confidence import ComponentConfidenceResponse, FamilyConfidenceResponse


class FamilyConfidenceService:
    """Reads how strongly each component is suspected of causing each symptom family (NightlyUpdateService writes)."""

    def __init__(self):
        self.repo = FamilyConfidenceRepository()
        self.user_repo = UserRepository()

    def ensure_initialized(self, db: Session, username: str) -> None:
        """Initialize a confidence row per component + a background total per family if the user has none."""
        if not self.repo.has_confidences(db, username):
            self.repo.initialize_for_user(db, username)

    def get_family_confidences(self, db: Session, username: str) -> list[FamilyConfidenceResponse]:
        """Return q = 1 / (1 + e^{-log_odds}) for each (component, family) pair."""
        return [_to_response(confidence) for confidence in self.repo.get_all_confidences(db, username)]

    def get_component_confidences(self, db: Session, username: str) -> list[ComponentConfidenceResponse]:
        """Return Q_c = 1 - prod_f(1 - q_{c,f}) for each component, from its row's family confidences."""
        results = []
        for row in self.repo.get_component_confidences(db, username):
            product = 1.0
            for confidence in row.families.values():
                product *= 1.0 - _to_probability(confidence.log_odds)
            results.append(ComponentConfidenceResponse(component_slug=row.component_slug, confidence=1.0 - product))
        return results

    def get_background_rate(self, db: Session, username: str, family: SymptomFamily, as_of: datetime) -> float:
        """Compute lambda_f using the prior-weighted formula from the spec."""
        user = self.user_repo.get_by_username(db, username)
        if user is None:
            raise ValueError(f"User '{username}' not found")
        if as_of < user.created_at:
            raise ValueError("as_of is before user creation")

        hours_observed = (as_of - user.created_at).total_seconds() / 3600.0
        background_total = self.repo.get_background_total(db, username, family)

        return background_rate(family, background_total, hours_observed)


def _to_probability(log_odds: float) -> float:
    """Convert log-odds to a probability: q = 1 / (1 + e^-l)."""
    return 1.0 / (1.0 + math.exp(-log_odds))


def _to_response(confidence: FamilyConfidence) -> FamilyConfidenceResponse:
    """Build the response for one (component, family) confidence, as a probability."""
    return FamilyConfidenceResponse(
        component_slug=confidence.component_slug,
        family=confidence.family,
        confidence=_to_probability(confidence.log_odds),
    )
