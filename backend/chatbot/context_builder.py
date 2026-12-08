"""
Context builder for the chatbot.

Each method maps to a tool the LLM can call. Methods gather the data the
chatbot needs for the current user. The DB session is passed per call and
never stored on the class.
"""

from collections import Counter
from datetime import date, datetime, timedelta, timezone, tzinfo
from uuid import UUID

from sqlalchemy.orm import Session

import auth_context as auth
from analysis.weekly_labels import FIRST_RESULTS_DAYS, results_revealed
from chatbot.insight_cards import evidence_lines
from chatbot.prompts import SYMPTOM_LOCATIONS, SYMPTOM_SENSATIONS
from local_day import parse_timezone, to_local_date
from repositories.insight_evidence_repository import InsightEvidenceRepository
from repositories.user_repository import UserRepository
from schemas.weekly_results import WeeklyLabelItem
from services.food_log_service import FoodLogService
from services.food_service import FoodService
from services.symptom_log_service import SymptomLogService
from services.symptom_service import SymptomService
from services.user_ingredient_service import UserIngredientService
from services.weekly_results_service import WeeklyResultsService

# fields copied straight from the log. id, username and created_at stay out.
FOOD_LOG_DUMP_FIELDS = {"food_id", "quantity", "timestamp", "notes"}
SYMPTOM_LOG_DUMP_FIELDS = {"symptom_id", "intensity", "timestamp", "duration", "notes"}

# what the bot sees. ids let it point at one log, names let it say what they were.
FOOD_LOG_FIELDS = FOOD_LOG_DUMP_FIELDS | {"food"}
SYMPTOM_LOG_FIELDS = SYMPTOM_LOG_DUMP_FIELDS | {"symptom"}

UNKNOWN = "unknown"

# Symptoms named in the summary card, most logged first
TOP_SUMMARY_SYMPTOMS = 3


