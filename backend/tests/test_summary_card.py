"""Unit tests for the summary card's template text."""

from datetime import date

from chatbot.summary_card import DISCLAIMER, EYEBROW, summary_card

REVEALED = {
    "revealed": True,
    "results_from": None,
    "next_weekly_update": date(2026, 12, 13),
    "likely_triggers": [{"label": "Onion & garlic family"}],
    "still_learning": ["Chili peppers", "Corn"],
    "looks_fine": ["Egg", "Rice"],
}


def data(**overrides):
    base = {
        "start": date(2026, 12, 1),
        "end": date(2026, 12, 7),
        "days": 7,
        "days_logged": 6,
        "meals": 14,
        "symptom_logs": 5,
        "symptom_days": 4,
        "top_symptoms": [
            {"name": "Bloating", "count": 4, "avg_intensity": 4.2},
            {"name": "Headache", "count": 1, "avg_intensity": 3.0},
        ],
        "insights": REVEALED,
        "conditions": ["Celiac disease"],
        "avoided": ["Shellfish"],
    }
    return {**base, **overrides}


def bodies(card):
    return {section.title: section.body for section in card.sections}


def test_full_card():
    card = summary_card(data())

    assert (card.type, card.eyebrow, card.title, card.disclaimer) == (
        "summary",
        EYEBROW,
        "Dec 1 to Dec 7",
        DISCLAIMER,
    )
    assert bodies(card) == {
        "Logging": "Logged on 6 of 7 days: 14 meals and 5 symptom logs.",
        "Symptoms": "Symptoms on 4 of 7 days. Bloating 4 times (avg 4.2/10), Headache 1 time (avg 3/10).",
        "Weekly insights": "Likely trigger: Onion & garlic family. Looks fine: Egg, Rice. 2 still learning.",
        "Profile": "Conditions: Celiac disease. Foods you avoid: Shellfish.",
    }


def test_singular_counts_and_no_symptoms():
    card = summary_card(data(meals=1, symptom_logs=0, symptom_days=0, top_symptoms=[]))

    assert bodies(card)["Logging"] == "Logged on 6 of 7 days: 1 meal and 0 symptom logs."
    assert bodies(card)["Symptoms"] == "No symptoms logged."


def test_insights_with_no_trigger_and_nothing_else():
    overview = {**REVEALED, "likely_triggers": [], "looks_fine": [], "still_learning": []}

    assert bodies(summary_card(data(insights=overview)))["Weekly insights"] == "No likely triggers so far."


def test_looks_fine_names_the_first_three_then_counts_the_rest():
    overview = {**REVEALED, "looks_fine": ["Egg", "Fish", "Oats", "Rice", "Soy"]}

    assert bodies(summary_card(data(insights=overview)))["Weekly insights"] == (
        "Likely trigger: Onion & garlic family. Looks fine: Egg, Fish, Oats and 2 more. 2 still learning."
    )


def test_insights_before_day_7():
    overview = {**REVEALED, "revealed": False, "results_from": date(2026, 12, 10)}

    assert (
        bodies(summary_card(data(insights=overview)))["Weekly insights"]
        == "First results around Thursday, December 10."
    )


def test_insights_without_any_meals():
    overview = {**REVEALED, "revealed": False, "results_from": None}

    assert bodies(summary_card(data(insights=overview)))["Weekly insights"] == (
        "Results start after a week of logging meals."
    )


def test_profile_is_left_out_when_empty():
    card = summary_card(data(conditions=[], avoided=[]))

    assert [section.title for section in card.sections] == ["Logging", "Symptoms", "Weekly insights"]


def test_profile_with_only_avoided_foods():
    assert bodies(summary_card(data(conditions=[])))["Profile"] == "Foods you avoid: Shellfish."
