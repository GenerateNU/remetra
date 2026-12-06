"""Unit tests for insight cards: which trigger a card is about, its evidence lines, and the next-update card."""

from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from chatbot.insight_cards import (
    NO_EXAMPLES_LINE,
    evidence_lines,
    format_day,
    insight_card,
    matched_insights,
    next_update_card,
)
from repositories.insight_evidence_repository import MealRecord, SymptomRecord

# Tuesday, December 1 2026, noon UTC
LUNCH = datetime(2026, 12, 1, 12, tzinfo=timezone.utc)
LEVELS = {"onion": {"fructans_allium": 3}, "garlic powder": {"fructans_allium": 1}, "rice": {}}
ONION = ["fructans_allium"]

DAIRY = {
    "id": "dairy",
    "label": "Dairy (lactose or milk protein)",
    "members": [{"slug": "lactose", "name": "Milk sugar (lactose)"}, {"slug": "milk_protein", "name": "Milk protein"}],
}
ONION_GROUP = {"id": "fructans_allium", "label": "Onion & garlic family", "members": [{"slug": "x", "name": "Onion"}]}


def meal(name, ingredients, at=LUNCH):
    return MealRecord(eaten_at=at, food_name=name, ingredients=tuple(ingredients))


def bloating(at):
    return SymptomRecord(at=at, name="Bloating", sensation="bloating", location="abdomen")


class TestMatchedInsights:
    def test_matches_by_label_or_member_name_ignoring_case(self):
        assert matched_insights(["dairy (lactose or milk protein)"], [DAIRY]) == [DAIRY]
        assert matched_insights(["MILK PROTEIN"], [DAIRY]) == [DAIRY]

    def test_keeps_the_order_first_named_and_lists_each_once(self):
        names = ["Onion", "Milk protein", "Dairy (lactose or milk protein)"]

        assert matched_insights(names, [DAIRY, ONION_GROUP]) == [ONION_GROUP, DAIRY]

    def test_unrevealed_names_match_nothing(self):
        assert matched_insights(["gluten", ""], [DAIRY]) == []


class TestEvidenceLines:
    def test_meal_with_the_group_then_a_symptom(self):
        lines = evidence_lines(ONION, [meal("Lentil soup", ["onion"])], [bloating(LUNCH + timedelta(hours=3))], LEVELS)

        assert lines == ["Tue Dec 1 · Lentil soup, bloating 3 h later"]

    def test_symptom_within_the_hour(self):
        lines = evidence_lines(ONION, [meal("Soup", ["onion"])], [bloating(LUNCH + timedelta(minutes=20))], LEVELS)

        assert lines == ["Tue Dec 1 · Soup, bloating within an hour"]

    def test_uses_the_first_symptom_after_the_meal(self):
        symptoms = [bloating(LUNCH + timedelta(hours=5)), bloating(LUNCH + timedelta(hours=2))]
        symptoms.sort(key=lambda s: s.at)

        assert evidence_lines(ONION, [meal("Soup", ["onion"])], symptoms, LEVELS) == [
            "Tue Dec 1 · Soup, bloating 2 h later"
        ]

    def test_only_symptoms_within_48_hours_after_count(self):
        symptoms = [bloating(LUNCH - timedelta(hours=1)), bloating(LUNCH + timedelta(hours=49))]

        assert evidence_lines(ONION, [meal("Soup", ["onion"])], symptoms, LEVELS) == [NO_EXAMPLES_LINE]

    def test_symptoms_the_analysis_ignores_are_left_out(self):
        throat = SymptomRecord(
            at=LUNCH + timedelta(hours=1), name="Throat swelling", sensation="swelling", location="throat"
        )

        assert evidence_lines(ONION, [meal("Soup", ["onion"])], [throat], LEVELS) == [NO_EXAMPLES_LINE]

    def test_meals_without_a_meaningful_amount_of_the_group_are_skipped(self):
        meals = [meal("Rice bowl", ["rice"]), meal("Dusted chips", ["garlic powder"])]

        assert evidence_lines(ONION, meals, [bloating(LUNCH + timedelta(hours=2))], LEVELS) == [NO_EXAMPLES_LINE]

    def test_most_recent_first_and_at_most_three(self):
        meals = [meal(f"Soup {day}", ["onion"], at=LUNCH - timedelta(days=day)) for day in range(5)]
        symptoms = sorted((bloating(m.eaten_at + timedelta(hours=1)) for m in meals), key=lambda s: s.at)

        lines = evidence_lines(ONION, meals, symptoms, LEVELS)

        assert [line.split(" · ")[1].split(",")[0] for line in lines] == ["Soup 0", "Soup 1", "Soup 2"]

    def test_naive_times_are_read_as_utc(self):
        naive = LUNCH.replace(tzinfo=None)

        lines = evidence_lines(
            ONION, [meal("Soup", ["onion"], at=naive)], [bloating(naive + timedelta(hours=4))], LEVELS
        )

        assert lines == ["Tue Dec 1 · Soup, bloating 4 h later"]

    def test_dated_on_the_users_clock(self):
        # Wed Dec 2 02:00 UTC is Tue Dec 1, 6pm in LA
        late = datetime(2026, 12, 2, 2, tzinfo=timezone.utc)

        lines = evidence_lines(
            ONION,
            [meal("Soup", ["onion"], at=late)],
            [bloating(late + timedelta(hours=2))],
            LEVELS,
            tz=ZoneInfo("America/Los_Angeles"),
        )

        assert lines == ["Tue Dec 1 · Soup, bloating 2 h later"]


class TestCards:
    def test_insight_card_is_titled_with_the_label(self):
        card = insight_card(DAIRY, ["line"])

        assert (card.type, card.title, card.evidence) == ("insight", "Dairy (lactose or milk protein)", ["line"])

    def test_next_update_card_once_results_are_revealed(self):
        card = next_update_card({"revealed": True, "results_from": None, "next_weekly_update": date(2026, 12, 13)})

        assert (card.label, card.when) == ("Next weekly update", "Sunday, December 13")

    def test_first_results_card_before_day_7(self):
        card = next_update_card(
            {"revealed": False, "results_from": date(2026, 12, 10), "next_weekly_update": date(2026, 12, 13)}
        )

        assert (card.label, card.when) == ("First results", "Thursday, December 10")

    def test_no_card_without_any_meals(self):
        assert (
            next_update_card({"revealed": False, "results_from": None, "next_weekly_update": date(2026, 12, 13)})
            is None
        )

    def test_format_day(self):
        assert format_day(date(2026, 6, 21)) == "Sunday, June 21"
