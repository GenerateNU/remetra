"""Integration tests for NightlyRunnerService: one pass brings every onboarded user up to their last local midnight.

The runner commits and rolls back, so it gets its own session on a SAVEPOINT of the test's connection
(runner_db). Its rollbacks then leave the test's users, meals and symptoms in place.
"""

from datetime import datetime
from unittest.mock import patch

import pytest
from sqlalchemy import text
from sqlalchemy.orm import Session

from auth_context import current_username, system_access
from models.symptom import Symptom
from models.symptom_family import SymptomFamily
from models.symptom_log import SymptomLog
from models.user import User
from repositories.family_confidence_repository import FamilyConfidenceRepository
from repositories.food_log_repository import FoodLogRepository
from repositories.user_model_run_repository import UserModelRunRepository
from schemas.food_log import FoodLogCreate
from schemas.recipe import Recipe, RecipeIngredient
from services.nightly_runner_service import NightlyRunnerService, NightlyRunSummary
from services.onboarding_service import OnboardingService
from tests.model_state import assert_same_states, restore, snapshot, stored_last_update
from tests.taxonomy import add_flour, load_components


@pytest.fixture(autouse=True)
def no_recipe_model(monkeypatch):
    """These tests apply real nights. Meal choice may run afterwards; it must not call Gemini."""
    monkeypatch.setattr(
        "services.meal_choice_service.RecipeGenerator.generate",
        lambda self, selection, avoid, names=(): Recipe(
            title="Test dinner",
            ingredients=[RecipeIngredient(name="rice", quantity="1 cup")],
            steps=["Cook."],
            servings=1,
        ),
    )


def utc(text: str) -> datetime:
    return datetime.fromisoformat(text.replace("Z", "+00:00"))


NOW = utc("2026-12-03T08:00Z")  # 3 am EST
SIGN_UP = utc("2026-12-01T12:00Z")
EASTERN_NIGHTS = [utc("2026-12-02T05:00Z"), utc("2026-12-03T05:00Z")]  # local midnights in (SIGN_UP, NOW]


@pytest.fixture
def runner_db(db_session):
    session = Session(bind=db_session.connection(), join_transaction_mode="create_savepoint")
    yield session
    session.close()


@pytest.fixture
def components(db_session):
    return load_components(db_session)


@pytest.fixture
def add_user(db_session):
    """Factory: add a user who signed up at SIGN_UP and, unless told otherwise, finished onboarding."""

    def _add(username, timezone="America/New_York", onboarded=True):
        user = User(
            username=username,
            email=f"{username}@example.com",
            created_at=SIGN_UP,
            timezone=timezone,
            disease=[] if onboarded else None,
        )
        db_session.add(user)
        db_session.flush()
        return user

    return _add


@pytest.fixture
def eli(db_session, authenticated_user):
    """The signed-in user, who signed up at SIGN_UP in New York and finished onboarding."""
    username = authenticated_user["username"]
    user = db_session.get(User, username)
    user.created_at = SIGN_UP
    user.timezone = "America/New_York"
    user.disease = []
    db_session.flush()
    return username


@pytest.fixture
def log_meal(db_session, created_food):
    """Factory: log a meal of created_food (flour, cheese, tomato) at a time."""

    def _log(timestamp):
        return FoodLogRepository().create_food_log(
            db_session, FoodLogCreate(food_id=created_food.id, timestamp=timestamp)
        )

    return _log


@pytest.fixture
def log_gi_symptom(db_session, eli):
    """Factory: log a GI symptom (abdominal cramping) for eli at a time."""
    symptom = Symptom(username=eli, name="cramps", location="Abdomen", sensation="Cramping")
    db_session.add(symptom)
    db_session.flush()

    def _log(timestamp):
        log = SymptomLog(username=eli, symptom_id=symptom.id, intensity=5, timestamp=timestamp)
        db_session.add(log)
        db_session.flush()
        return log

    return _log


def last_update(db, username):
    with system_access():
        return stored_last_update(db, username)


def state(db, username):
    with system_access():
        return snapshot(db, username)


def gi_background(db, username):
    with system_access():
        return FamilyConfidenceRepository().get_background_total(db, username, SymptomFamily.GI)


def test_each_user_ends_at_their_local_midnight(db_session, runner_db, components, add_user):
    add_user("ana", timezone="America/Los_Angeles")
    add_user("eli", timezone="America/New_York")

    summary = NightlyRunnerService().run_all_users(runner_db, NOW)

    assert last_update(db_session, "ana") == utc("2026-12-03T08:00Z")
    assert last_update(db_session, "eli") == utc("2026-12-03T05:00Z")
    assert summary.nights_by_user == {"ana": 2, "eli": 2}


