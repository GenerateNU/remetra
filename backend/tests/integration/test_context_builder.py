"""Integration tests for the chatbot ContextBuilder against a real database.

"Now" is frozen inside chatbot.context_builder so window boundaries are exact.
"""

from datetime import date, datetime, timedelta, timezone
from uuid import uuid4
from zoneinfo import ZoneInfo

import pytest

from analysis.weekly_labels import Label
from auth_context import current_username
from chatbot.context_builder import (
    FOOD_LOG_FIELDS,
    SYMPTOM_LOG_FIELDS,
    ContextBuilder,
    _meal_for,
    _next_sunday,
    _update_week,
)
from models.ingredient import Ingredient
from models.user import User
from models.user_ingredient import IngredientPreference
from repositories.symptom_repository import SymptomRepository
from repositories.user_ingredient_repository import UserIngredientRepository
from repositories.user_repository import UserRepository
from schemas.food_log import FoodLogCreate
from schemas.symptom import SymptomCreate
from schemas.symptom_log import SymptomLogCreate
from schemas.user import UserUpdate
from schemas.weekly_results import LabelMember, WeeklyLabelItem, WeeklyResultsResponse
from services.food_log_service import FoodLogService
from services.symptom_log_service import SymptomLogService
from tests.integration import test_weekly_results as weekly_data

FROZEN_NOW = datetime(2026, 6, 15, 12, 0, 0, tzinfo=timezone.utc)
ONE_MICROSECOND = timedelta(microseconds=1)


class _FrozenDatetime(datetime):
    """datetime whose now() always returns FROZEN_NOW."""

    @classmethod
    def now(cls, tz=None):
        return FROZEN_NOW.astimezone(tz) if tz else FROZEN_NOW.replace(tzinfo=None)


# --------------------------------------------------------------------------- #
# Fixtures and helpers
# --------------------------------------------------------------------------- #


@pytest.fixture(autouse=True)
def frozen_now(monkeypatch):
    monkeypatch.setattr("chatbot.context_builder.datetime", _FrozenDatetime)
    return FROZEN_NOW


@pytest.fixture
def builder():
    return ContextBuilder()


@pytest.fixture
def symptom(db_session, authenticated_user):
    return SymptomRepository().create_symptom(
        db_session, SymptomCreate(name="headache", location="head", sensation="ache")
    )


@pytest.fixture
def second_symptom(db_session, authenticated_user):
    return SymptomRepository().create_symptom(
        db_session, SymptomCreate(name="bloating", location="stomach", sensation="pressure")
    )


@pytest.fixture
def other_user(db_session, authenticated_user):
    """A second user. Rows created inside `as_other_user()` are owned by them."""
    UserRepository().create(
        db=db_session, username="otheruser", email="other@example.com", clerk_user_id="user_otherclerk"
    )
    return "otheruser"


class _AsUser:
    """Temporarily switch the signed-in user so new rows are stamped with them."""

    def __init__(self, username):
        self.username = username

    def __enter__(self):
        self.token = current_username.set(self.username)

    def __exit__(self, *exc):
        current_username.reset(self.token)


def log_food(db, food_id, timestamp):
    return FoodLogService().create_food_log(db, FoodLogCreate(food_id=food_id, timestamp=timestamp))


def log_symptom(db, symptom_id, timestamp, intensity=5):
    return SymptomLogService().create_symptom_log(
        db, SymptomLogCreate(symptom_id=symptom_id, intensity=intensity, timestamp=timestamp)
    )


def ids(logs):
    """Identify logs by timestamp, since the bot-facing dicts carry no log id."""
    return {log["timestamp"] for log in logs}


HIDDEN_FIELDS = {"id", "username", "created_at"}


# --------------------------------------------------------------------------- #
# get_logs
# --------------------------------------------------------------------------- #


