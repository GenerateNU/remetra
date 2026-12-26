"""
Remetra API - Main application entry point.

This module initializes the FastAPI application and registers all route handlers.
"""

import asyncio
import contextlib
import logging
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from scalar_fastapi import get_scalar_api_reference
from sqlalchemy import inspect as sa_inspect
from sqlalchemy import text

from database import Base, add_missing_columns, engine
from middleware.logging_middleware import LoggingMiddleware
from routers.algorithm_router import router as algorithm_router
from routers.auth import router as auth_router
from routers.calendar_router import router as calendar_router
from routers.chat_router import router as chat_router
from routers.dinner_router import router as dinner_router
from routers.food_log_router import router as food_log_router
from routers.food_router import router as food_router
from routers.health_router import router as health_router
from routers.ingest_router import router as ingest_router
from routers.ingredient_router import router as ingredient_router
from routers.meal_follow_up_router import router as meal_follow_up_router
from routers.meal_plan_router import router as meal_plan_router
from routers.mood_check_in_router import router as mood_check_in_router
from routers.recipe_router import router as recipe_router
from routers.symptom_log_router import router as symptom_log_router
from routers.symptom_router import router as symptom_router
from routers.tag_router import router as tag_router
from routers.user_ingredient_router import router as user_ingredient_router
from routers.voice_router import router as voice_router
from routers.weekly_results_router import router as weekly_results_router
from services.nightly_scheduler import nightly_loop, scheduler_enabled

logger = logging.getLogger(__name__)

DEV_ENVIRONMENTS = {"development", "test"}


def is_dev_environment() -> bool:
    """True locally and in CI. Anything else, including an unset ENVIRONMENT, is treated as production."""
    return os.getenv("ENVIRONMENT", "").strip().lower() in DEV_ENVIRONMENTS


def cors_origins() -> list[str]:
    """Browser origins allowed to call the API, from CORS_ORIGINS (comma separated).

    The mobile app isn't a browser and doesn't need CORS, so the default is none.
    """
    raw = os.getenv("CORS_ORIGINS", "")
    return [origin.strip() for origin in raw.split(",") if origin.strip()]


def docs_urls(dev: bool) -> dict[str, str | None]:
    """Interactive docs and the OpenAPI schema are only served in development."""
    if dev:
        return {"docs_url": "/docs", "redoc_url": "/redoc", "openapi_url": "/openapi.json"}
    return {"docs_url": None, "redoc_url": None, "openapi_url": None}


def _sync_schema() -> None:
    """Check for columns present in SQLAlchemy models but missing from the live DB.

    Logs a warning for any drift detected — does not alter the schema automatically.
    If drift is found, run `python scripts/init_db.py --reset` (locally: `just reset-db`)
    to drop and recreate all tables with the current schema.
    """
    inspector = sa_inspect(engine)
    drift_found = False
    for table in Base.metadata.sorted_tables:
        if not inspector.has_table(table.name):
            continue  # create_all will handle brand-new tables
        existing = {col["name"] for col in inspector.get_columns(table.name)}
        for col in table.columns:
            if col.name not in existing:
                logger.warning(
                    "Schema drift: column '%s' is missing from table '%s'. "
                    "Run `python scripts/init_db.py --reset` to reset the schema.",
                    col.name,
                    table.name,
                )
                drift_found = True
    if not drift_found:
        logger.info("Schema check passed: no drift detected.")


@asynccontextmanager
async def lifespan(app: FastAPI):
    if engine is not None:
        with engine.connect() as conn:
            conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
            conn.commit()
        Base.metadata.create_all(bind=engine)
        add_missing_columns(engine)
        _sync_schema()
    task = asyncio.create_task(nightly_loop()) if engine is not None and scheduler_enabled() else None
    yield
    if task is not None:
        task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await task


app = FastAPI(
    title="Remetra API",
    description="Backend API for Remetra 😛",
    version="0.1.0",
    lifespan=lifespan,
    **docs_urls(is_dev_environment()),
)


def custom_openapi():
    if app.openapi_schema:
        return app.openapi_schema
    from fastapi.openapi.utils import get_openapi

    schema = get_openapi(
        title=app.title,
        version=app.version,
        description=app.description,
        routes=app.routes,
    )
    # Document protected routes as HTTP bearer so Scalar's Authorize button
    # accepts a Clerk session token.
    schema.setdefault("components", {})["securitySchemes"] = {
        "BearerAuth": {
            "type": "http",
            "scheme": "bearer",
            "bearerFormat": "JWT",
        }
    }
    # Rewrite per-route security references so Scalar attaches the token.
    for path in schema.get("paths", {}).values():
        for operation in path.values():
            if isinstance(operation, dict) and "security" in operation:
                operation["security"] = [{"BearerAuth": []}]
    schema["security"] = [{"BearerAuth": []}]
    app.openapi_schema = schema
    return app.openapi_schema


app.openapi = custom_openapi

app.add_middleware(LoggingMiddleware)


if cors_origins():
    # Auth is a bearer token, not a cookie, so credentials stay off.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=cors_origins(),
        allow_methods=["*"],
        allow_headers=["*"],
    )

app.include_router(auth_router)
app.include_router(algorithm_router)
app.include_router(calendar_router)
app.include_router(symptom_log_router)
app.include_router(symptom_router)
app.include_router(food_router)
app.include_router(ingredient_router)
if is_dev_environment():
    # Ingest writes to the knowledge base every user's AI answers draw on. Seed it locally only.
    app.include_router(ingest_router)
app.include_router(food_log_router)
app.include_router(tag_router)
app.include_router(health_router)
app.include_router(user_ingredient_router)
app.include_router(meal_follow_up_router)
app.include_router(mood_check_in_router)
app.include_router(recipe_router)
app.include_router(meal_plan_router)
app.include_router(voice_router)
app.include_router(chat_router)
app.include_router(dinner_router)
app.include_router(weekly_results_router)


@app.get("/scalar", include_in_schema=False)
async def scalar_html():
    """
    Scalar API documentation endpoint.

    Access at /scalar for interactive API docs. Development only.

    Returns:
        HTMLResponse: Scalar documentation page
    """
    if app.openapi_url is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not Found")
    return get_scalar_api_reference(
        openapi_url=app.openapi_url,
        title=app.title,
    )


@app.get("/", tags=["Health"])
async def root() -> dict[str, str]:
    """
    Root endpoint

    Returns:
        dict: API name and status message
    """
    return {"message": "Remetra API", "status": "running"}


@app.get("/health", tags=["Health"])
async def health_check() -> dict[str, str]:
    """
    Health check endpoint

    Returns:
        dict: Service health status
    """
    return {"status": "healthy"}
