"""Meal choice, as a pure function: type and components for each case in the ticket."""

from services.meal_selector import MEAL_SIZE, MealType, SelectorComponent, SymptomSignal, select_meal


def component(slug, q, n=0, rechecks=0, excluded=False):
    return SelectorComponent(
        id=slug,
        slug=slug,
        display_name=slug,
        definition=f"{slug} definition",
        q=q,
        n=n,
        rechecks_completed=rechecks,
        excluded=excluded,
    )


def symptom(family, intensity):
    return SymptomSignal(family=family, intensity=intensity)


def slugs(selection):
    return [chosen.component.slug for chosen in selection.components]


def test_case_1_intense_symptom_is_rest():
    """A symptom of intensity 8 selects rest, and nothing above Q_c 0.15 is included."""
    selection = select_meal(
        [component("rice", 0.05), component("gluten", 0.50), component("oats", 0.10)],
        [symptom("gi", 8)],
    )

    assert selection.meal_type is MealType.REST
    assert selection.target_id is None
    assert slugs(selection) == ["rice", "oats"]
    assert all(chosen.component.q <= 0.15 for chosen in selection.components)
    assert all(chosen.min_exposure is None for chosen in selection.components)


def test_case_2_two_families_is_rest():
    """GI and SKIN at intensity 4, neither severe on its own, still select rest."""
    selection = select_meal(
        [component("rice", 0.04), component("gluten", 0.40)],
        [symptom("gi", 4), symptom("skin", 4)],
    )

    assert selection.meal_type is MealType.REST
    assert slugs(selection) == ["rice"]
    assert all(chosen.component.q <= 0.15 for chosen in selection.components)


def test_case_3_recheck_targets_the_highest_eligible():
    """Q 0.65 with no completed re-checks is the target. Fillers are the lowest Q_c at or under 0.15."""
    fillers = [component(f"safe-{i}", q) for i, q in enumerate((0.01, 0.02, 0.03, 0.04, 0.14))]
    selection = select_meal(
        [component("target", 0.65), component("mild", 0.20), *fillers],
        [],
    )

    assert selection.meal_type is MealType.RECHECK
    assert selection.target_id == "target"
    assert slugs(selection) == ["target", "safe-0", "safe-1", "safe-2"]
    assert selection.components[0].min_exposure == 0.67
    assert all(chosen.min_exposure is None for chosen in selection.components[1:])
    assert all(chosen.component.q <= 0.15 for chosen in selection.components[1:])


def test_case_4_two_completed_rechecks_falls_through_to_explore():
    """The same component with 2 completed re-checks is not a re-check target."""
    watched = component("watched", 0.65, rechecks=2)
    selection = select_meal([watched, component("rice", 0.05)], [])

    assert selection.meal_type is MealType.EXPLORE
    assert selection.target_id is None
    assert "watched" in slugs(selection)
    assert all(chosen.min_exposure == 0.34 for chosen in selection.components)


def test_case_5_confirmed_trigger_is_never_returned():
    """Q 0.92 with a completed re-check is filtered out, including as a re-check target."""
    confirmed = component("confirmed", 0.92, rechecks=1)
    selection = select_meal([confirmed, component("rice", 0.05)], [])

    assert "confirmed" not in slugs(selection)
    assert selection.target_id is None
    assert selection.meal_type is MealType.EXPLORE


def test_case_6_explore_includes_only_the_lower_raised_component():
    """Several untested components, two of them at Q 0.40 and 0.35: only the lower one is included."""
    untested = [component(f"safe-{i}", 0.05 + i * 0.01) for i in range(5)]
    selection = select_meal([*untested, component("higher", 0.40), component("lower", 0.35)], [])

    assert selection.meal_type is MealType.EXPLORE
    assert "lower" in slugs(selection)
    assert "higher" not in slugs(selection)
    raised = [chosen for chosen in selection.components if chosen.component.q >= 0.30]
    assert [chosen.component.slug for chosen in raised] == ["lower"]


def test_case_7_lowest_exposure_count_is_ranked_first():
    """Among explore components, n_c 0 comes before 2 and 5."""
    selection = select_meal(
        [component("often", 0.10, n=5), component("new", 0.10, n=0), component("some", 0.10, n=2)],
        [],
    )

    assert selection.meal_type is MealType.EXPLORE
    assert slugs(selection) == ["new", "some", "often"]


def test_case_8_excluded_component_is_never_targeted():
    """An excluded component is dropped before re-check, even when its Q_c would win."""
    selection = select_meal(
        [component("avoided", 0.70, excluded=True), component("rice", 0.05)],
        [],
    )

    assert "avoided" not in slugs(selection)
    assert selection.target_id is None
    assert selection.meal_type is MealType.EXPLORE


def test_case_9_intense_symptom_beats_a_recheck_candidate():
    """Intensity 7 selects rest, so a component at Q 0.70 is not the target and is not included."""
    selection = select_meal(
        [component("suspect", 0.70), component("rice", 0.05), component("oats", 0.08)],
        [symptom("head", 7)],
    )

    assert selection.meal_type is MealType.REST
    assert selection.target_id is None
    assert "suspect" not in slugs(selection)
    assert slugs(selection) == ["rice", "oats"]


def test_equal_q_breaks_to_the_earlier_slug():
    """Rest orders equal confidences by slug. The re-check target does the same when Q_c ties."""
    rest = select_meal(
        [component("b-food", 0.05), component("a-food", 0.05)],
        [symptom("gi", 8)],
    )
    recheck = select_meal([component("b-food", 0.70), component("a-food", 0.70)], [])

    assert slugs(rest) == ["a-food", "b-food"]
    assert recheck.target_id == "a-food"


def test_fewer_than_a_full_plate_returns_a_short_list():
    """Eligible components are not padded out to MEAL_SIZE."""
    selection = select_meal([component("rice", 0.05)], [symptom("gi", 9)])

    assert slugs(selection) == ["rice"]
    assert len(selection.components) < MEAL_SIZE


def test_other_family_does_not_force_rest():
    """OTHER and a single mild modeled symptom leave the choice at explore or re-check."""
    selection = select_meal(
        [component("rice", 0.05)],
        [symptom("other", 9), symptom("gi", 3)],
    )

    assert selection.meal_type is MealType.EXPLORE


def test_allergy_like_or_red_flag_symptom_forces_rest():
    """A safety signal selects rest at any intensity, even with a re-check candidate waiting."""
    selection = select_meal(
        [component("suspect", 0.70), component("rice", 0.05)],
        [SymptomSignal(family="other", intensity=2, safety=True)],
    )

    assert selection.meal_type is MealType.REST
    assert selection.target_id is None
    assert slugs(selection) == ["rice"]


def test_high_q_without_a_recheck_is_still_a_target():
    """Q 0.92 is a confirmed trigger only after a completed re-check. With none, it is the target."""
    selection = select_meal([component("unsure", 0.92, rechecks=0), component("rice", 0.05)], [])

    assert selection.meal_type is MealType.RECHECK
    assert selection.target_id == "unsure"
