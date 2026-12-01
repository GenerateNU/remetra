# Nightly runner for model v2: design

Status: draft for approval, 2026-11-30. Second of two stacked PRs: it sits on the user timezone PR
([2026-11-30-user-timezone-design.md](2026-11-30-user-timezone-design.md)), which adds `users.timezone`.

## Why

`NightlyUpdateService.run_user_night(db, username, as_of)` (PR #185) applies everything a user logged since
their `UserModelRun.last_update` up to `as_of`, then moves `last_update` to `as_of`, in one transaction.
Nothing outside the tests calls it, so trigger confidences never change after onboarding. This PR runs it
for every user, every night, in production.

## Goals

- Every night, every user's model state catches up to their most recent local midnight.
- One user's failure never stops the others, and it is visible in Railway's logs.
- A developer can run the same pass by hand with one `just` command.
- A user's first night starts at sign-up, so nothing they log before their first run is lost.
- A user who hasn't finished onboarding isn't seeded yet, so their starting values include their conditions.

## Non-goals

- Tonight's suggestion, weekly labels, re-scoring old nights (spec open item 7), late entries (open item 8).
- Picking up a symptom logged after its night has run. A local-midnight cut plus a 3 am Eastern run gives
  US users some grace (3 h on the East coast, none on the West coast); the rest stays open item 8.
- Alerting (email, Sentry). Logs only.

## Anti-goals

- Blocking API requests or Railway's health check while the model runs.
- Applying a night twice, or skipping one, when the job overlaps itself, restarts, or runs late.

## Decisions (made with the user)

1. **Trigger:** a scheduled job inside the API process. It runs every day at **3:00 am America/New_York**
   (daylight-saving aware), plus once at startup so a deploy or restart around 3 am doesn't skip a night.
   No Railway setup.
2. **When a night ends:** at each user's own **local midnight**. A pass at time `now` brings each user up to
   the most recent local midnight at or before `now`. By 3 am Eastern every mainland US timezone has passed
   midnight, so each user's night is "yesterday" on their own clock. The timezone comes from
   `users.timezone`; a user with none (or an unknown name) uses America/New_York.
3. **Failures:** log each failure with its traceback to stderr, and one summary line per pass. Railway shows
   stderr; `app.log` inside the container (where `logging.basicConfig` sends app logs today) isn't
   visible. `just nightly` exits non-zero if any user failed. A failed user's `last_update` doesn't move,
   so the next pass retries them automatically.
4. **First night:** starts at sign-up. Today `run_user_night` seeds a user with no state at `last_update =
   now`, then finds its `as_of` is earlier and does nothing, so every symptom logged between sign-up and that
   first run is never counted. Seeding will set `last_update = users.created_at` instead.
5. **Onboarding not finished:** the pass skips a user whose `disease` is `NULL`. The app creates the users row
   on the first signed-in request but saves conditions only on the last onboarding screen, and seeding reads
   conditions once. `[]` (finished, no conditions) is onboarded and runs; only `NULL` waits. Nothing is lost
   by waiting: their first night still starts at sign-up and is applied once they finish.
6. **Reseed wipe is fixed separately:** `scripts/start.sh` reseeds the taxonomy on every container start,
   deleting and re-inserting components and ingredients, which cascades and wipes every user's confidences
   and onboarding ingredient lists. That gets its own PR (upsert by slug). This runner should be deployed
   only after that fix lands, or every deploy silently resets what it learned.

## Approaches

| Approach | Trade-off | Picked? |
|---|---|---|
| **Job in the API process (lifespan task)** | No infra; DST-exact 3 am; catches up on restart. Runs in the API's process; sleeps if Railway ever sleeps the app | **Yes** |
| Script + Railway cron service | Separate process; needs dashboard setup; Railway cron is UTC-only (3 am in winter, 4 am in summer) | No |
| Protected endpoint + external cron (GitHub Actions) | A shared secret in two places; GitHub's schedule fires late; long runs hit HTTP timeouts | No |

## Design

### Runner service: `backend/services/nightly_runner_service.py`

`NightlyRunnerService` (repos and services created in `__init__`, `db` passed per call):

- `run_all_users(db, now) -> NightlyRunSummary`. Wraps its work in `auth_context.system_access()` (there is
  never a signed-in user here) and sets `current_username` to `None` for the pass, restoring it afterwards: new
  owned rows are stamped with the signed-in user even under `system_access()`. Lists every user's username,
  timezone and whether onboarding is done (`disease IS NOT NULL`), ordered by username (a new `UserRepository`
  read). For each:
  0. Onboarding not done: count them as waiting and move on.
  1. `OnboardingService.initialize_user_state(db, username)`: seeds a new user (marker at `created_at`).
  2. Reads `UserModelRun.last_update` (no lock; `run_user_night` re-reads it under lock).
  3. `local_midnights(after=last_update, up_to=now, zone)`: every local midnight in `(last_update, now]`,
     oldest first.
  4. Calls `NightlyUpdateService.run_user_night(db, username, night)` once per midnight, oldest first. Each
     call commits on its own, so a failure on night 3 of 5 keeps nights 1–2.
  5. Any exception: `db.rollback()` (ends the failed transaction and releases the row lock), log it with
     the traceback, record the username, move to the next user.
- **Night by night, not one long call.** `run_user_night` accepts a multi-night `as_of`, but that only equals
  running every night when there are no symptoms (merging, symptom order and the background rate can
  differ). Stepping one local midnight at a time gives exactly what nightly runs would have given, after a
  missed night, a restart, or a first run that starts at sign-up.
- `NightlyRunSummary`: users updated (and how many nights), already up to date, waiting for onboarding,
  failed usernames. `str()` is the summary line, e.g.
  `nightly pass at 2026-12-01T08:00Z: 18 users updated (19 nights), 1 up to date, 2 waiting for onboarding,
  1 failed: mock_07`.

Pure helpers in the same module (no DB):
- `user_zone(name: str | None) -> ZoneInfo`: `local_day.parse_timezone(name)`, falling back to
  America/New_York for `None` or an unknown name.
- `local_midnights(after, up_to, zone) -> list[datetime]`: UTC instants of each local `00:00` in
  `(after, up_to]`. Days are counted on the local calendar, so DST days (23 h / 25 h) are handled. Where a
  zone skips midnight (a DST change at 00:00), `zoneinfo`'s fold rules give the first valid instant.

### Scheduler: `backend/services/nightly_scheduler.py`

- `RUN_AT = time(3, 0)`, `RUN_ZONE = ZoneInfo("America/New_York")`.
- `next_run_after(now) -> datetime`: the next 3:00 am Eastern strictly after `now`. 3 am exists exactly once
  on both DST change days (the jumps are at 2 am).
- `run_nightly_pass(now=None) -> NightlyRunSummary`: opens a `SessionLocal()`, calls
  `NightlyRunnerService().run_all_users(db, now or datetime.now(UTC))`, logs the summary, closes the
  session. A process-level lock skips a pass that would overlap one still running.
- `async nightly_loop()`: fixes `target = next_run_after(now)` first, then runs one pass at startup, then
  forever: sleep `max(0, target - now)`, run a pass as of `max(target, now)`, move `target` on to the next 3 am.
  Each pass runs in a worker thread (`asyncio.to_thread`), so requests are never blocked. A pass that raises
  (say, the database is down) is logged and the loop keeps going. Two reasons for fixing the target up front:
  a timer can wake a millisecond early, and for a user on Pacific time 3:00 Eastern is exactly their midnight,
  so a pass stamped even slightly early would apply their night a day late; and a start at 2:59 whose startup
  pass ends after 3:00 must not skip that day's 3 am pass.
- `main.py` `lifespan`: when `NIGHTLY_SCHEDULER_ENABLED` isn't `false`, start `nightly_loop()` as a
  background task after the schema setup and cancel it on shutdown. It isn't awaited before `yield`, so
  startup and the health check aren't delayed. `conftest.py` sets it to `false`, since the test client
  runs the lifespan.
- Logging: a `nightly` logger with a stderr handler, which also propagates to the root logger (`app.log`).
  The loop logs one INFO line when it starts, naming the next scheduled pass in UTC and Eastern.

**Overlaps are safe:** two passes (a second Railway replica, or a manual `just nightly` during the 3 am
run) compute the same midnight boundaries, and `run_user_night` locks the run row, so the second pass finds
each night already applied and does nothing.

### Seeding change: `services/onboarding_service.py`

`initialize_user_state` creates the run marker with `last_update = user.created_at` (falling back to now if
it is somehow missing). The user lookup moves up so it is available when only the marker is missing.
`run_user_night`'s docstring changes from "first night starts at seeding" to "at sign-up". The seed script
(`scripts/seed_onboarding.py`) gets the same behavior for free.

A user who signed up long ago and was never seeded will have every night since sign-up applied in their
first pass, one night at a time. That is intended: it is what nightly runs would have produced.

### Running it by hand

- `backend/scripts/run_nightly.py [--now ISO_DATETIME]`: one pass, prints the summary, exits 1 if any user
  failed. `--now` pretends the pass runs at an earlier time, to replay part of a history.
- `justfile`: `just nightly` (and `just nightly 2026-12-05T08:00:00Z`), via
  `docker compose run --rm backend python scripts/run_nightly.py`.
- **Mock users replay (designer's call):** `just mock` writes users with `created_at = now()`, 60 days of
  history before it, and `disease` NULL, so the runner would skip them and, with the first night at sign-up,
  never apply that history. `scripts/mock_users/save.py` will set each mock user's `created_at` to the start
  of their generated history, `timezone` to the generator's `America/New_York`, and `disease` to `[]`. Then
  `just mock && just nightly` replays every night of mock history, which is the local check for this PR.
  The dev user (`seed_dev_user.py`) stays as is: it waits until onboarded in the app, like a real user.
- **Local scheduler (designer's call):** stays on in `just dev`, so local behaves like Railway. Each
  `--reload` restart runs a startup pass (no-ops once users are caught up). `NIGHTLY_SCHEDULER_ENABLED=false`
  in `.env` turns it off, for example to replay part of a history with `--now`; `.env.example` lists it.

### Docs

- `docs/model-v2-draft.md`, "Steps → Every night": when the night runs (3 am Eastern job, local-midnight
  cut, Eastern fallback, night-by-night catch-up, first night at sign-up).
- `docs/model-v2-overview.md`: a short "When the night runs" section in plain words.

## Constraints

- Built test-first. Service logic in `services/`; 90% coverage via `just test` (services, repositories,
  `main.py`); Ruff clean with `--no-cache`; Conventional Commits.
- `just test` needs an empty database and drops every table when it finishes.
- Stacked on the timezone PR's branch; retarget to `main` once that merges.
- Deploy after the taxonomy upsert fix (decision 6).
- Deploy note (designer's call): if `scripts/seed_onboarding.py` was ever run against Railway, those run
  markers sit at seed time, not sign-up. Move them once, **before this branch's first pass**: run the statement
  before deploying, or deploy with `NIGHTLY_SCHEDULER_ENABLED=false`, run it, then enable the scheduler. The
  startup pass runs the moment the new code is up, and after it the markers are no longer seed markers.
  `UPDATE user_model_runs r SET last_update = u.created_at FROM users u WHERE r.username = u.username AND r.updated_at = r.created_at;`
  The last condition keeps a late run harmless: a marker gets `created_at` and `updated_at` from one `now()` at
  insert, and every night moves `updated_at` (`onupdate`), so the statement only touches markers no night has
  moved. Without it, run after the first pass, it would rewind every user to sign-up and count their nights a
  second time.

## Testing

- Pure helpers: `local_midnights` across a spring-forward and a fall-back night, at exactly midnight, with
  `after` in the future, and in a non-US zone; `user_zone` fallback; `next_run_after` before, at and after
  3 am, and on both DST change days.
- Runner (real test DB): two users in different zones end at their own local midnights; a user several
  nights behind gets one `run_user_night` per night and ends in the same state as nightly calls; a user whose
  night raises (patched) is rolled back and reported while the next user still runs; a never-seeded user's
  first night starts at `created_at`; a user with `disease` NULL is skipped and counted as waiting, while
  `disease = []` runs; a second pass right after is a no-op.
- Mock save: users get `created_at` at the start of their history, `timezone`, and `disease = []`.
- Scheduler: the loop runs a pass at startup and after each sleep (sleep and pass patched); a failing pass
  doesn't end the loop; a sleep that wakes a millisecond early still runs its pass as of the target; a startup
  pass that ends after 3:00 doesn't skip that day's slot; the lifespan starts the task only when enabled and
  cancels it on shutdown.
- Onboarding: the marker starts at `created_at`.

## Left to the builder

- Exact test names and fixtures; summary wording; whether `local_midnights` lives in `local_day.py` instead.
