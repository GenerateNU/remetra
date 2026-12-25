"""AI consent: recording it, and refusing the AI features without it when AI_CONSENT_REQUIRED is on."""

from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock

import pytest
from fastapi import HTTPException

from database import ADDED_COLUMNS, add_missing_columns
from models.user import User
from repositories.user_repository import UserRepository
from schemas.chat import ChatResponse
from services.ai_consent_service import AI_CONSENT_REQUIRED, AiConsentService, allows_ai, consent_required
from services.rate_limiter import chat_limiter, suggestions_limiter, voice_limiter

NOW = datetime(2026, 12, 22, 12, 0, tzinfo=timezone.utc)
AUDIO = {"file": ("note.m4a", b"fake-audio", "audio/mp4")}


@pytest.fixture
def enforced(monkeypatch):
    monkeypatch.setenv("AI_CONSENT_REQUIRED", "true")


@pytest.fixture
def ai_services(monkeypatch):
    """Stand-ins for the three Gemini-backed services, so a request that gets through never calls Gemini."""
    chat = MagicMock()
    chat.return_value.ask.return_value = ChatResponse(answer="Hi!", kind="answer")
    voice = MagicMock()
    voice.return_value.parse.return_value = {"transcript": "rice", "name": "Rice", "ingredients": []}
    rag = MagicMock()
    rag.return_value.suggest.return_value = {"suggested_ingredients": [], "suggested_buckets": []}
    monkeypatch.setattr("routers.chat_router.ChatService", chat)
    monkeypatch.setattr("routers.voice_router.VoiceParseService", voice)
    monkeypatch.setattr("routers.food_router.RAGTaggingService", rag)
    return {"chat": chat, "voice": voice, "rag": rag}


def _ai_requests(client):
    return [
        client.post("/chat", json={"question": "How was my week?"}),
        client.post("/voice/parse", files=AUDIO),
        client.post("/food/suggestions", json={"name": "Toast", "ingredients": ["bread"]}),
    ]


def _signed_in_with_consent(db, username):
    """Record consent and make get_current_user load the user afresh, the way it does from the database."""
    from main import app
    from routers.auth import get_current_user

    profile = AiConsentService().give(db, username, NOW)

    async def override():
        yield profile

    app.dependency_overrides[get_current_user] = override


class TestConsentRequired:
    @pytest.mark.parametrize("value", ["true", "TRUE", " 1 ", "yes"])
    def test_on(self, monkeypatch, value):
        monkeypatch.setenv("AI_CONSENT_REQUIRED", value)
        assert consent_required() is True

    @pytest.mark.parametrize("value", ["", "false", "0", "no", "maybe"])
    def test_off(self, monkeypatch, value):
        monkeypatch.setenv("AI_CONSENT_REQUIRED", value)
        assert consent_required() is False

    def test_off_when_unset(self, monkeypatch):
        monkeypatch.delenv("AI_CONSENT_REQUIRED", raising=False)
        assert consent_required() is False

    def test_allows_ai(self, monkeypatch):
        monkeypatch.delenv("AI_CONSENT_REQUIRED", raising=False)
        assert allows_ai(None) is True  # not enforced yet: everyone

        monkeypatch.setenv("AI_CONSENT_REQUIRED", "true")
        assert allows_ai(None) is False
        assert allows_ai(NOW) is True


class TestAiConsentService:
    def test_give_records_the_time(self, db_session, authenticated_user):
        user = AiConsentService().give(db_session, authenticated_user["username"], NOW)

        assert user.ai_consent_at == NOW
        assert UserRepository().get_by_username(db_session, authenticated_user["username"]).ai_consent_at == NOW

    def test_giving_again_keeps_the_first_time(self, db_session, authenticated_user):
        service = AiConsentService()
        service.give(db_session, authenticated_user["username"], NOW)

        user = service.give(db_session, authenticated_user["username"], NOW + timedelta(days=3))

        assert user.ai_consent_at == NOW

    def test_withdraw_clears_it(self, db_session, authenticated_user):
        service = AiConsentService()
        service.give(db_session, authenticated_user["username"], NOW)

        user = service.withdraw(db_session, authenticated_user["username"])

        assert user.ai_consent_at is None
        assert UserRepository().get_by_username(db_session, authenticated_user["username"]).ai_consent_at is None

    def test_unknown_user_is_404(self, db_session):
        service = AiConsentService()

        with pytest.raises(HTTPException) as give:
            service.give(db_session, "nobody", NOW)
        with pytest.raises(HTTPException) as withdraw:
            service.withdraw(db_session, "nobody")

        assert give.value.status_code == withdraw.value.status_code == 404

    def test_a_new_user_has_not_agreed(self, db_session):
        user = UserRepository().create(db_session, username="newbie", email="newbie@example.com")

        assert user.ai_consent_at is None


