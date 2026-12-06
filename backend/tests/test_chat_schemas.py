"""Unit tests for the chat response cards: shapes, camelCase on the wire, and validation."""

from datetime import datetime, timezone

import pytest
from pydantic import TypeAdapter, ValidationError

from schemas.chat import (
    CHAT_INTENTS,
    ChatCard,
    ChatModelOutput,
    ChatResponse,
    DraftFoodCard,
    InsightCard,
    LikelyTriggerTagCard,
    NextUpdateCard,
    SummaryCard,
    SummarySection,
    SymptomEntryCard,
    WeeklyUpdateCard,
    WeeklyUpdateCounts,
)

WHEN = datetime(2026, 12, 4, 13, 0, tzinfo=timezone.utc)
card_adapter = TypeAdapter(ChatCard)


def wire(model):
    """What the client receives: JSON mode, by alias (FastAPI's response_model default)."""
    return model.model_dump(mode="json", by_alias=True)


class TestChatResponse:
    def test_cards_and_suggestions_default_to_empty(self):
        response = ChatResponse(answer="Hi!")

        assert wire(response) == {"answer": "Hi!", "kind": "answer", "cards": [], "suggestions": []}

    def test_mixed_cards_keep_their_order(self):
        response = ChatResponse(
            answer="Here you go.",
            cards=[LikelyTriggerTagCard(), NextUpdateCard(label="Next weekly update", when="Sunday morning")],
        )

        assert [card["type"] for card in wire(response)["cards"]] == ["likely_trigger_tag", "next_update"]


class TestWireShapes:
    """Each card matches the matching ChatCard type in frontend/src/types/chat.ts."""

    def test_insight(self):
        card = InsightCard(title="Onion & garlic family", evidence=["Tue Oct 8 · Pasta, bloating that evening"])

        assert wire(card) == {
            "type": "insight",
            "title": "Onion & garlic family",
            "evidence": ["Tue Oct 8 · Pasta, bloating that evening"],
        }

    def test_summary(self):
        card = SummaryCard(
            eyebrow="Remetra summary",
            title="Sep 30 to Oct 24",
            sections=[SummarySection(title="Logging", body="Logged on 23 of 25 days.")],
            disclaimer="These are patterns in your logs, not a diagnosis.",
        )

        assert wire(card) == {
            "type": "summary",
            "eyebrow": "Remetra summary",
            "title": "Sep 30 to Oct 24",
            "sections": [{"title": "Logging", "body": "Logged on 23 of 25 days."}],
            "disclaimer": "These are patterns in your logs, not a diagnosis.",
        }

    def test_weekly_update_counts_are_camel_case(self):
        card = WeeklyUpdateCard(
            eyebrow="Your week 3 update is ready",
            title="One new likely trigger",
            counts=WeeklyUpdateCounts(likely_trigger=1, looks_fine=6, still_learning=20),
        )

        assert wire(card)["counts"] == {"likelyTrigger": 1, "looksFine": 6, "stillLearning": 20}

    def test_next_update_and_tag(self):
        assert wire(NextUpdateCard(label="Next weekly update", when="Sunday morning")) == {
            "type": "next_update",
            "label": "Next weekly update",
            "when": "Sunday morning",
        }
        assert wire(LikelyTriggerTagCard()) == {"type": "likely_trigger_tag"}

    def test_draft_food(self):
        card = DraftFoodCard(food="Turkey sandwich", meal="Lunch", logged_at=WHEN, ingredients=["turkey", "bread"])

        assert wire(card) == {
            "type": "draft_food",
            "food": "Turkey sandwich",
            "meal": "Lunch",
            "loggedAt": "2026-12-04T13:00:00Z",
            "ingredients": ["turkey", "bread"],
            "status": "draft",
        }

    def test_symptom_entry(self):
        card = SymptomEntryCard(feeling="Bloating", where="Stomach", intensity=5, started_at=WHEN)

        assert wire(card) == {
            "type": "symptom_entry",
            "feeling": "Bloating",
            "where": "Stomach",
            "intensity": 5,
            "startedAt": "2026-12-04T13:00:00Z",
            "status": "draft",
        }


class TestValidation:
    def test_parses_camel_case_by_type(self):
        card = card_adapter.validate_python(
            {"type": "symptom_entry", "feeling": "Itching", "where": "Arms", "intensity": 3, "startedAt": WHEN}
        )

        assert isinstance(card, SymptomEntryCard)
        assert card.started_at == WHEN

    def test_snake_case_names_also_work_in_python(self):
        assert DraftFoodCard(food="Toast", meal="Breakfast", logged_at=WHEN).logged_at == WHEN

    def test_unknown_card_type_is_rejected(self):
        with pytest.raises(ValidationError):
            card_adapter.validate_python({"type": "recipe", "title": "Salmon"})

    def test_unknown_field_is_rejected(self):
        with pytest.raises(ValidationError):
            InsightCard(title="Onion & garlic family", evidence=[], confidence=0.93)

    def test_missing_field_is_rejected(self):
        with pytest.raises(ValidationError):
            card_adapter.validate_python({"type": "insight", "title": "Onion & garlic family"})

    @pytest.mark.parametrize("intensity", [0, 11])
    def test_intensity_is_1_to_10(self, intensity):
        with pytest.raises(ValidationError):
            SymptomEntryCard(feeling="Bloating", where="Stomach", intensity=intensity, started_at=WHEN)

    def test_negative_counts_are_rejected(self):
        with pytest.raises(ValidationError):
            WeeklyUpdateCounts(likely_trigger=-1, looks_fine=0, still_learning=0)

    def test_drafts_can_only_be_drafts(self):
        with pytest.raises(ValidationError):
            DraftFoodCard(food="Toast", meal="Breakfast", logged_at=WHEN, status="saved")


class TestModelIntent:
    """intent on the model's JSON: a hint for which card to build, never trusted on its own."""

    @pytest.mark.parametrize("intent", CHAT_INTENTS)
    def test_every_intent_is_accepted(self, intent):
        output = ChatModelOutput(answer="ok", triggers_mentioned=[], intent=intent)

        assert output.intent == intent

    def test_missing_intent_is_other(self):
        assert ChatModelOutput(answer="ok", triggers_mentioned=[]).intent == "other"

    @pytest.mark.parametrize("intent", ["recipe", "INSIGHT", "", None, 3])
    def test_unknown_intent_is_other(self, intent):
        assert ChatModelOutput(answer="ok", triggers_mentioned=[], intent=intent).intent == "other"

    def test_intents_cover_both_halves_of_the_ticket(self):
        assert set(CHAT_INTENTS) == {"insight", "summary", "weekly", "log_food", "log_symptom", "other"}