class ContextBuilder:
    def __init__(self):
        self.food_log_service = FoodLogService()
        self.symptom_log_service = SymptomLogService()
        self.food_service = FoodService()
        self.symptom_service = SymptomService()
        self.weekly_results_service = WeeklyResultsService()
        self.evidence_repo = InsightEvidenceRepository()
        self.user_repo = UserRepository()
        self.user_ingredient_service = UserIngredientService()

    def get_insight_overview(self, db: Session, now: datetime | None = None) -> dict:
        """
        The signed-in user's weekly results as Insights shows them, for the chatbot.

        Read from the same weekly results as Insights, so the chatbot never knows a label the screen doesn't
        show. The reveal policy is applied here on the server, never by the LLM: before FIRST_RESULTS_DAYS
        after the first meal, every list is empty and results_from says when labels start.

        Returns {
            "revealed": bool,
            "results_from": date | None,   # when labels start; only set while not yet revealed
            "today": date,                 # today on the user's clock
            "next_weekly_update": date,    # the coming Sunday (updates land on Sundays)
            "week": int | None,            # which weekly update they're on, 1 for the first; None with no meals
            "likely_triggers": [{"id", "label", "is_group", "members": [{"slug", "name", "category", "definition"}]}],
            "still_learning": [display name],
            "looks_fine": [display name],
        }
        Days are on the user's clock (users.timezone), or UTC if they haven't set one.
        """
        username = auth.current_username.get()
        if username is None:
            raise ValueError("Authenticated username is required")

        now = now or datetime.now(timezone.utc)
        tz = self.user_timezone(db)
        today = to_local_date(now, tz)
        results = self.weekly_results_service.get_weekly_results(db, username, now=now)
        revealed = results_revealed(results.first_meal_at, now)
        first_meal_day = _local_day(results.first_meal_at, tz) if results.first_meal_at else None

        return {
            "revealed": revealed,
            "results_from": (
                first_meal_day + timedelta(days=FIRST_RESULTS_DAYS) if first_meal_day and not revealed else None
            ),
            "today": today,
            "next_weekly_update": _next_sunday(today),
            "week": _update_week(first_meal_day, today),
            "likely_triggers": [_insight(item) for item in results.likely_trigger] if revealed else [],
            "still_learning": [item.display_name for item in results.still_learning] if revealed else [],
            "looks_fine": [item.display_name for item in results.looks_fine] if revealed else [],
        }

    def get_revealed_insights(self, db: Session, now: datetime | None = None) -> list[dict]:
        """
        The signed-in user's likely triggers, exactly as Insights shows them under "Likely trigger".
        [] before results are revealed. Same shape as get_insight_overview's likely_triggers.
        """
        return self.get_insight_overview(db, now)["likely_triggers"]

    def get_trigger_evidence(self, db: Session, insights: list[dict]) -> dict[str, list[str]]:
        """
        Evidence lines for each revealed trigger's insight card, keyed by insight id: the most recent meals
        with that group that had an analysed symptom within 48 h. Meals and symptoms are read once for all.
        """
        username = auth.current_username.get()
        if username is None:
            raise ValueError("Authenticated username is required")
        if not insights:
            return {}

        meals = self.evidence_repo.get_meals(db, username)
        symptoms = self.evidence_repo.get_symptoms(db, username)
        levels = self.weekly_results_service.repo.get_ingredient_levels(db)
        tz = self.user_timezone(db)
        return {
            insight["id"]: evidence_lines([m["slug"] for m in insight["members"]], meals, symptoms, levels, tz=tz)
            for insight in insights
        }

    def user_timezone(self, db: Session) -> tzinfo:
        """The signed-in user's timezone from their profile (PR #188). UTC if they haven't set one."""
        username = auth.current_username.get()
        if username is None:
            raise ValueError("Authenticated username is required")
        user = self.user_repo.get_by_username(db, username)
        if user is None or not user.timezone:
            return timezone.utc
        try:
            return parse_timezone(user.timezone)
        except ValueError:  # validated on save, so only an old or hand-edited row lands here
            return timezone.utc

    def get_logs(self, db: Session, days: int = 30) -> dict:
        """
        Food logs, symptom logs and check-ins for a date range.
        """
        # TODO: check_ins
        username = auth.current_username.get()
        if username is None:
            raise ValueError("Authenticated username is required")

        now = datetime.now(timezone.utc)
        days_ago = now - timedelta(days=days)

        food_logs = self.food_log_service.get_food_logs_by_username(db, username)
        symptom_logs = self.symptom_log_service.get_symptom_logs_by_username(db, username)

        # looked up once per call, not once per log
        food_names = self._food_names(db, username)
        symptom_labels = self._symptom_labels(db, username)

        filtered_food_log = []
        filtered_symptom_log = []

        for log in food_logs:
            if days_ago <= log.timestamp <= now:
                entry = log.model_dump(include=FOOD_LOG_DUMP_FIELDS)
                entry["food"] = food_names.get(log.food_id, UNKNOWN)
                filtered_food_log.append(entry)

        for log in symptom_logs:
            if days_ago <= log.timestamp <= now:
                entry = log.model_dump(include=SYMPTOM_LOG_DUMP_FIELDS)
                entry["symptom"] = symptom_labels.get(log.symptom_id, UNKNOWN)
                filtered_symptom_log.append(entry)

        return {
            "food_logs": filtered_food_log,
            "symptom_logs": filtered_symptom_log,
            "check_ins": [],  # TODO: Here
        }

    def get_trends(self, db: Session, days: int = 30, logs: dict | None = None) -> dict:
        """
        per symptom
        Pre-computed summaries for a date range: symptom frequency,
        intensity and logging consistency.
        """
        if days <= 0:
            raise ValueError("days must be greater than 0")

        # `logs` must come from the same `days` window, since avg_logs_per_day divides by it.
        if logs is None:
            logs = self.get_logs(db, days)

        # symptom label -> all the intensities logged for it
        intensities_by_symptom: dict[str, list[int]] = {}

        for log in logs["symptom_logs"]:
            intensities_by_symptom.setdefault(log["symptom"], []).append(log["intensity"])

        return {
            label: {
                "count": len(values),
                "avg_intensity": round(sum(values) / len(values), 1),
                "max_intensity": max(values),
                "min_intensity": min(values),
                "avg_logs_per_day": round(len(values) / days, 1),
            }
            for label, values in intensities_by_symptom.items()
        }

    def _food_names(self, db: Session, username: str) -> dict[UUID, str]:
        """food id -> name"""
        return {food.id: food.name for food in self.food_service.get_all_foods(db, username)}

    def _symptom_labels(self, db: Session, username: str) -> dict[UUID, str]:
        """
        symptom id -> the name the bot sees.

        two symptoms can share a name, so a shared one gets its location added
        to keep their trends apart.
        """
        symptoms = self.symptom_service.get_all_symptoms(db, username)
        times_used = Counter(symptom.name for symptom in symptoms)

        return {
            symptom.id: (symptom.name if times_used[symptom.name] == 1 else f"{symptom.name} ({symptom.location})")
            for symptom in symptoms
        }

    def get_meal_ideas(self, db: Session, user_id: UUID, day: date) -> list[dict]:
        """
        Meal ideas for the given day, with ingredients, spices, steps and swaps.
        """
        raise NotImplementedError

    def adapt_recipe(self, db: Session, user_id: UUID, recipe: dict, request: str) -> dict:
        """
        An adapted recipe, validated against the user's profile constraints.
        """
        raise NotImplementedError

    def get_profile_constraints(self, db: Session, user_id: UUID) -> dict:
        """
        Conditions, exclusions, allergies and regular foods for the user.
        """
        raise NotImplementedError

    def draft_log_entry(self, db: Session, kind: str, fields: dict) -> dict | None:
        """
        A proposed food or symptom entry for the person to confirm.

        `fields` are what the model extracted. They are checked here before a card is built: a missing name,
        or a symptom intensity outside 1-10, means no entry. Nothing is persisted.

        The clock time is the user's own timezone. A food or symptom name that matches one they already have
        is replaced with that saved name, and a matching food keeps its ingredients.
        """
        username = auth.current_username.get()
        if username is None:
            raise ValueError("Authenticated username is required")

        zone = self.user_timezone(db)
        when = _at_local(
            zone, datetime.now(timezone.utc), fields.get("hour"), fields.get("minute"), fields.get("days_ago")
        )
        if kind == "food":
            return _draft_food(self.food_service.get_all_foods(db, username), fields, when, zone)
        if kind == "symptom":
            return _draft_symptom(self.symptom_service.get_all_symptoms(db, username), fields, when)
        return None

    def create_summary(
        self, db: Session, start_date: date, end_date: date, overview: dict | None = None
    ) -> dict | None:
        """
        Facts for the signed-in user's summary card over start_date..end_date (inclusive days on the user's clock).
        None when nothing was logged in the range, so no empty summary is shown.

        `overview` is get_insight_overview's result; pass it when already computed to avoid a second run.
        Returns {"start", "end", "days", "days_logged", "meals", "symptom_logs", "symptom_days",
                 "top_symptoms": [{"name", "count", "avg_intensity"}], "insights", "conditions", "avoided"}.
        """
        username = auth.current_username.get()
        if username is None:
            raise ValueError("Authenticated username is required")

        tz = self.user_timezone(db)

        def in_range(log) -> bool:
            return start_date <= _local_day(log.timestamp, tz) <= end_date

        meals = [log for log in self.food_log_service.get_food_logs_by_username(db, username) if in_range(log)]
        symptoms = [log for log in self.symptom_log_service.get_symptom_logs_by_username(db, username) if in_range(log)]
        if not meals and not symptoms:
            return None

        labels = self._symptom_labels(db, username)
        intensities: dict[str, list[int]] = {}
        for log in symptoms:
            intensities.setdefault(labels.get(log.symptom_id, UNKNOWN), []).append(log.intensity)
        ranked = sorted(intensities.items(), key=lambda item: (-len(item[1]), item[0].lower()))

        user = self.user_repo.get_by_username(db, username)
        preferences = self.user_ingredient_service.get_ingredients(db, username)

        return {
            "start": start_date,
            "end": end_date,
            "days": (end_date - start_date).days + 1,
            "days_logged": len({_local_day(log.timestamp, tz) for log in (*meals, *symptoms)}),
            "meals": len(meals),
            "symptom_logs": len(symptoms),
            "symptom_days": len({_local_day(log.timestamp, tz) for log in symptoms}),
            "top_symptoms": [
                {"name": name, "count": len(values), "avg_intensity": round(sum(values) / len(values), 1)}
                for name, values in ranked[:TOP_SUMMARY_SYMPTOMS]
            ],
            "insights": overview if overview is not None else self.get_insight_overview(db),
            "conditions": list(user.disease or []) if user else [],
            "avoided": [ingredient.canonical_name for ingredient in preferences.avoid],
        }