class TestGetLogs:
    def test_returns_empty_structure_when_user_has_no_logs(self, db_session, builder, authenticated_user):
        result = builder.get_logs(db_session)

        assert result == {"food_logs": [], "symptom_logs": [], "check_ins": []}

    def test_returns_logs_inside_window(self, db_session, builder, created_food, symptom):
        food = log_food(db_session, created_food.id, FROZEN_NOW - timedelta(days=5))
        sym = log_symptom(db_session, symptom.id, FROZEN_NOW - timedelta(days=5))

        result = builder.get_logs(db_session)

        assert ids(result["food_logs"]) == {food.timestamp}
        assert ids(result["symptom_logs"]) == {sym.timestamp}

    def test_returns_only_bot_facing_fields(self, db_session, builder, created_food, symptom):
        log_food(db_session, created_food.id, FROZEN_NOW - timedelta(days=1))
        log_symptom(db_session, symptom.id, FROZEN_NOW - timedelta(days=1))

        result = builder.get_logs(db_session)

        assert [set(log) for log in result["food_logs"]] == [FOOD_LOG_FIELDS]
        assert [set(log) for log in result["symptom_logs"]] == [SYMPTOM_LOG_FIELDS]

    def test_hides_id_username_and_created_at(self, db_session, builder, created_food, symptom):
        log_food(db_session, created_food.id, FROZEN_NOW - timedelta(days=1))
        log_symptom(db_session, symptom.id, FROZEN_NOW - timedelta(days=1))

        result = builder.get_logs(db_session)

        logs = result["food_logs"] + result["symptom_logs"]
        assert len(logs) == 2
        for log in logs:
            assert "id" not in log
            assert "username" not in log
            assert "created_at" not in log
            assert "testuser" not in log.values()

    def test_returns_plain_dicts(self, db_session, builder, created_food, symptom):
        log_food(db_session, created_food.id, FROZEN_NOW - timedelta(days=1))
        log_symptom(db_session, symptom.id, FROZEN_NOW - timedelta(days=1))

        result = builder.get_logs(db_session)

        assert all(type(log) is dict for log in result["food_logs"] + result["symptom_logs"])

    def test_field_values_match_logged_entry(self, db_session, builder, created_food, symptom):
        when = FROZEN_NOW - timedelta(days=1)
        log_symptom(db_session, symptom.id, when, intensity=7)

        (log,) = builder.get_logs(db_session)["symptom_logs"]

        assert log["symptom_id"] == symptom.id
        assert log["intensity"] == 7
        assert log["timestamp"] == when

    def test_food_logs_name_the_food(self, db_session, builder, created_food, symptom):
        log_food(db_session, created_food.id, FROZEN_NOW - timedelta(days=1))

        (log,) = builder.get_logs(db_session)["food_logs"]

        assert log["food"] == "test pizza"
        assert log["food_id"] == created_food.id

    def test_symptom_logs_name_the_symptom(self, db_session, builder, created_food, symptom):
        log_symptom(db_session, symptom.id, FROZEN_NOW - timedelta(days=1))

        (log,) = builder.get_logs(db_session)["symptom_logs"]

        assert log["symptom"] == "headache"
        assert log["symptom_id"] == symptom.id

    def test_excludes_logs_older_than_window(self, db_session, builder, created_food, symptom):
        log_food(db_session, created_food.id, FROZEN_NOW - timedelta(days=60))
        log_symptom(db_session, symptom.id, FROZEN_NOW - timedelta(days=60))

        result = builder.get_logs(db_session)

        assert result["food_logs"] == []
        assert result["symptom_logs"] == []

    def test_excludes_future_logs(self, db_session, builder, created_food, symptom):
        log_food(db_session, created_food.id, FROZEN_NOW + ONE_MICROSECOND)
        log_symptom(db_session, symptom.id, FROZEN_NOW + timedelta(days=1))

        result = builder.get_logs(db_session)

        assert result["food_logs"] == []
        assert result["symptom_logs"] == []

    def test_includes_log_exactly_at_now(self, db_session, builder, created_food, symptom):
        food = log_food(db_session, created_food.id, FROZEN_NOW)
        sym = log_symptom(db_session, symptom.id, FROZEN_NOW)

        result = builder.get_logs(db_session)

        assert ids(result["food_logs"]) == {food.timestamp}
        assert ids(result["symptom_logs"]) == {sym.timestamp}

    def test_default_window_includes_log_exactly_30_days_ago(self, db_session, builder, created_food, symptom):
        food = log_food(db_session, created_food.id, FROZEN_NOW - timedelta(days=30))
        sym = log_symptom(db_session, symptom.id, FROZEN_NOW - timedelta(days=30))

        result = builder.get_logs(db_session)

        assert ids(result["food_logs"]) == {food.timestamp}
        assert ids(result["symptom_logs"]) == {sym.timestamp}

    def test_default_window_excludes_log_just_over_30_days_ago(self, db_session, builder, created_food, symptom):
        log_food(db_session, created_food.id, FROZEN_NOW - timedelta(days=30) - ONE_MICROSECOND)
        log_symptom(db_session, symptom.id, FROZEN_NOW - timedelta(days=30) - ONE_MICROSECOND)

        result = builder.get_logs(db_session)

        assert result["food_logs"] == []
        assert result["symptom_logs"] == []

    def test_custom_days_narrows_window(self, db_session, builder, created_food, symptom):
        recent = log_food(db_session, created_food.id, FROZEN_NOW - timedelta(days=6))
        log_food(db_session, created_food.id, FROZEN_NOW - timedelta(days=8))
        recent_sym = log_symptom(db_session, symptom.id, FROZEN_NOW - timedelta(days=7))
        log_symptom(db_session, symptom.id, FROZEN_NOW - timedelta(days=7) - ONE_MICROSECOND)

        result = builder.get_logs(db_session, days=7)

        assert ids(result["food_logs"]) == {recent.timestamp}
        assert ids(result["symptom_logs"]) == {recent_sym.timestamp}

    def test_mixed_logs_only_returns_those_in_window(self, db_session, builder, created_food, symptom):
        inside = {
            log_food(db_session, created_food.id, FROZEN_NOW - timedelta(days=d)).timestamp for d in (0, 1, 15, 29)
        }
        for d in (31, 90, -1):
            log_food(db_session, created_food.id, FROZEN_NOW - timedelta(days=d))

        result = builder.get_logs(db_session)

        assert ids(result["food_logs"]) == inside

    def test_days_zero_only_includes_logs_at_exactly_now(self, db_session, builder, created_food, symptom):
        at_now = log_food(db_session, created_food.id, FROZEN_NOW)
        log_food(db_session, created_food.id, FROZEN_NOW - ONE_MICROSECOND)

        result = builder.get_logs(db_session, days=0)

        assert ids(result["food_logs"]) == {at_now.timestamp}

    def test_negative_days_returns_no_logs(self, db_session, builder, created_food, symptom):
        log_food(db_session, created_food.id, FROZEN_NOW)
        log_food(db_session, created_food.id, FROZEN_NOW + timedelta(days=2))
        log_symptom(db_session, symptom.id, FROZEN_NOW + timedelta(days=2))

        result = builder.get_logs(db_session, days=-5)

        assert result["food_logs"] == []
        assert result["symptom_logs"] == []

    def test_compares_non_utc_timestamps_by_instant_not_wall_clock(self, db_session, builder, created_food):
        plus_five = timezone(timedelta(hours=5))
        # 30 days + 1 hour ago in UTC. In +05:00 the wall clock reads 4 hours *after*
        # the window start, so a naive comparison would wrongly include it.
        outside = (FROZEN_NOW - timedelta(days=30, hours=1)).astimezone(plus_five)
        # 1 hour ago in UTC. In +05:00 the wall clock reads 4 hours in the *future*,
        # so a naive comparison would wrongly exclude it.
        inside = (FROZEN_NOW - timedelta(hours=1)).astimezone(plus_five)
        log_food(db_session, created_food.id, outside)
        expected = log_food(db_session, created_food.id, inside)

        result = builder.get_logs(db_session)

        assert ids(result["food_logs"]) == {expected.timestamp}

    # --- ownership ------------------------------------------------------------

    def test_requires_signed_in_user(self, db_session, builder, symptom):
        log_symptom(db_session, symptom.id, FROZEN_NOW - timedelta(days=1))
        token = current_username.set(None)
        try:
            with pytest.raises(ValueError, match="Authenticated username is required"):
                builder.get_logs(db_session)
        finally:
            current_username.reset(token)

    def test_excludes_other_users_logs(self, db_session, builder, symptom, other_user):
        mine = log_symptom(db_session, symptom.id, FROZEN_NOW - timedelta(days=1))
        with _AsUser(other_user):
            their_symptom = SymptomRepository().create_symptom(
                db_session, SymptomCreate(name="rash", location="arm", sensation="itch")
            )
            log_symptom(db_session, their_symptom.id, FROZEN_NOW - timedelta(days=2))

        result = builder.get_logs(db_session)

        assert ids(result["symptom_logs"]) == {mine.timestamp}

    def test_other_user_sees_only_their_own_logs(self, db_session, builder, symptom, other_user):
        log_symptom(db_session, symptom.id, FROZEN_NOW - timedelta(days=1))
        with _AsUser(other_user):
            their_symptom = SymptomRepository().create_symptom(
                db_session, SymptomCreate(name="rash", location="arm", sensation="itch")
            )
            theirs = log_symptom(db_session, their_symptom.id, FROZEN_NOW - timedelta(days=2))

            result = builder.get_logs(db_session)

        assert ids(result["symptom_logs"]) == {theirs.timestamp}

    def test_cannot_read_another_users_logs(self, db_session, builder, symptom, other_user):
        with _AsUser(other_user):
            their_symptom = SymptomRepository().create_symptom(
                db_session, SymptomCreate(name="rash", location="arm", sensation="itch")
            )
            log_symptom(db_session, their_symptom.id, FROZEN_NOW - timedelta(days=1))

        # Still signed in as testuser, who has no logs; otheruser's must not leak.
        result = builder.get_logs(db_session)

        assert result == {"food_logs": [], "symptom_logs": [], "check_ins": []}

    def test_unknown_user_sees_nothing(self, db_session, builder, symptom):
        log_symptom(db_session, symptom.id, FROZEN_NOW - timedelta(days=1))

        with _AsUser("nobody"):
            result = builder.get_logs(db_session)

        assert result == {"food_logs": [], "symptom_logs": [], "check_ins": []}


