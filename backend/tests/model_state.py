"""Test helpers for reading, comparing and rewinding a user's stored model v2 state."""

import pytest

from models.symptom_family import MODELED_FAMILIES
from repositories.family_confidence_repository import FamilyConfidenceRepository
from repositories.user_model_run_repository import UserModelRunRepository

CONFIDENCE_FIELDS = ("log_odds", "expected_reactions")


def snapshot(db_session, username):
    """Plain copy of the user's stored model state, read from the database, not the session cache."""
    db_session.expire_all()
    repo = FamilyConfidenceRepository()
    run = UserModelRunRepository().get(db_session, username)
    return {
        "confidences": {
            (row.component_id, row.family): {f: getattr(row, f) for f in CONFIDENCE_FIELDS}
            for row in repo.get_all_confidences(db_session, username)
        },
        "background": {f: repo.get_background_total(db_session, username, f) for f in MODELED_FAMILIES},
        "last_update": run.last_update if run else None,
    }


def assert_same_states(actual, expected):
    assert actual["last_update"] == expected["last_update"]
    assert actual["background"] == pytest.approx(expected["background"])
    assert actual["confidences"].keys() == expected["confidences"].keys()
    for key, values in expected["confidences"].items():
        for field, value in values.items():
            assert actual["confidences"][key][field] == pytest.approx(value), (key, field)


def restore(db_session, username, state):
    """Rewind the stored confidences, background totals and last_update to a snapshot."""
    repo = FamilyConfidenceRepository()
    for row in repo.get_all_confidences(db_session, username):
        for field, value in state["confidences"][(row.component_id, row.family)].items():
            setattr(row, field, value)
    for family, total in state["background"].items():
        repo.add_background_total(
            db_session, username, family, total - repo.get_background_total(db_session, username, family)
        )
    db_session.commit()
    run_repo = UserModelRunRepository()
    run_repo.set_last_update(db_session, run_repo.get(db_session, username), state["last_update"])


def stored_last_update(db_session, username):
    """last_update as stored in the database, not the session cache."""
    db_session.expire_all()
    run = UserModelRunRepository().get(db_session, username)
    return run.last_update if run else None