def _insight(item: WeeklyLabelItem) -> dict:
    return {
        "id": item.id,
        "label": item.display_name,
        "is_group": item.is_group,
        "members": [
            {
                "slug": member.slug,
                "name": member.display_name,
                "category": member.category,
                "definition": member.definition,
            }
            for member in item.members
        ],
    }


def _next_sunday(day: date) -> date:
    """The Sunday after `day` (a week later if `day` is a Sunday), matching the app's "next update"."""
    days_ahead = (6 - day.weekday()) % 7 or 7  # weekday(): Monday 0 ... Sunday 6
    return day + timedelta(days=days_ahead)


def _update_week(first_meal_day: date | None, today: date) -> int | None:
    """
    Which weekly update the user is on, counted in weeks from their first meal to the latest Sunday (today if
    it's Sunday). Matches the app's weeklyUpdateInfo. None before any meal.
    """
    if first_meal_day is None:
        return None
    update_day = today - timedelta(days=(today.weekday() + 1) % 7)  # weekday(): Monday 0 ... Sunday 6
    return max(1, (update_day - first_meal_day).days // 7 + 1)


def _local_day(moment: datetime, tz: tzinfo) -> date:
    """The calendar day of a timestamp on the user's clock (naive times are stored UTC)."""
    return to_local_date(moment if moment.tzinfo else moment.replace(tzinfo=timezone.utc), tz)


def _draft_food(foods, fields: dict, when: datetime, zone: tzinfo) -> dict | None:
    name = (fields.get("food") or "").strip()
    if not name or len(name) > 100:
        return None
    match = _match_name(foods, name)
    extracted = _clean_ingredients(fields.get("ingredients"))
    if match is not None:
        name = match.name
        ingredients = _merge_ingredients(list(match.ingredients or []), extracted)
    else:
        ingredients = extracted
    return {
        "food": name,
        "meal": _meal_for(when.astimezone(zone).hour),
        "logged_at": when,
        "ingredients": ingredients,
    }


def _draft_symptom(symptoms, fields: dict, when: datetime) -> dict | None:
    feeling = _app_option(fields.get("feeling"), SYMPTOM_SENSATIONS)
    intensity = fields.get("intensity")
    if not feeling or len(feeling) > 255 or not isinstance(intensity, int) or not 1 <= intensity <= 10:
        return None
    where = _app_option(fields.get("where"), SYMPTOM_LOCATIONS)
    match = _match_symptom(symptoms, feeling, where)
    if match is not None:
        # The app's symptom form fills in what it feels like and where, so the card carries those, not the name
        feeling = match.sensation
        where = match.location
    elif not where:
        return None
    return {"feeling": feeling, "where": where, "intensity": intensity, "started_at": when}


def _at_local(zone: tzinfo, now: datetime, hour, minute, days_ago) -> datetime:
    """
    Wall-clock time in `zone`. A missing or invalid clock falls back to now, shifted by a valid days_ago.
    With no day given, a clock time later than now means the last one: "pizza at 9pm" said at 1pm is last night.
    """
    local = now.astimezone(zone)
    day_given = isinstance(days_ago, int) and 0 <= days_ago <= 366
    day = local.date() - timedelta(days=days_ago if day_given else 0)
    if isinstance(hour, int) and 0 <= hour <= 23:
        mins = minute if isinstance(minute, int) and 0 <= minute <= 59 else 0
        when = datetime(day.year, day.month, day.day, hour, mins, tzinfo=zone)
        return when - timedelta(days=1) if not day_given and when > local else when
    return datetime(day.year, day.month, day.day, local.hour, local.minute, tzinfo=zone)


def _meal_for(hour: int) -> str:
    """Same windows as the app's mealOfDay (utils/todayHub.ts), so a draft card and Today agree."""
    if 5 <= hour < 11:
        return "Breakfast"
    if 11 <= hour < 16:
        return "Lunch"
    if 16 <= hour < 21:
        return "Dinner"
    return "Snack"


def _match_name(items, name: str):
    key = name.strip().lower()
    for item in items:
        if item.name.strip().lower() == key:
            return item
    return None


def _app_option(value, options: tuple[str, ...]) -> str:
    """The text, spelled as the app's option when it is one (any case), so the symptom form can select it."""
    text = (value or "").strip()
    return next((option for option in options if option.lower() == text.lower()), text)


def _match_symptom(symptoms, feeling: str, where: str):
    """
    The user's saved symptom for this feeling: by sensation (the app names symptoms "<sensation> — <location>"),
    then by name for older symptoms. A place that is given must match too, so a new place is a new symptom.
    """
    key = feeling.strip().lower()
    candidates = [symptom for symptom in symptoms if symptom.sensation.strip().lower() == key]
    candidates += [symptom for symptom in symptoms if symptom.name.strip().lower() == key and symptom not in candidates]
    if where:
        return next((s for s in candidates if s.location.strip().lower() == where.strip().lower()), None)
    return candidates[0] if candidates else None


def _clean_ingredients(ingredients) -> list[str]:
    if not isinstance(ingredients, list):
        return []
    cleaned = []
    seen = set()
    for item in ingredients:
        if not isinstance(item, str):
            continue
        text = item.strip()
        if not text or len(text) > 100 or text.lower() in seen:
            continue
        seen.add(text.lower())
        cleaned.append(text)
        if len(cleaned) == 30:
            break
    return cleaned


def _merge_ingredients(saved: list, extracted: list[str]) -> list[str]:
    merged = []
    seen = set()
    for item in [*saved, *extracted]:
        if not isinstance(item, str):
            continue
        text = item.strip()
        if not text or text.lower() in seen:
            continue
        seen.add(text.lower())
        merged.append(text)
    return merged
