"""Unit tests for the last check on chat cards and suggestions: only revealed triggers may be named."""

import logging
from datetime import date

from chatbot.card_guard import guard_extras
from schemas.chat import InsightCard, NextUpdateCard, SummaryCard, SummarySection, WeeklyUpdateCard, WeeklyUpdateCounts

DAIRY = {"id": "dairy", "label": "Dairy (lactose or milk protein)", "members": []}
COMMA = {"id": "nuts", "label": "Tree nuts, peanuts", "members": []}


def overview(likely=(DAIRY,), revealed=True):
    return {
        "revealed": revealed,
        "results_from": None if revealed else date(2026, 12, 10),
        "next_weekly_update": date(2026, 12, 13),
        "likely_triggers": list(likely) if revealed else [],
        "still_learning": [],
        "looks_fine": [],
    }


def insight(title):
    return InsightCard(title=title, evidence=["line"])


def summary(insights_body):
    return SummaryCard(
        eyebrow="Remetra summary",
        title="Dec 1 to Dec 7",
        sections=[
            SummarySection(title="Weekly insights", body=insights_body),
            SummarySection(title="Profile", body="Foods you avoid: Shellfish."),
        ],
        disclaimer="Not a diagnosis.",
    )


def weekly(likely):
    return WeeklyUpdateCard(
        eyebrow="Your week 3 update",
        title="t",
        counts=WeeklyUpdateCounts(likely_trigger=likely, looks_fine=0, still_learning=2),
    )


def kept(cards, view=None):
    return guard_extras(cards, [], view or overview())[0]


class TestInsightCards:
    def test_revealed_title_is_kept_ignoring_case(self):
        cards = [insight("Dairy (lactose or milk protein)"), insight("DAIRY (LACTOSE OR MILK PROTEIN)")]

        assert kept(cards) == cards

    def test_unrevealed_title_is_dropped_and_logged(self, caplog):
        good = insight("Dairy (lactose or milk protein)")

        with caplog.at_level(logging.WARNING):
            result = kept([insight("Chili peppers"), good])

        assert result == [good]
        assert "Dropped a insight chat card" in caplog.text

    def test_member_name_is_not_a_title(self):
        assert kept([insight("Milk protein")]) == []


class TestSummaryCards:
    def test_only_revealed_likely_triggers_are_kept(self):
        card = summary("Likely trigger: Dairy (lactose or milk protein). Looks fine: Egg. 2 still learning.")

        assert kept([card]) == [card]

    def test_an_unrevealed_name_in_the_list_drops_it(self):
        card = summary("Likely trigger: Dairy (lactose or milk protein), Gluten. Looks fine: Egg.")

        assert kept([card]) == []

    def test_labels_with_commas(self):
        card = summary("Likely trigger: Tree nuts, peanuts, Dairy (lactose or milk protein).")

        assert kept([card], overview(likely=[COMMA, DAIRY])) == [card]

    def test_no_trigger_sentence_and_the_avoid_list_are_fine(self):
        card = summary("No likely triggers so far. Looks fine: Egg.")

        assert kept([card], overview(likely=[])) == [card]

    def test_any_trigger_before_day_7_drops_it(self):
        assert kept([summary("Likely trigger: Dairy (lactose or milk protein).")], overview(revealed=False)) == []


class TestOtherCards:
    def test_weekly_card_needs_revealed_results_and_the_same_trigger_count(self):
        assert kept([weekly(1)]) == [weekly(1)]
        assert kept([weekly(2)]) == []
        assert kept([weekly(0)], overview(revealed=False)) == []

    def test_cards_that_name_no_trigger_are_kept(self):
        card = NextUpdateCard(label="First results", when="Thursday, December 10")

        assert kept([card], overview(revealed=False)) == [card]


def test_only_allowed_suggestions_go_out(caplog):
    with caplog.at_level(logging.WARNING):
        _, suggestions = guard_extras([], ["What can I do next?", "Is gluten my trigger?"], overview())

    assert suggestions == ["What can I do next?"]
    assert "Is gluten my trigger?" in caplog.text
