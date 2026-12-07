"""
The weekly update card for "Walk me through my results". Pure: built from ContextBuilder.get_insight_overview.

Counts only, from the same overview the model answers from. Nothing stores past weeks' labels, so the card
describes the results as they are now and never says what's "new".
"""

from schemas.chat import WeeklyUpdateCard, WeeklyUpdateCounts

# Fixed, so a suggestion can never name a food
WEEKLY_SUGGESTIONS = ["What can I do next?", "Summarize my week"]


def _title(likely: int, fine: int) -> str:
    """'1 likely trigger and 6 groups that look fine'"""
    triggers = f"{likely} likely trigger{'' if likely == 1 else 's'}" if likely else "No likely triggers"
    if not fine:
        return f"{triggers} so far"
    return f"{triggers} and {fine} group{' that looks' if fine == 1 else 's that look'} fine"


def weekly_update_card(overview: dict) -> WeeklyUpdateCard:
    """Only for revealed results: before day 7 the reply uses insight_cards.next_update_card instead."""
    counts = WeeklyUpdateCounts(
        likely_trigger=len(overview["likely_triggers"]),
        looks_fine=len(overview["looks_fine"]),
        still_learning=len(overview["still_learning"]),
    )
    return WeeklyUpdateCard(
        eyebrow=f"Your week {overview['week']} update",
        title=_title(counts.likely_trigger, counts.looks_fine),
        counts=counts,
    )