# --------------------------------------------------------------------------- #
# get_trends
# --------------------------------------------------------------------------- #


class TestGetTrends:
    def test_returns_empty_dict_when_no_symptom_logs(self, db_session, builder, authenticated_user):
        assert builder.get_trends(db_session) == {}

    def test_ignores_food_logs(self, db_session, builder, created_food):
        log_food(db_session, created_food.id, FROZEN_NOW - timedelta(days=1))

        assert builder.get_trends(db_session) == {}

    def test_single_log_summary(self, db_session, builder, symptom):
        log_symptom(db_session, symptom.id, FROZEN_NOW - timedelta(days=1), intensity=4)

        result = builder.get_trends(db_session)

        assert result == {
            "headache": {
                "count": 1,
                "avg_intensity": 4.0,
                "max_intensity": 4,
                "min_intensity": 4,
                "avg_logs_per_day": 0.0,  # round(1 / 30, 1)
            }
        }

    def test_keys_are_symptom_names_not_ids(self, db_session, builder, symptom):
        log_symptom(db_session, symptom.id, FROZEN_NOW - timedelta(days=1))

        result = builder.get_trends(db_session)

        assert set(result) == {"headache"}
        assert str(symptom.id) not in result
        assert all(HIDDEN_FIELDS.isdisjoint(stats) for stats in result.values())

    def test_multiple_logs_for_one_symptom(self, db_session, builder, symptom):
        for intensity in (2, 5, 9):
            log_symptom(db_session, symptom.id, FROZEN_NOW - timedelta(days=1), intensity=intensity)

        stats = builder.get_trends(db_session)["headache"]

        assert stats["count"] == 3
        assert stats["avg_intensity"] == 5.3  # 16 / 3 = 5.333...
        assert stats["max_intensity"] == 9
        assert stats["min_intensity"] == 2
        assert stats["avg_logs_per_day"] == 0.1  # 3 / 30

    def test_avg_intensity_rounds_to_one_decimal(self, db_session, builder, symptom):
        for intensity in (1, 2, 2):
            log_symptom(db_session, symptom.id, FROZEN_NOW - timedelta(days=1), intensity=intensity)

        stats = builder.get_trends(db_session)["headache"]

        assert stats["avg_intensity"] == 1.7  # 5 / 3 = 1.666...

    def test_handles_intensity_bounds(self, db_session, builder, symptom):
        log_symptom(db_session, symptom.id, FROZEN_NOW - timedelta(days=1), intensity=1)
        log_symptom(db_session, symptom.id, FROZEN_NOW - timedelta(days=1), intensity=10)

        stats = builder.get_trends(db_session)["headache"]

        assert stats["min_intensity"] == 1
        assert stats["max_intensity"] == 10
        assert stats["avg_intensity"] == 5.5

    def test_groups_by_symptom_name(self, db_session, builder, symptom, second_symptom):
        log_symptom(db_session, symptom.id, FROZEN_NOW - timedelta(days=1), intensity=3)
        log_symptom(db_session, symptom.id, FROZEN_NOW - timedelta(days=2), intensity=7)
        log_symptom(db_session, second_symptom.id, FROZEN_NOW - timedelta(days=1), intensity=8)

        result = builder.get_trends(db_session)

        assert set(result) == {"headache", "bloating"}
        assert result["headache"]["count"] == 2
        assert result["headache"]["avg_intensity"] == 5.0
        assert result["bloating"]["count"] == 1
        assert result["bloating"]["avg_intensity"] == 8.0

    def test_same_name_different_location_are_not_merged(self, db_session, builder, authenticated_user):
        """Names are not unique: the table is unique on (username, location, sensation)."""
        head = SymptomRepository().create_symptom(
            db_session, SymptomCreate(name="pain", location="head", sensation="ache")
        )
        stomach = SymptomRepository().create_symptom(
            db_session, SymptomCreate(name="pain", location="stomach", sensation="cramp")
        )
        log_symptom(db_session, head.id, FROZEN_NOW - timedelta(days=1), intensity=2)
        log_symptom(db_session, stomach.id, FROZEN_NOW - timedelta(days=1), intensity=8)

        result = builder.get_trends(db_session)

        assert set(result) == {"pain (head)", "pain (stomach)"}
        assert result["pain (head)"]["avg_intensity"] == 2.0
        assert result["pain (stomach)"]["avg_intensity"] == 8.0

    def test_only_counts_logs_inside_window(self, db_session, builder, symptom):
        log_symptom(db_session, symptom.id, FROZEN_NOW - timedelta(days=1), intensity=2)
        log_symptom(db_session, symptom.id, FROZEN_NOW - timedelta(days=45), intensity=10)
        log_symptom(db_session, symptom.id, FROZEN_NOW + timedelta(days=1), intensity=10)

        stats = builder.get_trends(db_session)["headache"]

        assert stats["count"] == 1
        assert stats["max_intensity"] == 2

    def test_symptom_with_only_out_of_window_logs_is_absent(self, db_session, builder, symptom, second_symptom):
        log_symptom(db_session, symptom.id, FROZEN_NOW - timedelta(days=1))
        log_symptom(db_session, second_symptom.id, FROZEN_NOW - timedelta(days=45))

        result = builder.get_trends(db_session)

        assert set(result) == {"headache"}

    @pytest.mark.parametrize(
        ("days", "num_logs", "expected_frequency"),
        [
            (7, 7, 1.0),
            (2, 3, 1.5),
            (10, 1, 0.1),
            (1, 4, 4.0),
        ],
    )
    def test_avg_logs_per_day(self, db_session, builder, symptom, days, num_logs, expected_frequency):
        for _ in range(num_logs):
            log_symptom(db_session, symptom.id, FROZEN_NOW)

        stats = builder.get_trends(db_session, days=days)["headache"]

        assert stats["count"] == num_logs
        assert stats["avg_logs_per_day"] == expected_frequency

    # --- ownership ------------------------------------------------------------

    def test_requires_signed_in_user(self, db_session, builder, symptom):
        log_symptom(db_session, symptom.id, FROZEN_NOW - timedelta(days=1))
        token = current_username.set(None)
        try:
            with pytest.raises(ValueError, match="Authenticated username is required"):
                builder.get_trends(db_session)
        finally:
            current_username.reset(token)

    def test_excludes_other_users_logs(self, db_session, builder, symptom, other_user):
        log_symptom(db_session, symptom.id, FROZEN_NOW - timedelta(days=1), intensity=3)
        with _AsUser(other_user):
            their_symptom = SymptomRepository().create_symptom(
                db_session, SymptomCreate(name="rash", location="arm", sensation="itch")
            )
            log_symptom(db_session, their_symptom.id, FROZEN_NOW - timedelta(days=1), intensity=9)

        result = builder.get_trends(db_session)

        assert set(result) == {"headache"}
        assert result["headache"]["count"] == 1

    def test_other_user_sees_only_their_own_trends(self, db_session, builder, symptom, other_user):
        log_symptom(db_session, symptom.id, FROZEN_NOW - timedelta(days=1), intensity=3)
        with _AsUser(other_user):
            their_symptom = SymptomRepository().create_symptom(
                db_session, SymptomCreate(name="rash", location="arm", sensation="itch")
            )
            log_symptom(db_session, their_symptom.id, FROZEN_NOW - timedelta(days=1), intensity=9)

            result = builder.get_trends(db_session)

        assert set(result) == {"rash"}
        assert result["rash"]["max_intensity"] == 9

    # --- days guard (prevents ZeroDivisionError in avg_logs_per_day) -----------

    @pytest.mark.parametrize("days", [0, -1, -30])
    def test_non_positive_days_raises_value_error(self, db_session, builder, symptom, days):
        log_symptom(db_session, symptom.id, FROZEN_NOW - timedelta(days=1))

        with pytest.raises(ValueError):
            builder.get_trends(db_session, days=days)

    def test_days_zero_with_log_at_now_raises_value_error_not_zero_division(self, db_session, builder, symptom):
        # A log at exactly "now" is inside a 0-day window, so without the guard
        # avg_logs_per_day would compute len / 0.
        log_symptom(db_session, symptom.id, FROZEN_NOW)

        with pytest.raises(ValueError) as exc_info:
            builder.get_trends(db_session, days=0)

        assert not isinstance(exc_info.value, ZeroDivisionError)
        assert not isinstance(exc_info.value.__cause__, ZeroDivisionError)
        assert not isinstance(exc_info.value.__context__, ZeroDivisionError)


