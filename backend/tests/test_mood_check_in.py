"""Tests for quick mood check-ins: repository, service, and router."""

import datetime as dt
from datetime import datetime, timezone
from unittest.mock import MagicMock
from uuid import uuid4

import pytest

from models.mood_check_in import MoodCheckIn
from models.user import User
from repositories.mood_check_in_repository import MoodCheckInRepository
from schemas.food_log import FoodLogCreate
from schemas.mood_check_in import CheckInChoice, CheckInSource, MoodCheckInCreate
from services.food_log_service import FoodLogService
from services.mood_check_in_service import FoodLogNotFoundError, MoodCheckInService

NY = "America/New_York"
TUESDAY = dt.date(2026, 12, 1)
# 23:30 Tuesday in New York is already Wednesday in UTC
TUESDAY_LATE = datetime(2026, 12, 2, 4, 30, tzinfo=timezone.utc)
TUESDAY_NOON = datetime(2026, 12, 1, 17, 0, tzinfo=timezone.utc)
WEDNESDAY_MORNING = datetime(2026, 12, 2, 14, 0, tzinfo=timezone.utc)


@pytest.fixture
def username(authenticated_user):
    return authenticated_user["username"]


@pytest.fixture
def food_log(db_session, username, created_food):
    return FoodLogService().create_food_log(
        db_session, FoodLogCreate(username=username, food_id=created_food.id, timestamp=TUESDAY_NOON)
    )


def _save(db, username, at, choice="good", **kwargs):
    return MoodCheckInRepository().create(db, username, choice, at, "in_app", **kwargs)


class TestMoodCheckInRepository:
    def test_day_uses_the_users_clock(self, db_session, username):
        _save(db_session, username, TUESDAY_LATE, "okay")
        _save(db_session, username, TUESDAY_NOON, "good")
        _save(db_session, username, WEDNESDAY_MORNING, "not_great")

        tuesday = MoodCheckInRepository().get_for_local_day(db_session, username, TUESDAY, NY)

        assert [c.choice for c in tuesday] == ["good", "okay"]  # oldest first, late evening included

    def test_only_the_users_own_check_ins(self, db_session, username):
        db_session.add(User(username="someone_else", email="else@example.com"))
        db_session.flush()
        _save(db_session, "someone_else", TUESDAY_NOON)

        assert MoodCheckInRepository().get_for_local_day(db_session, username, TUESDAY, NY) == []

    def test_write_errors_roll_back(self):
        db = MagicMock()
        db.commit.side_effect = RuntimeError("db down")

        with pytest.raises(RuntimeError):
            _save(db, "someone", TUESDAY_NOON)
        db.rollback.assert_called_once()

    def test_deleting_the_meal_keeps_the_check_in(self, db_session, username, food_log):
        check_in = _save(db_session, username, TUESDAY_NOON, food_log_id=food_log.id)

        FoodLogService().delete_food_log_by_id(db_session, food_log.id)
        db_session.refresh(check_in)

        assert check_in.food_log_id is None

    def test_deleting_a_user_removes_their_check_ins(self, db_session, username):
        _save(db_session, username, TUESDAY_NOON)

        db_session.delete(db_session.get(User, username))
        db_session.commit()

        assert db_session.query(MoodCheckIn).filter(MoodCheckIn.username == username).all() == []


class TestMoodCheckInService:
    def test_saves_with_the_given_time_and_meal(self, db_session, username, food_log):
        data = MoodCheckInCreate(
            choice=CheckInChoice.NOT_GREAT,
            checked_in_at=TUESDAY_LATE,
            food_log_id=food_log.id,
            source=CheckInSource.NOTIFICATION,
        )

        saved = MoodCheckInService().create(db_session, username, data)

        assert (saved.choice, saved.source, saved.food_log_id) == (
            CheckInChoice.NOT_GREAT,
            CheckInSource.NOTIFICATION,
            food_log.id,
        )
        assert saved.checked_in_at == TUESDAY_LATE

    def test_time_defaults_to_now(self, db_session, username):
        saved = MoodCheckInService().create(
            db_session, username, MoodCheckInCreate(choice=CheckInChoice.OKAY), now=TUESDAY_NOON
        )

        assert saved.checked_in_at == TUESDAY_NOON
        assert saved.source == CheckInSource.IN_APP

    def test_unknown_meal_is_rejected(self, db_session, username):
        with pytest.raises(FoodLogNotFoundError):
            MoodCheckInService().create(
                db_session, username, MoodCheckInCreate(choice=CheckInChoice.GOOD, food_log_id=uuid4())
            )

    def test_someone_elses_meal_is_rejected(self, db_session, username, food_log):
        db_session.add(User(username="someone_else", email="else@example.com"))
        db_session.flush()

        with pytest.raises(FoodLogNotFoundError):
            MoodCheckInService().create(
                db_session, "someone_else", MoodCheckInCreate(choice=CheckInChoice.GOOD, food_log_id=food_log.id)
            )

    def test_list_for_day(self, db_session, username):
        _save(db_session, username, TUESDAY_NOON, "okay")

        listed = MoodCheckInService().list_for_day(db_session, username, TUESDAY, NY)

        assert [c.choice for c in listed] == [CheckInChoice.OKAY]

    def test_unknown_timezone_is_a_value_error(self, db_session, username):
        with pytest.raises(ValueError):
            MoodCheckInService().list_for_day(db_session, username, TUESDAY, "Not/AZone")


class TestMoodCheckInRouter:
    def test_save_then_list(self, test_client, authenticated_user, food_log):
        body = {
            "choice": "not_great",
            "checked_in_at": TUESDAY_LATE.isoformat(),
            "food_log_id": str(food_log.id),
            "source": "notification",
        }

        created = test_client.post("/check-ins", json=body)
        assert created.status_code == 201, created.text
        assert created.json()["choice"] == "not_great"

        listed = test_client.get("/check-ins", params={"date": "2026-12-01", "tz": NY})
        assert listed.status_code == 200
        assert [c["id"] for c in listed.json()] == [created.json()["id"]]

    def test_minimal_body_defaults_to_now_and_in_app(self, test_client, authenticated_user):
        created = test_client.post("/check-ins", json={"choice": "good"})

        assert created.status_code == 201, created.text
        assert created.json()["source"] == "in_app"
        assert created.json()["food_log_id"] is None

    @pytest.mark.parametrize(
        "body",
        [
            {"choice": "great"},
            {"choice": "good", "source": "email"},
            {"choice": "good", "checked_in_at": "2026-12-01T12:00:00"},  # no timezone offset
        ],
    )
    def test_bad_body_is_422(self, test_client, authenticated_user, body):
        assert test_client.post("/check-ins", json=body).status_code == 422

    def test_unknown_meal_is_404(self, test_client, authenticated_user):
        response = test_client.post("/check-ins", json={"choice": "good", "food_log_id": str(uuid4())})
        assert response.status_code == 404

    def test_bad_timezone_is_422(self, test_client, authenticated_user):
        assert test_client.get("/check-ins", params={"date": "2026-12-01", "tz": "Not/AZone"}).status_code == 422

    def test_date_and_timezone_are_required(self, test_client, authenticated_user):
        assert test_client.get("/check-ins", params={"tz": NY}).status_code == 422
        assert test_client.get("/check-ins", params={"date": "2026-12-01"}).status_code == 422
