"""Running the nightly model update for every user's missed nights.

Each user's night ends at their own local midnight. The pure helpers work out which UTC instants those
midnights fall on for a given timezone; NightlyRunnerService applies each user's missed nights, one at a time.
"""

import logging
import traceback
from dataclasses import dataclass, field
from datetime import datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from auth_context import current_username, system_access
from local_day import parse_timezone
from repositories.user_model_run_repository import UserModelRunRepository
from repositories.user_repository import UserRepository
from services.meal_choice_service import MealChoiceService, MealSuggestion
from services.nightly_run_log_service import NightlyRunLogService
from services.nightly_update_service import NightlyUpdateService
from services.onboarding_service import OnboardingService

DEFAULT_ZONE = ZoneInfo("America/New_York")

logger = logging.getLogger("nightly")
if not logger.handlers:
    logger.addHandler(logging.StreamHandler())  # stderr, which Railway shows; still propagates to app.log
    logger.setLevel(logging.INFO)


def user_zone(name: str | None) -> ZoneInfo:
    """The user's timezone, or the default when it is missing or not a known IANA name."""
    if name is None:
        return DEFAULT_ZONE
    try:
        return parse_timezone(name)
    except ValueError:
        return DEFAULT_ZONE


def local_midnights(after: datetime, up_to: datetime, zone: ZoneInfo) -> list[datetime]:
    """UTC instants of each local 00:00 in the window (after, up_to], oldest first."""
    midnights = []
    day = after.astimezone(zone).date() + timedelta(days=1)
    while True:
        midnight = datetime.combine(day, time(0), tzinfo=zone).astimezone(timezone.utc)
        if midnight > up_to:
            return midnights
        if midnight > after:
            midnights.append(midnight)
        day += timedelta(days=1)


@dataclass
class NightlyRunSummary:
    """What one pass did for each user. str() is the one-line summary for the logs."""

    now: datetime
    nights_by_user: dict[str, int] = field(default_factory=dict)
    up_to_date: list[str] = field(default_factory=list)
    waiting_for_onboarding: list[str] = field(default_factory=list)
    failed: list[str] = field(default_factory=list)

    def __str__(self) -> str:
        line = (
            f"nightly pass at {self.now.astimezone(timezone.utc):%Y-%m-%dT%H:%MZ}: "
            f"{len(self.nights_by_user)} users updated ({sum(self.nights_by_user.values())} nights), "
            f"{len(self.up_to_date)} up to date, {len(self.waiting_for_onboarding)} waiting for onboarding, "
            f"{len(self.failed)} failed"
        )
        if self.failed:
            line += ": " + ", ".join(self.failed)
        return line


class NightlyRunnerService:
    """Brings every onboarded user's model state up to their most recent local midnight."""

    def __init__(self):
        self.user_repo = UserRepository()
        self.run_repo = UserModelRunRepository()
        self.onboarding = OnboardingService()
        self.nightly = NightlyUpdateService()
        self.meals = MealChoiceService()
        self.run_logs = NightlyRunLogService()

    def run_all_users(self, db: Session, now: datetime) -> NightlyRunSummary:
        """One pass over every user, at time `now`.

        A user who hasn't finished onboarding waits. A user whose run raises is rolled back, logged with the
        traceback and listed as failed (only there, even if some of their nights were stored first); the pass
        moves on to the next user, and the next pass retries them from their stored last_update.
        """
        summary = NightlyRunSummary(now=now)
        signed_in = current_username.set(None)  # new owned rows are stamped with the signed-in user; nobody is
        try:
            with system_access():
                self._run_each_user(db, now, summary)
        finally:
            current_username.reset(signed_in)
        return summary

    def _run_each_user(self, db: Session, now: datetime, summary: NightlyRunSummary) -> None:
        for username, tz, onboarded in self.user_repo.get_nightly_users(db):
            if not onboarded:
                summary.waiting_for_onboarding.append(username)
                continue
            try:
                nights = self.run_user(db, username, user_zone(tz), now)
            except Exception:
                db.rollback()  # a database error leaves Postgres's transaction aborted for every later user
                logger.exception("nightly night failed for %s", username)
                self.run_logs.record_failed(db, username, now, traceback.format_exc())
                summary.failed.append(username)
                continue
            if nights:
                summary.nights_by_user[username] = nights
            else:
                summary.up_to_date.append(username)

    def run_user(self, db: Session, username: str, zone: ZoneInfo, now: datetime) -> int:
        """Apply each night that ended at a local midnight in `zone` since the user's last run, oldest first.

        Seeds a new user first, so their first night starts at sign-up. Each night is its own run_user_night call
        and commits on its own: that gives exactly what running every night would have. After those nights, one
        meal is chosen from the 24 hours ending at `now`. A failure there is logged and does not undo the nights.
        Returns how many nights were applied. Callers must wrap it in auth_context.system_access().
        """
        self.onboarding.initialize_user_state(db, username)
        last_update = self.run_repo.get(db, username).last_update  # no lock: run_user_night re-reads it locked
        nights = local_midnights(last_update, now, zone)
        for night in nights:
            self.nightly.run_user_night(db, username, night)
        if nights:
            suggestion, error = self._choose_meal(db, username, now)
            self.run_logs.record_applied(db, username, now, len(nights), suggestion, error)
        return len(nights)

    def _choose_meal(self, db: Session, username: str, as_of: datetime) -> tuple[MealSuggestion | None, str | None]:
        """Log a recipe from the 24 hours ending at as_of. The model update is already committed.

        Returns the suggestion, or (None, traceback) when the meal step failed.
        """
        try:
            plan = self.meals.plan(db, username, as_of)
            db.commit()  # plan only read: end the transaction so no connection is held during the model call
            suggestion = self.meals.write(plan)
        except Exception:
            db.rollback()  # a failed read leaves the transaction aborted; committed nights stay committed
            logger.exception("meal choice failed for %s", username)
            return None, traceback.format_exc()
        title = suggestion.recipe.title if suggestion.recipe is not None else "no recipe"
        slugs = ", ".join(chosen.component.slug for chosen in suggestion.selection.components) or "none"
        logger.info("meal for %s: %s [%s] %s", username, suggestion.selection.meal_type.value, slugs, title)
        return suggestion, None