# --------------------------------------------------------------------------- #
# get_revealed_insights
# --------------------------------------------------------------------------- #


def _member(slug, name, category="fodmap", definition=None):
    return LabelMember(slug=slug, display_name=name, category=category, definition=definition)


def _item(item_id, name, label, members):
    return WeeklyLabelItem(
        id=item_id,
        display_name=name,
        is_group=len(members) > 1,
        member_slugs=[m.slug for m in members],
        members=members,
        label=label,
    )


DAIRY = _item(
    "dairy",
    "Dairy (lactose or milk protein)",
    Label.LIKELY_TRIGGER,
    [
        _member("lactose", "Milk sugar (lactose)", definition="The milk sugar lactose."),
        _member("milk_protein", "Milk protein", category="protein_allergen"),
    ],
)


def _weekly(first_meal_days_ago, likely=(), learning=(), fine=()):
    first_meal = None if first_meal_days_ago is None else FROZEN_NOW - timedelta(days=first_meal_days_ago)
    return WeeklyResultsResponse(
        likely_trigger=list(likely), still_learning=list(learning), looks_fine=list(fine), first_meal_at=first_meal
    )


@pytest.fixture
def weekly(monkeypatch, builder):
    """Stub the weekly results (tested on their own) and record how they were asked for."""
    calls = []

    def use(response):
        def fake(db, username, now=None):
            calls.append((username, now))
            return response

        monkeypatch.setattr(builder.weekly_results_service, "get_weekly_results", fake)
        return calls

    return use


