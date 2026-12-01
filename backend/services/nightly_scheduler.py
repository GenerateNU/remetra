"""Runs the nightly model update every day at 3:00 am Eastern, inside the API process."""

import asyncio
import os
import threading
from datetime import datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from database import SessionLocal
from services.nightly_runner_service import NightlyRunnerService, NightlyRunSummary, logger

RUN_AT = time(3, 0)
RUN_ZONE = ZoneInfo("America/New_York")

# A pass that would overlap one still running in this process is skipped.
_lock = threading.Lock()


def _now() -> datetime:
    return datetime.now(timezone.utc)


def scheduler_enabled() -> bool:
    return os.getenv("NIGHTLY_SCHEDULER_ENABLED", "true").lower() != "false"


def next_run_after(now: datetime) -> datetime:
    """The next 3:00 am Eastern strictly after `now`, in UTC."""
    local = now.astimezone(RUN_ZONE)
    candidate = datetime.combine(local.date(), RUN_AT, tzinfo=RUN_ZONE)
    if candidate.astimezone(timezone.utc) <= now:
        candidate = datetime.combine(local.date() + timedelta(days=1), RUN_AT, tzinfo=RUN_ZONE)
    return candidate.astimezone(timezone.utc)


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


def _describe(target: datetime) -> str:
    local = target.astimezone(RUN_ZONE)
    clock = f"{local.hour % 12 or 12}:{local.minute:02d} {'am' if local.hour < 12 else 'pm'}"
    return f"{target:%Y-%m-%dT%H:%MZ} ({clock} Eastern)"


async def nightly_loop() -> None:
    """One pass at startup, then one every day at 3:00 am Eastern. A failed pass never ends the loop.

    The 3 am target is fixed before the startup pass, so a start at 2:59 whose pass runs past 3:00 still gets
    that day's 3 am pass. A scheduled pass runs as of the target itself, never earlier: a timer can fire a
    millisecond before its target, and for users on Pacific time 3:00 Eastern is exactly their midnight, so a
    pass stamped even slightly early would apply their night a day late.
    """
    target = next_run_after(_now())
    logger.info("nightly scheduler started: next pass at %s", _describe(target))
    await _guarded_pass()
    while True:
        await asyncio.sleep(max(0.0, (target - _now()).total_seconds()))
        pass_now = max(target, _now())
        await _guarded_pass(pass_now)
        target = next_run_after(pass_now)  # after a long suspend this skips the slots one pass already covered
