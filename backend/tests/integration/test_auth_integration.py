"""Integration tests for Clerk."""

from datetime import datetime, timezone
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from models.food import Food
from models.food_log import FoodLog
from models.symptom import Symptom
from models.symptom_log import SymptomLog
from models.user import User
from repositories.user_repository import UserRepository
from schemas.user import UserUpdate
from services.auth_service import (
    AuthService,
    clerk_auth_options,
    delete_clerk_user,
    fetch_clerk_profile,
    profile_from_clerk_user,
)


def _clerk_user(username="ada", email="ada@example.com", primary_id="em_1"):
    return SimpleNamespace(
        username=username,
        primary_email_address_id=primary_id,
        email_addresses=[SimpleNamespace(id=primary_id, email_address=email)],
    )


class TestAuthServiceIntegration:
    """Integration tests for auth service with real database."""

    def test_provision_user_success(self, db_session):
        service = AuthService()

        user = service.provision_user(db_session, "user_clerk_1", "ada", "ada@example.com")

        assert user.username == "ada"
        assert user.email == "ada@example.com"
        stored = UserRepository().get_by_clerk_id(db_session, "user_clerk_1")
        assert stored is not None
        assert stored.username == "ada"

    def test_provision_user_duplicate_username(self, db_session):
        service = AuthService()
        service.provision_user(db_session, "user_clerk_1", "ada", "ada@example.com")

        with pytest.raises(HTTPException) as exc_info:
            service.provision_user(db_session, "user_clerk_2", "ada", "other@example.com")

        assert exc_info.value.status_code == 400
        assert "Username already registered" in exc_info.value.detail

    def test_provision_user_duplicate_email(self, db_session):
        service = AuthService()
        service.provision_user(db_session, "user_clerk_1", "ada", "ada@example.com")

        with pytest.raises(HTTPException) as exc_info:
            service.provision_user(db_session, "user_clerk_2", "other", "ada@example.com")

        assert exc_info.value.status_code == 400
        assert "Email already registered" in exc_info.value.detail

    def test_provision_user_integrity_error(self, db_session, monkeypatch):
        service = AuthService()

        def raise_integrity(*_args, **_kwargs):
            raise IntegrityError("insert", {}, Exception("duplicate"))

        monkeypatch.setattr(service.user_repo, "create", raise_integrity)

        with pytest.raises(HTTPException) as exc_info:
            service.provision_user(db_session, "user_clerk_1", "ada", "ada@example.com")

        assert exc_info.value.status_code == 400

    def test_resolve_user_returns_existing_without_clerk_call(self, db_session, monkeypatch):
        service = AuthService()
        service.provision_user(db_session, "user_clerk_1", "ada", "ada@example.com")

        def fail_fetch(_clerk_user_id):
            raise AssertionError("Clerk should not be called for an existing user")

        monkeypatch.setattr("services.auth_service.fetch_clerk_profile", fail_fetch)

        user = service.resolve_user(db_session, "user_clerk_1")
        assert user.username == "ada"
        assert user.email == "ada@example.com"

    def test_resolve_user_provisions_on_first_sight(self, db_session, monkeypatch):
        monkeypatch.setattr(
            "services.auth_service.fetch_clerk_profile",
            lambda _clerk_user_id: ("ada", "ada@example.com"),
        )

        user = AuthService().resolve_user(db_session, "user_clerk_1")

        assert user.username == "ada"
        assert user.email == "ada@example.com"
        assert UserRepository().get_by_clerk_id(db_session, "user_clerk_1") is not None

    def test_update_user_success(self, db_session):
        service = AuthService()
        service.provision_user(db_session, "user_clerk_1", "ada", "ada@example.com")

        updated_user = service.update_user(
            db_session,
            "ada",
            UserUpdate(disease=["lupus"], weight=150.0, gender="Female"),
        )

        assert updated_user.disease == ["lupus"]
        assert updated_user.weight == 150.0
        assert updated_user.gender == "Female"

    def test_update_user_not_found(self, db_session):
        with pytest.raises(ValueError):
            AuthService().update_user(db_session, "missing", UserUpdate(weight=120.0))


