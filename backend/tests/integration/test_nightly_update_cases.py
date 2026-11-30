"""Model v2 hand-derived cases as nightly-update scenarios (docs/tickets/model-v2-implementation-gaps.md).

A mock user eats and logs symptoms, the nightly update runs, and the tests check the stored confidences,
expected reactions R and background total B. Expected values are literals from the ticket's table (rounded to
2-3 significant figures, so compared with rel=0.02), worked out by hand and never with the code under test.

Reading a symptom's evidence back out of a night: the night subtracts its expected reactions from the
log-odds and adds the same amount to R, then adds the symptom evidence ln(1 + P/O). So the evidence alone is
`log_odds + R - starting log_odds`.

Nights run at midnight: night 1 covers (T0, T0 + 24 h], night 2 (T0 + 24 h, T0 + 48 h]. The user signs up at
T0, so H (hours observed) is 24 at night 1 and 48 at night 2. The table assumes lambda_GI = 0.0093/h; tests
that check a symptom's ratio pin it there by setting B = lambda_GI x H for the night the symptom is scored.
"""

import math
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import delete, update

from analysis.model_constants import INITIAL_LOG_ODDS
from models.component import Component
from models.food import Food
from models.food_log import FoodLog
from models.ingredient import Ingredient
from models.ingredient_component import IngredientComponent
from models.symptom import Symptom
from models.symptom_family import SymptomFamily
from models.symptom_log import SymptomLog
from models.user import User
from models.user_background_total import UserBackgroundTotal
from models.user_family_confidence import UserFamilyConfidence
from repositories.family_confidence_repository import FamilyConfidenceRepository
from repositories.user_model_run_repository import UserModelRunRepository
from services.family_confidence_service import FamilyConfidenceService
from services.onboarding_service import OnboardingService

GI = SymptomFamily.GI
LAMBDA_GI = -math.log(0.8) / 24  # 20% chance per day of a background GI symptom
REL = 0.02

T0 = datetime(2026, 1, 5, tzinfo=timezone.utc)  # sign-up and seeding, at midnight
NIGHT_1 = T0 + timedelta(hours=24)
NIGHT_2 = T0 + timedelta(hours=48)

# Test taxonomy: ingredient canonical name -> {component slug: concentration level}
TAXONOMY = {
    "test plain bread": {"gluten": 3},
    "test pasta": {"gluten": 3},
    "test wheat bread": {"gluten": 3, "wheat_fructans": 3},
    "test onion": {"onion": 3},
    "test crackers": {"gluten": 1},
    "test bread crumbs": {"gluten": 2},
    "test water": {"trace": 0},
}

# (location, sensation) pairs that symptom_routing.yaml sends to each family
SYMPTOM_KINDS = {
    "gi": ("Abdomen", "Bloating"),
    "skin": ("Skin", "Itching"),
    "head": ("Head", "Throbbing"),
    "other": ("Knees", "Aching"),
}


def at(hours: float) -> datetime:
    return T0 + timedelta(hours=hours)


def logit(q: float) -> float:
    return math.log(q / (1 - q))


def probability(log_odds: float) -> float:
    return 1 / (1 + math.exp(-log_odds))


def run_night(db_session, username, as_of):
    """Run one user's nightly update (imported here so each test fails on its own until the service exists)."""
    from services.nightly_update_service import NightlyUpdateService

    NightlyUpdateService().run_user_night(db_session, username, as_of)


