"""Unit tests for analysis.nightly_refresh: one user's nightly update, as pure math over meals and symptoms.

The hand-derived GI cases are in test_model_v2_cases.py. These tests cover symptom pre-processing, which
meals and hours each step reads, and the order of updates within a night. Expected values are literals
worked out by hand (checked with a standalone script that uses only math.erf), never computed with the code
under test.

Constants: s_GI = 0.40, s_SKIN = 0.30, lambda_GI = -ln(0.8) / 24 = 0.0093/h, GI timing median 4 h, sigma 0.8.
"""

import math
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest

from analysis import nightly_refresh as nightly
from models.symptom_family import SymptomFamily
from schemas.symptom_log import SymptomLogResponse, SymptomRouteType

GI = SymptomFamily.GI
SKIN = SymptomFamily.SKIN
HEAD = SymptomFamily.HEAD

MIDNIGHT = datetime(2026, 1, 5, tzinfo=timezone.utc)
GLUTEN = uuid4()
ONION = uuid4()


def at(hours: float) -> datetime:
    return MIDNIGHT + timedelta(hours=hours)


def logit(q: float) -> float:
    return math.log(q / (1 - q))


def meal(hours: float, gluten: float = 0.0, onion: float = 0.0) -> "nightly.MealEvent":
    exposures = {GLUTEN: gluten, ONION: onion}
    return nightly.MealEvent(time=at(hours), exposures={c: e for c, e in exposures.items() if e})


def symptom(hours: float, family: SymptomFamily = GI) -> "nightly.SymptomEvent":
    return nightly.SymptomEvent(time=at(hours), family=family)


def symptom_log(hours: float, family: SymptomFamily | None = GI, intensity: int = 5) -> SymptomLogResponse:
    return SymptomLogResponse(
        id=uuid4(),
        symptom_id=uuid4(),
        username="test_user",
        intensity=intensity,
        timestamp=at(hours),
        created_at=at(hours) + timedelta(minutes=3),  # logged after onset; onset is what counts
        family=family,
        route=SymptomRouteType.MODEL,
    )


def onsets(events) -> list[tuple[datetime, SymptomFamily]]:
    return [(event.time, event.family) for event in events]


def state(gluten_q: float = 0.04, onion_q: float = 0.04, background_total: float = 0.0, hours: float = 0.0):
    """Gluten and onion in every family. With B = 0 and H = 0, lambda is each family's starting rate."""
    return nightly.NightState(
        log_odds={
            (component, family): logit(q)
            for component, q in ((GLUTEN, gluten_q), (ONION, onion_q))
            for family in (GI, SKIN, HEAD)
        },
        background_totals={GI: background_total, SKIN: 0.0, HEAD: 0.0},
        hours_observed=hours,
    )