class TestClerkAuthOptions:
    def test_reads_env(self, monkeypatch):
        monkeypatch.setenv("CLERK_SECRET_KEY", "sk_test")
        monkeypatch.setenv("CLERK_JWT_KEY", "line1\\nline2")
        monkeypatch.setenv("CLERK_AUTHORIZED_PARTIES", "http://localhost:8081, https://app.example")

        options = clerk_auth_options()

        assert options.secret_key == "sk_test"
        assert options.jwt_key == "line1\nline2"
        assert options.authorized_parties == ["http://localhost:8081", "https://app.example"]
        assert options.accepts_token == ["session_token"]

    def test_empty_parties_are_unset(self, monkeypatch):
        monkeypatch.delenv("CLERK_SECRET_KEY", raising=False)
        monkeypatch.delenv("CLERK_JWT_KEY", raising=False)
        monkeypatch.setenv("CLERK_AUTHORIZED_PARTIES", " , ")

        options = clerk_auth_options()

        assert options.secret_key is None
        assert options.jwt_key is None
        assert options.authorized_parties is None


class TestClerkProfile:
    def test_profile_from_primary_email(self):
        username, email = profile_from_clerk_user(_clerk_user())
        assert username == "ada"
        assert email == "ada@example.com"

    def test_profile_falls_back_to_first_email(self):
        clerk_user = SimpleNamespace(
            username="ada",
            primary_email_address_id="missing",
            email_addresses=[{"id": "em_2", "email_address": "ada@example.com"}],
        )
        assert profile_from_clerk_user(clerk_user) == ("ada", "ada@example.com")

    def test_profile_missing_username(self):
        with pytest.raises(HTTPException) as exc_info:
            profile_from_clerk_user(_clerk_user(username=None))
        assert exc_info.value.status_code == 400

    def test_profile_missing_email(self):
        clerk_user = SimpleNamespace(username="ada", primary_email_address_id=None, email_addresses=[])
        with pytest.raises(HTTPException) as exc_info:
            profile_from_clerk_user(clerk_user)
        assert exc_info.value.status_code == 400

    def test_fetch_requires_secret(self, monkeypatch):
        monkeypatch.delenv("CLERK_SECRET_KEY", raising=False)
        with pytest.raises(HTTPException) as exc_info:
            fetch_clerk_profile("user_clerk_1")
        assert exc_info.value.status_code == 500

    def test_fetch_loads_user(self, monkeypatch):
        monkeypatch.setenv("CLERK_SECRET_KEY", "sk_test")
        clerk_user = _clerk_user()

        class Users:
            @staticmethod
            def get(user_id):
                assert user_id == "user_clerk_1"
                return clerk_user

        class FakeClerk:
            def __init__(self, bearer_auth):
                assert bearer_auth == "sk_test"
                self.users = Users()

            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

        monkeypatch.setattr("services.auth_service.Clerk", FakeClerk)
        assert fetch_clerk_profile("user_clerk_1") == ("ada", "ada@example.com")

    def test_fetch_missing_user(self, monkeypatch):
        monkeypatch.setenv("CLERK_SECRET_KEY", "sk_test")

        class Users:
            @staticmethod
            def get(user_id):
                return None

        class FakeClerk:
            def __init__(self, bearer_auth):
                self.users = Users()

            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

        monkeypatch.setattr("services.auth_service.Clerk", FakeClerk)
        with pytest.raises(HTTPException) as exc_info:
            fetch_clerk_profile("user_clerk_1")
        assert exc_info.value.status_code == 401

    def test_fetch_clerk_error(self, monkeypatch):
        monkeypatch.setenv("CLERK_SECRET_KEY", "sk_test")

        class FakeClerk:
            def __init__(self, bearer_auth):
                pass

            def __enter__(self):
                raise RuntimeError("clerk down")

            def __exit__(self, *_args):
                return False

        monkeypatch.setattr("services.auth_service.Clerk", FakeClerk)
        with pytest.raises(HTTPException) as exc_info:
            fetch_clerk_profile("user_clerk_1")
        assert exc_info.value.status_code == 502


