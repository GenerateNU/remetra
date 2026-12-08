"""Choose a meal type and a small set of components. No database access.

The nightly job loads confidences, exposure counts and recent symptoms, then calls select_meal.
"""

from dataclasses import dataclass
from enum import StrEnum

from models.symptom_family import MODELED_FAMILIES

MEAL_SIZE = 4

REST_Q_MAX = 0.15
REST_INTENSITY = 7
RECHECK_Q_MIN = 0.60
RECHECK_LIMIT = 2  # a component with this many completed re-checks is no longer a target
RECHECK_E_MIN = 0.67
EXPLORE_Q_RAISED = 0.30
MEANINGFUL_E = 0.34  # e at or above this is a meaningful amount
CONFIRMED_Q_MIN = 0.90


class MealType(StrEnum):
    """Why this dinner was chosen."""

    REST = "rest"
    RECHECK = "recheck"
    EXPLORE = "explore"


@dataclass(frozen=True)
class SelectorComponent:
    """One component, as the selector sees it. id is a string so callers can pass a UUID or a slug."""

    id: str
    slug: str
    display_name: str
    definition: str
    q: float
    n: int
    rechecks_completed: int = 0
    excluded: bool = False


@dataclass(frozen=True)
class SymptomSignal:
    """A symptom already limited to the past 24 hours.

    safety is True for a red-flag or allergy-like symptom. It forces a rest dinner whatever its family or intensity.
    """

    family: str
    intensity: int
    safety: bool = False


@dataclass(frozen=True)
class ChosenComponent:
    """A component placed in the meal, and the exposure the recipe should aim for.

    min_exposure is None for rest components and re-check fillers: they are in the meal, with no minimum.
    """

    component: SelectorComponent
    min_exposure: float | None


@dataclass(frozen=True)
class MealSelection:
    """The type, the ordered components, and the re-check target when there is one."""

    meal_type: MealType
    components: list[ChosenComponent]
    target_id: str | None


def select_meal(components: list[SelectorComponent], symptoms: list[SymptomSignal]) -> MealSelection:
    """Pick the meal type and up to MEAL_SIZE components.

    Hard filters first: drop exclusions and confirmed triggers (Q_c >= 0.90 with a completed re-check).
    Then rest, re-check, or explore, in that order. Ties break to the lower Q_c, then the earlier slug.
    """
    eligible = [component for component in components if not component.excluded and not _is_confirmed(component)]

    if _needs_rest(symptoms):
        chosen = _lowest_q([component for component in eligible if component.q <= REST_Q_MAX])[:MEAL_SIZE]
        return MealSelection(MealType.REST, [_chosen(component, None) for component in chosen], None)

    targets = [
        component
        for component in eligible
        if component.q >= RECHECK_Q_MIN and component.rechecks_completed < RECHECK_LIMIT
    ]
    if targets:
        target = min(targets, key=lambda component: (-component.q, component.slug))
        fillers = _lowest_q(
            [component for component in eligible if component.q <= REST_Q_MAX and component.id != target.id]
        )[: MEAL_SIZE - 1]
        chosen = [_chosen(target, RECHECK_E_MIN), *[_chosen(component, None) for component in fillers]]
        return MealSelection(MealType.RECHECK, chosen, target.id)

    raised = [component for component in eligible if component.q >= EXPLORE_Q_RAISED]
    safe = [component for component in eligible if component.q < EXPLORE_Q_RAISED]
    seats: list[SelectorComponent] = []
    if raised:
        seats.append(min(raised, key=lambda component: (component.n, component.q, component.slug)))
    room = MEAL_SIZE - len(seats)
    seats.extend(sorted(safe, key=lambda component: (component.n, component.q, component.slug))[:room])
    ordered = sorted(seats, key=lambda component: (component.n, component.q, component.slug))
    return MealSelection(MealType.EXPLORE, [_chosen(component, MEANINGFUL_E) for component in ordered], None)


def _is_confirmed(component: SelectorComponent) -> bool:
    """A likely trigger: Q_c at least 0.90 and at least one completed re-check."""
    return component.q >= CONFIRMED_Q_MIN and component.rechecks_completed >= 1


def _needs_rest(symptoms: list[SymptomSignal]) -> bool:
    """Rest when any red-flag or allergy-like symptom appears, a modeled-family symptom is intensity 7 or more,
    or two modeled families appear. OTHER symptoms do not count.
    """
    if any(symptom.safety for symptom in symptoms):
        return True
    counted = [symptom for symptom in symptoms if symptom.family in MODELED_FAMILIES]
    if any(symptom.intensity >= REST_INTENSITY for symptom in counted):
        return True
    return len({symptom.family for symptom in counted}) >= 2


def _lowest_q(components: list[SelectorComponent]) -> list[SelectorComponent]:
    """Lowest Q_c first. Equal Q_c breaks to the earlier slug."""
    return sorted(components, key=lambda component: (component.q, component.slug))


def _chosen(component: SelectorComponent, min_exposure: float | None) -> ChosenComponent:
    return ChosenComponent(component=component, min_exposure=min_exposure)