def test_no_timezone_uses_eastern(db_session, runner_db, components, add_user):
    add_user("nora", timezone=None)

    NightlyRunnerService().run_all_users(runner_db, NOW)

    assert last_update(db_session, "nora") == utc("2026-12-03T05:00Z")


def test_steps_night_by_night(db_session, runner_db, components, eli, log_meal, log_gi_symptom):
    """A user two nights behind gets one run per local midnight, ending where nightly runs would have."""
    add_flour(db_session, components)
    log_meal(utc("2026-12-01T17:00Z"))
    log_gi_symptom(utc("2026-12-02T02:00Z"))
    OnboardingService().initialize_user_state(runner_db, eli)
    before = snapshot(db_session, eli)
    runner = NightlyRunnerService()

    with patch.object(runner.nightly, "run_user_night", wraps=runner.nightly.run_user_night) as night:
        runner.run_all_users(runner_db, NOW)
    after_pass = snapshot(db_session, eli)

    assert [c.args[2] for c in night.call_args_list] == EASTERN_NIGHTS
    assert after_pass["confidences"] != before["confidences"], "the meal and symptom should move confidences"

    restore(runner_db, eli, before)
    for as_of in EASTERN_NIGHTS:
        runner.nightly.run_user_night(runner_db, eli, as_of)
    by_hand = snapshot(db_session, eli)

    assert_same_states(after_pass, by_hand)


def test_first_night_starts_at_sign_up(db_session, runner_db, components, eli, log_gi_symptom):
    """A never-seeded user is seeded at sign-up, so what they logged before their first pass counts."""
    log_gi_symptom(utc("2026-12-01T20:00Z"))
    runner = NightlyRunnerService()
    real_night = runner.nightly.run_user_night
    starts = []

    def night(db, username, as_of):
        starts.append(stored_last_update(db, username))
        real_night(db, username, as_of)

    with patch.object(runner.nightly, "run_user_night", side_effect=night):
        runner.run_all_users(runner_db, NOW)

    assert starts == [SIGN_UP, EASTERN_NIGHTS[0]]
    assert gi_background(db_session, eli) > 0


def test_waiting_for_onboarding(db_session, runner_db, components, add_user):
    """A user who hasn't saved their conditions is skipped, then gets every night since sign-up once they do."""
    user = add_user("wes", onboarded=False)

    summary = NightlyRunnerService().run_all_users(runner_db, NOW)

    assert summary.waiting_for_onboarding == ["wes"]
    with system_access():
        assert UserModelRunRepository().get(db_session, "wes") is None
        assert not FamilyConfidenceRepository().has_confidences(db_session, "wes")

    user.disease = []
    db_session.flush()
    summary = NightlyRunnerService().run_all_users(runner_db, NOW)

    assert summary.nights_by_user["wes"] == 2


def test_failure_is_isolated(db_session, runner_db, components, add_user, caplog):
    """One user's failing night is rolled back and logged; the next user still runs."""
    add_user("alice")
    add_user("bob")
    runner = NightlyRunnerService()
    real_night = runner.nightly.run_user_night

    def night(db, username, as_of):
        if username == "alice":
            raise RuntimeError("boom")
        real_night(db, username, as_of)

    with patch.object(runner.nightly, "run_user_night", side_effect=night):
        summary = runner.run_all_users(runner_db, NOW)

    assert summary.failed == ["alice"]
    assert summary.nights_by_user == {"bob": 2}
    assert last_update(db_session, "alice") == SIGN_UP
    assert last_update(db_session, "bob") == EASTERN_NIGHTS[-1]
    assert any(r.name == "nightly" and r.exc_info and "alice" in r.getMessage() for r in caplog.records)


def test_failure_keeps_the_nights_before_it(db_session, runner_db, components, add_user):
    """Each night commits on its own: a failure on night 2 keeps night 1, and the user is listed only as failed."""
    add_user("alice")
    runner = NightlyRunnerService()
    real_night = runner.nightly.run_user_night

    def night(db, username, as_of):
        if as_of == EASTERN_NIGHTS[1]:
            raise RuntimeError("boom")
        real_night(db, username, as_of)

    with patch.object(runner.nightly, "run_user_night", side_effect=night):
        summary = runner.run_all_users(runner_db, NOW)

    assert summary.failed == ["alice"]
    assert summary.nights_by_user == {}
    assert last_update(db_session, "alice") == EASTERN_NIGHTS[0]


