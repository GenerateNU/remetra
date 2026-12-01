"""Pure math for model v2: meal strength, timing curves and evidence functions. No database access."""

import math
from dataclasses import dataclass
from uuid import UUID

from analysis.model_constants import (
    LOOKBACK_HOURS,
    REACTION_CHANCE,
    SKIN_EARLY_WEIGHT,
    TIMING_PARAMS,
)
from models.symptom_family import SymptomFamily


def _phi(x: float) -> float:
    """Standard normal CDF using math.erf."""
    return 0.5 * (1.0 + math.erf(x / math.sqrt(2.0)))


def _log_normal_pdf(delta: float, m: float, sigma: float) -> float:
    """Log-normal density g(delta; M, sigma)."""
    if delta <= 0:
        return 0.0
    z = (math.log(delta) - math.log(m)) / sigma
    return math.exp(-0.5 * z * z) / (delta * sigma * math.sqrt(2.0 * math.pi))


def _log_normal_cdf(delta: float, m: float, sigma: float) -> float:
    """Log-normal CDF G(delta; M, sigma)."""
    if delta <= 0:
        return 0.0
    return _phi((math.log(delta) - math.log(m)) / sigma)


def timing_density(family: SymptomFamily, delta: float) -> float:
    """k_f(delta): timing curve density at delta hours after eating. 0 outside (0, T_f]."""
    t_f = LOOKBACK_HOURS[family]
    if delta <= 0 or delta > t_f:
        return 0.0

    params = TIMING_PARAMS[family]
    if family == SymptomFamily.SKIN:
        m_early, s_early = params[0]
        m_late, s_late = params[1]
        numerator = SKIN_EARLY_WEIGHT * _log_normal_pdf(delta, m_early, s_early) + (
            1 - SKIN_EARLY_WEIGHT
        ) * _log_normal_pdf(delta, m_late, s_late)
        denominator = SKIN_EARLY_WEIGHT * _log_normal_cdf(t_f, m_early, s_early) + (
            1 - SKIN_EARLY_WEIGHT
        ) * _log_normal_cdf(t_f, m_late, s_late)
    else:
        m, sigma = params[0]
        numerator = _log_normal_pdf(delta, m, sigma)
        denominator = _log_normal_cdf(t_f, m, sigma)

    if denominator == 0:
        return 0.0
    return numerator / denominator


def timing_share(family: SymptomFamily, a: float, b: float) -> float:
    """K_f(a, b): share of the timing curve between a and b hours after eating."""
    t_f = LOOKBACK_HOURS[family]
    a = max(0.0, a)
    b = min(float(t_f), b)
    if a >= b:
        return 0.0

    params = TIMING_PARAMS[family]
    if family == SymptomFamily.SKIN:
        m_early, s_early = params[0]
        m_late, s_late = params[1]
        numerator = SKIN_EARLY_WEIGHT * (
            _log_normal_cdf(b, m_early, s_early) - _log_normal_cdf(a, m_early, s_early)
        ) + (1 - SKIN_EARLY_WEIGHT) * (_log_normal_cdf(b, m_late, s_late) - _log_normal_cdf(a, m_late, s_late))
        denominator = SKIN_EARLY_WEIGHT * _log_normal_cdf(t_f, m_early, s_early) + (
            1 - SKIN_EARLY_WEIGHT
        ) * _log_normal_cdf(t_f, m_late, s_late)
    else:
        m, sigma = params[0]
        numerator = _log_normal_cdf(b, m, sigma) - _log_normal_cdf(a, m, sigma)
        denominator = _log_normal_cdf(t_f, m, sigma)

    if denominator == 0:
        return 0.0
    return numerator / denominator


def meal_strength(family: SymptomFamily, exposure: float) -> float:
    """a_{m,c,f} = -ln(1 - s_f * e_{m,c}): the log-odds penalty for a meal whose whole window passes quietly.

    If the component is a real trigger, the chance its meal causes no family reaction is 1 - s_f * e, so a
    quiet window multiplies its odds by (1 - s_f * e), taking a off the log-odds. Spread over the timing
    curve (a * k_f(delta)), the same number is the trigger's reaction rate after the meal, which the pulls
    use. `exposure` is the meal's exposure to the component, capped at 1.
    """
    if not 0 <= exposure <= 1:
        raise ValueError(f"exposure must be between 0 and 1, got {exposure}")
    return -math.log(1 - REACTION_CHANCE[family] * exposure)


@dataclass(frozen=True)
class SymptomEvidence:
    """What one symptom adds: log-odds per component, and the background's share of the symptom."""

    log_odds: dict[UUID, float]  # ln(1 + P_c / O_c) for each component with a pull
    background_share: float  # lambda_f / S: added to the background total B_f


def symptom_evidence(
    pulls: dict[UUID, float],
    confidences: dict[UUID, float],
    background_rate: float,
) -> SymptomEvidence:
    """Score one symptom against every component that pulls towards it.

    S = lambda_f + sum(q_c * P_c), O_c = S - q_c * P_c, delta_l_c = ln(1 + P_c / O_c). A component's own
    confidence is not in its ratio, and every delta comes from the same confidences, so components with the
    same pull get the same delta. The background share lambda_f / S uses the same S.
    """
    total = background_rate + sum(confidences.get(c, 0.0) * p for c, p in pulls.items())

    deltas: dict[UUID, float] = {}
    for c, p_c in pulls.items():
        others = total - confidences.get(c, 0.0) * p_c
        if p_c > 0 and others > 0:
            deltas[c] = math.log1p(p_c / others)
    share = background_rate / total if total > 0 else 0.0
    return SymptomEvidence(log_odds=deltas, background_share=share)
