"""Database connection and session management."""

import os

from dotenv import load_dotenv
from sqlalchemy import create_engine, text
from sqlalchemy.orm import declarative_base, sessionmaker

load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL")

if DATABASE_URL:
    engine = create_engine(DATABASE_URL, pool_pre_ping=True)
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
else:
    engine = None
    SessionLocal = None

Base = declarative_base()

# Tables whose models were removed. drop_all only knows the current models, and these still hold foreign keys to
# tables it drops (users, components), so a full reset must drop them first. Nothing reads them any more.
# user_family_confidences: one row per user, component and family, replaced by user_component_confidences.
LEGACY_TABLES = ("user_component_states", "user_family_confidences")


def drop_all_tables(bind) -> None:
    """Drop every model table plus any legacy tables left over from removed models. Destructive."""
    with bind.begin() as conn:
        for table in LEGACY_TABLES:
            conn.execute(text(f"DROP TABLE IF EXISTS {table}"))
    Base.metadata.drop_all(bind=bind)


# Columns added to tables that already exist in production. create_all only creates missing tables, and there are no
# migrations, so each new column on an existing table is added here at startup. ADD COLUMN IF NOT EXISTS makes it safe
# to run every time. Only nullable columns belong here.
ADDED_COLUMNS = (
    ("users", "ai_consent_at", "TIMESTAMP WITH TIME ZONE"),
    ("tags", "username", "VARCHAR REFERENCES users(username) ON DELETE CASCADE"),
)


def add_missing_columns(bind) -> None:
    """Add every column in ADDED_COLUMNS that the live table doesn't have yet."""
    with bind.begin() as conn:
        for table, column, sql_type in ADDED_COLUMNS:
            conn.execute(text(f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS {column} {sql_type}"))


from auth_context import register_ownership_filter  # noqa: E402

register_ownership_filter()


def get_db():
    """
    Dependency function to get database session.

    Yields database session and ensures it's closed after use.
    Use in FastAPI routes with Depends(get_db).
    """
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
