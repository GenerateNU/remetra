# Nightly Runner Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every night at 3:00 am Eastern, and once at startup, bring every onboarded user's model v2 state up
to their most recent local midnight, one night at a time, isolating failures per user.

**Architecture:** `NightlyRunnerService` (in `services/`) loops over users and calls
`NightlyUpdateService.run_user_night` once per missed local midnight. `services/nightly_scheduler.py` owns
the 3 am clock and an asyncio loop, which `main.py`'s lifespan starts in the background. A script plus
`just nightly` run one pass by hand. Seeding moves the first night to sign-up.

**Tech Stack:** FastAPI lifespan + asyncio, SQLAlchemy, `zoneinfo`, pytest (Docker).

**Spec:** `docs/superpowers/specs/2026-11-30-nightly-runner-design.md`

## Global Constraints

- Branch `feat/schedule-nightly-update` on top of `feat/store-user-timezone` (needs `User.timezone`). The PR's base is that branch; retarget to `main` after it merges.
- Tests first. `just test` passes with 90% coverage on services/repositories/main. It needs an empty database and drops all tables when done. Ruff: `docker compose run --rm --no-deps backend ruff check --no-cache .` (rules E, F, I; line length 120).
- Conventional Commits, with no `Co-Authored-By` trailer.
- Run time `03:00` in `America/New_York`. Fallback zone `America/New_York`. Env flag `NIGHTLY_SCHEDULER_ENABLED` (off only when `false`, case-insensitive).
- Onboarded means `users.disease IS NOT NULL`; `[]` is onboarded.
- No code outside a request runs DB work without `auth_context.system_access()`.
- Tests that let the runner commit or roll back use a separate session on the test connection with savepoints: `Session(bind=db_session.connection(), join_transaction_mode="create_savepoint")`, as `tests/integration/test_nightly_update_cases.py::test_failed_night_stores_nothing` does. A plain `db_session.rollback()` would wipe the test's own data.

## Review Focus

- Every user fails in one pass (e.g. an empty taxonomy) → the pass finishes, all are listed as failed, the next pass tries again (Task 2 test).
- A user changes timezone between passes (Eastern → Tokyo) → the next local midnight is under 24 h away, and no night is applied twice (Task 1 test).
- A user is waiting for onboarding during one pass and finishes before the next → the next pass applies every night since sign-up (Task 2 test).
- The database is down at 3 am → the pass raises, the loop logs it and sleeps until the next 3 am (Task 4 test).
- Two passes back to back (startup plus 3 am, or `just nightly` during the 3 am run) → the second applies nothing (Task 2 test).

---

### Task 1: Night boundaries (pure helpers)

**Files:**
- Create: `backend/services/nightly_runner_service.py` (helpers only in this task)
- Test: `backend/tests/test_nightly_runner_helpers.py`

**Interfaces:**
- Produces: `DEFAULT_ZONE = ZoneInfo("America/New_York")`; `user_zone(name: str | None) -> ZoneInfo`;
  `local_midnights(after: datetime, up_to: datetime, zone: ZoneInfo) -> list[datetime]` (UTC instants of
  each local 00:00 in `(after, up_to]`, oldest first).

- [ ] **Step 1: Write the failing tests** (all datetimes UTC-aware):
  - `test_one_midnight_per_local_day`: NY, after `2026-11-30T05:00Z` (midnight EST), up_to `2026-12-03T06:00Z` → `[12-01T05:00Z, 12-02T05:00Z, 12-03T05:00Z]`.
  - `test_spring_forward`: NY, after `2026-03-07T05:00Z`, up_to `2026-03-09T04:00Z` → `[2026-03-08T05:00Z, 2026-03-09T04:00Z]`. This also pins `up_to` exactly at a midnight as included.
  - `test_fall_back`: NY, after `2026-10-31T04:00Z`, up_to `2026-11-02T05:00Z` → `[2026-11-01T04:00Z, 2026-11-02T05:00Z]`.
  - `test_after_is_excluded_and_future_after_gives_nothing`: NY, after = up_to = `2026-12-01T05:00Z` → `[]`; after `2026-12-02T00:00Z`, up_to `2026-12-01T00:00Z` → `[]`.
  - `test_non_us_zone`: `Asia/Tokyo`, after `2026-11-29T15:00Z`, up_to `2026-11-30T16:00Z` → `[2026-11-30T15:00Z]`.
  - `test_zone_change_to_east`: after `2026-12-01T05:00Z` (an Eastern midnight), zone Tokyo, up_to `2026-12-02T16:00Z` → `[2026-12-01T15:00Z, 2026-12-02T15:00Z]` (the first is 10 h after the last run).
  - `test_user_zone`: `user_zone("America/Chicago").key == "America/Chicago"`; `user_zone(None)` and `user_zone("Mars/Base")` are `DEFAULT_ZONE`.
