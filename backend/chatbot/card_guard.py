"""
The last check before a chat reply goes out: no card or suggestion may name a trigger that isn't revealed.

Cards are built from revealed results and suggestions come from fixed lists, so this should never fire. It's
here so a future change to a card can't leak an unrevealed trigger in production. Exact rules per card type,
no wording guesses: a failing card is dropped and logged, the answer text (already checked) and the other
cards still go out.
"""

import logging

from chatbot.insight_cards import INSIGHT_SUGGESTIONS, TOO_EARLY_SUGGESTIONS
from chatbot.summary_card import LIKELY_TRIGGER_PREFIX
from chatbot.weekly_update_card import WEEKLY_SUGGESTIONS
from schemas.chat import InsightCard, SummaryCard, WeeklyUpdateCard

# Every suggestion the server may send. A new suggestion list has to be added here to go out.
ALLOWED_SUGGESTIONS = frozenset((*INSIGHT_SUGGESTIONS, *TOO_EARLY_SUGGESTIONS, *WEEKLY_SUGGESTIONS))


def _summary_names_only_revealed(card: SummaryCard, labels: list[str]) -> bool:
    """The "Likely trigger: a, b." sentence lists nothing but revealed labels."""
    for section in card.sections:
        if LIKELY_TRIGGER_PREFIX not in section.body:
            continue
        listed = section.body.split(LIKELY_TRIGGER_PREFIX, 1)[1].split(". ", 1)[0].rstrip(".")
        # Remove each revealed label (longest first, so commas inside a label don't matter); only separators may remain
        for label in sorted(labels, key=len, reverse=True):
            listed = listed.replace(label, "")
        if listed.replace(",", "").strip():
            return False
    return True


def _card_is_safe(card, overview: dict) -> bool:
    labels = [insight["label"] for insight in overview["likely_triggers"]]
    if isinstance(card, InsightCard):
        return card.title.lower() in {label.lower() for label in labels}
    if isinstance(card, SummaryCard):
        return _summary_names_only_revealed(card, labels)
    if isinstance(card, WeeklyUpdateCard):
        # Counts only, but they'd still leak results before day 7, or a trigger count Insights doesn't show
        return overview["revealed"] and card.counts.likely_trigger == len(labels)
    # The rest name no trigger: next_update, likely_trigger_tag, and the logging drafts
    return True


def guard_extras(cards: list, suggestions: list[str], overview: dict) -> tuple[list, list[str]]:
    """The cards and suggestions that name only revealed triggers, from get_insight_overview's results."""
    safe_cards = []
    for card in cards:
        if _card_is_safe(card, overview):
            safe_cards.append(card)
        else:
            logging.warning("Dropped a %s chat card that named an unrevealed trigger", card.type)

    safe_suggestions = [s for s in suggestions if s in ALLOWED_SUGGESTIONS]
    if len(safe_suggestions) != len(suggestions):
        logging.warning("Dropped chat suggestions not in the allowed list: %s", set(suggestions) - ALLOWED_SUGGESTIONS)
    return safe_cards, safe_suggestions
