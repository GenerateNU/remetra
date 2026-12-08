"""One user's nightly model v2 update, as pure math over meals and symptoms. No database access.

docs/model-v2-draft.md ("Each night") is the spec. NightlyUpdateService loads the night's logs and the stored
state, calls nightly_refresh, and stores the returned changes in one transaction.

Within a night, in this order:
1. Expected reactions. Every meal whose timing window overlaps (last_update, now] lowers each of its
   components' log-odds by its meal strength times the share of the window that fell tonight, whether or
   not a symptom happened.
2. Symptoms, earliest onset first. Each is scored once against every meal in its lookback window, using the
   confidences and background total as they stand after everything before it. All of one symptom's deltas
   are applied together, so components that are always eaten together stay equal. There are no rounds:
   order dependence within a night is accepted, as it already is across nights.
3. Exposure counts. Every meal that turned 48 h old in (last_update, now] adds 1 to n_c for each component
   it has a meaningful amount of.
"""

import math
from collections import defaultdict
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from uuid import UUID

from analysis.model_constants import (
    MAX_CONCENTRATION_LEVEL,
    MAX_LOOKBACK_HOURS,
    MEANINGFUL_EXPOSURE,
    MIN_SYMPTOM_INTENSITY,
    SYMPTOM_MERGE_HOURS,
    background_rate,
)
from analysis.timing import meal_strength, symptom_evidence, timing_density, timing_share
from models.symptom_family import MODELED_FAMILIES, SymptomFamily
from schemas.symptom_log import SymptomLogResponse

# A family confidence is keyed by (component id, symptom family)
ConfidenceKey = tuple[UUID, SymptomFamily]


@dataclass(frozen=True)
class MealEvent:
    """A meal: when it was eaten, and its exposure e_{m,c} (0 to 1) to each component in it."""

    time: datetime
    exposures: Mapping[UUID, float]


@dataclass(frozen=True)
class SymptomEvent:
    """A symptom after pre-processing: its onset and its family."""

    time: datetime
    family: SymptomFamily


@dataclass
class NightState:
    """The stored state a night starts from."""

    log_odds: dict[ConfidenceKey, float]
    background_totals: dict[SymptomFamily, float]  # B_f
    hours_observed: float  # H at the end of the night


@dataclass
class NightUpdate:
    """What a night adds to the stored state. Keys with no change are left out."""

    log_odds: dict[ConfidenceKey, float] = field(default_factory=dict)
    expected_reactions: dict[ConfidenceKey, float] = field(default_factory=dict)
    background_totals: dict[SymptomFamily, float] = field(default_factory=dict)
    exposure_counts: dict[UUID, int] = field(default_factory=dict)  # added to n_c


def _hours(delta: timedelta) -> float:
    return delta.total_seconds() / 3600.0


def _probability(log_odds: float) -> float:
    return 1.0 / (1.0 + math.exp(-log_odds))


def ingredient_exposures(levels: Iterable[tuple[UUID, int]]) -> dict[UUID, float]:
    """Exposure from one standard serving of an ingredient: level / 3 per component. Level 0 is left out.

    Portion sizes are ignored (spec open item 9): every logged ingredient counts as one standard serving.
    """
    return {component: level / MAX_CONCENTRATION_LEVEL for component, level in levels if level > 0}


def meal_exposures(ingredients: Iterable[Mapping[UUID, float]]) -> dict[UUID, float]:
    """e_{m,c}: each component's exposure summed over the meal's ingredients, capped at 1 (one full serving)."""
    totals: dict[UUID, float] = defaultdict(float)
    for exposures in ingredients:
        for component, exposure in exposures.items():
            totals[component] += exposure
    return {component: min(1.0, total) for component, total in totals.items()}


def prepare_symptoms(symptoms: Iterable[SymptomLogResponse]) -> list[SymptomEvent]:
    """Turn symptom logs into the symptoms the model scores, earliest first.

    Keeps logs with intensity >= 3 in a modeled family. Same-family logs whose onsets are within 3 hours of
    a kept symptom's onset are merged into it (bloating and cramps at 9 pm are one GI symptom). The window
    is anchored at that first onset, so a steady stream of logs still counts once every 3 hours.
    """
    kept = sorted(
        (s for s in symptoms if s.intensity >= MIN_SYMPTOM_INTENSITY and s.family in MODELED_FAMILIES),
        key=lambda s: s.timestamp,
    )
    merge_window = timedelta(hours=SYMPTOM_MERGE_HOURS)
    last_onset: dict[SymptomFamily, datetime] = {}
    events = []
    for symptom in kept:
        onset = last_onset.get(symptom.family)
        if onset is not None and symptom.timestamp - onset <= merge_window:
            continue
        last_onset[symptom.family] = symptom.timestamp
        events.append(SymptomEvent(time=symptom.timestamp, family=SymptomFamily(symptom.family)))
    return events


