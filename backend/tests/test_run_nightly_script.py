"""Tests for the by-hand nightly runner script."""

from datetime import UTC, datetime
from unittest.mock import patch

from scripts.run_nightly import main
from services.nightly_runner_service import NightlyRunSummary

NOW = datetime(2026, 12, 5, 8, tzinfo=UTC)


def summary(failed: list[str] | None = None) -> NightlyRunSummary:
    return NightlyRunSummary(now=NOW, up_to_date=["alice"], failed=failed or [])


def test_main_prints_the_summary_and_returns_zero_when_nothing_failed(capsys):
    with patch("scripts.run_nightly.run_nightly_pass", return_value=summary()):
        code = main([])

    assert code == 0
    assert str(summary()) in capsys.readouterr().out


def test_main_returns_one_when_a_user_failed(capsys):
    with patch("scripts.run_nightly.run_nightly_pass", return_value=summary(["x"])):
        code = main([])

    assert code == 1
    assert "x" in capsys.readouterr().out


def test_main_passes_now_through_as_utc():
    with patch("scripts.run_nightly.run_nightly_pass", return_value=summary()) as run:
        main(["--now", "2026-12-05T08:00:00Z"])

    run.assert_called_once_with(NOW)


def test_main_treats_a_naive_now_as_utc():
    with patch("scripts.run_nightly.run_nightly_pass", return_value=summary()) as run:
        main(["--now", "2026-12-05T08:00:00"])

    run.assert_called_once_with(NOW)


def test_main_without_now_passes_none():
    with patch("scripts.run_nightly.run_nightly_pass", return_value=summary()) as run:
        main([])

    run.assert_called_once_with(None)


def test_main_reports_a_skipped_pass_and_returns_zero(capsys):
    with patch("scripts.run_nightly.run_nightly_pass", return_value=None):
        code = main([])

    assert code == 0
    assert "nightly pass skipped: another pass is running in this process" in capsys.readouterr().out