class TestPrepareSymptoms:
    """Keep symptoms with intensity >= 3 in a modeled family; merge same-family onsets within 3 h."""

    def test_drops_intensity_below_three(self):
        events = nightly.prepare_symptoms([symptom_log(1, intensity=2), symptom_log(10, intensity=3)])

        assert onsets(events) == [(at(10), GI)]

    @pytest.mark.parametrize("family", [SymptomFamily.OTHER, None])
    def test_drops_symptoms_with_no_modeled_family(self, family):
        assert nightly.prepare_symptoms([symptom_log(1, family=family)]) == []

    def test_merges_same_family_into_earliest_onset(self):
        events = nightly.prepare_symptoms([symptom_log(2.5), symptom_log(1), symptom_log(2)])

        assert onsets(events) == [(at(1), GI)]

    def test_exactly_three_hours_apart_merge(self):
        events = nightly.prepare_symptoms([symptom_log(1), symptom_log(4)])

        assert onsets(events) == [(at(1), GI)]

    def test_just_over_three_hours_apart_stay_separate(self):
        events = nightly.prepare_symptoms([symptom_log(1), symptom_log(4 + 1 / 3600)])

        assert len(events) == 2

    def test_merge_window_is_anchored_at_the_first_onset(self):
        """0 h and 2 h merge; 4 h is more than 3 h after the merged onset, so it starts a new symptom."""
        events = nightly.prepare_symptoms([symptom_log(0), symptom_log(2), symptom_log(4)])

        assert onsets(events) == [(at(0), GI), (at(4), GI)]

    def test_other_families_are_not_merged(self):
        events = nightly.prepare_symptoms([symptom_log(1, GI), symptom_log(1.5, SKIN), symptom_log(2, HEAD)])

        assert onsets(events) == [(at(1), GI), (at(1.5), SKIN), (at(2), HEAD)]

    def test_low_intensity_symptom_does_not_start_a_merge(self):
        """Filtered before merging: the intensity-2 log at 0 h can't absorb the one at 2.5 h."""
        events = nightly.prepare_symptoms([symptom_log(0, intensity=2), symptom_log(2.5), symptom_log(5)])

        assert onsets(events) == [(at(2.5), GI)]

    def test_returned_in_chronological_order(self):
        events = nightly.prepare_symptoms([symptom_log(20, SKIN), symptom_log(5, HEAD), symptom_log(12, GI)])

        assert [event.time for event in events] == [at(5), at(12), at(20)]

    def test_non_utc_offsets_compare_by_instant(self):
        """09:00-05:00 is 14:00 UTC, two hours after a 12:00 UTC symptom: one symptom."""
        eastern = timezone(timedelta(hours=-5))
        later = symptom_log(0).model_copy(update={"timestamp": (MIDNIGHT + timedelta(hours=14)).astimezone(eastern)})

        events = nightly.prepare_symptoms([symptom_log(12), later])

        assert onsets(events) == [(at(12), GI)]


class TestMealExposures:
    def test_components_from_different_ingredients_are_kept_apart(self):
        exposures = nightly.meal_exposures([{GLUTEN: 1.0}, {ONION: 1 / 3}])

        assert exposures == {GLUTEN: 1.0, ONION: pytest.approx(1 / 3)}

    def test_no_ingredients_no_exposure(self):
        assert nightly.meal_exposures([]) == {}


class TestWindowDecreases:
    """Each night takes the part of each meal's timing curve that fell between the last update and now."""

    def test_window_that_ended_before_last_update_takes_nothing(self):
        decreases = nightly.window_decreases([meal(-40, gluten=1.0)], GI, at(0), at(24))

        assert decreases.get(GLUTEN, 0.0) == 0.0

    def test_meal_after_now_takes_nothing(self):
        decreases = nightly.window_decreases([meal(25, gluten=1.0)], GI, at(0), at(24))

        assert decreases.get(GLUTEN, 0.0) == 0.0

    def test_meals_add_up(self):
        """Two full GI windows inside one long night: 2 x 0.51."""
        decreases = nightly.window_decreases([meal(1, gluten=1.0), meal(2, gluten=1.0)], GI, at(0), at(48))

        assert decreases[GLUTEN] == pytest.approx(1.0217, rel=1e-3)

    def test_skin_window_spread_over_three_nights_adds_to_one_meal_strength(self):
        """A noon meal's 48 h SKIN window spans three nightly runs; together they take a = -ln(0.7) = 0.357."""
        eaten = [meal(12, gluten=1.0)]

        nights = [nightly.window_decreases(eaten, SKIN, at(24 * n), at(24 * (n + 1))) for n in range(3)]

        assert all(night[GLUTEN] > 0 for night in nights)
        assert sum(night[GLUTEN] for night in nights) == pytest.approx(0.3567, rel=1e-3)


