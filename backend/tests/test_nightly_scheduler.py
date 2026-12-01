"""Tests for the 3 am nightly scheduler."""

import asyncio
from datetime import datetime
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
