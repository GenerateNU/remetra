"""Read-only queries behind the chatbot's insight cards: a user's meals and symptoms, with times and names."""

from dataclasses import dataclass
from datetime import datetime

import sqlalchemy as sa
from sqlalchemy.orm import Session

from models.food import Food
from models.food_log import FoodLog
from models.symptom import Symptom
from models.symptom_log import SymptomLog


@dataclass(frozen=True)
class MealRecord:
    eaten_at: datetime
    food_name: str
    ingredients: tuple[str, ...]


@dataclass(frozen=True)
class SymptomRecord:
    at: datetime
    name: str
    sensation: str
    location: str


class InsightEvidenceRepository:
    def get_meals(self, db: Session, username: str) -> list[MealRecord]:
        """Every food log of the user's, most recent first, with the food's name and ingredients."""
        query = (
            sa.select(FoodLog.timestamp, Food.name, Food.ingredients)
            .join(Food, FoodLog.food_id == Food.id)
            .where(FoodLog.username == username)
            .order_by(FoodLog.timestamp.desc())
        )
        return [
            MealRecord(eaten_at=eaten_at, food_name=name, ingredients=tuple(ingredients or ()))
            for eaten_at, name, ingredients in db.execute(query).all()
        ]

    def get_symptoms(self, db: Session, username: str) -> list[SymptomRecord]:
        """Every symptom log of the user's, oldest first, with the symptom's name, sensation and location."""
        query = (
            sa.select(SymptomLog.timestamp, Symptom.name, Symptom.sensation, Symptom.location)
            .join(Symptom, SymptomLog.symptom_id == Symptom.id)
            .where(SymptomLog.username == username)
            .order_by(SymptomLog.timestamp)
        )
        return [
            SymptomRecord(at=at, name=name, sensation=sensation, location=location)
            for at, name, sensation, location in db.execute(query).all()
        ]