def test_database_error_is_rolled_back_so_the_next_user_still_runs(db_session, runner_db, components, add_user):
    """A real SQL error aborts Postgres's transaction; without db.rollback() every later user would fail too."""
    add_user("alice")
    add_user("bob")
    runner = NightlyRunnerService()
    real_collect = runner.nightly.collect_night_logs

    def collect(db, username, last_update, as_of):
        if username == "alice":
            db.execute(text("SELECT 1/0"))  # raises DataError after the row lock is taken
        return real_collect(db, username, last_update, as_of)

    with patch.object(runner.nightly, "collect_night_logs", side_effect=collect):
        summary = runner.run_all_users(runner_db, NOW)

    assert summary.failed == ["alice"]
    assert summary.nights_by_user == {"bob": 2}
    assert last_update(db_session, "alice") == SIGN_UP
    assert last_update(db_session, "bob") == EASTERN_NIGHTS[-1]


def test_every_user_fails_without_taxonomy(db_session, runner_db, add_user):
    """With no components nobody can be seeded: the pass still finishes, and the next pass tries them again."""
    add_user("bob")
    add_user("alice")

    summary = NightlyRunnerService().run_all_users(runner_db, NOW)

    assert summary.failed == ["alice", "bob"]
    assert summary.nights_by_user == {}

    load_components(db_session)
    summary = NightlyRunnerService().run_all_users(runner_db, NOW)

    assert summary.failed == []
    assert summary.nights_by_user == {"alice": 2, "bob": 2}


def test_second_pass_is_a_no_op(db_session, runner_db, components, add_user):
    add_user("eli")
    add_user("ana")
    runner = NightlyRunnerService()
    runner.run_all_users(runner_db, NOW)
    after_first = {name: state(db_session, name) for name in ("ana", "eli")}

    summary = runner.run_all_users(runner_db, NOW)

    assert summary.nights_by_user == {}
    assert summary.up_to_date == ["ana", "eli"]
    for name in ("ana", "eli"):
        assert_same_states(state(db_session, name), after_first[name])


def test_runs_without_signed_in_user(db_session, runner_db, components, eli, log_gi_symptom):
    """The pass opens system_access() itself, so it sees each user's rows with nobody signed in."""
    log_gi_symptom(utc("2026-12-01T20:00Z"))
    token = current_username.set(None)
    try:
        summary = NightlyRunnerService().run_all_users(runner_db, NOW)
    finally:
        current_username.reset(token)

    assert summary.nights_by_user == {eli: 2}
    assert last_update(db_session, eli) == EASTERN_NIGHTS[-1]
    assert gi_background(db_session, eli) > 0


def test_pass_ignores_a_signed_in_user(db_session, runner_db, components, add_user):
    """New rows are stamped with the signed-in user, so the pass clears it: each marker keeps its own owner."""
    add_user("ana")
    add_user("bob", onboarded=False)
    token = current_username.set("bob")
    try:
        summary = NightlyRunnerService().run_all_users(runner_db, NOW)
        assert current_username.get() == "bob"  # put back for whoever called
    finally:
        current_username.reset(token)

    assert summary.failed == []
    assert summary.nights_by_user == {"ana": 2}
    assert last_update(db_session, "ana") == EASTERN_NIGHTS[-1]
    with system_access():
        assert UserModelRunRepository().get(db_session, "bob") is None


def test_signed_in_user_is_put_back_when_the_pass_raises(runner_db):
    runner = NightlyRunnerService()
    token = current_username.set("bob")
    try:
        with patch.object(runner.user_repo, "get_nightly_users", side_effect=RuntimeError("db down")):
            with pytest.raises(RuntimeError):
                runner.run_all_users(runner_db, NOW)
        assert current_username.get() == "bob"
    finally:
        current_username.reset(token)


def test_summary_line():
    summary = NightlyRunSummary(
        now=NOW, nights_by_user={"a": 2, "b": 1}, up_to_date=["c"], waiting_for_onboarding=[], failed=["d"]
    )

    assert str(summary) == (
        "nightly pass at 2026-12-03T08:00Z: "
        "2 users updated (3 nights), 1 up to date, 0 waiting for onboarding, 1 failed: d"
    )
    assert str(NightlyRunSummary(now=NOW)) == (
        "nightly pass at 2026-12-03T08:00Z: "
        "0 users updated (0 nights), 0 up to date, 0 waiting for onboarding, 0 failed"
    )
