# User Timezone Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Store one IANA timezone per user: the app fills it at sign-in when it is empty, and the user can change it in Profile.

**Architecture:** A nullable `users.timezone` column travels through the existing `PUT /auth/me` / `GET /auth/me`
path, validated with `local_day.parse_timezone`. The Zustand auth store fills an empty value with the device
timezone after each profile load. A new Edit Timezone screen, reached from Profile, picks from the device zone
plus seven US zones.

**Tech Stack:** FastAPI, SQLAlchemy, Pydantic v2, pytest (Docker); React Native/Expo, Zustand, Jest +
@testing-library/react-native.

**Spec:** `docs/superpowers/specs/2026-11-30-user-timezone-design.md`

## Global Constraints

- Branch `feat/store-user-timezone` off `origin/main` (3daac2d). PR title comes from the branch name.
- Tests first. Backend: `just test` passes with 90% coverage. It needs an empty database and drops all tables when it finishes. Ruff: `docker compose run --rm --no-deps backend ruff check --no-cache .`.
- Frontend: `cd frontend && npm test` and `npm run lint` pass. The worktree has no `node_modules`; run `npm ci` first.
- Conventional Commits, with no `Co-Authored-By` trailer.
- Sign-in never overwrites a saved timezone; it only fills an empty one.
- No migration code. The PR description tells Railway to run `ALTER TABLE users ADD COLUMN timezone VARCHAR;`.

## Review Focus

- An unknown name like `"Mars/Base"` in `PUT /auth/me` → 422, and nothing is stored (Task 1 test).
- `{"timezone": null}` clears it and is accepted, so the runner falls back to Eastern (Task 1 test).
- Saving the device timezone fails (offline) → sign-in still succeeds, and the next profile load retries (Task 2 test).
- A saved zone that isn't in the list (e.g. `Europe/Paris`, on a device in `America/Chicago`) shows as its own selected row, not a silent switch to the device zone (Task 3 test).
- Saving from Edit Timezone fails → an alert, and the screen stays put (Task 3 test).

---

### Task 1: Backend `users.timezone`

**Files:**
- Modify: `backend/models/user.py` (add the column)
- Modify: `backend/schemas/user.py` (`UserUpdate`, `UserResponse`)
- Test: `backend/tests/integration/test_auth_integration.py` (new class `TestTimezone`)

**Interfaces:**
- Produces: `User.timezone: str | None`; `UserUpdate.timezone: Optional[str]` (validated); `UserResponse.timezone: Optional[str] = None`. The nightly runner PR reads `User.timezone`.

- [ ] **Step 1: Write the failing tests** in `TestTimezone`:
  - `test_put_me_saves_timezone(test_client, db_session, authenticated_user)`: `PUT /auth/me {"timezone": "America/Chicago"}` → 200, `response.json()["timezone"] == "America/Chicago"`, and `db_session.get(User, username).timezone == "America/Chicago"`. Check the DB directly: the `authenticated_user` override serves a fixed profile to `GET`.
  - `test_put_me_rejects_unknown_timezone`: `{"timezone": "Mars/Base"}` → 422; the stored value stays `None`.
  - `test_put_me_clears_timezone`: set `"America/Chicago"`, then `{"timezone": None}` → 200, and the stored value is `None`.
  - `test_new_user_has_no_timezone(test_client, authenticated_user)`: `GET /auth/me` → `"timezone"` key present with `None`.
- [ ] **Step 2: Run them and watch them fail.** `docker compose run --rm backend pytest tests/integration/test_auth_integration.py -k Timezone`. Expected: FAIL (an unknown field is ignored, so `timezone` is missing from the response).
- [ ] **Step 3: Implement.**
  - `User.timezone = Column(String, nullable=True)`.
  - `UserUpdate.timezone: Optional[str] = None`, with a `field_validator("timezone")` that calls `parse_timezone(value)` when the value isn't `None`. `parse_timezone` raises `ValueError`, which Pydantic turns into 422.
  - `UserResponse.timezone: Optional[str] = None`.
- [ ] **Step 4: Run the tests again.** Expected: PASS. Also run `pytest tests/integration/test_user_ingredients.py tests/integration/test_auth_integration.py` and expect no regressions.
- [ ] **Step 5: Commit** `feat: store a timezone on each user`.

### Task 2: App fills an empty timezone after sign-in

**Files:**
- Create: `frontend/src/utils/timezone.ts`
- Modify: `frontend/src/api/calendar_service.ts` (import `deviceTimeZone` from utils and drop its own copy), `frontend/src/api/__test__/calendar_service.test.ts` (import `deviceTimeZone` from `../../utils/timezone`)
- Modify: `frontend/src/api/auth_service.ts`, `frontend/src/store/useAuthStore.ts`
- Test: `frontend/src/store/__test__/authStore.test.ts`, `frontend/src/utils/__tests__/timezone.test.ts`

**Interfaces:**
- Produces (in `utils/timezone.ts`):
  - `deviceTimeZone(): string`, moved unchanged.
  - `TIMEZONE_CHOICES: { label: string; zone: string }[]`, in this order: Eastern `America/New_York`, Central `America/Chicago`, Mountain `America/Denver`, Arizona `America/Phoenix`, Pacific `America/Los_Angeles`, Alaska `America/Anchorage`, Hawaii `Pacific/Honolulu`.
  - `timezoneLabel(zone: string | null): string`: the choice's label, the zone name itself if it isn't in the list, `'—'` for null.
- Produces: `MeResponse.timezone?: string | null`, `UserUpdatePayload.timezone?: string | null`, `UserProfile.timezone: string | null`.