class TestUserRepositoryIntegration:
    """Integration tests for user repository."""

    def test_create_user(self, db_session):
        repo = UserRepository()

        user = repo.create(db=db_session, username="repotest", email="repo@test.com", clerk_user_id="user_repo")

        assert user.username == "repotest"
        assert user.email == "repo@test.com"
        assert user.clerk_user_id == "user_repo"
        assert user.password_hash is None

    def test_get_by_username(self, db_session):
        repo = UserRepository()

        repo.create(db=db_session, username="findme", email="findme@test.com", clerk_user_id="user_find")

        user = repo.get_by_username(db_session, "findme")

        assert user is not None
        assert user.username == "findme"
        assert user.email == "findme@test.com"

    def test_get_by_username_not_found(self, db_session):
        repo = UserRepository()

        user = repo.get_by_username(db_session, "doesnotexist")

        assert user is None

    def test_get_by_email(self, db_session):
        repo = UserRepository()

        repo.create(db=db_session, username="emailtest", email="find@email.com", clerk_user_id="user_email")

        user = repo.get_by_email(db_session, "find@email.com")

        assert user is not None
        assert user.username == "emailtest"
        assert user.email == "find@email.com"

    def test_get_by_email_not_found(self, db_session):
        repo = UserRepository()

        user = repo.get_by_email(db_session, "notfound@example.com")

        assert user is None

    def test_get_by_clerk_id(self, db_session):
        repo = UserRepository()
        repo.create(db=db_session, username="clerktest", email="clerk@test.com", clerk_user_id="user_lookup")

        user = repo.get_by_clerk_id(db_session, "user_lookup")

        assert user is not None
        assert user.username == "clerktest"

    def test_get_by_clerk_id_not_found(self, db_session):
        assert UserRepository().get_by_clerk_id(db_session, "user_missing") is None


class TestMeEndpoint:
    """HTTP-level integration tests for GET /auth/me."""

    def test_me_success(self, test_client, authenticated_user):
        """Test /me returns the user injected by the auth dependency."""
        response = test_client.get("/auth/me")

        assert response.status_code == 200
        data = response.json()
        assert data["username"] == authenticated_user["username"]
        assert data["email"] == authenticated_user["email"]
        assert "password_hash" not in data
        assert "created_at" in data

    def test_me_invalid_token(self, test_client):
        """Test /me returns 401 for an invalid token."""
        response = test_client.get("/auth/me", headers={"authorization": "Bearer invalidtoken"})

        assert response.status_code == 401

    def test_me_missing_bearer_prefix(self, test_client):
        """Test /me returns 401 when Authorization header lacks 'Bearer ' prefix."""
        response = test_client.get("/auth/me", headers={"authorization": "invalidtoken"})

        assert response.status_code == 401

    def test_me_missing_authorization_header(self, test_client):
        """Test /me returns 401 when Authorization header is absent."""
        response = test_client.get("/auth/me")

        assert response.status_code == 401


class TestTimezone:
    """The user's IANA timezone is stored through PUT /auth/me."""

    def test_put_me_saves_timezone(self, test_client, db_session, authenticated_user):
        response = test_client.put("/auth/me", json={"timezone": "America/Chicago"})

        assert response.status_code == 200
        assert response.json()["timezone"] == "America/Chicago"
        assert db_session.get(User, authenticated_user["username"]).timezone == "America/Chicago"

    def test_put_me_rejects_unknown_timezone(self, test_client, db_session, authenticated_user):
        response = test_client.put("/auth/me", json={"timezone": "Mars/Base"})

        assert response.status_code == 422
        assert db_session.get(User, authenticated_user["username"]).timezone is None

    def test_put_me_accepts_legacy_timezone_name(self, test_client, db_session, authenticated_user):
        response = test_client.put("/auth/me", json={"timezone": "Asia/Calcutta"})

        assert response.status_code == 200
        assert db_session.get(User, authenticated_user["username"]).timezone == "Asia/Calcutta"

    def test_put_me_clears_timezone(self, test_client, db_session, authenticated_user):
        first = test_client.put("/auth/me", json={"timezone": "America/Chicago"})
        assert first.status_code == 200

        response = test_client.put("/auth/me", json={"timezone": None})

        assert response.status_code == 200
        assert db_session.get(User, authenticated_user["username"]).timezone is None

    def test_new_user_has_no_timezone(self, test_client, authenticated_user):
        response = test_client.get("/auth/me")

        assert "timezone" in response.json()
        assert response.json()["timezone"] is None


class _DeletingClerk:
    """Fake Clerk client that records deleted user ids, or raises the given error."""

    deleted: list[str] = []
    error: Exception | None = None

    def __init__(self, bearer_auth):
        self.users = self

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def delete(self, user_id):
        if _DeletingClerk.error is not None:
            raise _DeletingClerk.error
        _DeletingClerk.deleted.append(user_id)