- [ ] **Step 2: Run them and watch them fail.** `docker compose run --rm backend pytest tests/test_nightly_runner_helpers.py`. Expected: FAIL (`ModuleNotFoundError`).
- [ ] **Step 3: Implement.** `user_zone` wraps `local_day.parse_timezone` and catches `ValueError`. `local_midnights` steps local calendar days from `after.astimezone(zone).date() + 1 day`, with `datetime.combine(day, time(0), tzinfo=zone)`, keeps those `> after` and `<= up_to`, and returns `.astimezone(timezone.utc)`.
- [ ] **Step 4: Run the tests again.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: compute each user's local-midnight night boundaries`.

### Task 2: Runner service, plus first night at sign-up

**Files:**
- Modify: `backend/services/nightly_runner_service.py` (add the service, summary and logger)
- Modify: `backend/repositories/user_repository.py`: `get_nightly_users`
- Modify: `backend/services/onboarding_service.py` (marker at `created_at`), `backend/services/nightly_update_service.py` (`run_user_night` docstring: "first night starts at sign-up")
- Create: `backend/tests/taxonomy.py`: `load_components(db) -> list[Component]`, moved out of the `components` fixture in `tests/integration/test_nightly_update_service.py` (which now calls it); `add_flour(db, components) -> Ingredient`, moved out of the `flour` fixture.
- Test: `backend/tests/integration/test_nightly_runner_service.py`; update `backend/tests/integration/test_onboarding_service.py`

**Interfaces:**
- Consumes: `user_zone`, `local_midnights` (Task 1); `NightlyUpdateService.run_user_night(db, username, as_of)`; `OnboardingService.initialize_user_state(db, username)`; `UserModelRunRepository.get(db, username)`.
- Produces:
  - `UserRepository.get_nightly_users(db) -> list[tuple[str, str | None, bool]]`: `(username, timezone, onboarded)`, ordered by username.
  - `@dataclass NightlyRunSummary(now: datetime, nights_by_user: dict[str, int], up_to_date: list[str], waiting_for_onboarding: list[str], failed: list[str])`. Every collection defaults to empty. `__str__` gives `nightly pass at <now ISO, minutes, Z>: <n> users updated (<sum> nights), <n> up to date, <n> waiting for onboarding, <n> failed[: a, b]`.
  - `NightlyRunnerService.run_all_users(db, now: datetime) -> NightlyRunSummary` and `NightlyRunnerService.run_user(db, username: str, zone: ZoneInfo, now: datetime) -> int` (nights applied).
  - Module logger `logger = logging.getLogger("nightly")`, given one `logging.StreamHandler()` (stderr) and level INFO if it has no handlers. It still propagates to the root logger.

