# User timezone: design

Status: draft for approval, 2026-11-30. First of two stacked PRs; the nightly runner
([2026-11-30-nightly-runner-design.md](2026-11-30-nightly-runner-design.md)) sits on top.

## Why

The nightly model v2 update will end each user's night at their own local midnight. Today the backend never
stores a user's timezone: it only arrives with calendar requests (`?tz=`) and Apple Health syncs
(`daily_health_metrics.timezone`). This PR stores one timezone per user, set at sign-in and changeable in
settings, so the nightly runner has something to read.

## Goals

- `users.timezone`: an IANA name such as `America/Chicago`, nullable.
- The app fills it with the device timezone when it loads the profile after sign-in and it is empty.
- Profile settings show it and let the user change it.

## Non-goals

- Nothing reads the timezone yet; the nightly runner (next PR) is the first reader.
- No change to how the calendar or health trends pick a timezone (they keep using the device / sync value).
- No migration framework.

## Anti-goals

- Overwriting a timezone the user picked by hand. Sign-in only fills an empty value.
- Sending the timezone on every request (decided: overkill).

## Approaches

| Approach | Trade-off | Picked? |
|---|---|---|
| Header on every request; backend saves it when it changes | Always current when travelling; a write path in auth for every request | No: overkill |
| **Set at sign-in when empty, editable in Profile** | One write per user; stale if they travel and never change it | **Yes** (user's call) |
| Save the `tz` the calendar screen already sends | No frontend change; only updates when the calendar opens | No |

## Design

**Backend**
- `models/user.py`: `timezone = Column(String, nullable=True)`.
- `schemas/user.py`: `UserUpdate.timezone: Optional[str]`, validated with `local_day.parse_timezone`
  (unknown name → 422). `UserResponse.timezone: Optional[str]`.
- `PUT /auth/me` and `GET /auth/me` carry it with no router or service change: `UserRepository.update_user`
  already applies every set field.

**Frontend**
- `api/auth_service.ts`: `timezone` on `MeResponse` and `UserUpdatePayload`.
- `utils/timezone.ts`: `deviceTimeZone()` moves here from `calendar_service.ts` (which imports it).
- `store/useAuthStore.ts`: `UserProfile.timezone`. After `login`, `register` and `refreshProfile` load the
  profile, if `me.timezone` is empty the store saves `deviceTimeZone()` through `updateProfile`. Best effort:
  a failure is ignored and retried at the next profile load. `refreshProfile` covers people who stay signed
  in and never pass through `login` again.
- Profile screen: a **Timezone** row under Health Profile, showing a friendly name ("Eastern"), opening
  `EditTimezoneScreen`.
- `EditTimezoneScreen`, same chrome as Edit weight:

  ```
  ┌──────────────────────────────────────┐
  │ TIMEZONE                             │
  │  ◉ This device: Europe/London        │  (shown only if not in the list below)
  │  ○ Eastern       America/New_York    │
  │  ○ Central       America/Chicago     │
  │  ○ Mountain      America/Denver      │
  │  ○ Arizona       America/Phoenix     │
  │  ○ Pacific       America/Los_Angeles │
  │  ○ Alaska        America/Anchorage   │
  │  ○ Hawaii        Pacific/Honolulu    │
  │  [            Save             ]     │
  └──────────────────────────────────────┘
  ```

  The saved value is preselected; if it is not in the list it appears as its own row.

## Constraints

- No migrations: `init_db` only creates missing tables. Any database that already has a `users` table needs
  the column before this deploys, or every user query fails. Locally: `just reset-db`. On Railway:
  `ALTER TABLE users ADD COLUMN timezone VARCHAR;` (keeps data). The PR description says so.
- Tests first; backend 90% coverage via `just test`; Ruff clean; frontend `npm test` and lint.

## Left to the builder

- Test placement and names; copy on the screen.
