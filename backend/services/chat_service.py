"""Chatbot service: answers a question about the signed-in user's own logs."""

import json
import logging
import os
from datetime import timedelta

from google import genai
from google.genai import types
from sqlalchemy.orm import Session

import auth_context as auth
from chatbot import card_guard, insight_cards, log_followup, prompts, safety, summary_card, weekly_update_card
from chatbot.context_builder import ContextBuilder
from schemas.chat import ChatModelOutput, ChatResponse, DraftFoodCard, SymptomEntryCard
from services.food_service import FoodService

# Hard cap on billed output per reply. Kept loose because thinking tokens count toward it: at 1024, a long
# question (e.g. a weekly walk-through) could spend it all thinking and return no JSON. Tighten once the
# usage logs show what replies really use.
MAX_OUTPUT_TOKENS = 2048

# How long to wait for Gemini before giving up, in milliseconds. A timeout raises, which becomes a ChatError (502),
# so a hung call fails fast instead of holding the request open.
GEMINI_TIMEOUT_MS = 30_000


class ChatError(Exception):
    """Raises when Gemini fails, or returns a response that's unusable."""


class ChatService:
    """Service that sends the user's summary and question to Gemini and enforces the chat rules."""

    def __init__(self):
        self.client = genai.Client(
            api_key=os.getenv("GEMINI_API_KEY"),
            http_options=types.HttpOptions(timeout=GEMINI_TIMEOUT_MS),
        )
        self.context_builder = ContextBuilder()
        self.food_service = FoodService()

    def ask(self, db: Session, question: str) -> ChatResponse:
        """
        Answer a question for the signed-in user.

        Args:
            db: Database session
            question: The user's question

        Returns:
            ChatResponse. kind is "emergency" for the fixed safety reply,
            "refused" if the model named a trigger the report doesn't have.

        Raises:
            ChatError: only if the Gemini call fails, or the response is invalid/unusable
        """
        if safety.is_emergency(question):
            return ChatResponse(answer=safety.EMERGENCY_REPLY, kind="emergency")

        overview = self.context_builder.get_insight_overview(db)
        summary = self._build_summary(db, overview)
        output = self._call_model(summary, question)
        # Logged so misclassified messages are visible
        logging.info("Chat intent: %s", output.intent)

        if not safety.check_triggers(output.triggers_mentioned, summary["reported_triggers"]):
            logging.warning(f"Chat answer named unreported triggers: {output.triggers_mentioned}")
            return ChatResponse(answer=safety.REFUSED_REPLY, kind="refused")

        # The model can name a trigger in its answer and still leave triggers_mentioned empty, so check the text too.
        # The still-learning and looks-fine names it was shown are watched as well, so it can't call one a trigger.
        insights = summary["insights"]
        vocabulary = [*self._food_vocabulary(db), *insights["still_learning"], *insights["looks_fine"]]
        in_text = safety.find_unreported_claims(output.answer, summary["reported_triggers"], vocabulary)
        if in_text:
            logging.warning(f"Chat answer text named unreported triggers: {in_text}")
            return ChatResponse(answer=safety.REFUSED_REPLY, kind="refused")

        # Cards only go on answers that passed every check above, and are built from the database.
        # The guard is the last line: no card or suggestion may name a trigger that isn't revealed.
        cards, suggestions = card_guard.guard_extras(*self._extras(db, output, overview), overview)
        answer = self._answer_text(output, cards)
        return ChatResponse(answer=answer, kind="answer", cards=cards, suggestions=suggestions)

    @staticmethod
    def _answer_text(output: ChatModelOutput, cards: list) -> str:
        """
        The model's answer, except for a logging message that got no draft card. The model can't see whether
        a draft was built, so it may say "logged it" when nothing can be saved; ask for the missing detail instead.
        """
        if output.intent not in ("log_food", "log_symptom") or cards:
            return output.answer
        kind = "food" if output.intent == "log_food" else "symptom"
        logging.info("Chat %s draft not built; asking for the missing details", kind)
        return log_followup.followup_question(kind, output.model_dump())

    def _extras(self, db: Session, output: ChatModelOutput, overview: dict) -> tuple[list, list[str]]:
        """
        Cards and suggestions for the reply's intent. Intent is only a hint: a card is built only when the
        user's data supports it, otherwise the answer goes out on its own.
        """
        if output.intent == "summary":
            today = overview["today"]  # on the user's clock
            start = today - timedelta(days=summary_card.SUMMARY_DAYS - 1)
            data = self.context_builder.create_summary(db, start, today, overview=overview)
            # Nothing logged in the range: the answer goes out on its own, no empty summary card
            return ([summary_card.summary_card(data)] if data else []), []

        if output.intent == "weekly":
            return self._weekly_extras(db, overview)

        if output.intent in ("log_food", "log_symptom"):
            return self._log_extras(db, output)

        if output.intent != "insight":
            return [], []

        # Which revealed trigger the answer is about: the names it already listed, which passed check_triggers
        insights = insight_cards.matched_insights(output.triggers_mentioned, overview["likely_triggers"])
        if insights:
            evidence = self.context_builder.get_trigger_evidence(db, insights)
            cards = [insight_cards.insight_card(insight, evidence[insight["id"]]) for insight in insights]
            return cards, list(insight_cards.INSIGHT_SUGGESTIONS)

        # An insight question that names no revealed trigger is a "too early to say" answer
        card = insight_cards.next_update_card(overview)
        if card is None:
            return [], []
        suggestions = list(insight_cards.TOO_EARLY_SUGGESTIONS) if overview["revealed"] else []
        return [card], suggestions

    def _log_extras(self, db: Session, output: ChatModelOutput) -> tuple[list, list[str]]:
        """A draft food or symptom card when the extracted fields check out. Nothing is saved."""
        kind = "food" if output.intent == "log_food" else "symptom"
        draft = self.context_builder.draft_log_entry(db, kind, output.model_dump())
        if not draft:
            return [], []
        card = DraftFoodCard(**draft) if kind == "food" else SymptomEntryCard(**draft)
        return [card], []

    def _weekly_extras(self, db: Session, overview: dict) -> tuple[list, list[str]]:
        """
        A weekly walk-through: the counts card, then an insight card for every likely trigger. Before day 7,
        the same "first results" card as a too-early insight answer (none with no meals).
        """
        if not overview["revealed"]:
            card = insight_cards.next_update_card(overview)
            return ([card] if card else []), []

        insights = overview["likely_triggers"]
        evidence = self.context_builder.get_trigger_evidence(db, insights)
        cards = [
            weekly_update_card.weekly_update_card(overview),
            *(insight_cards.insight_card(insight, evidence[insight["id"]]) for insight in insights),
        ]
        return cards, list(weekly_update_card.WEEKLY_SUGGESTIONS)

    def _build_summary(self, db: Session, overview: dict) -> dict:
        """The data block the model answers from. Built on the server, never taken from the client."""
        logs = self.context_builder.get_logs(db)

        return {
            "trends": self.context_builder.get_trends(db, logs=logs),
            "food_logs": [prompts.truncate_note(log) for log in prompts.most_recent(logs["food_logs"])],
            "symptom_logs": [prompts.truncate_note(log) for log in prompts.most_recent(logs["symptom_logs"])],
            "insights": prompts.insights_for_model(overview),
            "reported_triggers": self._get_reported_triggers(overview["likely_triggers"]),
        }

    def _get_reported_triggers(self, revealed: list[dict]) -> list[str]:
        """
        Names the bot may call a trigger: each revealed likely trigger's label, then its members' names.

        Members are allowed too because the trigger checks match names exactly, and a group label like
        "Dairy (lactose or milk protein)" would otherwise refuse an answer that says "milk protein".
        An empty list means the bot never calls anything a trigger.
        """
        names: list[str] = []
        for insight in revealed:
            for name in (insight["label"], *(member["name"] for member in insight["members"])):
                if name not in names:
                    names.append(name)
        return names

    def _food_vocabulary(self, db: Session) -> list[str]:
        """Names and ingredients of the signed-in user's foods, for the answer-text trigger check."""
        username = auth.current_username.get()
        words: list[str] = []
        for food in self.food_service.get_all_foods(db, username):
            words.append(food.name)
            words.extend(food.ingredients or [])
        return words

    @staticmethod
    def _log_usage(response) -> None:
        """Log the token counts Gemini bills for, to see where chat cost goes."""
        usage = getattr(response, "usage_metadata", None)
        if usage is None:
            return
        logging.info(
            "Chat token usage: input=%s output=%s thinking=%s total=%s",
            getattr(usage, "prompt_token_count", None),
            getattr(usage, "candidates_token_count", None),
            getattr(usage, "thoughts_token_count", None),
            getattr(usage, "total_token_count", None),
        )

    def _call_model(self, summary: dict, question: str) -> ChatModelOutput:
        try:
            response = self.client.models.generate_content(
                model="gemini-3.5-flash",
                contents=prompts.build_contents(summary, question),
                config={
                    "system_instruction": prompts.SYSTEM_PROMPT,
                    "response_mime_type": "application/json",
                    "max_output_tokens": MAX_OUTPUT_TOKENS,
                },
            )
            # logged before parsing, so a reply cut off at the token cap still shows up
            self._log_usage(response)

            data = json.loads(response.text)
            return ChatModelOutput(**data)

        except (json.JSONDecodeError, ValueError, TypeError) as e:
            logging.error(f"Failed to parse LLM response: {e}")
            raise ChatError("Could not understand the chatbot response") from e
        except Exception as e:
            logging.error(f"LLM call failed: {e}")
            raise ChatError("Chatbot service is unavailable") from e
