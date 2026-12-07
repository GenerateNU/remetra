"""
Logs the nightly model has already read are read-only.

A log at or before the user's last run (user_model_runs.last_update) can't be updated or deleted, and an update
can't move a log back to such a time. The day logs response tells the app where that cutoff is.
"""

from datetime import datetime, timedelta, timezone

import pytest

from models.food import Food
from models.food_log import FoodLog
from models.symptom import Symptom
from models.symptom_log import SymptomLog
from repositories.user_model_run_repository import UserModelRunRepository
from schemas.food_log import FoodLogUpdate
from schemas.symptom_log import SymptomLogUpdate
from services.food_log_service import FoodLogService
from services.log_lock_service import LOCKED_MESSAGE, LOCKED_TIME_MESSAGE, LogLockedError, LogLockService
from services.symptom_log_service import SymptomLogService

LAST_RUN = datetime(2026, 12, 5, 8, 0, tzinfo=timezone.utc)
READ = LAST_RUN - timedelta(hours=2)  # the model has seen this
NOT_READ = LAST_RUN + timedelta(hours=2)  # the next run will see this


@pytest.fixture
def username(authenticated_user):
    return authenticated_user["username"]


@pytest.fixture
def last_run(db_session, username):
    """The user's nightly model has run up to LAST_RUN."""
    return UserModelRunRepository().create(db_session, username, LAST_RUN)


@pytest.fixture
def food_log_at(db_session, username):
    food = Food(name="Rice", ingredients=["rice"], username=username)
    db_session.add(food)
    db_session.flush()

    def make(timestamp: datetime) -> FoodLog:
        log = FoodLog(username=username, food_id=food.id, timestamp=timestamp, quantity="1 serving(s)")
        db_session.add(log)
        db_session.flush()
        return log

    return make


@pytest.fixture
def symptom_log_at(db_session, username):
    symptom = Symptom(name="Bloating", location="Stomach", sensation="Pressure", username=username)
    db_session.add(symptom)
    db_session.flush()

    def make(timestamp: datetime) -> SymptomLog:
        log = SymptomLog(username=username, symptom_id=symptom.id, intensity=5, timestamp=timestamp)
        db_session.add(log)
        db_session.flush()
        return log

    return make


class TestLogLockService:
    def test_nothing_is_locked_before_the_first_run(self, db_session, username):
        service = LogLockService()

        assert service.locked_before(db_session, username) is None
        service.ensure_changeable(db_session, username, READ, READ - timedelta(days=30))

    def test_the_cutoff_is_the_last_run(self, db_session, username, last_run):
        assert LogLockService().locked_before(db_session, username) == LAST_RUN

    @pytest.mark.parametrize("current", [READ, LAST_RUN])
    def test_a_log_the_model_has_read_is_locked(self, db_session, username, last_run, current):
        with pytest.raises(LogLockedError, match=LOCKED_MESSAGE):
            LogLockService().ensure_changeable(db_session, username, current)

    def test_a_log_after_the_last_run_can_change(self, db_session, username, last_run):
        LogLockService().ensure_changeable(db_session, username, NOT_READ, NOT_READ + timedelta(hours=1))

    def test_a_log_cannot_move_back_into_what_the_model_has_read(self, db_session, username, last_run):
        with pytest.raises(LogLockedError, match=LOCKED_TIME_MESSAGE):
            LogLockService().ensure_changeable(db_session, username, NOT_READ, READ)

    def test_naive_times_are_read_as_utc(self, db_session, username, last_run):
        with pytest.raises(LogLockedError):
            LogLockService().ensure_changeable(db_session, username, READ.replace(tzinfo=None))
        LogLockService().ensure_changeable(db_session, username, NOT_READ.replace(tzinfo=None))


