"""Integration tests for NightlyUpdateService: which logs a night reads, and the run bookkeeping around it.

The model's numbers are checked in test_nightly_update_cases.py. These tests use the real 40 components.
"""

from datetime import datetime, timedelta, timezone

import pytest
import yaml

from auth_context import current_username, system_access
from models.component import Component
from models.ingredient import Ingredient
from models.ingredient_component import IngredientComponent
from models.symptom import Symptom
from models.symptom_family import SymptomFamily
from models.symptom_log import SymptomLog
from repositories.family_confidence_repository import FamilyConfidenceRepository
from repositories.food_log_repository import FoodLogRepository
from repositories.user_model_run_repository import UserModelRunRepository
from schemas.food_log import FoodLogCreate
from services.onboarding_service import CONDITION_FILE, OnboardingService
from tests.model_state import assert_same_states, restore, snapshot, stored_last_update

COMPONENTS_FILE = CONDITION_FILE.parent / "components.yaml"

T0 = datetime(2025, 3, 1, 3, 0, tzinfo=timezone.utc)  # pinned "last update" after seeding
NIGHT_1 = T0 + timedelta(days=1)
NIGHT_2 = T0 + timedelta(days=2)

# (location, sensation) pairs that symptom_routing.yaml sends to each outcome
SYMPTOM_KINDS = {
    "gi": ("Abdomen", "Cramping"),
    "skin": ("Skin", "Itching"),
    "head": ("Head", "Throbbing"),
    "other": ("Joints", "Aching"),
    "red_flag": ("Chest", "Pain"),
}


def _service():
    """The service under test (imported here so each test fails on its own until it exists)."""
    from services.nightly_update_service import NightlyUpdateService

    return NightlyUpdateService()


def _ids(logs):
    return {log.id for log in logs}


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
def flour(db_session, components):
    """A taxonomy entry for created_food's "flour" (gluten, level 3), so its meals move confidences."""
    gluten = next(c for c in components if c.slug == "gluten")
    ingredient = Ingredient(slug="test_flour", canonical_name="flour")
    db_session.add(ingredient)
    db_session.flush()
    db_session.add(
        IngredientComponent(
            ingredient_id=ingredient.id, component_id=gluten.id, concentration_level=3, confidence="high"
        )
    )
    db_session.flush()
    return ingredient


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


@pytest.fixture
def two_days_of_meals(db_session, authenticated_user, created_food, flour):
    """One meal on each of the two days after T0."""
    repo = FoodLogRepository()
    for ts in (T0 + timedelta(hours=10), T0 + timedelta(hours=34)):
        repo.create_food_log(db_session, FoodLogCreate(food_id=created_food.id, timestamp=ts))


@pytest.fixture
def log_symptom(db_session, authenticated_user):
    """Factory: log a symptom of the given kind at a time, returning the SymptomLog."""
    symptoms = {}

    def _log(kind, timestamp):
        if kind not in symptoms:
            location, sensation = SYMPTOM_KINDS[kind]
            symptom = Symptom(
                username=authenticated_user["username"], name=kind, location=location, sensation=sensation
            )
            db_session.add(symptom)
            db_session.flush()
            symptoms[kind] = symptom
        log = SymptomLog(
            username=authenticated_user["username"], symptom_id=symptoms[kind].id, intensity=5, timestamp=timestamp
        )
        db_session.add(log)
        db_session.flush()
        return log

    return _log


@pytest.fixture
def log_meal(db_session, created_food):
    """Factory: log a meal of created_food at a time, returning the FoodLog."""
    repo = FoodLogRepository()

    def _log(timestamp):
        return repo.create_food_log(db_session, FoodLogCreate(food_id=created_food.id, timestamp=timestamp))

    return _log


