"""Model v2 hand-derived cases, pure math (docs/tickets/model-v2-implementation-gaps.md, GI family).

Every expected value is a literal from the ticket's table, worked out by hand and checked with a standalone
script that uses only math.erf. None is computed with the code under test. The table is rounded to 2-3
significant figures, so values are compared with rel=0.02. Case 3's next-night penalty is the exception: the
table's "0.04" is 0.0419 to three figures, so that literal carries the extra digit.

Constants: s_GI = 0.40, lambda_GI = -ln(0.8) / 24 = 0.0093/h, timing median 4 h, sigma 0.8, T = 36 h.
"""

import math
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest

from analysis import nightly_refresh as nightly
from analysis import timing
from models.symptom_family import SymptomFamily

GI = SymptomFamily.GI
LAMBDA_GI = -math.log(0.8) / 24  # 20% chance per day of a background GI symptom
REL = 0.02

MIDNIGHT = datetime(2026, 1, 5, tzinfo=timezone.utc)
GLUTEN = uuid4()
ONION = uuid4()
WHEAT_FRUCTANS = uuid4()
TRACE = uuid4()


def at(hours: float) -> datetime:
    return MIDNIGHT + timedelta(hours=hours)


def logit(q: float) -> float:
    return math.log(q / (1 - q))


def probability(log_odds: float) -> float:
    return 1 / (1 + math.exp(-log_odds))


def meal(hours: float, **exposures: float) -> "nightly.MealEvent":
    """A meal eaten `hours` after MIDNIGHT. Keyword names map to the component ids above."""
    ids = {"gluten": GLUTEN, "onion": ONION, "wheat_fructans": WHEAT_FRUCTANS}
    return nightly.MealEvent(time=at(hours), exposures={ids[name]: e for name, e in exposures.items()})


def gi_symptom(hours: float) -> "nightly.SymptomEvent":
    return nightly.SymptomEvent(time=at(hours), family=GI)


def ratio(evidence, component) -> float:
    """Likelihood ratio 1 + P/O, recovered from the log-odds change ln(1 + P/O)."""
    return math.exp(evidence.log_odds[component])


def full_window_decrease(exposure: float = 1.0) -> float:
    """The decrease from one meal once its whole 36 h window has passed (eaten at 01:00, two nights)."""
    eaten = meal(1, gluten=exposure)
    return nightly.window_decreases([eaten], GI, at(0), at(48))[GLUTEN]


class TestCase1FullQuietWindow:
    """Case 1: full serving (e = 1), whole window passes: a = 0.51, odds x 0.6, q 0.04 -> 0.0244."""

    def test_meal_strength(self):
        assert timing.meal_strength(GI, 1.0) == pytest.approx(0.51, rel=REL)

    def test_whole_window_takes_off_the_meal_strength(self):
        assert full_window_decrease() == pytest.approx(0.51, rel=REL)

    def test_odds_multiplied_by_point_six(self):
        assert math.exp(-full_window_decrease()) == pytest.approx(0.6, rel=REL)

    def test_confidence_falls_to_2_44_percent(self):
        assert probability(logit(0.04) - full_window_decrease()) == pytest.approx(0.0244, rel=REL)


class TestCase2FromHighConfidence:
    """Case 2: case 1 starting from q = 0.90 -> 0.84."""

    def test_confidence_falls_to_84_percent(self):
        assert probability(logit(0.90) - full_window_decrease()) == pytest.approx(0.84, rel=REL)


class TestCase3WindowSplitAcrossNights:
    """Case 3: meal at noon, nightly run at midnight. K(0, 12) = 0.92: 0.47 tonight, 0.0419 next night."""

    def test_tonight_takes_most_of_the_window(self):
        decreases = nightly.window_decreases([meal(12, gluten=1.0)], GI, at(0), at(24))

        assert decreases[GLUTEN] == pytest.approx(0.47, rel=REL)

    def test_next_night_takes_the_rest(self):
        decreases = nightly.window_decreases([meal(12, gluten=1.0)], GI, at(24), at(48))

        assert decreases[GLUTEN] == pytest.approx(0.0419, rel=REL)


