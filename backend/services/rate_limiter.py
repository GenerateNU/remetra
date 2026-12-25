"""Per-user rate limits for the endpoints that call Gemini.

Counts live in this process's memory, so they reset on restart and are per replica.
That matches how the API runs today: one Railway replica (the nightly scheduler needs that too).
"""

import math
import threading
import time
from collections import defaultdict, deque
from typing import Callable

HOUR = 60 * 60

# (requests, window in seconds) per user. Generous for real use, low enough to cap a runaway bill.
CHAT_LIMIT = (30, HOUR)
VOICE_LIMIT = (20, HOUR)
SUGGESTIONS_LIMIT = (60, HOUR)


class RateLimiter:
    """Sliding-window limiter: at most `limit` hits per key in any `window_seconds`."""

    def __init__(self, limit: int, window_seconds: float, clock: Callable[[], float] = time.monotonic):
        self.limit = limit
        self.window_seconds = window_seconds
        self._clock = clock
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def hit(self, key: str) -> int | None:
        """Record a hit for `key`.

        Returns None when the hit is allowed, or the whole seconds to wait
        before the next one is allowed. A refused hit is not recorded.
        """
        now = self._clock()
        with self._lock:
            hits = self._hits[key]
            while hits and hits[0] <= now - self.window_seconds:
                hits.popleft()
            if len(hits) >= self.limit:
                # With a limit of 0 there are no hits to wait out, so wait a full window.
                oldest = hits[0] if hits else now
                return max(1, math.ceil(oldest + self.window_seconds - now))
            hits.append(now)
            return None

    def reset(self) -> None:
        """Forget every hit. For tests."""
        with self._lock:
            self._hits.clear()


chat_limiter = RateLimiter(*CHAT_LIMIT)
voice_limiter = RateLimiter(*VOICE_LIMIT)
suggestions_limiter = RateLimiter(*SUGGESTIONS_LIMIT)
