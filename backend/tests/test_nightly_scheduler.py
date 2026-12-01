"""Tests for the 3 am nightly scheduler."""

import asyncio
import logging
from datetime import datetime, timedelta
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from services import nightly_scheduler
from services.nightly_scheduler import (
    next_run_after,
    nightly_loop,
    run_nightly_pass,
    scheduler_enabled,
)


def utc(text: str) -> datetime:
    return datetime.fromisoformat(text.replace("Z", "+00:00"))


@pytest.mark.parametrize(
    "now, expected",
    [
        ("2026-11-30T07:59:00Z", "2026-11-30T08:00:00Z"),
        ("2026-11-30T08:00:00Z", "2026-12-01T08:00:00Z"),
        ("2026-11-30T12:00:00Z", "2026-12-01T08:00:00Z"),
        ("2026-03-08T06:00:00Z", "2026-03-08T07:00:00Z"),
        ("2026-11-01T05:30:00Z", "2026-11-01T08:00:00Z"),
    ],
)
def test_next_run_after(now, expected):
    result = next_run_after(utc(now))
    assert result == utc(expected)
    assert result.utcoffset().total_seconds() == 0


def test_scheduler_enabled(monkeypatch):
    monkeypatch.delenv("NIGHTLY_SCHEDULER_ENABLED", raising=False)
    assert scheduler_enabled() is True
    monkeypatch.setenv("NIGHTLY_SCHEDULER_ENABLED", "false")
    assert scheduler_enabled() is False
    monkeypatch.setenv("NIGHTLY_SCHEDULER_ENABLED", "FALSE")
    assert scheduler_enabled() is False
    monkeypatch.setenv("NIGHTLY_SCHEDULER_ENABLED", "true")
    assert scheduler_enabled() is True


class TestRunNightlyPass:
    def test_runs_all_users_and_closes_session(self):
        session = MagicMock()
        now = utc("2026-11-30T08:00:00Z")
        with (
            patch.object(nightly_scheduler, "SessionLocal", return_value=session),
            patch.object(nightly_scheduler, "NightlyRunnerService") as service,
        ):
            result = run_nightly_pass(now)
        service.return_value.run_all_users.assert_called_once_with(session, now)
        assert result is service.return_value.run_all_users.return_value
        session.close.assert_called_once()

    def test_closes_session_when_runner_raises(self):
        session = MagicMock()
        with (
            patch.object(nightly_scheduler, "SessionLocal", return_value=session),
            patch.object(nightly_scheduler, "NightlyRunnerService") as service,
        ):
            service.return_value.run_all_users.side_effect = RuntimeError("db down")
            with pytest.raises(RuntimeError):
                run_nightly_pass()
        session.close.assert_called_once()
        assert nightly_scheduler._lock.acquire(blocking=False)
        nightly_scheduler._lock.release()

    def test_defaults_now_to_utc_now(self):
        with (
            patch.object(nightly_scheduler, "SessionLocal", return_value=MagicMock()),
            patch.object(nightly_scheduler, "NightlyRunnerService") as service,
        ):
            run_nightly_pass()
        passed = service.return_value.run_all_users.call_args.args[1]
        assert passed.tzinfo is not None

    def test_skips_when_a_pass_is_running(self):
        with (
            patch.object(nightly_scheduler, "SessionLocal") as factory,
            patch.object(nightly_scheduler, "NightlyRunnerService") as service,
        ):
            assert nightly_scheduler._lock.acquire(blocking=False)
            try:
                assert run_nightly_pass() is None
            finally:
                nightly_scheduler._lock.release()
        service.return_value.run_all_users.assert_not_called()
        factory.assert_not_called()


