"""Tests for the follow-up question sent when a logging message gets no draft card."""

import pytest

from chatbot import log_followup


class TestMissingDetails:
    def test_nothing_missing(self):
        assert log_followup.missing_details({"feeling": "Bloating", "where": "Abdomen", "intensity": 5}) == []

    def test_only_place_missing(self):
        assert log_followup.missing_details({"feeling": "Bloating", "intensity": 5}) == [log_followup.ASK_WHERE]

    @pytest.mark.parametrize("intensity", [None, 0, 11, "5", 5.5])
    def test_unusable_intensity_is_missing(self, intensity):
        fields = {"feeling": "Bloating", "where": "Abdomen", "intensity": intensity}
        assert log_followup.missing_details(fields) == [log_followup.ASK_INTENSITY]

    def test_everything_missing_in_order(self):
        assert log_followup.missing_details({}) == [
            log_followup.ASK_FEELING,
            log_followup.ASK_WHERE,
            log_followup.ASK_INTENSITY,
        ]


class TestFollowupQuestion:
    def test_food_asks_what_they_ate(self):
        assert log_followup.followup_question("food", {"food": None}) == log_followup.ASK_FOOD

    def test_one_missing_detail(self):
        question = log_followup.followup_question("symptom", {"feeling": "Bloating", "intensity": 5})

        assert question.endswith(f"tell me {log_followup.ASK_WHERE}.")

    def test_several_missing_details_are_joined(self):
        question = log_followup.followup_question("symptom", {"feeling": "Bloating"})

        assert f"{log_followup.ASK_WHERE} and {log_followup.ASK_INTENSITY}." in question

    def test_all_fields_present_but_rejected_still_asks(self):
        # e.g. a feeling too long to save: nothing reads as missing, so ask for everything again
        fields = {"feeling": "x" * 300, "where": "Abdomen", "intensity": 5}

        question = log_followup.followup_question("symptom", fields)

        assert log_followup.ASK_FEELING in question
        assert log_followup.ASK_INTENSITY in question

    @pytest.mark.parametrize("kind", ["food", "symptom"])
    def test_never_claims_it_was_saved(self, kind):
        question = log_followup.followup_question(kind, {}).lower()

        assert "logged" not in question
        assert "saved" not in question
