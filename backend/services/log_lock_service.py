"""
Which logs can still be changed.

The nightly model reads each log once, on the first run after its time, and never looks back. Changing or deleting
a log it has already read wouldn't change the user's results, so those logs are read-only. The cutoff is the end of
the user's last run window (user_model_runs.last_update): a log at or before it has been read.
"""

from datetime import datetime, timezone

from sqlalchemy.orm import Session

from repositories.user_model_run_repository import UserModelRunRepository

LOCKED_MESSAGE = "This log is already part of your results, so it can't be changed or deleted."
LOCKED_TIME_MESSAGE = "Pick a later time. Your results already cover up to that point."


class LogLockedError(Exception):
    """Raised when a change touches a log, or a time, the nightly model has already read."""


def _aware(moment: datetime) -> datetime:
    """Naive times are taken as UTC, the way the database stores them."""
    return moment if moment.tzinfo else moment.replace(tzinfo=timezone.utc)


class LogLockService:
    """Applies the read-only rule for food and symptom logs."""

    def __init__(self):
        self.run_repo = UserModelRunRepository()

    def locked_before(self, db: Session, username: str) -> datetime | None:
        """Logs at or before this time are read-only. None means the model hasn't run yet, so nothing is."""
        run = self.run_repo.get(db, username)
        return run.last_update if run else None

    def ensure_changeable(self, db: Session, username: str, current: datetime, new: datetime | None = None) -> None:
        """
        Raise if the log at `current` has been read, or if it would move to a time that has been.

        Args:
            db: Database session
            username: The log's owner
            current: The log's time now
            new: The time an update moves it to, if any

        Raises:
            LogLockedError: with a message the app can show as is
        """
        cutoff = self.locked_before(db, username)
        if cutoff is None:
            return
        cutoff = _aware(cutoff)
        if _aware(current) <= cutoff:
            raise LogLockedError(LOCKED_MESSAGE)
        if new is not None and _aware(new) <= cutoff:
            raise LogLockedError(LOCKED_TIME_MESSAGE)