def test_revealed_insights_are_the_likely_triggers_with_members(db_session, authenticated_user, builder, weekly):
    calls = weekly(_weekly(10, likely=[DAIRY]))

    insights = builder.get_revealed_insights(db_session)

    assert insights == [
        {
            "id": "dairy",
            "label": "Dairy (lactose or milk protein)",
            "is_group": True,
            "members": [
                {
                    "slug": "lactose",
                    "name": "Milk sugar (lactose)",
                    "category": "fodmap",
                    "definition": "The milk sugar lactose.",
                },
                {"slug": "milk_protein", "name": "Milk protein", "category": "protein_allergen", "definition": None},
            ],
        }
    ]
    assert calls == [(authenticated_user["username"], FROZEN_NOW)]


def test_still_learning_and_looks_fine_are_never_revealed(db_session, authenticated_user, builder, weekly):
    egg = _item("egg", "Egg", Label.LOOKS_FINE, [_member("egg", "Egg")])
    chili = _item("chili", "Chili peppers", Label.STILL_LEARNING, [_member("capsaicin", "Chili heat")])
    weekly(_weekly(10, learning=[chili], fine=[egg]))

    assert builder.get_revealed_insights(db_session) == []


@pytest.mark.parametrize("first_meal_days_ago", [None, 0, 6], ids=["no meals", "day 0", "day 6"])
def test_nothing_is_revealed_before_day_7(db_session, authenticated_user, builder, weekly, first_meal_days_ago):
    weekly(_weekly(first_meal_days_ago, likely=[DAIRY]))

    assert builder.get_revealed_insights(db_session) == []


def test_revealed_from_day_7(db_session, authenticated_user, builder, weekly):
    weekly(_weekly(7, likely=[DAIRY]))

    assert [i["label"] for i in builder.get_revealed_insights(db_session)] == ["Dairy (lactose or milk protein)"]


def test_overview_lists_every_label_once_revealed(db_session, authenticated_user, builder, weekly):
    egg = _item("egg", "Egg", Label.LOOKS_FINE, [_member("egg", "Egg")])
    chili = _item("chili", "Chili peppers", Label.STILL_LEARNING, [_member("capsaicin", "Chili heat")])
    weekly(_weekly(10, likely=[DAIRY], learning=[chili], fine=[egg]))

    overview = builder.get_insight_overview(db_session)

    assert overview["revealed"] is True
    assert overview["results_from"] is None
    assert [i["label"] for i in overview["likely_triggers"]] == ["Dairy (lactose or milk protein)"]
    assert overview["still_learning"] == ["Chili peppers"]
    assert overview["looks_fine"] == ["Egg"]


def test_overview_before_day_7_hides_every_label(db_session, authenticated_user, builder, weekly):
    egg = _item("egg", "Egg", Label.LOOKS_FINE, [_member("egg", "Egg")])
    weekly(_weekly(3, likely=[DAIRY], fine=[egg]))

    overview = builder.get_insight_overview(db_session)

    assert overview["revealed"] is False
    assert overview["likely_triggers"] == overview["still_learning"] == overview["looks_fine"] == []
    # first meal 3 days before FROZEN_NOW (Mon Jun 15) -> Jun 12, labels from 7 days later
    assert overview["results_from"] == date(2026, 6, 19)


def test_overview_with_no_meals_has_no_start_date(db_session, authenticated_user, builder, weekly):
    weekly(_weekly(None))

    overview = builder.get_insight_overview(db_session)

    assert overview["revealed"] is False
    assert overview["results_from"] is None


def test_next_weekly_update_is_the_coming_sunday(db_session, authenticated_user, builder, weekly):
    weekly(_weekly(10))

    # FROZEN_NOW is Monday June 15, 2026
    assert builder.get_insight_overview(db_session)["next_weekly_update"] == date(2026, 6, 21)


