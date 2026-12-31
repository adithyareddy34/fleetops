# FleetOps  [![FleetOps CI](https://github.com/adithyareddy34/fleetops/actions/workflows/ci.yaml/badge.svg?branch=main)](https://github.com/adithyareddy34/fleetops/actions/workflows/ci.yaml)

FleetOps helps equipment rental teams reserve machines, manage yard handovers and track invoices across organizations.<br>
A retrieval-augmented generation (RAG) assistant answers policy questions using each organization’s own documents.

## Features

- **Booking and dispatch.** Compare rental estimates, request a machine and review approvals. A PostgreSQL exclusion constraint prevents overlapping bookings and maintenance windows for the same machine.
- **Returns and billing.** Record meter readings and fuel levels at handover and return. The API calculates rental charges, late fees, fuel adjustments and GST in integer paise. Staff can record partial payments and check the remaining balance.
- **Policy search.** Add a PDF, Markdown file or plain text. The AI service splits it into chunks, stores embeddings in pgvector and retrieves passages by cosine similarity. The query API returns source citations.
- **Permission-checked AI actions.** Staff and admins can add documents. Only admins can delete or re-index them. The agent scopes customer lookups to their own records and requires a signed confirmation before attempting to create a booking draft.
- **Browser voice input.** In supported browsers, speak in Indian English, review the transcript and send it. Replies can also be read aloud.

## Product tour

These screenshots use a fictional rental yard and the local AI providers. Select any image to view it at full size.

| Fleet dashboard | Booking estimates |
| --- | --- |
| [![Dashboard with six machines available and two under service](docs/screenshots/dashboard.png)](docs/screenshots/dashboard.png) | [![Seven-day estimates for six machines, including GST](docs/screenshots/bookings.png)](docs/screenshots/bookings.png) |
| **Invoices and payments** | **AI assistant** |
| [![Ledger with paid, partially paid and unpaid invoices](docs/screenshots/billing.png)](docs/screenshots/billing.png) | [![Assistant answering a late return question from the yard policy](docs/screenshots/ai-assistant.png)](docs/screenshots/ai-assistant.png) |

## Architecture

```mermaid
flowchart TD
    UI["React web app"] -->|Session cookie| API["Fastify API"]
    API -->|Bookings, rentals and payments| DB[("PostgreSQL 16 + pgvector")]
    API -->|Shared key and organization context| AI["FastAPI AI service"]
    AI -->|Document chunks and vector search| DB
    AI -.->|Optional embeddings and generation| Gemini["Gemini"]
```

| Layer | Technology | Source |
| --- | --- | --- |
| Browser | React 19, TypeScript, Vite, Tailwind CSS, Web Speech API | [Web app](apps/web/src) |
| Rental API | Node.js, Fastify, Drizzle ORM, Zod | [API modules](apps/api/src/modules) · [Shared schemas](packages/contracts/src) |
| AI service | Python, FastAPI, SQLAlchemy, local mock providers or Gemini | [Retrieval](apps/ai-service/src/services/rag_service.py) · [Agent tools](apps/ai-service/src/services/agent/executor.py) |
| Storage | PostgreSQL, GiST range constraints, pgvector | [Schema](apps/api/src/db/schema) · [Migrations](apps/api/src/db/migrate.ts) |

**Integration notes.** Some agent tools expect columns such as `booking_number` and `rental_period` that the current API migration does not create. Use the booking UI for reservations. Some dashboard totals also default to zero because their field names differ from the API response.

## Run locally

Use Node.js 22, pnpm 11.6.0, Python 3.12 and Docker with Compose. Run the following commands from the repository root in Bash or Git Bash.

### 1. Install dependencies and start PostgreSQL

```bash
git clone https://github.com/adithyareddy34/fleetops.git
cd fleetops
pnpm install --frozen-lockfile
pnpm --filter @fleetops/contracts build
python -m venv .venv
source .venv/bin/activate  # On Windows with Git Bash, use source .venv/Scripts/activate
python -m pip install -r apps/ai-service/requirements.txt
docker compose -f infrastructure/compose.yaml up -d --wait
cp -n .env.example .env
cp -n apps/ai-service/.env.example apps/ai-service/.env
```

### 2. Configure the two local environments

Use the development credentials from [compose.yaml](infrastructure/compose.yaml) in place of `<user>` and `<password>`. In each file set `DATABASE_URL` for development and `TEST_DATABASE_URL` with the database name changed to `fleetops_test_db`.

| File | Development URL | Shared key field |
| --- | --- | --- |
| `.env` | `postgresql://<user>:<password>@localhost:5439/fleetops_db` | `AI_INTERNAL_SERVICE_KEY` |
| `apps/ai-service/.env` | `postgresql+asyncpg://<user>:<password>@localhost:5439/fleetops_db` | `INTERNAL_SERVICE_KEY` |

Run `openssl rand -hex 32` three times in a private terminal. Use separate values for `SESSION_SECRET` and `COOKIE_SECRET` in the root file. Copy the third value into **both** shared key fields. Both services reject a missing or blank key. Keep the populated files out of Git.

Leave `EMBEDDING_PROVIDER` and `LLM_PROVIDER` set to `mock` for local use. To use Gemini, set the relevant provider to `gemini` and supply `GEMINI_API_KEY` in the AI service environment.

### 3. Start the services

Run `pnpm db:migrate` once. Then open three terminals at the repository root and run one command in each. Activate the Python environment in the AI terminal.

| Service | Command | Check |
| --- | --- | --- |
| API | `pnpm dev:api` | `http://localhost:4000/ready` |
| AI | `cd apps/ai-service && python -m uvicorn src.main:app --port 8000` | `http://localhost:8000/readiness` |
| Web | `pnpm --filter @fleetops/web dev` | `http://localhost:5173` |

**Try the assistant.** Register an organization and open **Knowledge Base**. Add a policy titled *Yard Return Policy* with the sentence “Late returns have a 60-minute grace period.” Open **Ask FleetOps AI** and ask “What is the grace period for late returns?”

## Tests

**158 tests** across four suites. Use a separate, disposable test database. The integration suites write and clear test data.

```bash
NODE_ENV=test pnpm db:migrate
pnpm --filter @fleetops/api test                  # 88 API tests
pnpm --filter @fleetops/web test                  # 19 web tests
(cd apps/ai-service && python -m pytest -q)        # 39 AI tests
python -m pytest -q infrastructure/tests          # 12 Compose configuration tests
```

[GitHub Actions](.github/workflows/ci.yaml) runs type checks, builds and the API, web and AI tests. A separate Docker job starts all four services and checks the database, API, AI service and compiled frontend. The 12 Compose configuration tests run separately from that smoke test.

## Engineering guides

[System architecture](docs/architecture/system-overview.md) · [Database](docs/database/schema-and-constraints.md) · [REST API](docs/api/endpoints.md) · [AI architecture](docs/AI_ARCHITECTURE.md) · [Deployment](docs/PRODUCTION_DEPLOYMENT_PLAN.md) · [Operations](docs/PRODUCTION_OPERATIONS_RUNBOOK.md)