class TestSymptomPulls:
    def test_pulls_add_up_across_meals(self):
        """Meals 4 h and 8 h before: P = 0.511 x (k(4) + k(8)) = 0.511 x (0.1250 + 0.0430) = 0.0858/h."""
        pulls = nightly.symptom_pulls(symptom(20), [meal(16, gluten=1.0), meal(12, gluten=1.0)])

        assert pulls[GLUTEN] == pytest.approx(0.0858, rel=1e-3)

    def test_meal_at_or_after_onset_has_no_pull(self):
        pulls = nightly.symptom_pulls(symptom(20), [meal(20, gluten=1.0), meal(21, onion=1.0)])

        assert pulls.get(GLUTEN, 0.0) == 0.0
        assert pulls.get(ONION, 0.0) == 0.0

    @pytest.mark.parametrize(
        "family, hours_before, linked",
        [(GI, 36, True), (GI, 36.01, False), (HEAD, 36.01, False), (SKIN, 48, True), (SKIN, 48.01, False)],
    )
    def test_lookback_boundaries(self, family, hours_before, linked):
        pulls = nightly.symptom_pulls(symptom(60, family), [meal(60 - hours_before, gluten=1.0)])

        assert (pulls.get(GLUTEN, 0.0) > 0) is linked

    def test_meal_40_hours_before_explains_only_skin(self):
        eaten = [meal(0, gluten=1.0)]

        assert nightly.symptom_pulls(symptom(40, SKIN), eaten)[GLUTEN] > 0
        assert nightly.symptom_pulls(symptom(40, GI), eaten).get(GLUTEN, 0.0) == 0.0


class TestExposureCounts:
    """n_c: 1 for each meal with e >= 0.34 that turned 48 h old in (last update, now]."""

    @pytest.mark.parametrize(
        "eaten_at, counted",
        [(-48, False), (-47.99, True), (-30, True), (-24, True), (-23.99, False), (2, False)],
    )
    def test_counts_meals_that_turned_48_hours_old_tonight(self, eaten_at, counted):
        """A meal at -48 h turned 48 h old at the last update, so the previous night counted it."""
        counts = nightly.exposure_counts([meal(eaten_at, gluten=1.0)], at(0), at(24))

        assert counts.get(GLUTEN, 0) == (1 if counted else 0)

    @pytest.mark.parametrize("exposure, counted", [(1 / 3, 0), (0.34, 1), (2 / 3, 1), (1.0, 1)])
    def test_only_meaningful_amounts_count(self, exposure, counted):
        """Level 1 alone is e = 0.33, below the 0.34 line."""
        counts = nightly.exposure_counts([meal(-30, gluten=exposure)], at(0), at(24))

        assert counts.get(GLUTEN, 0) == counted

    def test_each_meal_counts_once_per_component(self):
        counts = nightly.exposure_counts(
            [meal(-40, gluten=1.0, onion=0.5), meal(-30, gluten=1.0), meal(-20, gluten=1.0)], at(0), at(24)
        )

        assert counts == {GLUTEN: 2, ONION: 1}

    def test_nightly_refresh_returns_the_counts(self):
        update = nightly.nightly_refresh(state(), [meal(-30, gluten=1.0, onion=0.2)], [], at(0), at(24))

        assert update.exposure_counts == {GLUTEN: 1}

    def test_nightly_refresh_skips_components_without_a_confidence(self):
        unknown = uuid4()
        eaten = nightly.MealEvent(time=at(-30), exposures={unknown: 1.0, GLUTEN: 1.0})

        update = nightly.nightly_refresh(state(), [eaten], [], at(0), at(24))

        assert update.exposure_counts == {GLUTEN: 1}