class Diary:
    """A mock user's food and symptom diary, plus readers for their stored model state."""

    def __init__(self, db_session, username, components):
        self.db = db_session
        self.username = username
        self.components = components
        self._symptoms: dict[str, Symptom] = {}

    def eat(self, hours: float, *ingredients: str, name: str | None = None) -> FoodLog:
        """Log one food made of `ingredients`, eaten `hours` after T0."""
        food_name = name or " + ".join(ingredients)
        food = self.db.query(Food).filter(Food.name == food_name, Food.username == self.username).one_or_none()
        if food is None:
            food = Food(name=food_name, ingredients=list(ingredients), username=self.username)
            self.db.add(food)
            self.db.flush()
        log = FoodLog(username=self.username, food_id=food.id, timestamp=at(hours))
        self.db.add(log)
        self.db.flush()
        return log

    def feel(self, hours: float, kind: str = "gi", intensity: int = 5) -> SymptomLog:
        """Log a symptom of `kind` starting `hours` after T0."""
        if kind not in self._symptoms:
            location, sensation = SYMPTOM_KINDS[kind]
            symptom = Symptom(username=self.username, name=kind, location=location, sensation=sensation)
            self.db.add(symptom)
            self.db.flush()
            self._symptoms[kind] = symptom
        log = SymptomLog(
            username=self.username, symptom_id=self._symptoms[kind].id, intensity=intensity, timestamp=at(hours)
        )
        self.db.add(log)
        self.db.flush()
        return log

    def set_log_odds(self, slug: str, log_odds: float, family: SymptomFamily = GI) -> None:
        self.db.execute(
            update(UserFamilyConfidence)
            .where(
                UserFamilyConfidence.username == self.username,
                UserFamilyConfidence.component_id == self.components[slug].id,
                UserFamilyConfidence.family == family.value,
            )
            .values(log_odds=log_odds)
        )
        self.db.flush()

    def pin_background_rate(self, night: datetime, family: SymptomFamily = GI, rate: float = LAMBDA_GI) -> None:
        """Set B so that lambda = (B + lambda0 x 168) / (H + 168) equals `rate` at `night` (H counted from T0)."""
        hours = (night - T0).total_seconds() / 3600
        self.db.execute(
            update(UserBackgroundTotal)
            .where(UserBackgroundTotal.username == self.username, UserBackgroundTotal.family == family.value)
            .values(background_total=rate * hours)
        )
        self.db.flush()

    def row(self, slug: str, family: SymptomFamily = GI) -> UserFamilyConfidence:
        self.db.expire_all()
        [row] = FamilyConfidenceRepository().get_confidences(self.db, self.username, family, [self.components[slug].id])
        return row

    def evidence(self, slug: str, start: float, family: SymptomFamily = GI) -> float:
        """Symptom evidence added so far: log_odds + R - starting log_odds."""
        row = self.row(slug, family)
        return row.log_odds + row.expected_reactions - start

    def background(self, family: SymptomFamily = GI) -> float:
        self.db.expire_all()
        return FamilyConfidenceRepository().get_background_total(self.db, self.username, family)

    def night(self, *nights: datetime) -> None:
        for as_of in nights:
            run_night(self.db, self.username, as_of)


@pytest.fixture
def components(db_session):
    """A small test taxonomy: the components and ingredients in TAXONOMY, and nothing else."""
    for model in (UserFamilyConfidence, UserBackgroundTotal, Component):
        db_session.execute(delete(model))

    slugs = sorted({slug for levels in TAXONOMY.values() for slug in levels})
    by_slug = {
        slug: Component(slug=slug, display_name=slug, category="fodmap", inclusion_confidence="high", prior_tier="high")
        for slug in slugs
    }
    db_session.add_all(by_slug.values())
    db_session.flush()

    for name, levels in TAXONOMY.items():
        ingredient = Ingredient(slug=name.replace(" ", "_"), canonical_name=name)
        db_session.add(ingredient)
        db_session.flush()
        db_session.add_all(
            IngredientComponent(
                ingredient_id=ingredient.id, component_id=by_slug[slug].id, concentration_level=level, confidence="high"
            )
            for slug, level in levels.items()
        )
    db_session.flush()
    return by_slug


@pytest.fixture
def diary(db_session, authenticated_user, components):
    """A user who signed up at T0, seeded at T0 (every confidence at 4%, B = 0), with an empty diary."""
    username = authenticated_user["username"]
    db_session.query(User).filter(User.username == username).update({User.created_at: T0})
    OnboardingService().initialize_user_state(db_session, username)
    run_repo = UserModelRunRepository()
    run_repo.set_last_update(db_session, run_repo.get(db_session, username), T0)
    return Diary(db_session, username, components)


