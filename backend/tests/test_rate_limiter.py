"""Unit tests for the in-memory per-user rate limiter."""

from services.rate_limiter import RateLimiter


class FakeClock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now


def test_allows_up_to_the_limit():
    limiter = RateLimiter(3, 60, clock=FakeClock())

    results = [limiter.hit("ada") for _ in range(3)]

    assert results == [None, None, None]


def test_refuses_over_the_limit_with_seconds_to_wait():
    clock = FakeClock()
    limiter = RateLimiter(2, 60, clock=clock)
    limiter.hit("ada")
    clock.now += 10
    limiter.hit("ada")

    retry_after = limiter.hit("ada")

    assert retry_after == 50


def test_window_slides():
    clock = FakeClock()
    limiter = RateLimiter(1, 60, clock=clock)
    limiter.hit("ada")
    clock.now += 60

    assert limiter.hit("ada") is None


def test_refused_hits_are_not_counted():
    clock = FakeClock()
    limiter = RateLimiter(1, 60, clock=clock)
    limiter.hit("ada")
    for _ in range(5):
        limiter.hit("ada")
    clock.now += 60

    assert limiter.hit("ada") is None


def test_users_are_counted_separately():
    limiter = RateLimiter(1, 60, clock=FakeClock())
    limiter.hit("ada")

    assert limiter.hit("bob") is None
    assert limiter.hit("ada") is not None


def test_retry_after_is_at_least_one_second():
    clock = FakeClock()
    limiter = RateLimiter(1, 60, clock=clock)
    limiter.hit("ada")
    clock.now += 59.9

    assert limiter.hit("ada") == 1


def test_reset_clears_counts():
    limiter = RateLimiter(1, 60, clock=FakeClock())
    limiter.hit("ada")

    limiter.reset()

    assert limiter.hit("ada") is None


def test_zero_limit_refuses_everything():
    limiter = RateLimiter(0, 60, clock=FakeClock())

    assert limiter.hit("ada") == 60