- [ ] **Step 1: Write the failing tests.** Fixture `runner_db`: the savepoint session from Global Constraints, closed after the test. Users are added with `db_session.add(User(username=..., email=..., created_at=..., timezone=..., disease=[]))` and flushed. A test that needs meals or symptoms uses `authenticated_user` as `eli`, with `created_food`, `add_flour`, and the `log_meal`/`log_symptom` patterns from `test_nightly_update_service.py`. It sets that user row's `created_at`, `timezone` and `disease` explicitly, because its default `created_at` is the real clock. Components come from `load_components`. Every test calls `NightlyRunnerService().run_all_users(runner_db, NOW)` with `NOW = 2026-12-03T08:00Z` (3 am EST), unless it says otherwise.
  - `test_each_user_ends_at_their_local_midnight`: `ana` (`America/Los_Angeles`) and `eli` (`America/New_York`), both `created_at = 2026-12-01T12:00Z`. After the pass, `ana`'s last_update is `2026-12-03T08:00Z`, `eli`'s is `2026-12-03T05:00Z`, and `nights_by_user == {"ana": 2, "eli": 2}`.
  - `test_no_timezone_uses_eastern`: `timezone=None` → last_update `2026-12-03T05:00Z`.
  - `test_steps_night_by_night`: `eli` with a flour meal at `2026-12-01T17:00Z` and a GI symptom at `2026-12-02T02:00Z`. Patch-wrap `run_user_night` (`wraps=` the real one) and assert it was called with as_of `[12-02T05:00Z, 12-03T05:00Z]` in order. Then snapshot (`tests.model_state.snapshot`), `restore` the pre-pass state, call the real `run_user_night` for those two instants by hand, and `assert_same_states`.
  - `test_first_night_starts_at_sign_up`: a never-seeded user with `created_at = 2026-12-01T12:00Z` gets a marker at `created_at`. The symptom logged at `2026-12-01T20:00Z` is counted (GI background total > 0).
  - `test_waiting_for_onboarding`: `disease=None` → in `waiting_for_onboarding`, no run marker and no confidences created. Then set `disease = []` and flush, and pass again → `nights_by_user[user] == 2`.
  - `test_failure_is_isolated`: users `alice` and `bob`. The wrapped `run_user_night` raises `RuntimeError("boom")` for `alice`. Assert `summary.failed == ["alice"]`, `alice`'s last_update is still `created_at`, `bob` was updated, and `caplog` (logger `nightly`) has a record with `exc_info` mentioning `alice`.
  - `test_every_user_fails_without_taxonomy`: no components loaded → every user is in `failed`, and the pass returns normally.
  - `test_second_pass_is_a_no_op`: pass twice → the second has `nights_by_user == {}` and every user in `up_to_date`.
  - `test_runs_without_signed_in_user`: with `current_username.set(None)`, the pass still updates users (the service uses `system_access()` itself).
  - `test_summary_line`: `str(NightlyRunSummary(now=NOW, nights_by_user={"a": 2, "b": 1}, up_to_date=["c"], waiting_for_onboarding=[], failed=["d"]))` ends with `"2 users updated (3 nights), 1 up to date, 0 waiting for onboarding, 1 failed: d"`.
  - In `test_onboarding_service.py`: replace `test_new_run_has_utc_last_update` with `test_new_run_starts_at_sign_up` (stored last_update == `user.created_at`). `test_existing_confidences_still_get_a_run_marker` asserts it equals `created_at`.
- [ ] **Step 2: Run them and watch them fail.** `docker compose run --rm backend pytest tests/integration/test_nightly_runner_service.py tests/integration/test_onboarding_service.py`. Expected: FAIL (`NightlyRunnerService` and `User.timezone`-based runs are missing, and the marker is at now).
- [ ] **Step 3: Implement.**
  - `initialize_user_state` looks up the user before both branches and creates the marker at `user.created_at or datetime.now(timezone.utc)`.
  - `run_all_users`, inside `system_access()`, does this for each `(username, tz, onboarded)`:
    - Not onboarded: put the user in `waiting_for_onboarding`.
    - Otherwise, inside `try`: `nights = self.run_user(db, username, user_zone(tz), now)`. Zero nights means up to date; otherwise record `nights_by_user[username] = nights`.
    - `except Exception`: `db.rollback()`, then `logger.exception("nightly night failed for %s", username)`, then add the user to `failed`.
  - `run_user` calls `initialize_user_state`, reads `last_update` (no lock), and calls `run_user_night` for each `local_midnights(last_update, now, zone)`. It returns the count.
- [ ] **Step 4: Run the tests again.** Expected: PASS. Also run `pytest tests/integration/test_nightly_update_service.py tests/integration/test_nightly_update_cases.py` and expect no regressions.
- [ ] **Step 5: Commit** `feat: run every user's missed nights, starting at sign-up`.

### Task 3: Mock users replay through the runner

**Files:**
- Modify: `backend/scripts/mock_users/save.py` (`_rows_by_model` users row)
- Test: `backend/tests/test_mock_save.py`

**Interfaces:**
- Produces: `history_start(user: MockUserData) -> datetime | None`, in `save.py`: local midnight (in `TIMEZONE`) of the user's earliest meal or symptom; `None` if they have neither.

