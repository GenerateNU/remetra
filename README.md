# Remetra

A mobile app that helps people with autoimmune and gut conditions find which foods trigger their symptoms.

## Overview

Users log what they eat and how they feel. Every night, Remetra updates a per-person model that links food groups (gluten, lactose, nightshades, FODMAPs and others) to gut, skin and head symptoms, accounting for the typical delay between eating and reacting. Results appear on the Insights tab as **Likely trigger**, **Still learning** or **Looks fine**, starting 7 days after the first logged meal.

### Features

- **Food logging:** search saved meals, build new ones from an ingredient list, scan barcodes (Open Food Facts), or say the meal out loud ("Say it", parsed by Gemini)
- **Symptom logging:** location, sensation and intensity, with safety messages for red-flag symptoms
- **Trigger Finder:** a nightly probability model over a taxonomy of about 490 ingredients mapped to 40 trigger components (see [docs/model-v2-overview.md](./docs/model-v2-overview.md))
- **Insights:** weekly results showing likely triggers, foods that look fine, and foods still being learned
- **Ask Remetra:** a chatbot that answers questions about your own logs and can draft food and symptom entries
- **Cookbook:** recipe library, favourites, a weekly meal planner, and a nightly "Tonight's dinner" pick
- **Check-ins:** a lock-screen notification an hour after a meal asking how you feel, plus an evening reminder
- **Onboarding and profile:** conditions, foods avoided and suspected, and a plant that grows as you log

## Tech Stack

- **Mobile:** React Native + Expo (SDK 58), TypeScript, NativeWind, Zustand, React Navigation
- **Backend:** FastAPI (Python 3.11), SQLAlchemy, Pydantic v2
- **Database:** PostgreSQL 15 with pgvector
- **Auth:** Clerk
- **AI:** Google Gemini (chat, voice parsing, recipe writing)
- **Infrastructure:** Docker for local development, Railway for the hosted API and database, EAS for app builds, GitHub Actions for CI

## Getting Started

### Prerequisites

- [Docker](https://www.docker.com/) and [just](https://github.com/casey/just)
- [uv](https://docs.astral.sh/uv/) (only needed to add Python dependencies)
- Node 22.13+ and npm 11+
- [Expo Go](https://expo.dev/go) on your phone, or Xcode / Android Studio for a simulator
- Keys: a Clerk application (secret + publishable keys) and a Gemini API key

### 1. Environment files

```bash
cp .env.example .env                    # backend: CLERK_SECRET_KEY, GEMINI_API_KEY
cp frontend/.env.example frontend/.env  # app: EXPO_PUBLIC_API_URL, EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY
```

| Variable | Where | Purpose |
|----------|-------|---------|
| `CLERK_SECRET_KEY` | `.env` | Verifies Clerk sign-in tokens |
| `GEMINI_API_KEY` | `.env` | Chatbot, voice logging, recipe generation |
| `NIGHTLY_SCHEDULER_ENABLED` | `.env` | `false` turns off the hourly model update |
| `CLERK_JWT_KEY`, `CLERK_AUTHORIZED_PARTIES` | `.env` (optional) | Networkless token verification and allowed origins |
| `EXPO_PUBLIC_API_URL` | `frontend/.env` | Backend URL: the Railway URL, or your computer's LAN address (e.g. `http://192.168.x.x:8000`) for a local backend on a real phone |
| `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` | `frontend/.env` | Clerk key for the app |
| `EXPO_PUBLIC_CHAT_MOCK` | `frontend/.env` | `true` uses canned chatbot replies (dev only) |

Docker sets `DATABASE_URL` to the local database for you.

### 2. Backend

```bash
just setup         # build Docker images (first time)
just dev           # start the API, database and pgAdmin with hot reload
just seed-recipes  # load the recipe library (the ingredient taxonomy loads automatically on startup)
just mock          # optional: create mock users with 60 days of data
```

- API: http://localhost:8000 (interactive docs at http://localhost:8000/scalar)
- pgAdmin: http://localhost:5050 (setup steps in [README-DEV.md](./README-DEV.md))

### 3. App

```bash
just fe-install  # install npm dependencies
just fe          # start the Expo dev server, then scan the QR code with Expo Go
```

Lock-screen notification buttons and background check-ins only partly work in Expo Go; use a development build (`eas build --profile development`) to test them fully.

## Common Commands

| Command | Description |
|---------|-------------|
| `just setup` | Build Docker images |
| `just dev` | Start backend services with hot reload |
| `just down` | Stop all services |
| `just rebuild` | Rebuild images after adding dependencies |
| `just test` | Run backend tests (90% coverage required) — **wipes your local database**, reseed afterwards |
| `just lint` / `just format` | Check / auto-fix Python code with Ruff |
| `just fe` | Start the Expo dev server |
| `just fe-test` | Run app tests |
| `just seed-recipes` | Load the recipe library (skips recipes that already exist) |
| `just mock` / `just mock-clear` | Create / delete `mock_` users |
| `just nightly` | Run the nightly model update for every user now |
| `just reset-db` | Wipe and recreate the database schema |

Run `just --list` to see every command.

## Deployment

- **Backend:** Railway builds `Dockerfile.backend` and redeploys on every push to `main` (`railway.json`). Each start runs `backend/scripts/start.sh`, which prepares the database, loads the ingredient taxonomy and starts the API. The nightly model update runs inside the API process every hour. Recipes are loaded by hand against the production database.
- **App:** built with EAS (`frontend/eas.json`: development, preview and production profiles, bundle ID `com.remetra`). The app is not yet published to TestFlight or the App Store.

## Project Structure

```
remetra/
├── backend/
│   ├── routers/        # HTTP endpoints
│   ├── services/       # business logic
│   ├── repositories/   # database access
│   ├── models/         # SQLAlchemy tables
│   ├── schemas/        # Pydantic request/response shapes
│   ├── analysis/       # trigger model (model v2)
│   ├── chatbot/        # Ask Remetra prompts, context and safety rules
│   ├── data/           # ingredient taxonomy, symptom routing, recipes
│   ├── scripts/        # startup, seeding, mock users, nightly runner
│   └── tests/
├── frontend/
│   └── src/
│       ├── screens/        # app screens
│       ├── components/     # reusable UI
│       ├── navigation/     # tabs and stacks
│       ├── api/            # typed API clients
│       ├── store/          # Zustand state
│       └── notifications/  # check-in notifications
├── docs/               # architecture, testing, troubleshooting, model design
└── .github/workflows/  # CI
```

## Documentation

- [README-DEV.md](./README-DEV.md): full development setup, git workflow and troubleshooting
- [frontend/README-DEV.md](./frontend/README-DEV.md): app architecture and patterns
- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md), [docs/TESTING.md](./docs/TESTING.md), [docs/TROUBLESHOOTING.md](./docs/TROUBLESHOOTING.md)
- [docs/model-v2-overview.md](./docs/model-v2-overview.md): how the trigger model works
- [backend/scripts/mock_users/README.md](./backend/scripts/mock_users/README.md): mock data generator

## Team

Built by Generate Product Development Studio at Northeastern University.

## Contributing

See [README-DEV.md](./README-DEV.md) for setup and guidelines. Commits and PR titles follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:` …).
