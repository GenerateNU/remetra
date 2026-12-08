# Model v2: how it works (overview)

A high-level walkthrough of the Trigger Finder model v2, following one user from onboarding through a
nightly update. The full spec, with formulas and constants, is in [model-v2-draft.md](model-v2-draft.md).

## Confidence scores

Confidences are stored per component and symptom family pair, per user. There are 3 symptom families and
40 components, so there are 120 confidence scores stored per user. Every score starts at 4%, raised for
components the user flagged at onboarding (suspected foods, or conditions like IBS). The scores are stored
in log-odds form, and they can be converted to odds or probability with a simple translation. Storing
log-odds means evidence can be added instead of multiplied. They are stored in the user_component_confidences
table, one row per user and component with a column per family, which also holds the component's exposure
count.

## Exposure and meal strength

Exposure is how much of a given component is in a meal. Each ingredient in a meal has a set of
components, each with a presence level for that component (1-3). From these we build the exposure
mapping: every component with a number from 0 to 1 indicating how much of that component was in the meal.
It comes from summing the individual exposures of that component across ingredients (each level divided
by three). The exposure has a max value of 1, so even if there are two ingredients with a full serving
and a presence of 3 for a component, the exposure of that component would be 1.

From the exposure we get the meal strength, a = -ln(1 - s * e), where s is the family's reaction chance
(how often a real trigger causes a reaction after a full serving). The -ln is chosen so that a quiet
window multiplies the odds by exactly 1 - s * e, which is what Bayes' rule says it should.

## Timing curves and the lookback window

We store 3 timing curves, one for each of the three symptom families. These curves represent when
reactions tend to start after eating a real trigger. The curve has two uses:

- **Height** at a given hour is how densely reactions start at that exact moment (a rate, per hour).
- **Area** (share) between two hours is the fraction of a trigger's reactions we'd expect to start in
  that stretch.

The curves cover 36 hours, or 48 for skin, meaning any component consumed in that window could have caused
a symptom in that family. So for any symptom we encounter, we must find all meals eaten in the lookback
window before it.

## The decrease: expected reactions

Every night, for every meal whose window overlaps the past 24 hours, we calculate a delta for each
exposed component and subtract it from its confidence score. The delta is the meal strength * the timing
share for the part of the window that passed tonight. This happens whether or not a symptom was logged.
A symptom adds its own evidence on top, but it doesn't undo the decrease.

## The increase: when a symptom is logged

When a symptom IS logged, we need to calculate two things: S and O_c.

The pull of a component is how many reactions per hour it would be producing at the moment the symptom
started, if it were a real trigger. To get the pull for a specific component, you sum, over every meal in
the lookback window, the meal strength times the timing curve's height at the number of hours between that
meal and the symptom. We use the height and not the share because a symptom happens at one moment: a
symptom 30 hours after a GI meal would cover almost the whole share, but reactions almost never start
that late, so the height (and the pull) is tiny.

S is the total expected rate at that moment: the background rate plus, for each component in the lookback
window, its confidence score times its pull. In this context, the background rate is how many symptoms per
hour we expect with no food cause. You then derive O_c = S - q_c * P_c for a given component, which is
everything except that component that could explain the symptom. The confidence scores are then updated
by adding ln(1 + P_c / O_c), where 1 + P/O is the likelihood ratio. A component's gain depends only on its
own pull and on everything else's confidence * pull. Its own confidence doesn't affect the ratio.

## The background rate

The background rate is learned over time. We keep a running total B of "background symptoms": for each
symptom, we add the current background rate / S. S is the total expected rate, so if S were just the
background rate, we would add 1 to B, which checks out. A symptom right after a strongly suspected food
adds only a small fraction. This keeps real triggers from inflating the background rate and hiding
themselves.

From there, the formula is λ = (B + λ₀ × 168) / (H + 168), where H is hours since onboarding. A rate is
symptoms divided by hours, so B / H alone would be the observed rate. Adding λ₀ × 168 on top and 168 on
the bottom acts like a week of made-up observation at the starting rate: early on it keeps λ near the
starting value, and after months of real data the real counts take over.

## When the night runs

The backend runs the update at the top of every hour, and once whenever it starts, so a restart doesn't skip
a night. Each person's night ends at their own midnight, using the timezone saved on their account (Eastern
if there isn't one), and the first hourly run after that midnight applies it. If nights were missed, they are
caught up one at a time, in order, so the result is the same as if each had run on time. A person's first
night starts when they sign up, so nothing they log before the first run is lost. Someone who hasn't
finished onboarding waits, and is picked up once they do. To run it by hand, use `just nightly`.

## Order of updates in a night

We decided against running the night in rounds. Even though it isn't accurate to assume an order for
updates, since every update in a given window should affect every other one, the line needs to be drawn
somewhere. The spec already accepts this across nights (blame from earlier nights is never revisited).
When we run the nightly job, it will compute all of the updates (confidence scores + B) in chronological
order, earliest symptom to latest. Within each symptom, every component is updated at once, using the
confidence scores as they stand at that point in the night, so components that always appear together
stay equal.
