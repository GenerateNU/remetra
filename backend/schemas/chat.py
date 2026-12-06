"""Chatbot Pydantic schemas for request/response validation."""

from datetime import datetime
from typing import Annotated, Literal, get_args

from pydantic import BaseModel, ConfigDict, Field, field_validator
from pydantic.alias_generators import to_camel


class ChatRequest(BaseModel):
    """A question from the signed-in user about their own logs."""

    model_config = ConfigDict(str_strip_whitespace=True)

    question: str = Field(
        ...,
        description="The user's question for the chatbot",
        min_length=1,
        max_length=1000,
    )


# --------------------------------------------------------------------------- #
# Cards. Shapes match the ChatCard union in frontend/src/types/chat.ts; only the cards the backend builds are here
# (recipe and ideas come with the meal ideas work). Fields are snake_case in Python and camelCase on the wire,
# so the frontend needs no mapping. Cards are always built by the server from the database, never by the model.
# --------------------------------------------------------------------------- #


class _Card(BaseModel):
    """Base for every card: serializes camelCase (logged_at -> loggedAt) and rejects unknown fields."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid")


class InsightCard(_Card):
    """A revealed likely trigger and the logs behind it."""

    type: Literal["insight"] = "insight"
    title: str
    evidence: list[str]


class SummarySection(_Card):
    title: str
    body: str


class SummaryCard(_Card):
    """A shareable summary, e.g. for "Summarize my week"."""

    type: Literal["summary"] = "summary"
    eyebrow: str
    title: str
    sections: list[SummarySection]
    disclaimer: str


class WeeklyUpdateCounts(_Card):
    likely_trigger: int = Field(..., ge=0)
    looks_fine: int = Field(..., ge=0)
    still_learning: int = Field(..., ge=0)


class WeeklyUpdateCard(_Card):
    """The latest weekly results at a glance."""

    type: Literal["weekly_update"] = "weekly_update"
    eyebrow: str
    title: str
    counts: WeeklyUpdateCounts


class NextUpdateCard(_Card):
    """When results next change, for "too early to say" replies."""

    type: Literal["next_update"] = "next_update"
    label: str
    when: str


class LikelyTriggerTagCard(_Card):
    """The "Likely trigger" label shown on its own, instead of a percentage or score."""

    type: Literal["likely_trigger_tag"] = "likely_trigger_tag"


class DraftFoodCard(_Card):
    """A food log drafted from a message. Not saved until the user confirms it."""

    type: Literal["draft_food"] = "draft_food"
    food: str
    meal: str
    logged_at: datetime
    ingredients: list[str] = []
    status: Literal["draft"] = "draft"


class SymptomEntryCard(_Card):
    """A symptom log drafted from a message. Not saved until the user confirms it."""

    type: Literal["symptom_entry"] = "symptom_entry"
    feeling: str
    where: str
    intensity: int = Field(..., ge=1, le=10)
    started_at: datetime
    status: Literal["draft"] = "draft"


ChatCard = Annotated[
    InsightCard
    | SummaryCard
    | WeeklyUpdateCard
    | NextUpdateCard
    | LikelyTriggerTagCard
    | DraftFoodCard
    | SymptomEntryCard,
    Field(discriminator="type"),
]


class ChatResponse(BaseModel):
    """
    The chatbot's reply.

    kind is "emergency" for the fixed safety reply (the model is never called),
    and "refused" when the model's answer broke a rule and was replaced.
    cards and suggestions are extras around the answer text; the frontend decides where each card sits
    relative to the text, by card type, and shows suggestions last.
    """

    model_config = ConfigDict(from_attributes=True)

    answer: str = Field(..., description="Reply text to show the user")
    kind: Literal["answer", "emergency", "refused"] = Field(default="answer", description="Type of reply")
    cards: list[ChatCard] = Field(default=[], description="Cards built by the server from the user's data")
    suggestions: list[str] = Field(default=[], description="Follow-up questions to offer as chips")


ChatIntent = Literal["insight", "summary", "weekly", "log_food", "log_symptom", "other"]
CHAT_INTENTS: tuple[str, ...] = get_args(ChatIntent)


class ChatModelOutput(BaseModel):
    """
    The JSON shape Gemini must return. Internal only, never sent to the client.

    triggers_mentioned has no default so the model can't skip it.
    intent says what the message asked for, so the server knows which card to build from the database.
    It is a hint, never trusted on its own: every card is checked against the user's data first.
    A missing or unknown intent becomes "other" (no card) instead of failing the whole reply.
    """

    model_config = ConfigDict(extra="ignore")

    answer: str = Field(..., min_length=1)
    triggers_mentioned: list[str]
    intent: ChatIntent = "other"
    # Logging fields. Checked before a draft card is built; ignored for every other intent.
    food: str | None = None
    ingredients: list[str] = []
    hour: int | None = None
    minute: int | None = None
    days_ago: int | None = None
    feeling: str | None = None
    where: str | None = None
    intensity: int | None = None

    @field_validator("intent", mode="before")
    @classmethod
    def _unknown_intent_is_other(cls, value):
        return value if value in CHAT_INTENTS else "other"

    @field_validator("food", "feeling", "where", mode="before")
    @classmethod
    def _optional_text(cls, value):
        if value is None:
            return None
        text = str(value).strip()
        return text or None

    @field_validator("ingredients", mode="before")
    @classmethod
    def _ingredient_list(cls, value):
        if value is None:
            return []
        if isinstance(value, str):
            value = [value]
        if not isinstance(value, list):
            return []
        return [str(item) for item in value if item is not None and str(item).strip()]

    @field_validator("hour", "minute", "days_ago", "intensity", mode="before")
    @classmethod
    def _optional_int(cls, value):
        if isinstance(value, bool) or value is None or value == "":
            return None
        if isinstance(value, int):
            return value
        if isinstance(value, float) and value.is_integer():
            return int(value)
        if isinstance(value, str) and value.strip().lstrip("-").isdigit():
            return int(value.strip())
        return None
