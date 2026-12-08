"""Unit tests for the weekly update card's counts and template text."""

import pytest

from chatbot.weekly_update_card import weekly_update_card


def overview(likely=0, fine=0, learning=0, week=3):
    return {
        "week": week,
        "likely_triggers": [{"label": f"Trigger {i}"} for i in range(likely)],
        "looks_fine": [f"Food {i}" for i in range(fine)],
        "still_learning": [f"Learning {i}" for i in range(learning)],
    }


def test_eyebrow_counts_and_camel_case_wire_shape():
    card = weekly_update_card(overview(likely=1, fine=6, learning=20))

    assert card.model_dump(by_alias=True) == {
        "type": "weekly_update",
        "eyebrow": "Your week 3 update",
        "title": "1 likely trigger and 6 groups that look fine",
        "counts": {"likelyTrigger": 1, "looksFine": 6, "stillLearning": 20},
    }


@pytest.mark.parametrize(
    ("likely", "fine", "title"),
    [
        (2, 1, "2 likely triggers and 1 group that looks fine"),
        (0, 4, "No likely triggers and 4 groups that look fine"),
        (1, 0, "1 likely trigger so far"),
        (0, 0, "No likely triggers so far"),
    ],
)
def test_title(likely, fine, title):
    assert weekly_update_card(overview(likely=likely, fine=fine)).title == title
