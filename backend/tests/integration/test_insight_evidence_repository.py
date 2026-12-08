"""Integration tests for the insight evidence queries: a user's meals and symptoms with times and names."""

from datetime import datetime, timedelta, timezone

from repositories.insight_evidence_repository import InsightEvidenceRepository, MealRecord, SymptomRecord
from repositories.symptom_repository import SymptomRepository
from schemas.food_log import FoodLogCreate
from schemas.symptom import SymptomCreate
from schemas.symptom_log import SymptomLogCreate
from services.food_log_service import FoodLogService
from services.symptom_log_service import SymptomLogService

NOON = datetime(2026, 12, 1, 12, tzinfo=timezone.utc)


def test_meals_are_most_recent_first_with_name_and_ingredients(db_session, authenticated_user, created_food):
    service = FoodLogService()
    service.create_food_log(db_session, FoodLogCreate(food_id=created_food.id, timestamp=NOON - timedelta(days=1)))
    service.create_food_log(db_session, FoodLogCreate(food_id=created_food.id, timestamp=NOON))

    meals = InsightEvidenceRepository().get_meals(db_session, authenticated_user["username"])

    assert [m.eaten_at for m in meals] == [NOON, NOON - timedelta(days=1)]
    assert meals[0] == MealRecord(
        eaten_at=NOON, food_name=created_food.name, ingredients=tuple(created_food.ingredients or ())
    )


def test_symptoms_are_oldest_first_with_name_sensation_and_location(db_session, authenticated_user):
    symptom = SymptomRepository().create_symptom(
        db_session, SymptomCreate(name="Bloating", location="abdomen", sensation="bloating")
    )
    service = SymptomLogService()
    for at in (NOON, NOON - timedelta(hours=5)):
        service.create_symptom_log(db_session, SymptomLogCreate(symptom_id=symptom.id, intensity=4, timestamp=at))

    symptoms = InsightEvidenceRepository().get_symptoms(db_session, authenticated_user["username"])

    assert symptoms == [
        SymptomRecord(at=NOON - timedelta(hours=5), name="Bloating", sensation="bloating", location="abdomen"),
        SymptomRecord(at=NOON, name="Bloating", sensation="bloating", location="abdomen"),
    ]


def test_another_users_rows_are_left_out(db_session, authenticated_user):
    repo = InsightEvidenceRepository()

    assert repo.get_meals(db_session, "someone_else") == []
    assert repo.get_symptoms(db_session, "someone_else") == []