- [ ] **Step 1: Write the failing test.** `test_users_start_at_their_history_and_are_onboarded`: `generate_users(3, 4, END, days=8)`, then `save_users`. For each user, the saved `created_at == datetime.combine(earliest.astimezone(ZoneInfo(TIMEZONE)).date(), time(), ZoneInfo(TIMEZONE))`, where `earliest` is the minimum meal/symptom timestamp. Also `timezone == TIMEZONE` and `disease == []`.
- [ ] **Step 2: Run it and watch it fail.** `pytest tests/test_mock_save.py`. Expected: FAIL.
- [ ] **Step 3: Implement.** The users row gets `created_at` (when `history_start` isn't `None`), `timezone=TIMEZONE` and `disease=[]`.
- [ ] **Step 4: Run it again.** Expected: PASS, along with the rest of `test_mock_*.py`.
- [ ] **Step 5: Commit** `feat: backdate mock users to their history so the runner replays it`.

### Task 4: 3 am scheduler in the API

**Files:**
- Create: `backend/services/nightly_scheduler.py`
- Modify: `backend/main.py` (`lifespan`), `backend/conftest.py` (set `os.environ["NIGHTLY_SCHEDULER_ENABLED"] = "false"` before any app import)
- Test: `backend/tests/test_nightly_scheduler.py`, `backend/tests/test_main.py` (new `TestNightlyLifespan`)

**Interfaces:**
- Consumes: `NightlyRunnerService.run_all_users`, `NightlyRunSummary`, the `nightly` logger (Task 2); `database.SessionLocal`.
- Produces: `RUN_AT = time(3, 0)`; `RUN_ZONE = ZoneInfo("America/New_York")`; `_now() -> datetime` (UTC now, patchable in tests); `next_run_after(now: datetime) -> datetime`; `scheduler_enabled() -> bool`; `run_nightly_pass(now: datetime | None = None) -> NightlyRunSummary | None` (`None` when a pass is already running in this process); `async nightly_loop() -> None`.

- [ ] **Step 1: Write the failing tests.**
  - `next_run_after` (UTC in → UTC out): `2026-11-30T07:59Z → 2026-11-30T08:00Z`; `2026-11-30T08:00Z → 2026-12-01T08:00Z` (strictly after); `2026-11-30T12:00Z → 2026-12-01T08:00Z`; spring-forward `2026-03-08T06:00Z → 2026-03-08T07:00Z`; fall-back `2026-11-01T05:30Z → 2026-11-01T08:00Z`.
  - `scheduler_enabled`: unset → True, `"false"` / `"FALSE"` → False, `"true"` → True (use `monkeypatch.setenv` / `delenv`).
  - `run_nightly_pass`: patch `services.nightly_scheduler.SessionLocal` (a MagicMock session) and `NightlyRunnerService`. The pass calls `run_all_users(session, now)` and closes the session. With the module lock already held, it returns `None` and never calls the runner.
  - `nightly_loop` (async): patch `run_nightly_pass` and `services.nightly_scheduler.asyncio.sleep`. The second sleep raises `asyncio.CancelledError`. Assert one pass at startup and one after the first sleep, and that the first sleep's seconds equal `(next_run_after(now) - now).total_seconds()` (patch `datetime` via a `_now()` helper, so the test can pin now).
  - `test_failed_pass_keeps_loop_alive`: `run_nightly_pass` raises `RuntimeError` on the first call → the loop still sleeps and calls it again.
  - `TestNightlyLifespan`: with `NIGHTLY_SCHEDULER_ENABLED=true` and `main.nightly_loop` patched to an async function that sets an event and awaits forever, `with TestClient(app):` → the event is set; after exit, the task was cancelled. With `false` → the patched loop is never called.
- [ ] **Step 2: Run them and watch them fail.** `pytest tests/test_nightly_scheduler.py tests/test_main.py`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `next_run_after`: build today's 3:00 in `RUN_ZONE`; if it isn't after `now`, use tomorrow's; return it in UTC.
  - `run_nightly_pass` uses a module `threading.Lock` (`acquire(blocking=False)`). It opens and closes `SessionLocal()`, runs the runner, logs `str(summary)` at INFO on the `nightly` logger, and returns the summary.
  - `nightly_loop`: `await asyncio.to_thread(run_nightly_pass)` wrapped in `try/except Exception: logger.exception(...)`, then forever: sleep until `next_run_after(_now())`, then the same guarded pass.
  - `lifespan`: after the schema setup, `task = asyncio.create_task(nightly_loop()) if scheduler_enabled() else None`; after `yield`, cancel it and await it while suppressing `CancelledError`.
- [ ] **Step 4: Run the tests again.** Expected: PASS. Then run the full `pytest tests/test_main.py tests/integration/test_auth_integration.py`: the `test_client` fixture must not start the loop.
- [ ] **Step 5: Commit** `feat: run the nightly update at 3 am Eastern inside the API`.

### Task 5: Manual run, docs

**Files:**
- Create: `backend/scripts/run_nightly.py`
- Modify: `justfile`, `.env.example`, `CLAUDE.md` (commands table), `docs/model-v2-draft.md` ("Steps → Every night"), `docs/model-v2-overview.md` (new section `## When the night runs`, before `## Order of updates in a night`)
- Test: `backend/tests/test_run_nightly_script.py`

**Interfaces:**
- Consumes: `run_nightly_pass(now)` (Task 4).
- Produces: `main(argv: list[str] | None = None) -> int` in `scripts/run_nightly.py`.

- [ ] **Step 1: Write the failing tests** (patch `scripts.run_nightly.run_nightly_pass`):
  - No failures → returns 0, and stdout has the summary line.
  - `failed=["x"]` → returns 1.
  - `["--now", "2026-12-05T08:00:00Z"]` → called with `datetime(2026, 12, 5, 8, tzinfo=UTC)`. `"2026-12-05T08:00:00"` (naive) is treated as UTC.
  - No `--now` → called with `None`.
- [ ] **Step 2: Run them and watch them fail.** `pytest tests/test_run_nightly_script.py`. Expected: FAIL.
- [ ] **Step 3: Implement** the script, with the same `sys.path` setup as `scripts/seed_onboarding.py`, and `if __name__ == "__main__": sys.exit(main())`.
  - justfile, under the mock commands:
    ```
    # Run one nightly model update pass for every user now (or as of an ISO time: just nightly 2026-12-05T08:00:00Z)
    nightly now="":
        docker compose run --rm backend python scripts/run_nightly.py {{ if now == "" { "" } else { "--now " + now } }}
    ```
  - `.env.example`: `# false stops the nightly model update job (3 am Eastern and at startup)` / `NIGHTLY_SCHEDULER_ENABLED=true`.
  - CLAUDE.md: a `just nightly` row.
  - Spec: under "Every night", add a paragraph. The backend runs the night at 3:00 am Eastern and at startup. Each user's night ends at their local midnight (`users.timezone`, Eastern if unset). Missed nights run one at a time. The first night starts at sign-up. Users who haven't finished onboarding wait.
  - Overview: the same, in plain words.
- [ ] **Step 4: Run the tests again.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add just nightly and document when the night runs`.

### Task 6: Verify the whole PR

- [ ] **Step 1:** Stop other stacks on port 5433, then `just test`. Expected: all pass, coverage ≥ 90%.
- [ ] **Step 2:** `docker compose run --rm --no-deps backend ruff check --no-cache .`. Expected: `All checks passed!`
- [ ] **Step 3: Replay locally.** `docker compose up -d test-db`, then `echo yes | just reset-db`, `just seed-taxonomy`, `just mock`, then `just nightly` (run in the background; about 20 users × 60 nights). Expected: a summary with 20 users updated, 0 failed. Then print each mock user's planted-trigger rank with the ranking half of PR #185's replay snippet (`FamilyConfidenceService().get_component_confidences`, compared against `scripts/mock_users/output/truth.json`). Report what it shows.
- [ ] **Step 4:** Commit the design doc and this plan: `docs: add the nightly runner design and plan`.
- [ ] **Step 5:** Ask the user before pushing or opening the PR. The PR description says: deploy after the taxonomy upsert fix; the one-time `UPDATE user_model_runs ...` note; and `NIGHTLY_SCHEDULER_ENABLED`.
