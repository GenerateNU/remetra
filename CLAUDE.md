# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

All development commands use the `just` command runner (see `justfile`). Run `just --list` to see all available commands.

| Command | Purpose |
|---------|---------|
| `just setup` | Build Docker images (first-time setup) |
| `just dev` | Start development server with hot reload |
| `just rebuild` | Rebuild Docker images after adding dependencies |
| `just down` | Stop all Docker containers |
| `just test` | Run all backend tests with 90% coverage requirement |
| `just lint` | Run Ruff linter |
| `just format` | Auto-fix formatting with Ruff |
| `just shell` | Open shell inside backend container |
| `just logs` | View backend logs (all services) |
| `just logs-backend` | Tail backend logs only |
| `just logs-db` | Tail database logs only |
| `just mock` | Create mock users (count, seed, days). Replaces existing `mock_` users |
| `just mock-clear` | Delete `mock_` users only |
| `just mock-check` | Check that planted triggers stand out from background symptoms |
| `just nightly` | Run one nightly model update pass for every user now (or `just nightly 2026-12-05T08:00:00Z`) |
| `just seed-rag` | Ingest PDFs into RAG pipeline |
| `just reset-db` | Destructive schema reset (wipes all data) |
| `just clean` | Wipe Docker volumes |
| `just fe` | Start frontend Expo dev server |
| `just fe-ios` | Start frontend for iOS |
| `just fe-android` | Start frontend for Android |
| `just fe-install` | Install frontend npm dependencies |
| `just fe-test` | Run frontend tests |
| `just fe-test-coverage` | Run frontend tests with coverage |

**Run a single test:**
```bash
docker compose run --rm backend pytest tests/test_symptom_log.py
docker compose run --rm backend pytest -k test_create_symptom_log
```

**Frontend:**
```bash
cd frontend && npm test           # Run all tests
cd frontend && npm run test:watch  # Watch mode
cd frontend && npx expo start     # Start dev server
```

**Add Python dependencies:**
```bash
cd backend
uv add <package>        # Runtime dependency
uv add --dev <package>  # Dev dependency
```

Always commit both `pyproject.toml` and `uv.lock` after adding dependencies. Never use `pip install` directly.

## Architecture

Remetra is an autoimmune symptom tracking platform with an LLM/RAG pipeline for contextual food tagging. The backend runs in Docker; the frontend is a React Native/Expo mobile app.

### Backend (FastAPI + PostgreSQL + pgvector)

**N-Tier layered architecture — dependencies flow downward only:**
```
Router → Service → Repository → Database
```

- **Routers** (`backend/routers/`) — HTTP endpoints only, no business logic
- **Services** (`backend/services/`) — all business logic; 90% test coverage required
- **Repositories** (`backend/repositories/`) — all database access; 90% test coverage required
- **Models** (`backend/models/`) — SQLAlchemy ORM table definitions
- **Schemas** (`backend/schemas/`) — Pydantic v2 request/response validation

**Key patterns:**
- DB session (`db: Session`) is passed per method — never stored on the class
- Repositories use try/except with `db.rollback()` on write operations
- Services instantiate repositories inside `__init__` via `self.repo = SomeRepository()`
- Routers instantiate services inside each handler: `service = SomeService()`
- All models use UUID primary keys
- `FoodResponse` and `FoodLogResponse` use `model_config = ConfigDict(from_attributes=True)`