- [ ] **Step 1: Write the failing tests.**
  - `timezone.test.ts`: `timezoneLabel('America/Chicago') === 'Central'`, `timezoneLabel('Europe/Paris') === 'Europe/Paris'`, `timezoneLabel(null) === '—'`.
  - `authStore.test.ts`, new `describe("timezone at sign-in")`. `mockUpdateProfile = authService.updateProfile as jest.Mock`, and `deviceTimeZone` comes from the real util:
    - `login fills an empty timezone with the device timezone`: `getMe` resolves `{username, email, timezone: null}`; `updateProfile` resolves `{..., timezone: deviceTimeZone()}`. After `login`: `mockUpdateProfile` was called with `{ timezone: deviceTimeZone() }`, and `user.timezone === deviceTimeZone()`.
    - `login keeps a saved timezone`: `getMe` returns `timezone: 'Europe/Paris'` → `updateProfile` is not called, and `user.timezone === 'Europe/Paris'`.
    - `register fills an empty timezone`: same as the login case, through `register`.
    - `refreshProfile fills an empty timezone`: same, through `refreshProfile`.
    - `a failed timezone save does not fail login`: `updateProfile` rejects → `login` resolves, `isAuthenticated` is true, and `user.timezone` is null.
- [ ] **Step 2: Run them and watch them fail.** `cd frontend && npx jest src/store src/utils src/api`. Expected: FAIL (`timezone.ts` is missing, and `updateProfile` is never called).
- [ ] **Step 3: Implement.**
  - Move `deviceTimeZone` and add the two exports above.
  - Add `timezone` to `MeResponse`, `UserUpdatePayload` and `mapMeToUser` (`me.timezone ?? null`), and `timezone: null` to `initialUserProfile`.
  - In `useAuthStore.ts`, add a module-level `async function withTimezone(me: MeResponse): Promise<MeResponse>`. It returns `me` when `me.timezone` is set. Otherwise it returns `await authService.updateProfile({ timezone: deviceTimeZone() })`, or `me` if that throws.
  - `login`, `register` and `refreshProfile` pass `getMe()`'s result through `withTimezone` before `set`.
- [ ] **Step 4: Run the tests again.** Expected: PASS, along with the existing authStore and calendar tests.
- [ ] **Step 5: Commit** `feat: save the device timezone at sign-in when none is set`.

### Task 3: Edit timezone in Profile

**Files:**
- Create: `frontend/src/screens/main/EditTimezoneScreen.tsx`
- Modify: `frontend/src/navigation/stacks/MainStack.tsx`: `EditTimezone: undefined` in the param list, and a screen with `title: 'Edit Timezone'` and the same options as `EditWeight`.
- Modify: `frontend/src/screens/main/ProfileScreen.tsx`: an `EditableRow label="Timezone" value={timezoneLabel(user.timezone)}` after Medications, navigating to `'EditTimezone'`.
- Test: `frontend/src/screens/main/__tests__/EditTimezoneScreen.test.tsx`

**Interfaces:**
- Consumes: `TIMEZONE_CHOICES`, `timezoneLabel`, `deviceTimeZone` (Task 2); `authService.updateProfile`; `useAuthStore().setUserFromMe`.
- Produces: `EditTimezoneScreen()` (no props).

- [ ] **Step 1: Write the failing tests.** Mock `@react-navigation/native` (`useNavigation` returns `{ goBack: mockGoBack }`), `../../../api/auth_service`, and `../../../utils/timezone`'s `deviceTimeZone` (keep the rest real).
  - `lists the US zones and preselects the saved one`: the store has `timezone: 'America/Chicago'` and the device is `'America/Chicago'`. Seven rows are rendered (one per `TIMEZONE_CHOICES` entry), there is no "This device" row, and the Central row has `accessibilityState.selected === true`.
  - `shows this device's zone when it is not in the list`: the device is `'Europe/London'` and the saved value is null. A row with text `This device: Europe/London` is present and selected.
  - `shows a saved zone outside the list as its own selected row`: saved `'Europe/Paris'`, device `'America/Chicago'` → the `Europe/Paris` row is present and selected.
  - `saves the chosen zone and goes back`: press the Pacific row, then Save → `updateProfile` called with `{ timezone: 'America/Los_Angeles' }`, `setUserFromMe` gets the response, and `mockGoBack` is called.
  - `alerts when saving fails`: `updateProfile` rejects → `Alert.alert` is called with `'Error'`, and `mockGoBack` isn't.
- [ ] **Step 2: Run them and watch them fail.** `npx jest src/screens/main/__tests__/EditTimezoneScreen.test.tsx`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** the screen with the same chrome as `EditWeightScreen`.
  - Rows: an extra row first for the saved zone when it is outside the list. If there's no saved zone, the extra row is the device zone (`This device: <zone>`), shown only when outside the list. Then `TIMEZONE_CHOICES`.
  - Each row is a `TouchableOpacity` with `accessibilityRole="radio"` and `accessibilityState={{ selected }}`.
  - Initial selection: the saved zone if there is one, otherwise the device zone.
  - Wire up the route and the Profile row.
- [ ] **Step 4: Run all frontend tests and lint.** `npm test && npm run lint`. Expected: PASS, no lint errors.
- [ ] **Step 5: Commit** `feat: let users change their timezone in Profile`.

### Task 4: Verify the whole PR

- [ ] **Step 1:** Stop any other compose stack on port 5433, then `just test`. Expected: all tests pass and coverage is ≥ 90%.
- [ ] **Step 2:** `docker compose run --rm --no-deps backend ruff check --no-cache .`. Expected: `All checks passed!`
- [ ] **Step 3:** `cd frontend && npm test && npm run lint`. Expected: PASS.
- [ ] **Step 4:** Commit the design doc and this plan: `docs: add the user timezone design and plan`.
- [ ] **Step 5:** Ask the user before pushing or opening the PR. The PR description includes the Railway `ALTER TABLE`.