class TestNightlyRefresh:
    def test_decreases_are_applied_before_symptoms(self):
        """Bread + onion at noon (gluten q 0.04, onion q 0.8), GI symptom at 16:00, nightly run at midnight.

        Tonight takes 0.4689 off both first, leaving q 0.0254 and 0.7145. Then the symptom gives gluten a
        ratio of 2.163 and onion 6.849 (2.06 and 6.4 if it were scored at the starting confidences).
        """
        update = nightly.nightly_refresh(
            state(gluten_q=0.04, onion_q=0.8), [meal(12, gluten=1.0, onion=1.0)], [symptom(16)], at(0), at(24)
        )

        assert update.expected_reactions[(GLUTEN, GI)] == pytest.approx(0.4689, rel=1e-3)
        assert math.exp(update.log_odds[(GLUTEN, GI)] + 0.4689) == pytest.approx(2.163, rel=1e-3)
        assert math.exp(update.log_odds[(ONION, GI)] + 0.4689) == pytest.approx(6.849, rel=1e-3)

    def test_background_share_uses_the_same_total_rate(self):
        """Same night: B grows by lambda / S = 0.0093 / (0.0093 + 0.0254 x 0.0639 + 0.7145 x 0.0639) = 0.164."""
        update = nightly.nightly_refresh(
            state(gluten_q=0.04, onion_q=0.8), [meal(12, gluten=1.0, onion=1.0)], [symptom(16)], at(0), at(24)
        )

        assert update.background_totals[GI] == pytest.approx(0.1644, rel=1e-3)

    def test_symptoms_are_processed_in_time_order(self):
        """Gluten + onion at noon, both q 0.04; GI symptoms at 16:00 and 20:00, passed in reverse order.

        After tonight's 0.4689 the 16:00 symptom gives both a ratio of 6.849 and adds 0.741 to B, so lambda
        rises to (0.741 + 1.562) / 168 = 0.0137/h. The 20:00 symptom is scored from those raised values:
        ratio 2.288, so gluten ends at log-odds -0.8951 and B at 1.4146. (20:00 first would give -1.0253;
        scoring both from the same starting values would give -0.5514.)
        """
        update = nightly.nightly_refresh(
            state(), [meal(12, gluten=1.0, onion=1.0)], [symptom(20), symptom(16)], at(0), at(24)
        )

        assert logit(0.04) + update.log_odds[(GLUTEN, GI)] == pytest.approx(-0.8951, abs=1e-3)
        assert update.log_odds[(ONION, GI)] == pytest.approx(update.log_odds[(GLUTEN, GI)], abs=1e-12)
        assert update.background_totals[GI] == pytest.approx(1.4146, rel=1e-3)

    def test_symptom_changes_only_its_own_family(self):
        """SKIN and HEAD get tonight's decreases but no evidence from a GI symptom."""
        update = nightly.nightly_refresh(state(), [meal(12, gluten=1.0)], [symptom(16)], at(0), at(24))

        assert update.log_odds[(GLUTEN, GI)] > 0
        for family in (SKIN, HEAD):
            assert update.log_odds[(GLUTEN, family)] == pytest.approx(-update.expected_reactions[(GLUTEN, family)])
            assert update.background_totals.get(family, 0.0) == 0.0

    @pytest.mark.parametrize("hours", [0, 24.5])
    def test_symptoms_outside_the_night_are_skipped(self, hours):
        """Only onsets in (last update, now] count: one at the last update belonged to the previous night."""
        update = nightly.nightly_refresh(state(), [], [symptom(hours)], at(0), at(24))

        assert update.background_totals.get(GI, 0.0) == 0.0

    def test_components_without_a_confidence_are_ignored(self):
        """A component the user has no confidence row for (e.g. added to the taxonomy later) is skipped."""
        unknown = uuid4()
        eaten = nightly.MealEvent(time=at(12), exposures={unknown: 1.0, GLUTEN: 1.0})

        update = nightly.nightly_refresh(state(), [eaten], [symptom(16)], at(0), at(24))

        assert all(component != unknown for component, _ in update.log_odds)
        assert all(component != unknown for component, _ in update.expected_reactions)

    def test_quiet_night_with_no_meals_changes_nothing(self):
        update = nightly.nightly_refresh(state(), [], [], at(0), at(24))

        assert not any(update.log_odds.values())
        assert not any(update.expected_reactions.values())
        assert not any(update.background_totals.values())
