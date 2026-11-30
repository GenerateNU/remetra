# Model v2: implementation gaps (PR #172)

Gaps between the current implementation in PR #172 (`feat/increase-and-decrease-family-confidences`) and
the intended algorithm ([model-v2-draft.md](../model-v2-draft.md), [model-v2-overview.md](../model-v2-overview.md)).
Plan: fix these test-first. Write the hand-derived cases at the bottom as failing tests with mock users,
then implement.

**Status:** gaps 1–4, 6 and 7 are resolved on `feat/model-v2-nightly-update`. Gap 5 is kept on purpose
(open item 9). Failing tests: `b1465e9` (the 13 cases), `5d61266` (edge cases), `1288c18` (gap 7).

## Gaps

### 1. Evidence is scored per ingredient, not per meal window
`FamilyConfidenceService.apply_symptom_evidence` and `apply_expected_reactions` take a single
`ingredient_id`. `_component_exposures` only looks at that one ingredient, and the nightly job is meant to
call them once per ingredient. This causes three problems:

- **No blame sharing across ingredients.** S and O_c only include the components of the ingredient in the
  current call. Bread (gluten, q = 0.04) and onion (q = 0.8) in the same meal should give gluten a
  likelihood ratio of ≈ 2.06 and onion ≈ 6.4. Today both get ≈ 7.88, as if each were eaten alone.
- **Shared components are counted twice.** Bread and pasta in one meal give gluten two increases and two
  decreases. Exposure should be summed across ingredients and capped at 1 *per meal*, then turned into a
  single meal strength.
- **Pulls aren't summed across meals.** A symptom takes a single `hours_elapsed`, but the pull should sum
  `a × k(δ)` over every meal in the lookback window, each with its own delay.

**Fix:** score each symptom once against all meals in its lookback window. Within a meal, sum exposures
and cap them at 1. Across meals, sum pulls. Build S from every component in the window. Apply decreases
per meal, not per ingredient.

**Resolved** in `d27548a`. `analysis/nightly_refresh.py` scores each symptom once against every meal in
its lookback (`symptom_pulls`), builds S from every component in the window, and applies decreases per meal
(`window_decreases`). `NightlyUpdateService` treats food logs with the same timestamp as one meal. The
per-ingredient service methods are removed.

### 2. The background total B is never updated
`FamilyConfidenceRepository.add_background_total` exists, but nothing calls it, so B stays at 0. H
(`hours_observed`) grows with wall-clock time from `user.created_at`, so
λ = (0 + λ₀ × 168) / (H + 168) decays toward 0 whatever the user logs. After about 3 months, λ_GI ≈ 0.00066/h
instead of ≈ 0.0093/h, and a well-timed GI symptom after a lone full serving gives a likelihood ratio of
≈ 98 instead of ≈ 7.9. Every symptom would over-incriminate the foods before it.

**Fix:** for every symptom processed, add λ_f / S_j to B_f, using the same S as that symptom's update.

**Resolved** in `d27548a`. `timing.symptom_evidence` returns λ/S alongside the evidence, from the same S,
and the nightly update adds it to B in the same transaction. λ uses H at the end of the night, as the spec's
λ does (H + (t_now − t_last)).

### 3. There's no nightly orchestration yet, and the update order is undefined
Decision: no damped rounds. The nightly job processes symptoms in **chronological order** (earliest to
latest). Requirements for the job:
- Apply tonight's expected-reaction decreases first (the spec's ℓ_base), then symptom evidence.
- Within one symptom, update every component at once, from the confidences as they stand at that point
  in the night, so always-together pairs (gluten / wheat fructans) stay equal.
- Update B with each symptom (gap 2).
- Record this deviation from the spec's rounds in `model-v2-draft.md`.

**Resolved** in `d27548a` (`NightlyUpdateService.run_user_night`, one transaction per user's night,
tracked by `UserModelRun.last_update`) and `a7c7af3` (spec records the chronological order and why).

### 4. Symptom pre-processing is left to the caller
`apply_symptom_evidence` never sees intensity, so it can't filter. The nightly job must:
- keep only symptoms with intensity ≥ 3
- merge same-family symptoms within 3 hours into one symptom

**Resolved** in `d27548a` (`nightly_refresh.prepare_symptoms`). The 3 h window is anchored at the first
onset, and merging happens within one night's symptoms only.

### 5. Dose is capped at one serving, and portion sizes are ignored
Exposure is `level / 3` with no `g_i / g_serv` factor, because `food_log.quantity` is optional free text.
Kept for now; documented as open item 9 in `model-v2-draft.md`.

**Kept on purpose.** Every logged ingredient counts as one standard serving; `food_log.quantity` is ignored.

