import math
from datetime import datetime, timezone
from pathlib import Path

import yaml
from sqlalchemy.orm import Session

from analysis.model_constants import INITIAL_LOG_ODDS
from models.symptom_family import MODELED_FAMILIES
from repositories.family_confidence_repository import FamilyConfidenceRepository
from repositories.user_model_run_repository import UserModelRunRepository
from repositories.user_repository import UserRepository

CONDITION_FILE = Path(__file__).resolve().parent.parent / "data" / "taxonomy" / "condition_multipliers.yaml"


def _load_condition_multipliers() -> dict:
    with open(CONDITION_FILE) as f:
        return yaml.safe_load(f)


def _compute_multiplier(user_diseases: list[str], component_slug: str, config: dict) -> float:
    # TODO: 3x multiplier for suspected foods when that is added to user table?
    multiplier = 1.0
    for disease in user_diseases:
        condition = config["conditions"].get(disease.lower())
        if condition and component_slug in condition["components"]:
            multiplier *= condition["multiplier"]
    return multiplier


class OnboardingService:
    def __init__(self):
        self.repo = FamilyConfidenceRepository()
        self.run_repo = UserModelRunRepository()
        self.user_repo = UserRepository()

    def initialize_user_state(self, db: Session, username: str) -> int:
        """Seed a new user's model state: a confidence row per component, with every family raised by their
        onboarding conditions and n_c at 0; background totals; and the nightly run marker (last_update = sign-up,
        so their first night covers everything logged since then).

        Returns the number of family confidences created (components x families), 0 if the user already had them.
        Safe to call again: each piece is only created if it is missing.
        """
        user = self.user_repo.get_by_username(db, username)
        if user is None:
            raise ValueError(f"User '{username}' not found")
        created = 0
        if not self.repo.has_confidences(db, username):
            components = self.repo.get_all_components(db)
            if not components:
                raise ValueError("No components in the database; run scripts/seed_taxonomy.py first")
            config = _load_condition_multipliers()
            user_diseases = user.disease or []
            starting_log_odds = {
                component.id: INITIAL_LOG_ODDS + math.log(_compute_multiplier(user_diseases, component.slug, config))
                for component in components
            }
            self.repo.initialize_for_user(db, username, starting_log_odds)
            created = len(components) * len(MODELED_FAMILIES)

        if self.run_repo.get(db, username) is None:
            self.run_repo.create(db, username, user.created_at or datetime.now(timezone.utc))
        return created