class TestCase1And2QuietWindow:
    """Full serving whose whole window passes with no symptom: odds x 0.6."""

    def test_case_1_confidence_falls_to_2_44_percent(self, diary):
        diary.eat(1, "test plain bread")

        diary.night(NIGHT_1, NIGHT_2)

        row = diary.row("gluten")
        assert probability(row.log_odds) == pytest.approx(0.0244, rel=REL)
        assert row.expected_reactions == pytest.approx(0.51, rel=REL)

    def test_case_2_from_90_percent_falls_to_84_percent(self, diary):
        diary.set_log_odds("gluten", logit(0.90))
        diary.eat(1, "test plain bread")

        diary.night(NIGHT_1, NIGHT_2)

        assert probability(diary.row("gluten").log_odds) == pytest.approx(0.84, rel=REL)


class TestCase3WindowSplitAcrossNights:
    """Meal at noon, nightly run at midnight: 0.47 off tonight, the remaining 0.0419 the next night."""

    def test_split_penalty(self, diary):
        diary.eat(12, "test plain bread")

        diary.night(NIGHT_1)
        tonight = INITIAL_LOG_ODDS - diary.row("gluten").log_odds
        diary.night(NIGHT_2)
        next_night = INITIAL_LOG_ODDS - diary.row("gluten").log_odds - tonight

        assert tonight == pytest.approx(0.47, rel=REL)
        assert next_night == pytest.approx(0.0419, rel=REL)


class TestCase4And5WellTimedSymptom:
    """Full serving alone, GI symptom 4 h later: ratio 7.88 (q 0.04 -> 0.25 before penalty), net odds x 4.7."""

    @pytest.fixture
    def scenario(self, diary):
        diary.eat(12, "test plain bread")
        diary.feel(16)
        diary.pin_background_rate(NIGHT_1)
        return diary

    def test_case_4_ratio(self, scenario):
        scenario.night(NIGHT_1)

        assert math.exp(scenario.evidence("gluten", INITIAL_LOG_ODDS)) == pytest.approx(7.88, rel=REL)

    def test_case_4_confidence_before_penalty(self, scenario):
        scenario.night(NIGHT_1)

        before_penalty = INITIAL_LOG_ODDS + scenario.evidence("gluten", INITIAL_LOG_ODDS)
        assert probability(before_penalty) == pytest.approx(0.25, rel=REL)

    def test_case_5_net_of_full_window_penalty(self, scenario):
        scenario.night(NIGHT_1, NIGHT_2)

        assert math.exp(scenario.row("gluten").log_odds - INITIAL_LOG_ODDS) == pytest.approx(4.7, rel=REL)


class TestCase6BadlyTimedSymptom:
    """Full serving alone, GI symptom 30 h later: ratio 1.04, net odds x 0.62 (counts against the food)."""

    @pytest.fixture
    def scenario(self, diary):
        diary.eat(1, "test plain bread")
        diary.feel(31)
        diary.pin_background_rate(NIGHT_2)
        return diary

    def test_ratio(self, scenario):
        scenario.night(NIGHT_1, NIGHT_2)

        assert math.exp(scenario.evidence("gluten", INITIAL_LOG_ODDS)) == pytest.approx(1.04, rel=REL)

    def test_net_counts_against_the_food(self, scenario):
        scenario.night(NIGHT_1, NIGHT_2)

        assert math.exp(scenario.row("gluten").log_odds - INITIAL_LOG_ODDS) == pytest.approx(0.62, rel=REL)