@pytest.fixture
def fake_clerk(monkeypatch):
    monkeypatch.setenv("CLERK_SECRET_KEY", "sk_test")
    _DeletingClerk.deleted = []
    _DeletingClerk.error = None
    monkeypatch.setattr("services.auth_service.Clerk", _DeletingClerk)
    return _DeletingClerk


def _count(db_session, table, username):
    return db_session.execute(
        text(f"SELECT count(*) FROM {table} WHERE username = :u"),
        {"u": username},
    ).scalar_one()


class TestDeleteAccount:
    """DELETE /auth/me removes the user, everything they own and their Clerk login."""

    def test_delete_me_removes_user_and_owned_rows(self, test_client, db_session, authenticated_user, fake_clerk):
        username = authenticated_user["username"]
        food = Food(name="toast", username=username)
        symptom = Symptom(name="bloating", location="stomach", sensation="bloating", username=username)
        db_session.add_all([food, symptom])
        db_session.flush()
        db_session.add_all(
            [
                FoodLog(food_id=food.id, username=username, timestamp=datetime.now(timezone.utc)),
                SymptomLog(symptom_id=symptom.id, username=username, intensity=4, timestamp=datetime.now(timezone.utc)),
            ]
        )
        db_session.commit()

        response = test_client.delete("/auth/me")

        assert response.status_code == 204
        db_session.expire_all()
        assert db_session.get(User, username) is None
        for table in ("foods", "food_logs", "symptoms", "symptom_logs"):
            assert _count(db_session, table, username) == 0, table
        assert fake_clerk.deleted == [authenticated_user["clerk_user_id"]]

    def test_delete_me_leaves_other_users(self, test_client, db_session, authenticated_user, fake_clerk):
        UserRepository().create(db_session, username="other", email="other@example.com")

        response = test_client.delete("/auth/me")

        assert response.status_code == 204
        assert db_session.get(User, "other") is not None

    def test_delete_me_treats_missing_clerk_user_as_deleted(
        self, test_client, db_session, authenticated_user, fake_clerk
    ):
        fake_clerk.error = _clerk_error(404)

        response = test_client.delete("/auth/me")

        assert response.status_code == 204
        assert db_session.get(User, authenticated_user["username"]) is None

    def test_delete_me_reports_clerk_failure(self, test_client, db_session, authenticated_user, fake_clerk):
        fake_clerk.error = _clerk_error(500)

        response = test_client.delete("/auth/me")

        assert response.status_code == 502
        # Local data is already gone; a retry re-provisions an empty row and calls Clerk again.
        assert db_session.get(User, authenticated_user["username"]) is None

    def test_delete_me_requires_auth(self, test_client):
        response = test_client.delete("/auth/me")

        assert response.status_code == 401

    def test_delete_account_unknown_user(self, db_session, fake_clerk):
        with pytest.raises(HTTPException) as exc_info:
            AuthService().delete_account(db_session, "ghost")

        assert exc_info.value.status_code == 404
        assert fake_clerk.deleted == []

    def test_delete_account_skips_clerk_without_clerk_id(self, db_session, fake_clerk):
        UserRepository().create(db_session, username="local", email="local@example.com")

        AuthService().delete_account(db_session, "local")

        assert db_session.get(User, "local") is None
        assert fake_clerk.deleted == []

    def test_delete_clerk_user_requires_secret(self, monkeypatch):
        monkeypatch.delenv("CLERK_SECRET_KEY", raising=False)

        with pytest.raises(HTTPException) as exc_info:
            delete_clerk_user("user_clerk_1")

        assert exc_info.value.status_code == 500

    def test_delete_clerk_user_reads_raw_response_status(self, fake_clerk):
        error = RuntimeError("not found")
        error.raw_response = SimpleNamespace(status_code=404)
        fake_clerk.error = error

        delete_clerk_user("user_clerk_1")

    def test_repository_delete_missing_user(self, db_session):
        assert UserRepository().delete(db_session, "ghost") is False

    def test_repository_delete_rolls_back_on_error(self, db_session, monkeypatch):
        UserRepository().create(db_session, username="ada", email="ada@example.com")

        def fail():
            raise RuntimeError("db down")

        monkeypatch.setattr(db_session, "commit", fail)
        with pytest.raises(RuntimeError):
            UserRepository().delete(db_session, "ada")


def _clerk_error(code):
    error = RuntimeError(f"clerk {code}")
    error.status_code = code
    return error