class TestUserRepositorySetAiConsent:
    def test_unknown_user_returns_none(self, db_session):
        assert UserRepository().set_ai_consent(db_session, "nobody", NOW) is None

    def test_write_error_rolls_back_and_raises(self):
        db = MagicMock()
        db.query.return_value.filter.return_value.first.return_value = User(username="ada", email="a@example.com")
        db.commit.side_effect = RuntimeError("db down")

        with pytest.raises(RuntimeError):
            UserRepository().set_ai_consent(db, "ada", NOW)

        db.rollback.assert_called_once()


class TestConsentRoutes:
    def test_me_shows_no_consent_at_first(self, test_client, authenticated_user):
        response = test_client.get("/auth/me")

        assert response.status_code == 200
        assert response.json()["ai_consent_at"] is None

    def test_give_and_withdraw(self, test_client, authenticated_user):
        given = test_client.post("/auth/me/ai-consent")
        assert given.status_code == 200
        assert given.json()["ai_consent_at"] is not None

        withdrawn = test_client.delete("/auth/me/ai-consent")
        assert withdrawn.status_code == 200
        assert withdrawn.json()["ai_consent_at"] is None

    def test_requires_auth(self, test_client):
        assert test_client.post("/auth/me/ai-consent").status_code == 401
        assert test_client.delete("/auth/me/ai-consent").status_code == 401


class TestEnforcement:
    def test_without_consent_every_ai_route_is_refused(self, test_client, authenticated_user, enforced, ai_services):
        for response in _ai_requests(test_client):
            assert response.status_code == 403
            assert response.json()["detail"] == AI_CONSENT_REQUIRED

        for service in ai_services.values():
            service.assert_not_called()

    def test_with_consent_every_ai_route_works(
        self, test_client, db_session, authenticated_user, enforced, ai_services
    ):
        _signed_in_with_consent(db_session, authenticated_user["username"])

        assert [r.status_code for r in _ai_requests(test_client)] == [200, 200, 200]

    def test_not_enforced_lets_everyone_through(self, test_client, authenticated_user, monkeypatch, ai_services):
        monkeypatch.delenv("AI_CONSENT_REQUIRED", raising=False)

        assert [r.status_code for r in _ai_requests(test_client)] == [200, 200, 200]

    def test_consent_is_checked_before_the_rate_limit(
        self, test_client, db_session, authenticated_user, enforced, ai_services, monkeypatch
    ):
        """Without consent it's 403, not 429, and the refused requests don't use up the hourly limit."""
        for limiter in (chat_limiter, voice_limiter, suggestions_limiter):
            monkeypatch.setattr(limiter, "limit", 1)

        refused = _ai_requests(test_client) + _ai_requests(test_client)
        assert [r.status_code for r in refused] == [403] * 6

        _signed_in_with_consent(db_session, authenticated_user["username"])
        assert [r.status_code for r in _ai_requests(test_client)] == [200, 200, 200]
        assert [r.status_code for r in _ai_requests(test_client)] == [429, 429, 429]

    def test_signed_out_is_401_not_403(self, test_client, enforced, ai_services):
        assert [r.status_code for r in _ai_requests(test_client)] == [401, 401, 401]

    def test_other_food_routes_need_no_consent(self, test_client, authenticated_user, enforced):
        response = test_client.get("/food/")

        assert response.status_code == 200


class TestAddMissingColumns:
    def test_adds_each_column_if_missing(self):
        bind = MagicMock()
        conn = bind.begin.return_value.__enter__.return_value

        add_missing_columns(bind)

        statements = [str(call.args[0]) for call in conn.execute.call_args_list]
        assert "ALTER TABLE users ADD COLUMN IF NOT EXISTS ai_consent_at TIMESTAMP WITH TIME ZONE" in statements
        assert len(statements) == len(ADDED_COLUMNS)