class TestCase4WellTimedSymptom:
    """Case 4: full serving alone, GI symptom at 4 h: k(4) = 0.125/h, P = 0.064/h, ratio 7.88, q 0.04 -> 0.25."""

    def test_pull(self):
        pulls = nightly.symptom_pulls(gi_symptom(16), [meal(12, gluten=1.0)])

        assert pulls[GLUTEN] == pytest.approx(0.064, rel=REL)

    def test_likelihood_ratio(self):
        pulls = nightly.symptom_pulls(gi_symptom(16), [meal(12, gluten=1.0)])

        evidence = timing.symptom_evidence(pulls, {GLUTEN: 0.04}, LAMBDA_GI)

        assert ratio(evidence, GLUTEN) == pytest.approx(7.88, rel=REL)

    def test_confidence_before_penalty(self):
        pulls = nightly.symptom_pulls(gi_symptom(16), [meal(12, gluten=1.0)])

        evidence = timing.symptom_evidence(pulls, {GLUTEN: 0.04}, LAMBDA_GI)

        assert probability(logit(0.04) + evidence.log_odds[GLUTEN]) == pytest.approx(0.25, rel=REL)


class TestCase5NetOfPenalty:
    """Case 5: case 4 net of the full-window penalty: odds x 4.7."""

    def test_net_odds_multiplier(self):
        pulls = nightly.symptom_pulls(gi_symptom(16), [meal(12, gluten=1.0)])
        evidence = timing.symptom_evidence(pulls, {GLUTEN: 0.04}, LAMBDA_GI)

        net = math.exp(evidence.log_odds[GLUTEN] - full_window_decrease())

        assert net == pytest.approx(4.7, rel=REL)


class TestCase6BadlyTimedSymptom:
    """Case 6: full serving alone, GI symptom at 30 h: ratio 1.04; net of penalty odds x 0.62."""

    def _evidence(self):
        pulls = nightly.symptom_pulls(gi_symptom(31), [meal(1, gluten=1.0)])
        return timing.symptom_evidence(pulls, {GLUTEN: 0.04}, LAMBDA_GI)

    def test_likelihood_ratio(self):
        assert ratio(self._evidence(), GLUTEN) == pytest.approx(1.04, rel=REL)

    def test_counts_against_the_food(self):
        net = math.exp(self._evidence().log_odds[GLUTEN] - full_window_decrease())

        assert net == pytest.approx(0.62, rel=REL)


class TestCase7And8BlameSharing:
    """Cases 7-8: bread (gluten, q 0.04) + onion (q 0.8) in one meal, symptom at 4 h, both pulls 0.064."""

    def _evidence(self, onion_q):
        pulls = nightly.symptom_pulls(gi_symptom(16), [meal(12, gluten=1.0, onion=1.0)])
        return timing.symptom_evidence(pulls, {GLUTEN: 0.04, ONION: onion_q}, LAMBDA_GI)

    def test_both_pulls_come_from_the_one_meal(self):
        pulls = nightly.symptom_pulls(gi_symptom(16), [meal(12, gluten=1.0, onion=1.0)])

        assert pulls[GLUTEN] == pytest.approx(0.064, rel=REL)
        assert pulls[ONION] == pytest.approx(0.064, rel=REL)

    def test_case_7_suspected_onion_takes_the_blame(self):
        evidence = self._evidence(onion_q=0.8)

        assert ratio(evidence, GLUTEN) == pytest.approx(2.06, rel=REL)
        assert ratio(evidence, ONION) == pytest.approx(6.4, rel=REL)

    def test_case_8_own_confidence_is_not_in_its_ratio(self):
        evidence = self._evidence(onion_q=0.99)

        assert ratio(evidence, ONION) == pytest.approx(6.4, rel=REL)


