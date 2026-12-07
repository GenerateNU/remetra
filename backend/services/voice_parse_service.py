"""Voice parsing service for food input."""

import json
import logging
import os

from google import genai
from google.genai import types
from sqlalchemy.orm import Session

from repositories.ingredient_repository import IngredientRepository
from schemas.voice import VoiceParseResponse

prompt = """You will receive a short audio recording of someone describing the food they ate.

        1) Transcribe exactly what they said.
        2) Identify the food as a short, title-cased name (e.g. "Steak Frites").
        3) List its ingredients, chosen ONLY from the ingredient list below, using the exact names.
           - If the person names individual ingredients, use exactly those.
           - If they name a dish (e.g. "steak frites"), expand it into the typical ingredients of that dish.
           - Skip anything that has no match in the list. Never invent a name that is not in the list.

        Ingredient list:
        {ingredients}

        Return JSON in exactly this shape:
        {"transcript": "...", "name": "...", "ingredients": ["...", "..."]}

        If no food is described, return the transcript with "name": "" and "ingredients": []."""


class VoiceParseError(Exception):
    """Raises when Gemini fails, or returns a response that's unusable."""


class VoiceParseService:
    """Service that parses a meal recording into suggested food fields."""

    def __init__(self):
        self.client = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))
        self.repo = IngredientRepository()

    def parse(self, db: Session, audio_bytes: bytes, mime_type: str) -> VoiceParseResponse:
        """
        Transcribe a short recording from a user and extract the ingredients & food name.

        Args:
            db: Database session, used to load the ingredient taxonomy the model must choose from
            audio_bytes: Raw audio file contents
            mime_type: MIME type of the audio (e.g. "audio/mp4")

        Returns:
            VoiceParseResponse with transcript, name, and ingredients

        Raises:
            VoiceParseError: only if Gemini call fails, or the response is invalid/unusable
        """

        taxonomy = self.repo.get_names_and_aliases(db)
        lookup = {}
        for name, aliases in taxonomy:
            lookup[name.lower()] = name
            for alias in aliases:
                lookup.setdefault(alias.lower(), name)
        full_prompt = prompt.replace("{ingredients}", ", ".join(name for name, _ in taxonomy))

        # Call LLM
        try:
            response = self.client.models.generate_content(
                model="gemini-3.5-flash-lite",
                contents=[
                    types.Part.from_bytes(data=audio_bytes, mime_type=mime_type),
                    full_prompt,
                ],
                config={"response_mime_type": "application/json"},
            )

            data = json.loads(response.text)
            result = VoiceParseResponse(**data)
            # The model can still invent names; keep only taxonomy ingredients (aliases map to the canonical name)
            canonical = (lookup.get(str(i).strip().lower()) for i in result.ingredients)
            result.ingredients = list(dict.fromkeys(name for name in canonical if name))
            return result

        except (json.JSONDecodeError, ValueError, TypeError) as e:
            logging.error(f"Failed to parse LLM response: {e}")
            raise VoiceParseError("Could not understand the recording") from e
        except Exception as e:
            logging.error(f"LLM call failed: {e}")
            raise VoiceParseError("Voice parsing service is unavailable") from e