def window_decreases(
    meals: Iterable[MealEvent], family: SymptomFamily, last_update: datetime, now: datetime
) -> dict[UUID, float]:
    """Expected reactions per component for the part of each meal's window in (last_update, now].

    sum over meals of a_{m,c,f} * K_f(max(0, t_last - t_m), min(T_f, t_now - t_m)).
    """
    totals: dict[UUID, float] = defaultdict(float)
    for meal in meals:
        share = timing_share(family, _hours(last_update - meal.time), _hours(now - meal.time))
        if share <= 0:
            continue
        for component, exposure in meal.exposures.items():
            totals[component] += meal_strength(family, exposure) * share
    return dict(totals)


def symptom_pulls(symptom: SymptomEvent, meals: Iterable[MealEvent]) -> dict[UUID, float]:
    """P_{j,c}: how strongly each component's recent meals were pushing towards the symptom when it started.

    sum over meals in the family's lookback before the onset of a_{m,c,f} * k_f(t_j - t_m). The timing
    curve's height is used, not its share: a symptom happens at one moment.
    """
    totals: dict[UUID, float] = defaultdict(float)
    for meal in meals:
        density = timing_density(symptom.family, _hours(symptom.time - meal.time))
        if density <= 0:
            continue
        for component, exposure in meal.exposures.items():
            totals[component] += meal_strength(symptom.family, exposure) * density
    return dict(totals)


def exposure_counts(meals: Iterable[MealEvent], last_update: datetime, now: datetime) -> dict[UUID, int]:
    """What tonight adds to n_c: 1 per meal with e_{m,c} >= 0.34 that turned 48 h old in (last_update, now].

    48 h is the longest lookback (SKIN), so by then the meal has had its whole window in every family. Each meal
    is counted in exactly one night, so a catch-up night counts the same as running every night.
    """
    settled = timedelta(hours=MAX_LOOKBACK_HOURS)
    counts: dict[UUID, int] = defaultdict(int)
    for meal in meals:
        if not last_update < meal.time + settled <= now:
            continue
        for component, exposure in meal.exposures.items():
            if exposure >= MEANINGFUL_EXPOSURE:
                counts[component] += 1
    return dict(counts)


def nightly_refresh(
    state: NightState,
    meals: list[MealEvent],
    symptoms: list[SymptomEvent],
    last_update: datetime,
    now: datetime,
) -> NightUpdate:
    """Compute one night's changes to the log-odds, expected reactions, background totals and exposure counts.

    `meals` must include every meal from the longest lookback before `last_update` up to `now`. Only
    symptoms with onsets in (last_update, now] are scored. Components with no stored confidence are skipped.
    """
    update = NightUpdate()

    def current(key: ConfidenceKey) -> float:
        return state.log_odds[key] + update.log_odds.get(key, 0.0)

    for family in MODELED_FAMILIES:
        for component, amount in window_decreases(meals, family, last_update, now).items():
            key = (component, family)
            if key in state.log_odds:
                update.log_odds[key] = update.log_odds.get(key, 0.0) - amount
                update.expected_reactions[key] = update.expected_reactions.get(key, 0.0) + amount

    tonight = sorted((s for s in symptoms if last_update < s.time <= now), key=lambda s: s.time)
    for symptom in tonight:
        family = symptom.family
        pulls = {c: p for c, p in symptom_pulls(symptom, meals).items() if (c, family) in state.log_odds}
        confidences = {c: _probability(current((c, family))) for c in pulls}
        total = state.background_totals.get(family, 0.0) + update.background_totals.get(family, 0.0)
        rate = background_rate(family, total, state.hours_observed)

        evidence = symptom_evidence(pulls, confidences, rate)
        for component, delta in evidence.log_odds.items():
            key = (component, family)
            update.log_odds[key] = update.log_odds.get(key, 0.0) + delta
        update.background_totals[family] = update.background_totals.get(family, 0.0) + evidence.background_share

    stored = {component for component, _ in state.log_odds}
    update.exposure_counts = {
        component: count for component, count in exposure_counts(meals, last_update, now).items() if component in stored
    }
    return update