class TestCase9SharedComponentInOneMeal:
    """Case 9: bread + pasta (both gluten level 3, full servings) in one meal: e = 1, one update, ratio 7.88."""

    def test_exposure_is_capped_at_one(self):
        assert nightly.meal_exposures([{GLUTEN: 1.0}, {GLUTEN: 1.0}]) == {GLUTEN: 1.0}

    def test_one_update_with_the_single_serving_ratio(self):
        exposures = nightly.meal_exposures([{GLUTEN: 1.0}, {GLUTEN: 1.0}])
        eaten = nightly.MealEvent(time=at(12), exposures=exposures)

        pulls = nightly.symptom_pulls(gi_symptom(16), [eaten])
        evidence = timing.symptom_evidence(pulls, {GLUTEN: 0.04}, LAMBDA_GI)

        assert ratio(evidence, GLUTEN) == pytest.approx(7.88, rel=REL)


class TestCase10HalfPlusHalf:
    """Case 10: half + half serving of gluten in one meal: e = 1, a = 0.51 (not 2 x 0.223 = 0.446)."""

    def test_exposures_sum_to_one(self):
        assert nightly.meal_exposures([{GLUTEN: 0.5}, {GLUTEN: 0.5}]) == {GLUTEN: pytest.approx(1.0)}

    def test_meal_strength_from_the_summed_exposure(self):
        exposures = nightly.meal_exposures([{GLUTEN: 0.5}, {GLUTEN: 0.5}])
        eaten = nightly.MealEvent(time=at(1), exposures=exposures)

        decrease = nightly.window_decreases([eaten], GI, at(0), at(48))[GLUTEN]

        assert decrease == pytest.approx(0.51, rel=REL)


class TestCase11ZeroExposure:
    """Case 11: exposure e = 0 (level 0): a = 0, no change."""

    def test_meal_strength_is_zero(self):
        assert timing.meal_strength(GI, 0.0) == 0.0

    def test_level_zero_component_has_no_exposure(self):
        assert nightly.ingredient_exposures([(GLUTEN, 3), (ONION, 1), (TRACE, 0)]) == {
            GLUTEN: 1.0,
            ONION: pytest.approx(1 / 3),
        }


def _state(log_odds, background_total=0.0, hours_observed=0.0):
    """Night state for GI only. With no background total and no hours observed, lambda_GI is 0.0093/h."""
    return nightly.NightState(
        log_odds={(component, GI): value for component, value in log_odds.items()},
        background_totals={GI: background_total},
        hours_observed=hours_observed,
    )


class TestCase12AlwaysTogetherPair:
    """Case 12: always-together pair, both q 0.04, symptoms after bread: both end equal."""

    def test_pair_stays_equal(self):
        state = _state({GLUTEN: logit(0.04), WHEAT_FRUCTANS: logit(0.04)})
        bread = meal(12, gluten=1.0, wheat_fructans=1.0)

        update = nightly.nightly_refresh(state, [bread], [gi_symptom(16), gi_symptom(20)], at(0), at(24))

        assert update.log_odds[(GLUTEN, GI)] > 0  # the symptoms outweigh tonight's decrease
        assert update.log_odds[(GLUTEN, GI)] == pytest.approx(update.log_odds[(WHEAT_FRUCTANS, GI)], abs=1e-12)


class TestCase13Background:
    """Case 13: a symptom with no suspected food before it adds about 1 to the background total B."""

    def test_symptom_with_no_meals_adds_one(self):
        state = _state({GLUTEN: logit(0.04)})

        update = nightly.nightly_refresh(state, [], [gi_symptom(16)], at(0), at(24))

        assert update.background_totals[GI] == pytest.approx(1.0, abs=1e-12)
        assert update.log_odds.get((GLUTEN, GI), 0.0) == 0.0