@pytest.mark.parametrize(
    ("today", "next_sunday"),
    [
        (date(2026, 6, 20), date(2026, 6, 21)),  # Saturday -> tomorrow
        (date(2026, 6, 21), date(2026, 6, 28)),  # Sunday -> a week later, like the app's "next update"
    ],
)
def test_next_sunday(today, next_sunday):
    assert _next_sunday(today) == next_sunday


@pytest.mark.parametrize(("first_meal_days_ago", "week"), [(None, None), (0, 1), (10, 2), (24, 4)])
def test_overview_week_number(db_session, authenticated_user, builder, weekly, first_meal_days_ago, week):
    weekly(_weekly(first_meal_days_ago))

    # FROZEN_NOW is Monday June 15, so the latest update was Sunday June 14
    assert builder.get_insight_overview(db_session)["week"] == week


@pytest.mark.parametrize(
    ("first_meal", "today", "week"),
    [
        (date(2026, 6, 1), date(2026, 6, 7), 1),  # first Sunday
        (date(2026, 6, 1), date(2026, 6, 13), 1),  # Saturday before the second update
        (date(2026, 6, 1), date(2026, 6, 14), 2),  # Sunday: today is the update
        (date(2026, 6, 7), date(2026, 6, 8), 1),  # first meal on a Sunday
    ],
)
def test_update_week(first_meal, today, week):
    assert _update_week(first_meal, today) == week


@pytest.mark.parametrize(
    ("hour", "meal"),
    [
        (0, "Snack"),
        (4, "Snack"),
        (5, "Breakfast"),
        (10, "Breakfast"),
        (11, "Lunch"),
        (15, "Lunch"),
        (16, "Dinner"),
        (20, "Dinner"),
        (21, "Snack"),
        (23, "Snack"),
    ],
)
def test_meal_for_matches_the_apps_meal_windows(hour, meal):
    assert _meal_for(hour) == meal


# The weekly results tests' small taxonomy (onion, egg, wheat and dairy groups), reused for a real-data check
weekly_taxonomy = weekly_data.taxonomy


def test_revealed_insights_from_real_weekly_results(db_session, authenticated_user, builder, weekly_taxonomy):
    """No stubs: confidence rows and meals in the database, read through the real weekly results."""
    username = authenticated_user["username"]
    weekly_data._set_confidence(db_session, username, weekly_taxonomy, "fructans_allium", 0.95)
    weekly_data._set_confidence(db_session, username, weekly_taxonomy, "egg_protein", 0.01)
    for days_ago in (12, 11, 10):
        weekly_data._log_meal(db_session, username, ["onion", "eggs"], FROZEN_NOW - timedelta(days=days_ago))
    db_session.flush()

    insights = builder.get_revealed_insights(db_session)

    assert [(i["id"], i["label"]) for i in insights] == [("fructans_allium", "Onion & garlic")]
    assert insights[0]["members"] == [
        {"slug": "fructans_allium", "name": "Onion & garlic", "category": "test", "definition": None}
    ]


def test_revealed_insights_need_a_signed_in_user(db_session, builder, weekly):
    weekly(_weekly(10, likely=[DAIRY]))

    with pytest.raises(ValueError):
        builder.get_revealed_insights(db_session)


# --------------------------------------------------------------------------- #
# Not yet implemented
# --------------------------------------------------------------------------- #


@pytest.mark.parametrize(
    "call",
    [
        pytest.param(lambda b, db: b.get_meal_ideas(db, uuid4(), FROZEN_NOW.date()), id="get_meal_ideas"),
        pytest.param(lambda b, db: b.adapt_recipe(db, uuid4(), {}, "make it dairy free"), id="adapt_recipe"),
        pytest.param(lambda b, db: b.get_profile_constraints(db, uuid4()), id="get_profile_constraints"),
    ],
)
def test_unimplemented_tools_raise(db_session, builder, call):
    with pytest.raises(NotImplementedError):
        call(builder, db_session)


def test_draft_food_uses_the_saved_name_ingredients_and_timezone(db_session, authenticated_user, builder, created_food):
    user = db_session.get(User, authenticated_user["username"])
    user.timezone = "America/New_York"
    db_session.flush()

    draft = builder.draft_log_entry(
        db_session,
        "food",
        {"food": "Test Pizza", "ingredients": ["basil", "flour"], "hour": 13, "minute": 30, "days_ago": 1},
    )

    zone = ZoneInfo("America/New_York")
    assert draft["food"] == created_food.name
    assert draft["meal"] == "Lunch"
    assert draft["ingredients"][:3] == list(created_food.ingredients)
    assert draft["ingredients"][-1] == "basil"
    local = draft["logged_at"].astimezone(zone)
    assert (local.hour, local.minute) == (13, 30)
    assert local.date() == FROZEN_NOW.astimezone(zone).date() - timedelta(days=1)


def test_draft_food_without_a_match_keeps_extracted_ingredients(db_session, authenticated_user, builder):
    draft = builder.draft_log_entry(db_session, "food", {"food": "Soup", "ingredients": ["carrot", "carrot", " "]})

    assert draft["food"] == "Soup"
    assert draft["ingredients"] == ["carrot"]
    assert draft["logged_at"].utcoffset() == timedelta(0)
    assert builder.draft_log_entry(db_session, "food", {"food": "  "}) is None


