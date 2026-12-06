"""Integration tests for OnboardingService: seeding a user's model state. Nights: test_nightly_update_service.py."""

import math
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import pytest
import yaml

from analysis.model_constants import INITIAL_LOG_ODDS
from auth_context import current_username, system_access
from models.component import Component
from models.symptom_family import MODELED_FAMILIES
from repositories.family_confidence_repository import FamilyConfidenceRepository
from repositories.user_model_run_repository import UserModelRunRepository
from repositories.user_repository import UserRepository
from services.onboarding_service import CONDITION_FILE, OnboardingService
from tests.model_state import assert_same_states, snapshot, stored_last_update

COMPONENTS_FILE = CONDITION_FILE.parent / "components.yaml"

T0 = datetime(2025, 3, 1, 3, 0, tzinfo=timezone.utc)  # pinned "last update" after seeding
NIGHT_1 = T0 + timedelta(days=1)


def _load_config():
    with open(CONDITION_FILE) as f:
        return yaml.safe_load(f)


@pytest.fixture(autouse=True)
def components(db_session):
    """Load the 40 taxonomy components; the test database starts with none."""
    repo = FamilyConfidenceRepository()
    existing = repo.get_all_components(db_session)
    if existing:
        return existing

    columns = set(Component.__table__.columns.keys())
    with open(COMPONENTS_FILE) as f:
        entries = yaml.safe_load(f)["components"]
    for entry in entries:
        values = {k: v for k, v in entry.items() if k != "id" and k in columns}
        db_session.add(Component(slug=entry["id"], **values))
    db_session.flush()
    return repo.get_all_components(db_session)


@pytest.fixture
def seeded_user(db_session, authenticated_user):
    """Authenticated user with seeded state, last_update pinned to T0."""
    username = authenticated_user["username"]
    OnboardingService().initialize_user_state(db_session, username)
    run_repo = UserModelRunRepository()
    run_repo.set_last_update(db_session, run_repo.get(db_session, username), T0)

    stored = stored_last_update(db_session, username)
    assert stored == T0, f"set_last_update did not persist last_update: {stored}"
    return username


class TestUserModelRunRepository:
    """Integration tests for UserModelRunRepository."""

    def test_all_components_present(self, db_session):
        """The 40 components from #152 are in the database."""
        assert len(FamilyConfidenceRepository().get_all_components(db_session)) == 40

    def test_no_run_before_seeding(self, db_session, authenticated_user):
        """A new user has no run marker."""
        assert UserModelRunRepository().get(db_session, authenticated_user["username"]) is None

    def test_runs_are_scoped_to_user(self, db_session, seeded_user):
        """Another user's lookup finds nothing; this user's finds their own row."""
        repo = UserModelRunRepository()

        assert repo.get(db_session, "no_such_user") is None
        assert repo.get(db_session, seeded_user).username == seeded_user

    def test_set_last_update_persists(self, db_session, seeded_user):
        """A saved last_update survives a re-read from the database."""
        repo = UserModelRunRepository()

        repo.set_last_update(db_session, repo.get(db_session, seeded_user), NIGHT_1)

        assert stored_last_update(db_session, seeded_user) == NIGHT_1


class TestConditionFile:
    """The condition data file agrees with the database."""

    def test_condition_components_exist(self, db_session):
        """Every component slug in condition_multipliers.yaml is a real component."""
        slugs = {c.slug for c in FamilyConfidenceRepository().get_all_components(db_session)}

        for name, condition in _load_config()["conditions"].items():
            missing = set(condition["components"]) - slugs
            assert not missing, f"{name}: unknown components {missing}"