### 6. Misleading docstring for meal strength
`timing.meal_strength` says "Expected number of family reactions." A clearer description: the log-odds
penalty for a full quiet window (odds × (1 − s·e)), which also serves as the trigger's reaction rate
when it's spread over the timing curve.

**Resolved** in `f0a6035`.

### 7. Exposure count n_c is not stored
The spec adds 1 to n_c for each meal with e ≥ 0.34 that reached 48 h old during the night (used by
explore scores and the "Looks fine" label). No table holds a per-user, per-component count since
`UserComponentState` was removed (#181), so the nightly update doesn't track it yet.

**Fix:** replace `user_family_confidences` (one row per user, component and family) with one row per user
and component, which also gives n_c a home:

| Column | |
|---|---|
| `username`, `component_id` | unique together; per user, so not on the shared taxonomy `components` table |
| `gi_log_odds`, `skin_log_odds`, `head_log_odds` | the three family confidences |
| `gi_expected_reactions`, `skin_expected_reactions`, `head_expected_reactions` | R, also per family |
| `exposure_count` | n_c |

This replaces the long table rather than sitting beside it, so nothing is stored twice (the reason
`UserComponentState` was removed in #181). Q_c then comes from a single row. The cost is that families
become column names: the repository has to map rows to and from the `(component, family)` keys the
nightly math uses, and a new family would need a schema change. `user_background_totals` stays as it is.
The nightly update then adds 1 to n_c for each meal with e ≥ 0.34 that turned 48 h old in (t_last, t_now],
in the same transaction as the rest of the night.

**Resolved** in `3e2f99e`. The table is `user_component_confidences`. `FAMILY_COLUMNS` in
`models/user_component_confidence.py` is the only place a family's column names appear, so a new family is
one entry there plus its columns (and a schema reset, as the long table's `family` CHECK constraint needed).
`FamilyConfidenceRepository` maps rows to and from `(component, family)` keys, and the nightly math is unchanged
apart from `nightly_refresh.exposure_counts`. The 48 h is the longest lookback (`MAX_LOOKBACK_HOURS`), so the
meals the night already loads cover every meal that can turn 48 h old in it. The old table's rows are not
copied: `drop_all_tables` drops it, the startup schema check warns while it is still there, and a user with no
rows in the new table starts again from their onboarding values at their next nightly run.

## Hand-derived test cases (GI family)

Tests: `backend/tests/test_model_v2_cases.py` (pure math) and
`backend/tests/integration/test_nightly_update_cases.py` (nightly scenarios with a mock user). They compare
with these values at rel = 0.02, except case 3's next-night penalty, which is 0.0419 (the table's 0.04 is
5% off at that precision). Case 10 is also tested with whole levels (1 + 2 → e = 1, a = 0.51, not 0.453),
since levels can't make a half serving.

Constants: s = 0.40, λ_GI ≈ 0.0093/h (20%/day), timing median 4 h, σ 0.8, T = 36 h, starting q = 0.04
(log-odds −3.18).

| # | Scenario | Expected |
|---|---|---|
| 1 | Full serving (e = 1), whole window passes | a ≈ 0.51; odds × 0.6; q 0.04 → ≈ 0.0244 |
| 2 | Same, starting from q = 0.90 | q → ≈ 0.84 |
| 3 | Meal at noon, nightly run at midnight | K(0, 12) ≈ 0.92 → penalty ≈ 0.47 tonight, ≈ 0.0419 next night |
| 4 | Full serving alone, GI symptom at 4 h | k(4) ≈ 0.125/h, P ≈ 0.064/h, ratio ≈ 7.88; q 0.04 → ≈ 0.25 (before penalty) |
| 5 | Same, net of the full-window penalty | odds × ≈ 4.7 |
| 6 | Full serving alone, GI symptom at 30 h | ratio ≈ 1.04; net of penalty odds × ≈ 0.62 (counts against the food) |
| 7 | Bread (gluten q 0.04) + onion (q 0.8) in one meal, symptom at 4 h, both pulls 0.064 | gluten ratio ≈ 2.06, onion ≈ 6.4 |
| 8 | Case 7 with onion at q 0.99 | onion's ratio unchanged (≈ 6.4); its own q isn't in O |
| 9 | Bread + pasta (both gluten level 3, full servings) in one meal | gluten e = 1, one update, ratio ≈ 7.88 (not two) |
| 10 | Half serving + half serving of gluten in one meal | e = 1, a ≈ 0.51 (not 2 × 0.223 ≈ 0.446) |
| 11 | Exposure e = 0 (level 0) | a = 0, no change |
| 12 | Always-together pair, both q 0.04, symptom after bread | both components end equal |
| 13 | Background: symptom with no suspected food before it | B grows by ≈ 1; λ stays near 0.0093/h over time with steady background |