def test_draft_symptom_uses_the_saved_symptom_and_rejects_a_bad_intensity(
    db_session, authenticated_user, builder, symptom
):
    draft = builder.draft_log_entry(
        db_session, "symptom", {"feeling": "Headache", "where": "Head", "intensity": 4, "hour": 9}
    )

    assert draft["feeling"] == symptom.sensation
    assert draft["where"] == symptom.location
    assert draft["intensity"] == 4
    assert draft["started_at"].hour == 9
    rejected = builder.draft_log_entry(db_session, "symptom", {"feeling": "Headache", "intensity": 11, "where": "head"})
    assert rejected is None
    assert builder.draft_log_entry(db_session, "symptom", {"feeling": "Itch", "intensity": 3}) is None


def test_draft_symptom_matches_a_symptom_logged_from_the_app(db_session, authenticated_user, builder):
    SymptomRepository().create_symptom(
        db_session, SymptomCreate(name="Bloating — Abdomen", location="Abdomen", sensation="Bloating")
    )

    with_place = builder.draft_log_entry(
        db_session, "symptom", {"feeling": "bloating", "where": "abdomen", "intensity": 6}
    )
    no_place = builder.draft_log_entry(db_session, "symptom", {"feeling": "bloating", "intensity": 6})

    assert (with_place["feeling"], with_place["where"]) == ("Bloating", "Abdomen")
    assert (no_place["feeling"], no_place["where"]) == ("Bloating", "Abdomen")


def test_draft_symptom_in_a_new_place_is_a_new_symptom(db_session, authenticated_user, builder, symptom):
    draft = builder.draft_log_entry(db_session, "symptom", {"feeling": "Headache", "where": "arm", "intensity": 4})

    assert (draft["feeling"], draft["where"]) == ("Headache", "arm")


def test_draft_symptom_uses_the_apps_words(db_session, authenticated_user, builder):
    draft = builder.draft_log_entry(
        db_session, "symptom", {"feeling": "cramping", "where": "lower back", "intensity": 5}
    )

    assert (draft["feeling"], draft["where"]) == ("Cramping", "Lower Back")


def test_draft_time_later_than_now_without_a_day_is_yesterday(db_session, authenticated_user, builder):
    today = FROZEN_NOW.date()  # 12:00 UTC, the user's clock

    tonight = builder.draft_log_entry(db_session, "food", {"food": "Pizza", "hour": 21})
    this_morning = builder.draft_log_entry(db_session, "food", {"food": "Pizza", "hour": 9})
    said_today = builder.draft_log_entry(db_session, "food", {"food": "Pizza", "hour": 21, "days_ago": 0})

    assert tonight["logged_at"].date() == today - timedelta(days=1)
    assert this_morning["logged_at"].date() == today
    assert said_today["logged_at"].date() == today


def test_trigger_evidence_from_real_logs(db_session, authenticated_user, builder, weekly_taxonomy, symptom):
    """No stubs: onion meals with a symptom 3 h later become evidence lines on the onion card."""
    username = authenticated_user["username"]
    eaten = FROZEN_NOW - timedelta(days=2)
    weekly_data._log_meal(db_session, username, ["onion"], eaten)
    weekly_data._log_meal(db_session, username, ["eggs"], eaten - timedelta(days=1))
    log_symptom(db_session, symptom.id, eaten + timedelta(hours=3))
    insight = {"id": "fructans_allium", "label": "Onion & garlic", "members": [{"slug": "fructans_allium"}]}

    evidence = builder.get_trigger_evidence(db_session, [insight])

    meal_name = evidence["fructans_allium"][0].split(" · ")[1].split(",")[0]
    assert evidence["fructans_allium"] == [
        f"{eaten:%a} {eaten:%b} {eaten.day} · {meal_name}, {symptom.name.lower()} 3 h later"
    ]


def test_trigger_evidence_for_nothing_reads_nothing(db_session, authenticated_user, builder):
    assert builder.get_trigger_evidence(db_session, []) == {}


def test_trigger_evidence_needs_a_signed_in_user(db_session, builder):
    with pytest.raises(ValueError):
        builder.get_trigger_evidence(db_session, [{"id": "x", "members": []}])


# --------------------------------------------------------------------------- #
# create_summary
# --------------------------------------------------------------------------- #

WEEK_START = FROZEN_NOW.date() - timedelta(days=6)
NOTHING_REVEALED = {
    "revealed": False, "results_from": None, "today": FROZEN_NOW.date(), "next_weekly_update": FROZEN_NOW.date(),
    "week": None,
    "likely_triggers": [], "still_learning": [], "looks_fine": [],
}  # fmt: skip


def test_summary_counts_the_week(db_session, authenticated_user, builder, created_food, symptom, second_symptom):
    log_food(db_session, created_food.id, FROZEN_NOW - timedelta(days=1))
    log_food(db_session, created_food.id, FROZEN_NOW - timedelta(days=1, hours=4))
    log_food(db_session, created_food.id, FROZEN_NOW - timedelta(days=10))  # before the range
    log_symptom(db_session, symptom.id, FROZEN_NOW - timedelta(days=2), intensity=4)
    log_symptom(db_session, symptom.id, FROZEN_NOW - timedelta(days=1), intensity=5)
    log_symptom(db_session, second_symptom.id, FROZEN_NOW - timedelta(days=3), intensity=3)

    data = builder.create_summary(db_session, WEEK_START, FROZEN_NOW.date(), overview=NOTHING_REVEALED)

    assert (data["start"], data["end"], data["days"]) == (WEEK_START, FROZEN_NOW.date(), 7)
    assert (data["meals"], data["symptom_logs"]) == (2, 3)
    assert data["days_logged"] == 3  # days 1, 2 and 3 before FROZEN_NOW
    assert data["symptom_days"] == 3
    assert data["top_symptoms"] == [
        {"name": symptom.name, "count": 2, "avg_intensity": 4.5},
        {"name": second_symptom.name, "count": 1, "avg_intensity": 3.0},
    ]
    assert data["insights"] is NOTHING_REVEALED