class TestCase7BlameSharing:
    """Bread (gluten, q 0.04) + onion (q 0.8) in one meal, symptom 4 h later: gluten ratio 2.06, onion 6.4.

    Tonight's decreases are applied before the symptom is scored. The meal is at noon, so tonight takes
    0.4689 off each component (case 3). Both start 0.4689 higher, so they stand at 0.04 and 0.8 when scored.
    """

    TONIGHT = 0.4689

    def test_ratios(self, diary):
        gluten_start = logit(0.04) + self.TONIGHT
        onion_start = logit(0.8) + self.TONIGHT
        diary.set_log_odds("gluten", gluten_start)
        diary.set_log_odds("onion", onion_start)
        diary.eat(12, "test plain bread", "test onion")
        diary.feel(16)
        diary.pin_background_rate(NIGHT_1)

        diary.night(NIGHT_1)

        assert math.exp(diary.evidence("gluten", gluten_start)) == pytest.approx(2.06, rel=REL)
        assert math.exp(diary.evidence("onion", onion_start)) == pytest.approx(6.4, rel=REL)


class TestCase9SharedComponentInOneMeal:
    """Bread + pasta (both gluten level 3) in one meal: e = 1, one update with ratio 7.88, not two."""

    @pytest.fixture
    def scenario(self, diary):
        diary.eat(12, "test plain bread", "test pasta")
        diary.feel(16)
        diary.pin_background_rate(NIGHT_1)
        return diary

    def test_one_symptom_update(self, scenario):
        scenario.night(NIGHT_1)

        assert math.exp(scenario.evidence("gluten", INITIAL_LOG_ODDS)) == pytest.approx(7.88, rel=REL)

    def test_one_decrease(self, scenario):
        scenario.night(NIGHT_1)

        assert scenario.row("gluten").expected_reactions == pytest.approx(0.47, rel=REL)


class TestCase10SummedExposure:
    """Case 10 with whole levels: crackers (level 1) + bread crumbs (level 2) sum to e = 1, so a = 0.51.

    Strengths per ingredient would add to 0.453 instead (the table's half + half gives 0.446).
    """

    def test_full_window_takes_one_full_serving(self, diary):
        diary.eat(1, "test crackers", "test bread crumbs")

        diary.night(NIGHT_1, NIGHT_2)

        assert diary.row("gluten").expected_reactions == pytest.approx(0.51, rel=REL)


class TestCase11ZeroExposure:
    """Exposure e = 0 (level 0): no change."""

    def test_level_zero_component_unchanged(self, diary):
        diary.eat(12, "test water")
        diary.feel(16)

        diary.night(NIGHT_1, NIGHT_2)

        row = diary.row("trace")
        assert row.log_odds == pytest.approx(INITIAL_LOG_ODDS, abs=1e-12)
        assert row.expected_reactions == 0.0


class TestCase12AlwaysTogetherPair:
    """Always-together pair (gluten and wheat fructans), both q 0.04, symptoms after bread: both end equal."""

    def test_pair_stays_equal(self, diary):
        diary.eat(12, "test wheat bread")
        diary.feel(16)
        diary.feel(20)

        diary.night(NIGHT_1)

        gluten, fructans = diary.row("gluten"), diary.row("wheat_fructans")
        assert gluten.log_odds > INITIAL_LOG_ODDS
        assert gluten.log_odds == pytest.approx(fructans.log_odds, abs=1e-12)


class TestCase13Background:
    """A symptom with no suspected food before it adds 1 to B; with steady background, lambda stays near 0.0093/h."""

    def test_symptom_with_no_meals_adds_one(self, diary):
        diary.feel(16)

        diary.night(NIGHT_1)

        assert diary.background() == pytest.approx(1.0, abs=1e-12)

    def test_steady_background_keeps_rate_near_start(self, diary):
        """6 symptoms in 27 days (one every 4.5 days) is the 20%/day starting rate: lambda stays at 0.0093/h.

        Without B, lambda would fall to 0.0019/h (lambda0 x 168 / (648 + 168)).
        """
        for i in range(6):
            diary.feel(12 + 108 * i)
        last_night = T0 + timedelta(days=27)

        diary.night(*(T0 + timedelta(days=day) for day in range(1, 28)))

        assert diary.background() == pytest.approx(6.0, abs=1e-9)
        rate = FamilyConfidenceService().get_background_rate(diary.db, diary.username, GI, as_of=last_night)
        assert rate == pytest.approx(0.0093, rel=REL)