class TestNightlyLoop:
    async def test_runs_at_startup_then_after_each_sleep(self):
        now = utc("2026-11-30T12:00:00Z")
        passes = MagicMock()
        sleep = AsyncMock(side_effect=[None, asyncio.CancelledError()])
        with (
            patch.object(nightly_scheduler, "_now", return_value=now),
            patch.object(nightly_scheduler, "run_nightly_pass", passes),
            patch.object(nightly_scheduler.asyncio, "sleep", sleep),
        ):
            with pytest.raises(asyncio.CancelledError):
                await nightly_loop()
        assert passes.call_count == 2
        expected = (next_run_after(now) - now).total_seconds()
        assert sleep.await_args_list[0].args[0] == expected

    async def test_failed_pass_keeps_loop_alive(self):
        passes = MagicMock(side_effect=[RuntimeError("db down"), None])
        sleep = AsyncMock(side_effect=[None, asyncio.CancelledError()])
        with (
            patch.object(nightly_scheduler, "run_nightly_pass", passes),
            patch.object(nightly_scheduler.asyncio, "sleep", sleep),
        ):
            with pytest.raises(asyncio.CancelledError):
                await nightly_loop()
        assert passes.call_count == 2
        assert sleep.await_count == 2

    async def test_startup_pass_uses_the_clock_and_the_scheduled_pass_uses_the_target(self):
        now = utc("2026-11-30T12:00:00Z")
        passes = MagicMock()
        sleep = AsyncMock(side_effect=[None, asyncio.CancelledError()])
        with (
            patch.object(nightly_scheduler, "_now", return_value=now),
            patch.object(nightly_scheduler, "run_nightly_pass", passes),
            patch.object(nightly_scheduler.asyncio, "sleep", sleep),
        ):
            with pytest.raises(asyncio.CancelledError):
                await nightly_loop()
        assert passes.call_args_list[0].args == (None,)
        assert passes.call_args_list[1].args == (utc("2026-12-01T08:00:00Z"),)

    async def test_pass_is_stamped_with_the_target_when_the_sleep_wakes_early(self):
        """A timer can fire a millisecond before its target; the pass must still count as 3:00 am."""
        target = utc("2026-12-01T08:00:00Z")
        clock = iter(
            [
                utc("2026-11-30T12:00:00Z"),  # before the startup pass: sets the target
                utc("2026-11-30T12:00:05Z"),  # after the startup pass: sizes the sleep
                target - timedelta(milliseconds=1),  # after the sleep: woke early
                target + timedelta(seconds=2),  # sizing the next sleep (it is cancelled)
            ]
        )
        passes = MagicMock()
        sleep = AsyncMock(side_effect=[None, asyncio.CancelledError()])
        with (
            patch.object(nightly_scheduler, "_now", side_effect=lambda: next(clock)),
            patch.object(nightly_scheduler, "run_nightly_pass", passes),
            patch.object(nightly_scheduler.asyncio, "sleep", sleep),
        ):
            with pytest.raises(asyncio.CancelledError):
                await nightly_loop()
        assert passes.call_args_list[1].args == (target,)

    async def test_late_startup_pass_does_not_skip_that_days_slot(self):
        """A start at 2:59 whose pass ends after 3:00 still runs today's 3 am pass, at once."""
        target = utc("2026-12-01T08:00:00Z")
        finished = target + timedelta(seconds=30)
        clock = iter([target - timedelta(minutes=1), finished, finished, finished])
        passes = MagicMock()
        sleep = AsyncMock(side_effect=[None, asyncio.CancelledError()])
        with (
            patch.object(nightly_scheduler, "_now", side_effect=lambda: next(clock)),
            patch.object(nightly_scheduler, "run_nightly_pass", passes),
            patch.object(nightly_scheduler.asyncio, "sleep", sleep),
        ):
            with pytest.raises(asyncio.CancelledError):
                await nightly_loop()
        assert sleep.await_args_list[0].args[0] == 0
        assert passes.call_count == 2
        assert passes.call_args_list[1].args == (finished,)  # max(target, now): still the 3:00 slot's pass

    async def test_next_target_follows_the_one_just_run(self):
        """After each scheduled pass the loop aims at the following 3 am, not at 'now + a day'."""
        first = utc("2026-12-01T08:00:00Z")
        second = utc("2026-12-02T08:00:00Z")
        pass_ended = first + timedelta(seconds=3)
        clock = iter([utc("2026-11-30T12:00:00Z"), utc("2026-11-30T12:00:05Z"), first, pass_ended])
        passes = MagicMock()
        sleep = AsyncMock(side_effect=[None, asyncio.CancelledError()])
        with (
            patch.object(nightly_scheduler, "_now", side_effect=lambda: next(clock)),
            patch.object(nightly_scheduler, "run_nightly_pass", passes),
            patch.object(nightly_scheduler.asyncio, "sleep", sleep),
        ):
            with pytest.raises(asyncio.CancelledError):
                await nightly_loop()
        assert sleep.await_args_list[1].args[0] == (second - pass_ended).total_seconds()

    async def test_waking_days_late_aims_at_the_next_future_slot(self):
        """After a long suspend one pass covers every missed night; the loop doesn't replay each missed slot."""
        woke = utc("2026-12-05T15:00:00Z")
        clock = iter([utc("2026-12-01T12:00:00Z"), utc("2026-12-01T12:00:05Z"), woke, woke])
        passes = MagicMock()
        sleep = AsyncMock(side_effect=[None, asyncio.CancelledError()])
        with (
            patch.object(nightly_scheduler, "_now", side_effect=lambda: next(clock)),
            patch.object(nightly_scheduler, "run_nightly_pass", passes),
            patch.object(nightly_scheduler.asyncio, "sleep", sleep),
        ):
            with pytest.raises(asyncio.CancelledError):
                await nightly_loop()
        assert passes.call_args_list[1].args == (woke,)
        assert sleep.await_args_list[1].args[0] == (utc("2026-12-06T08:00:00Z") - woke).total_seconds()

    async def test_logs_one_line_naming_the_next_pass(self, caplog):
        passes = MagicMock()
        sleep = AsyncMock(side_effect=asyncio.CancelledError())
        with (
            caplog.at_level(logging.INFO, logger="nightly"),
            patch.object(nightly_scheduler, "_now", return_value=utc("2026-12-01T12:00:00Z")),
            patch.object(nightly_scheduler, "run_nightly_pass", passes),
            patch.object(nightly_scheduler.asyncio, "sleep", sleep),
        ):
            with pytest.raises(asyncio.CancelledError):
                await nightly_loop()
        assert [r.getMessage() for r in caplog.records if r.name == "nightly"] == [
            "nightly scheduler started: next pass at 2026-12-02T08:00Z (3:00 am Eastern)"
        ]

    async def test_logged_time_follows_daylight_saving(self, caplog):
        with (
            caplog.at_level(logging.INFO, logger="nightly"),
            patch.object(nightly_scheduler, "_now", return_value=utc("2026-07-01T12:00:00Z")),
            patch.object(nightly_scheduler, "run_nightly_pass", MagicMock()),
            patch.object(nightly_scheduler.asyncio, "sleep", AsyncMock(side_effect=asyncio.CancelledError())),
        ):
            with pytest.raises(asyncio.CancelledError):
                await nightly_loop()
        assert "next pass at 2026-07-02T07:00Z (3:00 am Eastern)" in caplog.text
