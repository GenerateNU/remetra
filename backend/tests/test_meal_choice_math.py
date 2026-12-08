"""Q_c combination for meal choice, including log-odds extreme enough to overflow a naive sigmoid."""

import math
import uuid

import pytest

from models.symptom_family import SymptomFamily
from repositories.family_confidence_repository import ComponentConfidence, FamilyConfidence
from services.meal_choice_service import _component_q, _sigmoid


def test_sigmoid_does_not_overflow_on_very_negative_log_odds():
    assert _sigmoid(-800.0) == 0.0
    assert _sigmoid(800.0) == 1.0
    assert _sigmoid(0.0) == pytest.approx(0.5)


def test_component_q_combines_families_with_extreme_log_odds():
    families = {
        family: FamilyConfidence(**{**_zero_fields(), "log_odds": log_odds})
        for family, log_odds in ((SymptomFamily.GI, -800.0), (SymptomFamily.SKIN, math.log(0.8 / 0.2)))
    }
    row = ComponentConfidence(
        component_id=uuid.uuid4(),
        component_slug="x",
        families=families,
        exposure_count=0,
        display_name="X",
        definition=None,
    )

    assert _component_q(row) == pytest.approx(0.8)


def _zero_fields():
    import dataclasses

    return {f.name: 0 for f in dataclasses.fields(FamilyConfidence)}