**Auth:**
- Clerk handles sign-up, login, email verification and password reset; the backend issues no tokens of its own
- `get_current_user()` dependency at `backend/routers/auth.py` verifies the Clerk session token (`Authorization: Bearer`, via `clerk_backend_api`) and resolves or creates the local user by Clerk user id (`AuthService.resolve_user`)
- Config: `CLERK_SECRET_KEY` (required), `CLERK_JWT_KEY` and `CLERK_AUTHORIZED_PARTIES` (optional) — see `clerk_auth_options()` in `services/auth_service.py`
- `backend/auth_context.py` sets `current_username` per request; session events hide other users' rows and stamp new rows with the current user (`system_access()` opts out, e.g. for seed scripts and the nightly runner)
- `LoggingMiddleware` at `backend/middleware/logging_middleware.py` logs all requests/responses to stdout (`just logs-backend`)
- CORS is off unless `CORS_ORIGINS` lists browser origins (the mobile app doesn't need it) — configured in `backend/main.py`
- `ENVIRONMENT=development` (set by docker-compose) or `test` (CI) turns on `/docs`, `/scalar`, `/openapi.json` and the `/ingest` routes; any other value, or unset, is production and turns them off
- `/chat`, `/voice/parse` and `/food/suggestions` have per-user hourly rate limits (`services/rate_limiter.py`, in memory, so assumes one replica); voice uploads are capped at 10 MB
- AI consent: `users.ai_consent_at` records when the user agreed to their data going to Google Gemini (`POST`/`DELETE /auth/me/ai-consent`). With `AI_CONSENT_REQUIRED=true`, `/chat`, `/voice/parse` and `/food/suggestions` return 403 `ai_consent_required` without it (`routers/ai_consent.py`), and tonight's dinner isn't written (`no_ai_consent`). Off by default

### RAG Pipeline

**Files:** `backend/services/ingest.py`, `backend/services/ingest_service.py`, `backend/services/RAGTaggingService.py`, `backend/services/pdfconvert.py`, `backend/repositories/chunk_repository.py`

**Flow:**
1. PDFs in `backend/data/raw/` are parsed via `pypdf` (all pages), chunked, and embedded using `sentence-transformers` (`all-MiniLM-L6-v2`, 384-dim vectors)
2. Embeddings stored in PostgreSQL via `pgvector` in the `knowledge_chunks` table
3. At food suggestion time, user input is embedded and similarity search retrieves top-k relevant chunks
4. Retrieved chunks + food name/ingredients are passed to Gemini LLM (`google-genai`) which returns structured ingredient + trigger bucket suggestions
5. Suggestions are **never persisted** — returned in response only, user confirms before saving

**Seeding endpoints (development only):**
- `POST /ingest/pdf` — upload a single PDF file
- `POST /ingest/folder` — seed all PDFs from `backend/data/raw/` (idempotent, clears by source before re-inserting)

**Suggestion endpoint:**
- `POST /food/suggestions` — accepts `FoodSuggestionRequest` (name, ingredients, optional selected_tag_ids), returns `SuggestedTagsAndIngredientsResponse`, no DB writes

**Important:** `ingest.py` contains pure functions only (parse, chunk, embed, similarity_search) — no DB calls. `ingest_service.py` handles orchestration and DB persistence.

### Tagging System

- Tags live on `Food` via the `FoodTag` join table — **not** on `FoodLog`
- `Tag` model has `is_system` (bool) — True for predefined trigger buckets, False for user-defined custom tags
- Custom tags belong to the user who made them (`tags.username`): `GET /tags` returns the built-in tags plus the user's own, and a tag that isn't built-in or theirs can't be attached to a food. `POST /tags` always makes a custom tag
- System tags are seeded at startup: gluten, FODMAPs, nightshades, histamines, added sugar, artificial additives, dairy, FDA Big 9 allergens
- Tag confirmation flow: RAG suggests tags → user confirms → `POST /food/{food_id}/tags` persists confirmed tags
- `add_tags_to_food` in service re-fetches full `Tag` objects after inserting join rows to return `list[TagResponse]`

### Frontend (React Native + Zustand)

```
Screen (View) → Zustand Store / Local State → API Service → Backend
```

- **Screens** (`frontend/src/screens/`) — UI rendering; local state via `useState`/`useCallback`
- **API** (`frontend/src/api/`) — Axios client and typed service classes (e.g. `foodService.createFood()`)
- **Store** (`frontend/src/store/`) — Zustand global state (signed-in state, user profile, onboarding status); `useAuthStore` is persisted via AsyncStorage
- **Components** (`frontend/src/components/`) — reusable UI
- **Auth** (`frontend/src/auth/`, `frontend/src/screens/auth/`) — Clerk (`@clerk/expo`); `ClerkSessionBridge` registers Clerk's token getter, and the Axios request interceptor attaches the Clerk session token to every API call (`frontend/src/api/client.ts`)

### Testing

**Backend test fixtures** (`backend/conftest.py`):
- `db_session` — transactional isolation per test (rolls back after each test)
- `test_client` — FastAPI `TestClient` with `get_db` overridden to use `db_session`
- `authenticated_user` — creates a real local user and overrides `get_current_user` so auth-protected endpoints work without calling Clerk
- `sample_food_data`, `sample_symptom_data` — standard test data builders
- Gemini is replaced by a fake in tests (`tests/fake_gemini.py`); the live chat eval suite in `tests/live` only runs with `RUN_LIVE_CHAT_EVAL=1`

Coverage is measured only on `services/`, `repositories/`, and `main.py` (routers excluded). Threshold is 90%.

### Infrastructure

- `docker-compose.yml` — orchestrates backend, `test-db` (pgvector/pgvector:pg15), and pgAdmin
- pgAdmin UI: `http://localhost:5050` (one-time server setup: host=`test-db`, port=`5432`, user=`test_user`, pass=`test_password`, db=`test_remetra`)
- Backend API: `http://localhost:8000`, docs at `/scalar`
- Vector extension enabled automatically on startup via `CREATE EXTENSION IF NOT EXISTS vector`
- Tables created automatically on startup via `Base.metadata.create_all`. There are no migrations: a new nullable column on an existing table goes in `ADDED_COLUMNS` in `backend/database.py`, which adds it at startup
- Startup also runs a schema drift check — warns in logs if expected columns are missing
- Environment variables: copy `.env.example` to `.env`. Docker overrides `DATABASE_URL` to point at local `test-db`
- The nightly model update runs inside the API process (at the top of every hour, plus once at startup). `NIGHTLY_SCHEDULER_ENABLED=false` turns it off; `just nightly` runs a pass by hand

## Code Conventions

- **Git commits:** Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, etc.)
- **Linting:** Ruff enforced via pre-commit hooks — run `just format` before committing
- **Test coverage:** Services and repositories must maintain 90% coverage (`just test` enforces this)
- **Tests:** Use Arrange → Act → Assert; test error cases with `pytest.raises()`; async tests use `asyncio_mode = auto`
- **Routing:** Always declare specific routes before dynamic `/{id}` routes in FastAPI routers
- **Schemas:** Use `ConfigDict(from_attributes=True)` on all response schemas; use `model_validate()` not `from_orm()`
- **Dependencies:** Always `uv add`, never `pip install`. Commit both `pyproject.toml` and `uv.lock`
- **Naming:** snake_case for files and functions, PascalCase for classes. Service files: `food_service.py`. Exception: `RAGTaggingService.py` (legacy, do not rename)
