"""Tests for VoiceParseService. Gemini is mocked."""

from unittest.mock import MagicMock, patch

import pytest

from schemas.voice import VoiceParseResponse
from services.voice_parse_service import VoiceParseError, VoiceParseService

TAXONOMY = [
    ("beef", ["steak"]),
    ("garlic", []),
    ("parmesan", ["parmigiano reggiano"]),
    ("pasta", []),
    ("potato", ["fries"]),
]


def make_service() -> VoiceParseService:
    """A service whose ingredient taxonomy comes from TAXONOMY instead of the database."""
    service = VoiceParseService()
    service.repo = MagicMock()
    service.repo.get_names_and_aliases.return_value = TAXONOMY
    return service


class TestVoiceParseService:
    """Tests for VoiceParseService."""

    @patch("services.voice_parse_service.genai")
    def test_valid_response_parses_name_and_ingredients(self, mock_genai):
        """A normal Gemini JSON payload becomes a food name and ingredient list."""
        mock_client = MagicMock()
        mock_genai.Client.return_value = mock_client
        mock_client.models.generate_content.return_value = MagicMock(
            text='{"transcript": "pasta with garlic and parmesan", "name": "Pasta", '
            '"ingredients": ["pasta", "garlic", "parmesan"]}'
        )

        result = make_service().parse(MagicMock(), b"fake-audio", "audio/mp4")

        assert isinstance(result, VoiceParseResponse)
        assert result.transcript == "pasta with garlic and parmesan"
        assert result.name == "Pasta"
        assert result.ingredients == ["pasta", "garlic", "parmesan"]

    @patch("services.voice_parse_service.genai")
    def test_unclear_audio_returns_empty_fields_and_transcript(self, mock_genai):
        """Silent or unclear audio keeps the transcript and leaves name and ingredients empty."""
        mock_client = MagicMock()
        mock_genai.Client.return_value = mock_client
        mock_client.models.generate_content.return_value = MagicMock(
            text='{"transcript": "um", "name": "", "ingredients": []}'
        )

        result = make_service().parse(MagicMock(), b"silence", "audio/mp4")

        assert result.transcript == "um"
        assert result.name == ""
        assert result.ingredients == []

    @patch("services.voice_parse_service.genai")
    def test_missing_fields_default_to_empty(self, mock_genai):
        """Omitted name and ingredients come back empty, with the transcript kept."""
        mock_client = MagicMock()
        mock_genai.Client.return_value = mock_client
        mock_client.models.generate_content.return_value = MagicMock(text='{"transcript": "um"}')

        result = make_service().parse(MagicMock(), b"silence", "audio/mp4")

        assert result.transcript == "um"
        assert result.name == ""
        assert result.ingredients == []

    @patch("services.voice_parse_service.genai")
    def test_gemini_error_raises_friendly_message(self, mock_genai):
        """A Gemini failure becomes VoiceParseError and does not leak the underlying error."""
        mock_client = MagicMock()
        mock_genai.Client.return_value = mock_client
        mock_client.models.generate_content.side_effect = Exception("API unavailable")

        with pytest.raises(VoiceParseError) as exc_info:
            make_service().parse(MagicMock(), b"fake-audio", "audio/mp4")

        assert str(exc_info.value) == "Voice parsing service is unavailable"
        assert "API unavailable" not in str(exc_info.value)

    @patch("services.voice_parse_service.genai")
    def test_invalid_json_raises_friendly_message(self, mock_genai):
        """Unparseable model output is a clean error, not a crash."""
        mock_client = MagicMock()
        mock_genai.Client.return_value = mock_client
        mock_client.models.generate_content.return_value = MagicMock(text="this is not json")

        with pytest.raises(VoiceParseError) as exc_info:
            make_service().parse(MagicMock(), b"fake-audio", "audio/mp4")

        assert str(exc_info.value) == "Could not understand the recording"

    @patch("services.voice_parse_service.genai")
    def test_ingredients_outside_taxonomy_are_dropped(self, mock_genai):
        """Invented ingredient names are removed; matches by alias become the canonical name, without repeats."""
        mock_client = MagicMock()
        mock_genai.Client.return_value = mock_client
        mock_client.models.generate_content.return_value = MagicMock(
            text='{"transcript": "steak frites", "name": "Steak Frites", '
            '"ingredients": ["Steak", "fries", "frites", "beef", "unicorn"]}'
        )

        result = make_service().parse(MagicMock(), b"fake-audio", "audio/mp4")

        assert result.ingredients == ["beef", "potato"]

    @patch("services.voice_parse_service.genai")
    def test_prompt_lists_taxonomy_ingredients(self, mock_genai):
        """The model is shown every canonical ingredient name to choose from."""
        mock_client = MagicMock()
        mock_genai.Client.return_value = mock_client
        mock_client.models.generate_content.return_value = MagicMock(text='{"transcript": "um"}')

        make_service().parse(MagicMock(), b"fake-audio", "audio/mp4")

        sent_prompt = mock_client.models.generate_content.call_args.kwargs["contents"][-1]
        assert "beef, garlic, parmesan, pasta, potato" in sent_prompt
        assert "{ingredients}" not in sent_prompt
