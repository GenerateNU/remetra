"""FastAPI dependency that applies a per-user rate limit to a route."""

from fastapi import Depends, HTTPException, status

from routers.auth import get_current_user
from schemas.user import UserResponse
from services.rate_limiter import RateLimiter


def rate_limited(limiter: RateLimiter):
    """Refuse the request with 429 when the signed-in user is over `limiter`'s limit."""

    async def check(current_user: UserResponse = Depends(get_current_user)) -> None:
        retry_after = limiter.hit(current_user.username)
        if retry_after is not None:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="You've hit the limit for now. Please try again a little later.",
                headers={"Retry-After": str(retry_after)},
            )

    return Depends(check)
