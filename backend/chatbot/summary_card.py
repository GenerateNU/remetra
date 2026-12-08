"""
The summary card for "Summarize my week". Pure: built from ContextBuilder.create_summary's facts.

Every sentence is a server template over the user's data, so the card can't invent a number or name a trigger
that hasn't been revealed (the insights line only uses revealed likely triggers and looks-fine foods).
"""

from datetime import date

from chatbot.insight_cards import format_day
from schemas.chat import SummaryCard, SummarySection

SUMMARY_DAYS = 7
EYEBROW = "Remetra summary"
DISCLAIMER = "These are patterns in your logs, not a diagnosis."
# Checked by chatbot.card_guard: only revealed likely triggers may follow it
LIKELY_TRIGGER_PREFIX = "Likely trigger: "
# Looks-fine foods named before "and N more", so the card stays short (likely triggers are always all listed)
MAX_LOOKS_FINE_NAMED = 3


def _plural(count: int, word: str) -> str:
    return f"{count} {word}" if count == 1 else f"{count} {word}s"


def _short(day: date) -> str:
    """'Dec 1'"""
    return f"{day:%b} {day.day}"


def _logging(data: dict) -> str:
    return (
        f"Logged on {data['days_logged']} of {data['days']} days: "
        f"{_plural(data['meals'], 'meal')} and {_plural(data['symptom_logs'], 'symptom log')}."
    )


def _symptoms(data: dict) -> str:
    if not data["top_symptoms"]:
        return "No symptoms logged."
    top = ", ".join(
        f"{s['name']} {_plural(s['count'], 'time')} (avg {s['avg_intensity']:g}/10)" for s in data["top_symptoms"]
    )
    return f"Symptoms on {data['symptom_days']} of {data['days']} days. {top}."


def _first_few(names: list[str]) -> str:
    """'Egg, Fish, Oats and 7 more'"""
    if len(names) <= MAX_LOOKS_FINE_NAMED:
        return ", ".join(names)
    return f"{', '.join(names[:MAX_LOOKS_FINE_NAMED])} and {len(names) - MAX_LOOKS_FINE_NAMED} more"


def _insights(overview: dict) -> str:
    if not overview["revealed"]:
        if overview["results_from"]:
            return f"First results around {format_day(overview['results_from'])}."
        return "Results start after a week of logging meals."

    parts = []
    triggers = [insight["label"] for insight in overview["likely_triggers"]]
    parts.append(f"{LIKELY_TRIGGER_PREFIX}{', '.join(triggers)}." if triggers else "No likely triggers so far.")
    if overview["looks_fine"]:
        parts.append(f"Looks fine: {_first_few(overview['looks_fine'])}.")
    if overview["still_learning"]:
        parts.append(f"{len(overview['still_learning'])} still learning.")
    return " ".join(parts)


def _profile(data: dict) -> str | None:
    parts = []
    if data["conditions"]:
        parts.append(f"Conditions: {', '.join(data['conditions'])}.")
    if data["avoided"]:
        # Their own choice from their profile, worded so it can't read as an analysis result
        parts.append(f"Foods you avoid: {', '.join(data['avoided'])}.")
    return " ".join(parts) or None


def summary_card(data: dict) -> SummaryCard:
    sections = [
        SummarySection(title="Logging", body=_logging(data)),
        SummarySection(title="Symptoms", body=_symptoms(data)),
        SummarySection(title="Weekly insights", body=_insights(data["insights"])),
    ]
    profile = _profile(data)
    if profile:
        sections.append(SummarySection(title="Profile", body=profile))
    return SummaryCard(
        eyebrow=EYEBROW,
        title=f"{_short(data['start'])} to {_short(data['end'])}",
        sections=sections,
        disclaimer=DISCLAIMER,
    )
