"""Running the nightly model update for every user's missed nights.

Each user's night ends at their own local midnight, so the helpers here work out which UTC
instants those midnights fall on for a given timezone. They are pure: no database access.
"""

from datetime import datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from local_day import parse_timezone

DEFAULT_ZONE = ZoneInfo("America/New_York")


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
