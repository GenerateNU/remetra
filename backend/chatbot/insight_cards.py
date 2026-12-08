"""
Cards and suggestions for insight replies. Pure functions: the data comes in, nothing is read here.

Every card is built from the user's data on the server, never from the model's text. The model's
triggers_mentioned only picks which already-revealed trigger a card is about.
"""

from collections.abc import Iterable, Sequence
from datetime import date, datetime, timedelta, timezone, tzinfo

from analysis.weekly_labels import EXPOSURE_SETTLE_HOURS, meal_exposures, meaningful_components
from repositories.insight_evidence_repository import MealRecord, SymptomRecord
from schemas.chat import InsightCard, NextUpdateCard
from schemas.symptom_log import SymptomRouteType
from services.symptom_routing import route_symptom

# A symptom counts as "after" a meal within the same 48 h window the analysis uses
EVIDENCE_WINDOW = timedelta(hours=EXPOSURE_SETTLE_HOURS)
MAX_EVIDENCE_LINES = 3
NO_EXAMPLES_LINE = "No recent examples to show. This comes from your logs over time."

# Fixed per reply type, so a suggestion can never name a food (from the Ask Remetra mockups)
INSIGHT_SUGGESTIONS = ["Why might this happen?", "What can I do next?"]
TOO_EARLY_SUGGESTIONS = ["Walk me through my results"]


def format_day(day: date) -> str:
    """'Sunday, June 21'"""
    return f"{day:%A}, {day:%B} {day.day}"


def matched_insights(names: Iterable[str], revealed: Sequence[dict]) -> list[dict]:
    """The revealed triggers the given names refer to (by label or member name), in the order first named."""
    matched: list[dict] = []
    for name in names:
        wanted = name.strip().lower()
        for insight in revealed:
            names_for = {insight["label"].lower(), *(m["name"].lower() for m in insight["members"])}
            if wanted in names_for and insight not in matched:
                matched.append(insight)
    return matched


def _utc(moment: datetime) -> datetime:
    return moment if moment.tzinfo else moment.replace(tzinfo=timezone.utc)


def _after(hours: float) -> str:
    if hours < 1:
        return "within an hour"
    return f"{round(hours)} h later"


def evidence_lines(
    member_slugs: Iterable[str],
    meals: Sequence[MealRecord],
    symptoms: Sequence[SymptomRecord],
    levels: dict[str, dict[str, int]],
    limit: int = MAX_EVIDENCE_LINES,
    tz: tzinfo = timezone.utc,
) -> list[str]:
    """
    The most recent meals with a meaningful amount of the group that had an analysed symptom within 48 h,
    e.g. "Tue Dec 1 · Lentil soup, bloating 3 h later", dated on the user's clock (`tz`). Only model-routed
    symptoms count, the same ones the analysis learns from. Falls back to NO_EXAMPLES_LINE when there are none.
    """
    members = set(member_slugs)
    analysed = [s for s in symptoms if route_symptom(s.sensation, s.location).route == SymptomRouteType.MODEL]
    lines: list[str] = []
    for meal in sorted(meals, key=lambda m: _utc(m.eaten_at), reverse=True):
        if not members & meaningful_components(meal_exposures(meal.ingredients, levels)):
            continue
        eaten_at = _utc(meal.eaten_at)
        after = next((s for s in analysed if eaten_at < _utc(s.at) <= eaten_at + EVIDENCE_WINDOW), None)
        if after is None:
            continue
        hours = (_utc(after.at) - eaten_at).total_seconds() / 3600
        day = eaten_at.astimezone(tz)
        lines.append(f"{day:%a} {day:%b} {day.day} · {meal.food_name}, {after.name.lower()} {_after(hours)}")
        if len(lines) == limit:
            break
    return lines or [NO_EXAMPLES_LINE]


def insight_card(insight: dict, lines: list[str]) -> InsightCard:
    return InsightCard(title=insight["label"], evidence=lines)


def next_update_card(overview: dict) -> NextUpdateCard | None:
    """When results next change: the next weekly update once revealed, else the first results. None with no meals."""
    if overview["revealed"]:
        return NextUpdateCard(label="Next weekly update", when=format_day(overview["next_weekly_update"]))
    if overview["results_from"]:
        return NextUpdateCard(label="First results", when=format_day(overview["results_from"]))
    return None