class TestFoodLogService:
    def test_updates_a_log_the_model_has_not_read(self, db_session, last_run, food_log_at):
        log = food_log_at(NOT_READ)

        updated = FoodLogService().update_food_log(
            db_session, log.id, FoodLogUpdate(quantity="2 serving(s)", notes="late")
        )

        assert updated.quantity == "2 serving(s)"
        assert updated.notes == "late"

    def test_will_not_update_a_log_the_model_has_read(self, db_session, last_run, food_log_at):
        log = food_log_at(READ)

        with pytest.raises(LogLockedError):
            FoodLogService().update_food_log(db_session, log.id, FoodLogUpdate(quantity="2 serving(s)"))
        db_session.refresh(log)
        assert log.quantity == "1 serving(s)"

    def test_will_not_move_a_log_before_the_last_run(self, db_session, last_run, food_log_at):
        log = food_log_at(NOT_READ)

        with pytest.raises(LogLockedError, match=LOCKED_TIME_MESSAGE):
            FoodLogService().update_food_log(db_session, log.id, FoodLogUpdate(timestamp=READ))

    def test_deletes_a_log_the_model_has_not_read(self, db_session, last_run, food_log_at):
        log = food_log_at(NOT_READ)

        assert FoodLogService().delete_food_log_by_id(db_session, log.id) is not None
        assert FoodLogService().get_food_log_by_id(db_session, log.id) is None

    def test_will_not_delete_a_log_the_model_has_read(self, db_session, last_run, food_log_at):
        log = food_log_at(READ)

        with pytest.raises(LogLockedError):
            FoodLogService().delete_food_log_by_id(db_session, log.id)
        assert FoodLogService().get_food_log_by_id(db_session, log.id) is not None


class TestSymptomLogService:
    def test_updates_a_log_the_model_has_not_read(self, db_session, last_run, symptom_log_at):
        log = symptom_log_at(NOT_READ)

        updated = SymptomLogService().update_symptom_log(db_session, log.id, SymptomLogUpdate(intensity=7))

        assert updated.intensity == 7

    def test_will_not_update_a_log_the_model_has_read(self, db_session, last_run, symptom_log_at):
        log = symptom_log_at(READ)

        with pytest.raises(LogLockedError):
            SymptomLogService().update_symptom_log(db_session, log.id, SymptomLogUpdate(intensity=7))

    def test_will_not_move_a_log_before_the_last_run(self, db_session, last_run, symptom_log_at):
        log = symptom_log_at(NOT_READ)

        with pytest.raises(LogLockedError, match=LOCKED_TIME_MESSAGE):
            SymptomLogService().update_symptom_log(db_session, log.id, SymptomLogUpdate(timestamp=READ))

    def test_deletes_a_log_the_model_has_not_read(self, db_session, last_run, symptom_log_at):
        log = symptom_log_at(NOT_READ)

        assert SymptomLogService().delete_symptom_log(db_session, log.id) is True

    def test_will_not_delete_a_log_the_model_has_read(self, db_session, last_run, symptom_log_at):
        log = symptom_log_at(READ)

        with pytest.raises(LogLockedError):
            SymptomLogService().delete_symptom_log(db_session, log.id)
        assert SymptomLogService().get_symptom_log(db_session, log.id) is not None


class TestRouters:
    def test_food_log_update_and_delete_answer_409_when_locked(self, test_client, last_run, food_log_at):
        log = food_log_at(READ)

        put = test_client.put(f"/food-log/{log.id}", json={"quantity": "2 serving(s)"})
        delete = test_client.delete(f"/food-log/{log.id}")

        assert put.status_code == delete.status_code == 409
        assert put.json()["detail"] == delete.json()["detail"] == LOCKED_MESSAGE

    def test_symptom_log_update_and_delete_answer_409_when_locked(self, test_client, last_run, symptom_log_at):
        log = symptom_log_at(READ)

        put = test_client.put(f"/symptom-logs/{log.id}", json={"intensity": 7})
        delete = test_client.delete(f"/symptom-logs/{log.id}")

        assert put.status_code == delete.status_code == 409
        assert put.json()["detail"] == delete.json()["detail"] == LOCKED_MESSAGE

    def test_moving_a_log_back_answers_409(self, test_client, last_run, food_log_at):
        log = food_log_at(NOT_READ)

        response = test_client.put(f"/food-log/{log.id}", json={"timestamp": READ.isoformat()})

        assert response.status_code == 409
        assert response.json()["detail"] == LOCKED_TIME_MESSAGE

    def test_day_logs_say_where_the_lock_is(self, test_client, last_run):
        body = test_client.get("/calendar/day", params={"date": "2026-12-05", "tz": "UTC"}).json()

        assert datetime.fromisoformat(body["locked_before"]) == LAST_RUN

    def test_day_logs_have_no_lock_before_the_first_run(self, test_client, authenticated_user):
        body = test_client.get("/calendar/day", params={"date": "2026-12-05", "tz": "UTC"}).json()

        assert body["locked_before"] is None
