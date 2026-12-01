"""Run one nightly model update pass for every user, now or as of a given time.

Usage inside Docker:
    python scripts/run_nightly.py                                # as of now
    python scripts/run_nightly.py --now 2026-12-05T08:00:00Z     # pretend it is that time (naive means UTC)

Exits 1 if any user failed.
"""

import argparse
import sys
from datetime import UTC, datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))

from services.nightly_scheduler import run_nightly_pass


def _parse_now(text: str) -> datetime:
    parsed = datetime.fromisoformat(text)
    return parsed.replace(tzinfo=UTC) if parsed.tzinfo is None else parsed


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run one nightly model update pass for every user.")
    parser.add_argument(
        "--now",
        type=_parse_now,
        help="Run as if it were this ISO time (naive times are UTC), e.g. to replay part of a history.",
    )
    args = parser.parse_args(argv)

    summary = run_nightly_pass(args.now)
    if summary is None:
        print("nightly pass skipped: another pass is running in this process")
        return 0
    print(summary)
    return 1 if summary.failed else 0


if __name__ == "__main__":
    sys.exit(main())