class TestInitializeUserState:
    """Integration tests for OnboardingService.initialize_user_state."""

    def test_creates_rows_for_every_component_and_family(self, db_session, authenticated_user):
        """Seeding stores one confidence row per component per family, plus a background total per family."""
        username = authenticated_user["username"]
        repo = FamilyConfidenceRepository()
        components = repo.get_all_components(db_session)

        count = OnboardingService().initialize_user_state(db_session, username)

        rows = repo.get_all_confidences(db_session, username)
        assert count == len(rows) == len(components) * len(MODELED_FAMILIES)
        assert {(r.component_id, r.family) for r in rows} == {(c.id, f) for c in components for f in MODELED_FAMILIES}
        assert len(repo.get_component_confidences(db_session, username)) == len(components)
        for family in MODELED_FAMILIES:
            assert repo.get_background_total(db_session, username, family) == 0.0

    def test_seeding_twice_is_a_no_op(self, db_session, authenticated_user):
        """A second seed returns 0 and leaves the stored rows alone."""
        username = authenticated_user["username"]
        service = OnboardingService()
        service.initialize_user_state(db_session, username)
        before = snapshot(db_session, username)

        assert service.initialize_user_state(db_session, username) == 0
        assert_same_states(snapshot(db_session, username), before)

    def test_condition_multiplier_applied(self, db_session, authenticated_user):
        """A user's onboarding condition raises the starting confidence of its components only."""
        username = authenticated_user["username"]
        repo = FamilyConfidenceRepository()
        config = _load_config()
        name, condition = next(iter(config["conditions"].items()))
        user = UserRepository().get_by_username(db_session, username)
        user.disease = [name]
        db_session.flush()

        OnboardingService().initialize_user_state(db_session, username)

        for row in repo.get_all_confidences(db_session, username):
            if row.component_slug in condition["components"]:
                expected = INITIAL_LOG_ODDS + math.log(condition["multiplier"])
            else:
                expected = INITIAL_LOG_ODDS
            assert row.log_odds == pytest.approx(expected), row.component_slug

    def test_no_components_raises(self, db_session, authenticated_user):
        """Seeding before the taxonomy is loaded is an error, not a silent 0-row 'already seeded'."""
        service = OnboardingService()

        with patch.object(service.repo, "get_all_components", return_value=[]):
            with pytest.raises(ValueError, match="seed_taxonomy"):
                service.initialize_user_state(db_session, authenticated_user["username"])

    def test_unknown_user_raises(self, db_session):
        with pytest.raises(ValueError, match="not found"):
            OnboardingService().initialize_user_state(db_session, "no_such_user")

    def test_new_run_starts_at_sign_up(self, db_session, authenticated_user):
        """A freshly seeded user's first night starts when they signed up, not when they were seeded."""
        username = authenticated_user["username"]
        user = UserRepository().get_by_username(db_session, username)
        user.created_at = T0
        db_session.flush()

        OnboardingService().initialize_user_state(db_session, username)

        assert stored_last_update(db_session, username) == user.created_at == T0

    def test_existing_confidences_still_get_a_run_marker(self, db_session, authenticated_user):
        """A user whose confidences were created elsewhere (FamilyConfidenceService) gets only the run marker."""
        username = authenticated_user["username"]
        FamilyConfidenceRepository().initialize_for_user(db_session, username)

        assert OnboardingService().initialize_user_state(db_session, username) == 0
        created_at = UserRepository().get_by_username(db_session, username).created_at
        assert stored_last_update(db_session, username) == created_at


class TestWithoutSignedInUser:
    """Seeding script and nightly jobs run with no request user, as scripts/seed_onboarding.py does."""

    @pytest.fixture
    def no_user(self, authenticated_user):
        token = current_username.set(None)
        yield authenticated_user["username"]
        current_username.reset(token)

    def test_owned_rows_are_hidden_without_system_access(self, db_session, seeded_user, no_user):
        """Why the script needs system_access(): the ownership filter hides the run marker."""
        assert UserModelRunRepository().get(db_session, no_user) is None

    def test_reseeding_under_system_access_is_a_no_op(self, db_session, seeded_user, no_user):
        with system_access():
            assert OnboardingService().initialize_user_state(db_session, no_user) == 0
