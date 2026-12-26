"""HTTP tests for rate limits on the Gemini endpoints and the voice upload cap."""

import pytest

from services.rate_limiter import chat_limiter, suggestions_limiter, voice_limiter
from tests.fake_gemini import FakeGeminiClient

_AUDIO = {"file": ("meal.m4a", b"fake-audio", "audio/mp4")}


@pytest.fixture
def fake_chat(monkeypatch):
    client = FakeGeminiClient()
    monkeypatch.setattr("services.chat_service.genai.Client", lambda **_: client)
    return client


class TestChatRateLimit:
    def test_over_limit_returns_429_with_retry_after(self, test_client, authenticated_user, fake_chat, monkeypatch):
        monkeypatch.setattr(chat_limiter, "limit", 1)

        first = test_client.post("/chat", json={"question": "How was my week?"})
        second = test_client.post("/chat", json={"question": "And today?"})

        assert first.status_code == 200
        assert second.status_code == 429
        assert int(second.headers["Retry-After"]) >= 1

    def test_refused_request_never_reaches_gemini(self, test_client, authenticated_user, monkeypatch):
        monkeypatch.setattr(chat_limiter, "limit", 0)

        def no_gemini(**_):
            raise AssertionError("Gemini should not be called")

        monkeypatch.setattr("services.chat_service.genai.Client", no_gemini)

        response = test_client.post("/chat", json={"question": "How was my week?"})

        assert response.status_code == 429

    def test_unauthenticated_is_401_not_429(self, test_client, monkeypatch):
        monkeypatch.setattr(chat_limiter, "limit", 0)

        response = test_client.post("/chat", json={"question": "hi"})

        assert response.status_code == 401


class TestVoiceLimits:
    def test_over_limit_returns_429(self, test_client, authenticated_user, monkeypatch):
        monkeypatch.setattr(voice_limiter, "limit", 0)

        response = test_client.post("/voice/parse", files=_AUDIO)

        assert response.status_code == 429

    def test_oversized_audio_returns_413(self, test_client, authenticated_user, monkeypatch):
        monkeypatch.setattr("routers.voice_router.MAX_AUDIO_BYTES", 4)

        response = test_client.post("/voice/parse", files=_AUDIO)

        assert response.status_code == 413


class TestSuggestionsRateLimit:
    def test_over_limit_returns_429(self, test_client, authenticated_user, monkeypatch):
        monkeypatch.setattr(suggestions_limiter, "limit", 0)

        response = test_client.post("/food/suggestions", json={"name": "toast", "ingredients": ["bread"]})

        assert response.status_code == 429