def test_summary_keeps_the_three_most_logged_symptoms(db_session, authenticated_user, builder):
    for name, times in (("Bloating", 4), ("Cramps", 3), ("Headache", 2), ("Rash", 1)):
        created = SymptomRepository().create_symptom(
            db_session, SymptomCreate(name=name, location=name.lower(), sensation="ache")
        )
        for hour in range(times):
            log_symptom(db_session, created.id, FROZEN_NOW - timedelta(hours=hour + 1))

    data = builder.create_summary(db_session, WEEK_START, FROZEN_NOW.date(), overview=NOTHING_REVEALED)

    assert [s["name"] for s in data["top_symptoms"]] == ["Bloating", "Cramps", "Headache"]


def test_summary_includes_conditions_and_foods_avoided(db_session, authenticated_user, builder, created_food):
    username = authenticated_user["username"]
    UserRepository().update_user(db_session, username, UserUpdate(disease=["Celiac disease"]))
    shellfish = Ingredient(slug="shellfish_test", canonical_name="Shellfish", aliases=[])
    db_session.add(shellfish)
    db_session.flush()
    UserIngredientRepository().replace_for_user(db_session, username, {shellfish.id: IngredientPreference.AVOID})
    log_food(db_session, created_food.id, FROZEN_NOW - timedelta(hours=2))

    data = builder.create_summary(db_session, WEEK_START, FROZEN_NOW.date(), overview=NOTHING_REVEALED)

    assert data["conditions"] == ["Celiac disease"]
    assert data["avoided"] == ["Shellfish"]


def test_summary_is_none_for_an_empty_week(db_session, authenticated_user, builder, created_food):
    log_food(db_session, created_food.id, FROZEN_NOW - timedelta(days=20))

    assert builder.create_summary(db_session, WEEK_START, FROZEN_NOW.date(), overview=NOTHING_REVEALED) is None


def test_summary_computes_the_overview_when_not_given(db_session, authenticated_user, builder, created_food, weekly):
    weekly(_weekly(None))
    log_food(db_session, created_food.id, FROZEN_NOW - timedelta(hours=2))

    data = builder.create_summary(db_session, WEEK_START, FROZEN_NOW.date())

    assert data["insights"]["revealed"] is False


def test_summary_needs_a_signed_in_user(db_session, builder):
    with pytest.raises(ValueError):
        builder.create_summary(db_session, WEEK_START, FROZEN_NOW.date())


# --------------------------------------------------------------------------- #
# The user's timezone (users.timezone, PR #188)
# --------------------------------------------------------------------------- #


def _set_timezone(db, username, name):
    db.query(User).filter(User.username == username).update({"timezone": name})
    db.flush()


def test_overview_days_are_on_the_users_clock(db_session, authenticated_user, builder, weekly):
    _set_timezone(db_session, authenticated_user["username"], "America/Los_Angeles")
    # First meal Fri Jun 12 02:00 UTC is Thu Jun 11 in LA; "now" Sun Jun 21 03:00 UTC is still Sat Jun 20 there
    weekly(WeeklyResultsResponse(first_meal_at=datetime(2026, 6, 12, 2, tzinfo=timezone.utc)))
    now = datetime(2026, 6, 21, 3, tzinfo=timezone.utc)

    overview = builder.get_insight_overview(db_session, now=now)

    assert overview["today"] == date(2026, 6, 20)
    assert overview["next_weekly_update"] == date(2026, 6, 21)  # tomorrow in LA, not a week out
    assert overview["week"] == 1  # latest LA Sunday is Jun 14, 3 days after the first meal


def test_results_from_counts_from_the_first_meals_local_day(db_session, authenticated_user, builder, weekly):
    _set_timezone(db_session, authenticated_user["username"], "America/Los_Angeles")
    weekly(WeeklyResultsResponse(first_meal_at=datetime(2026, 6, 12, 2, tzinfo=timezone.utc)))

    overview = builder.get_insight_overview(db_session, now=datetime(2026, 6, 15, 12, tzinfo=timezone.utc))

    assert overview["results_from"] == date(2026, 6, 18)  # Jun 11 in LA + 7, a day earlier than in UTC


@pytest.mark.parametrize("name", [None, "", "Not/AZone"])
def test_missing_or_unknown_timezone_is_utc(db_session, authenticated_user, builder, name):
    _set_timezone(db_session, authenticated_user["username"], name)

    assert builder.user_timezone(db_session) == timezone.utc


def test_set_timezone_is_used(db_session, authenticated_user, builder):
    _set_timezone(db_session, authenticated_user["username"], "Asia/Tokyo")

    assert str(builder.user_timezone(db_session)) == "Asia/Tokyo"


def test_user_timezone_needs_a_signed_in_user(db_session, builder):
    with pytest.raises(ValueError, match="Authenticated username is required"):
        builder.user_timezone(db_session)


def test_summary_days_are_on_the_users_clock(db_session, authenticated_user, builder, created_food):
    # Sunday Jun 14, 8pm in LA is Monday Jun 15 in UTC
    log_food(db_session, created_food.id, datetime(2026, 6, 15, 3, tzinfo=timezone.utc))
    week = (date(2026, 6, 8), date(2026, 6, 14))

    assert builder.create_summary(db_session, *week, overview=NOTHING_REVEALED) is None  # UTC: Jun 15, outside

    _set_timezone(db_session, authenticated_user["username"], "America/Los_Angeles")
    data = builder.create_summary(db_session, *week, overview=NOTHING_REVEALED)

    assert (data["meals"], data["days_logged"]) == (1, 1)
