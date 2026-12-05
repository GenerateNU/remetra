"""Runs the nightly model update at the top of every hour, inside the API process."""

import asyncio
import os
import threading
from datetime import datetime, timedelta, timezone

from database import SessionLocal
from services.nightly_runner_service import NightlyRunnerService, NightlyRunSummary, logger

# A pass that would overlap one still running in this process is skipped.
_lock = threading.Lock()


def _now() -> datetime:
    return datetime.now(timezone.utc)


def scheduler_enabled() -> bool:
    return os.getenv("NIGHTLY_SCHEDULER_ENABLED", "true").lower() != "false"


def next_run_after(now: datetime) -> datetime:
    """The next top of the hour (UTC) strictly after `now`."""
    return now.astimezone(timezone.utc).replace(minute=0, second=0, microsecond=0) + timedelta(hours=1)


def run_nightly_pass(now: datetime | None = None) -> NightlyRunSummary | None:
    """Run every user's missed nights. Returns None when a pass is already running here."""
    if not _lock.acquire(blocking=False):
        logger.info("Nightly pass skipped: another pass is still running")
        return None
    try:
        db = SessionLocal()
        try:
            summary = NightlyRunnerService().run_all_users(db, now or _now())
        finally:
            db.close()
        logger.info(str(summary))
        return summary
    finally:
        _lock.release()


async def _guarded_pass(now: datetime | None = None) -> None:
    try:
        await asyncio.to_thread(run_nightly_pass, now)
    except Exception:
        logger.exception("Nightly pass failed")


async def nightly_loop() -> None:
    """One pass at startup, then one at the top of every hour. A failed pass never ends the loop.

    Each pass applies every night that has ended since a user's last run, at that user's own local midnight, so
    a user is picked up within the hour after their midnight. Most passes find nothing to do and cost one query
    (see docs/model-v2-draft.md, "Every night", for the index that would make that cheaper).

    The target hour is fixed before the startup pass, so a start at 9:59 whose pass runs past 10:00 still gets
    that hour's pass. A scheduled pass runs as of the target itself, never earlier: a timer can fire a
    millisecond before its target, and a user whose midnight is exactly on the hour would otherwise wait
    another hour.
    """
    target = next_run_after(_now())
    logger.info("nightly scheduler started: next pass at %s", f"{target:%Y-%m-%dT%H:%MZ}")
    await _guarded_pass()
    while True:
        await asyncio.sleep(max(0.0, (target - _now()).total_seconds()))
        pass_now = max(target, _now())
        await _guarded_pass(pass_now)
        target = next_run_after(pass_now)  # after a long suspend this skips the slots one pass already covered
