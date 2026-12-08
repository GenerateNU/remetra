from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from local_day import DEFAULT_ZONE, user_zone
from services.nightly_runner_service import local_midnights

NY = ZoneInfo("America/New_York")


def utc(text: str) -> datetime:
    return datetime.fromisoformat(text.replace("Z", "+00:00")).astimezone(timezone.utc)


def test_one_midnight_per_local_day():
    result = local_midnights(utc("2026-11-30T05:00Z"), utc("2026-12-03T06:00Z"), NY)

    assert result == [utc("2026-12-01T05:00Z"), utc("2026-12-02T05:00Z"), utc("2026-12-03T05:00Z")]


def test_spring_forward():
    result = local_midnights(utc("2026-03-07T05:00Z"), utc("2026-03-09T04:00Z"), NY)

    assert result == [utc("2026-03-08T05:00Z"), utc("2026-03-09T04:00Z")]


def test_fall_back():
    result = local_midnights(utc("2026-10-31T04:00Z"), utc("2026-11-02T05:00Z"), NY)

    assert result == [utc("2026-11-01T04:00Z"), utc("2026-11-02T05:00Z")]


def test_after_is_excluded_and_future_after_gives_nothing():
    same = utc("2026-12-01T05:00Z")

    assert local_midnights(same, same, NY) == []
    assert local_midnights(utc("2026-12-02T00:00Z"), utc("2026-12-01T00:00Z"), NY) == []


def test_non_us_zone():
    result = local_midnights(utc("2026-11-29T15:00Z"), utc("2026-11-30T16:00Z"), ZoneInfo("Asia/Tokyo"))

    assert result == [utc("2026-11-30T15:00Z")]


def test_zone_change_to_east():
    result = local_midnights(utc("2026-12-01T05:00Z"), utc("2026-12-02T16:00Z"), ZoneInfo("Asia/Tokyo"))

    assert result == [utc("2026-12-01T15:00Z"), utc("2026-12-02T15:00Z")]


def test_user_zone():
    assert user_zone("America/Chicago").key == "America/Chicago"
    assert user_zone(None) is DEFAULT_ZONE
    assert user_zone("Mars/Base") is DEFAULT_ZONE
