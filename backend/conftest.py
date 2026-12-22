"""
Pytest configuration and shared fixtures.

pytest automatically loads this file and makes fixtures available
to all test files without needing imports!

Fixtures: Reusable test setup code (test data, database connections, auth tokens)
Define once here, use in any test by adding the fixture name as a function parameter makes life sm easier

Common use cases (Most likely what we'll do):
- Database sessions for tests
- Authenticated users and auth tokens
- Mock external API responses
- Standard test data that multiple tests need
"""

import os

# The test client runs the app lifespan; keep it from starting a real nightly pass.
os.environ["NIGHTLY_SCHEDULER_ENABLED"] = "false"

import pytest
from sqlalchemy import create_engine, text

from database import Base, drop_all_tables
from models.food import Food
from models.food_log import FoodLog
from models.symptom import Symptom
from models.symptom_log import SymptomLog
from models.user import User

__all__ = ["User", "Symptom", "SymptomLog", "Food", "FoodLog"]


@pytest.fixture(autouse=True)
def reset_rate_limits():
    """Start every test with empty rate-limit counters, so earlier tests can't trip a limit."""
    from services.rate_limiter import chat_limiter, suggestions_limiter, voice_limiter

    for limiter in (chat_limiter, voice_limiter, suggestions_limiter):
        limiter.reset()
    yield


TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL", "postgresql://test_user:test_password@test-db:5432/test_remetra")
engine = create_engine(TEST_DATABASE_URL)


@pytest.fixture(scope="session")
def db_engine():
    """
    Create database engine for the entire test session.

    Creates all tables at start, drops them at end.
    Scope='session' means this runs once for all tests.
    """
    with engine.connect() as conn:
        conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
        conn.commit()
    Base.metadata.create_all(bind=engine)
    yield engine
    drop_all_tables(engine)


@pytest.fixture(scope="function")
def db_session(db_engine):
    """
    Provide a test database session for each test.

    Each test gets a fresh transaction that's rolled back after the test.
    This ensures tests don't interfere with each other.

    Scope='function' means each test gets its own session.
    """
    from sqlalchemy.orm import sessionmaker

    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=db_engine)
    connection = db_engine.connect()
    transaction = connection.begin()
    session = TestingSessionLocal(bind=connection)

    yield session

    session.close()
    transaction.rollback()
    connection.close()


@pytest.fixture(scope="function")
def test_client(db_session):
    """
    TestClient with get_db dependency overridden to use the test session.

    Use this in HTTP-level tests (e.g. TestMeEndpoint) so requests hit
    the same isolated, rolled-back test database as direct service tests.
    """
    from fastapi.testclient import TestClient

    from database import get_db
    from main import app

    def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture
def sample_user_data():
    """
    Sample user data for testing.

    Any test can use this by adding 'sample_user_data' as a parameter.
    Keeps test data consistent across all tests.
    """
    return {"username": "testuser", "email": "test@example.com"}


@pytest.fixture
def authenticated_user(db_session, sample_user_data):
    """
    Create a local user and treat them as the authenticated Clerk user.

    Protected routes resolve through get_current_user. Tests override that
    dependency so they do not call Clerk.
    """
    from auth_context import current_username
    from main import app
    from repositories.user_repository import UserRepository
    from routers.auth import get_current_user
    from schemas.user import UserResponse

    user = UserRepository().create(
        db=db_session,
        username=sample_user_data["username"],
        email=sample_user_data["email"],
        clerk_user_id="user_testclerk",
    )
    profile = UserResponse.model_validate(user)
    context_token = current_username.set(user.username)

    async def override_current_user():
        # Async so set/reset stay in one context. Sync generators run in a threadpool
        # and cannot reset a ContextVar token.
        token = current_username.set(user.username)
        try:
            yield profile
        finally:
            current_username.reset(token)

    app.dependency_overrides[get_current_user] = override_current_user
    try:
        yield {
            "username": user.username,
            "email": user.email,
            "clerk_user_id": user.clerk_user_id,
        }
    finally:
        current_username.reset(context_token)
        app.dependency_overrides.pop(get_current_user, None)


@pytest.fixture
def sample_food_data():
    """
    Sample food data for testing.

    Any test can use this by adding 'sample_food_data' as a parameter.
    """
    return {
        "name": "test pizza",
        "ingredients": list(["flour", "cheese", "tomato"]),
        "username": "testuser",
    }


@pytest.fixture
def multiple_foods_data():
    """ "
    Sample data for multiple food items.

    Any test can use this by adding 'multiple_foods_data' as a parameter.
    """

    return [
        {"name": "test pizza", "ingredients": ["flour", "cheese", "tomato"], "username": "testuser"},
        {"name": "test salad", "ingredients": ["lettuce", "tomato", "cucumber"], "username": "testuser"},
        {"name": "test sandwich", "ingredients": ["bread", "ham", "cheese"], "username": "testuser"},
    ]


@pytest.fixture
def sample_symptom_data():
    """
    Sample symptom data for testing.

    Any test can use this by adding 'sample_symptom_data' as a parameter.
    """

    return {
        "name": "headache",
        "location": "jaw",
        "sensation": "ache",
        "username": "testuser",
    }


@pytest.fixture
def multiple_symptoms_data():
    """ "
    Sample data for multiple symptom items.

    Any test can use this by adding 'multiple_symptoms_data' as a parameter.
    """

    return [
        {"name": "headache", "location": "jaw", "sensation": "ache", "username": "testuser"},
        {"name": "itchyelbow", "location": "elbow", "sensation": "itchy", "username": "testuser"},
        {"name": "lala", "location": "lele", "sensation": "looloo", "username": "testuser"},
    ]


@pytest.fixture
def created_food(db_session, request, sample_food_data):
    """
    Create a Food row in the DB and return the FoodResponse.

    Used as an FK dependency in food-log and tag tests.
    Pulls in authenticated_user to satisfy the Food.username FK constraint.
    """
    request.getfixturevalue("authenticated_user")

    from schemas.food import FoodCreate
    from services.food_service import FoodService

    service = FoodService()
    return service.create_food(db_session, FoodCreate(**sample_food_data))