class TestRunUserNight:
    """Run bookkeeping: seeding, last_update, and repeated or missed nights."""

    def test_first_night_for_new_user(self, db_session, authenticated_user):
        """A user with no state is seeded, the night runs, and last_update moves to as_of."""
        username = authenticated_user["username"]
        as_of = datetime.now(timezone.utc) + timedelta(days=1)

        _service().run_user_night(db_session, username, as_of)

        assert stored_last_update(db_session, username) == as_of
        assert FamilyConfidenceRepository().has_confidences(db_session, username)

    def test_stamps_last_update(self, db_session, seeded_user, two_days_of_meals):
        """After a run the stored last_update is as_of."""
        _service().run_user_night(db_session, seeded_user, NIGHT_1)

        assert stored_last_update(db_session, seeded_user) == NIGHT_1

    def test_stamps_last_update_with_no_logs(self, db_session, seeded_user):
        """A night with nothing logged still moves last_update forward."""
        _service().run_user_night(db_session, seeded_user, NIGHT_1)

        assert stored_last_update(db_session, seeded_user) == NIGHT_1

    def test_same_night_twice_changes_nothing(self, db_session, seeded_user, two_days_of_meals):
        """Running the same night again leaves every stored value unchanged."""
        service = _service()
        service.run_user_night(db_session, seeded_user, NIGHT_1)
        after_first = snapshot(db_session, seeded_user)

        service.run_user_night(db_session, seeded_user, NIGHT_1)

        assert_same_states(snapshot(db_session, seeded_user), after_first)

    def test_late_run_for_earlier_night_is_a_no_op(self, db_session, seeded_user, two_days_of_meals):
        """A delayed job for a night already covered by catch-up changes nothing."""
        service = _service()
        service.run_user_night(db_session, seeded_user, NIGHT_2)
        after_catch_up = snapshot(db_session, seeded_user)

        service.run_user_night(db_session, seeded_user, NIGHT_1)

        assert_same_states(snapshot(db_session, seeded_user), after_catch_up)

    def test_missed_night_matches_running_every_night(self, db_session, seeded_user, two_days_of_meals):
        """With no symptoms, skipping a night and catching up ends in the same state as running both nights."""
        service = _service()
        initial = snapshot(db_session, seeded_user)

        # Missed night: jump straight to night 2.
        service.run_user_night(db_session, seeded_user, NIGHT_2)
        caught_up = snapshot(db_session, seeded_user)

        # Rewind, then run both nights in order.
        restore(db_session, seeded_user, initial)
        service.run_user_night(db_session, seeded_user, NIGHT_1)
        service.run_user_night(db_session, seeded_user, NIGHT_2)
        every_night = snapshot(db_session, seeded_user)

        assert caught_up["confidences"] != initial["confidences"], (
            "no confidences changed; created_food needs at least one component for this test to mean anything"
        )
        assert_same_states(caught_up, every_night)

    def test_runs_with_real_symptoms(self, db_session, seeded_user, log_meal, log_symptom, flour):
        """Regression: a night with real symptom logs routes them and runs to the end."""
        log_symptom("skin", T0 + timedelta(hours=5))
        log_meal(T0 + timedelta(hours=1))

        _service().run_user_night(db_session, seeded_user, NIGHT_1)

        assert stored_last_update(db_session, seeded_user) == NIGHT_1
        assert FamilyConfidenceRepository().get_background_total(db_session, seeded_user, SymptomFamily.SKIN) > 0


class TestCollectNightLogs:
    """Which logs a nightly run reads for the window (T0, NIGHT_1]."""

    def test_reads_meals_whose_window_can_reach_the_night(self, db_session, seeded_user, log_meal):
        """The longest window (SKIN) is 48 h, so meals from 48 h before the last update can still count tonight."""
        inside = log_meal(T0 - timedelta(hours=48))
        outside = log_meal(T0 - timedelta(hours=48, seconds=1))
        recent = log_meal(T0 + timedelta(hours=2))

        meals, symptoms = _service().collect_night_logs(db_session, seeded_user, T0, NIGHT_1)

        assert symptoms == []
        assert _ids(meals) == {inside.id, recent.id}
        assert outside.id not in _ids(meals)

    def test_symptoms_before_last_update_are_not_observed(self, db_session, seeded_user, log_symptom):
        """A symptom at exactly last_update belongs to the previous night."""
        log_symptom("gi", T0)
        log_symptom("gi", T0 - timedelta(hours=3))

        _, symptoms = _service().collect_night_logs(db_session, seeded_user, T0, NIGHT_1)

        assert symptoms == []

    def test_symptoms_are_routed_to_their_family(self, db_session, seeded_user, log_symptom):
        gi = log_symptom("gi", T0 + timedelta(hours=2))
        skin = log_symptom("skin", T0 + timedelta(hours=3))

        _, symptoms = _service().collect_night_logs(db_session, seeded_user, T0, NIGHT_1)

        assert {(s.id, s.family) for s in symptoms} == {(gi.id, SymptomFamily.GI), (skin.id, SymptomFamily.SKIN)}

    @pytest.mark.parametrize("kind", ["other", "red_flag"])
    def test_unmodeled_symptoms_are_ignored(self, db_session, seeded_user, log_symptom, kind):
        """Symptoms with no family confidences are not observed."""
        log_symptom(kind, T0 + timedelta(hours=2))

        _, symptoms = _service().collect_night_logs(db_session, seeded_user, T0, NIGHT_1)

        assert symptoms == []


class TestWithoutSignedInUser:
    """Nightly jobs run with no request user, as scripts/seed_onboarding.py does."""

    def test_run_user_night_under_system_access(self, db_session, seeded_user, log_meal):
        log_meal(T0 + timedelta(hours=2))  # logged while signed in, so the row has an owner
        token = current_username.set(None)
        try:
            with system_access():
                _service().run_user_night(db_session, seeded_user, NIGHT_1)
                assert stored_last_update(db_session, seeded_user) == NIGHT_1
        finally:
            current_username.reset(token)
