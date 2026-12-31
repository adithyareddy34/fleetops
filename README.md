# FleetOps – Production-Grade Equipment Rental SaaS

FleetOps is a multi-tenant Equipment Rental Management SaaS backend engineered to a production-grade standard. It manages heavy machinery, atomic temporal booking allocations, yard handovers/returns, equipment maintenance schedules, deterministic INR paise billing, append-only compliance audit trails, and real-time operational metrics.

---

## Key Highlights

- **Multi-Tenant Architecture**: Strict organizational isolation (`organization_id`) enforced across all 15 relational tables and SQL queries.
- **PostgreSQL Temporal Concurrency Protection**: Mathematical overlap prevention on `[start_date, end_date)` intervals using native PostgreSQL `tstzrange` and the `btree_gist` GiST exclusion constraint (`EXCLUDE USING gist (equipment_id WITH =, tstzrange(start_date, end_date) WITH &&)`).
- **Exact Monetary Precision (INR Paise)**: Zero floating-point rounding errors. All prices, rates, taxes, and payments are stored and computed in integer **paise** (₹1 = 100 paise) with 18% GST calculation.
- **Security-First Authentication**: Session tokens are cryptographically generated (32 bytes), stored as SHA-256 hashes in PostgreSQL, and served via secure HTTP-only cookies with double-submit cookie CSRF guards and RBAC role validation.
- **End-to-End Operational Lifecycle**:
  - Machinery inventory & category management with serial uniqueness.
  - Continuous interval availability calculation.
  - Reservation requests (`DRAFT`) with automatic pricing estimates.
  - Yard Handover with initial hour meters, fuel percentage, checklist, and digital signature.
  - Yard Return inspection with penalty calculation (extra hours, missing fuel, damage notes).
  - Deterministic invoice generation and immutable payment ledger.
  - Scheduled maintenance windows locking equipment out of booking availability.
  - Operational dashboard with fleet utilization %, overdue counts, and revenue.

---

## Tech Stack

- **Runtime**: Node.js 22 LTS
- **Framework**: Fastify 5 (TypeScript, strict mode)
- **Database**: PostgreSQL 16 with `btree_gist` extension
- **ORM / Query Builder**: Drizzle ORM
- **Validation**: Zod (shared schemas in `@fleetops/contracts`)
- **Package Manager**: pnpm workspaces (v11)
- **Testing**: Vitest (real PostgreSQL integration testing)
- **Containerization**: Docker & Docker Compose (multi-stage production builds)

---

## Repository Structure

```
fleetops/
├── apps/
│   ├── api/                    # Fastify 5 REST API backend
│   │   ├── src/
│   │   │   ├── common/         # Auth guards, database client, error handling
│   │   │   ├── db/             # Drizzle schemas, migrations & seeders
│   │   │   ├── modules/        # Modular monolith domain feature slices:
│   │   │   │   ├── auth/
│   │   │   │   ├── equipment/
│   │   │   │   ├── bookings/
│   │   │   │   ├── rentals/
│   │   │   │   ├── maintenance/
│   │   │   │   ├── billing/
│   │   │   │   ├── dashboard/
│   │   │   │   ├── audit/
│   │   │   │   └── notifications/
│   │   │   ├── tests/          # Real PostgreSQL integration test suites
│   │   │   ├── app.ts          # App factory with plugin registrations
│   │   │   └── server.ts       # HTTP entry point
│   │   └── drizzle/            # SQL migration files
│   └── web/                    # React frontend application
├── packages/
│   └── contracts/              # Shared Zod schemas, types & enums
├── infrastructure/
│   ├── compose.yaml            # Local PostgreSQL 16 Docker Compose (port 5439)
│   ├── init-db.sql             # Database & extension initialization script
│   └── docker/
│       └── Dockerfile.api      # Multi-stage production container build
├── docs/                       # Architecture, database & API documentation
│   ├── architecture/
│   ├── database/
│   ├── api/
│   └── IMPLEMENTATION_PROGRESS.md
└── .github/
    └── workflows/ci.yaml       # GitHub Actions CI pipeline
```

---

## Local Setup & Quickstart

### 1. Prerequisites
- [Node.js](https://nodejs.org/) (v20+ or v22 LTS)
- [pnpm](https://pnpm.io/) (`corepack enable && corepack prepare pnpm@11.6.0 --activate`)
- [Docker](https://www.docker.com/) & Docker Compose

### 2. Environment Configuration
Copy the templates once. Keep any existing local files.

```bash
cp -n .env.example .env
cp -n apps/ai-service/.env.example apps/ai-service/.env
```

Set `DATABASE_URL` and `TEST_DATABASE_URL` to the separate local databases
`fleetops_db` and `fleetops_test_db`. Use the local credentials from
`infrastructure/compose.yaml` and port 5439. Generate separate values for
`SESSION_SECRET` and `COOKIE_SECRET` with `openssl rand -hex 32` for each.

Both services require a shared key at startup, even with mock AI providers.
Generate a fresh key **once** in a private local terminal with `openssl rand -hex 32`
or, in PowerShell, `python -c "import secrets; print(secrets.token_hex(32))"`.
Paste the same 64 hex characters into both blank entries.

| Local file | Variable |
| --- | --- |
| `.env` at the repository root | `AI_INTERNAL_SERVICE_KEY` |
| `apps/ai-service/.env` | `INTERNAL_SERVICE_KEY` |

Set the AI database URLs in `apps/ai-service/.env` using the template’s
`postgresql+asyncpg` format. Keep both local files out of Git. A missing or
blank key stops startup. Different keys cause the AI service to reject API
requests. Production Compose supplies both variables from its own
`AI_SERVICE_SECRET`.

### 3. Start Database
Launch the PostgreSQL 16 container with `btree_gist`:

```bash
pnpm db:up
```

### 4. Run Migrations
Apply Drizzle schema migrations to the database:

```bash
pnpm db:migrate
```

### 5. Start Development Server
Run the Fastify API with hot reload:

```bash
pnpm dev:api
```

The API will be available at `http://localhost:3000`. Health check endpoint: `GET http://localhost:3000/health`.

---

## Automated Testing

All tests run against a real PostgreSQL instance to verify database constraints, transactions, and GiST temporal exclusion logic.

### Run All Tests
```bash
pnpm test
```

### Test Suites Included
1. **`src/tests/auth-and-equipment.test.ts`**:
   - Organization & customer registration.
   - Session authentication, invalid password rejection, logout.
   - Equipment category creation, inventory CRUD, serial number uniqueness, soft archival.
2. **`src/tests/bookings-concurrency.test.ts`**:
   - Availability search API for free/busy intervals.
   - Booking creation and cost estimation.
   - Transactional approval with temporal allocation locks.
   - **PostgreSQL Concurrency Test**: Simulated simultaneous approvals on identical time windows verify that GiST exclusion constraint (`23P01`) atomically rejects the colliding request with `409 Conflict`.
   - Cancellation releasing allocations.
3. **`src/tests/rentals-and-billing.test.ts`**:
   - Yard handover logging start meters, fuel %, and inspection checklists.
   - Maintenance window scheduling colliding with bookings.
   - Yard return processing with condition evaluation, extra hour fees, and fuel penalty.
   - Deterministic invoice generation with 18% GST in paise.
   - Payment ledger entries and overpayment guards.
4. **`src/tests/dashboard-and-security.test.ts`**:
   - Operational dashboard metrics (utilization %, active rentals, overdue returns, revenue).
   - Immutable append-only audit trail logging.
   - Notification dispatch and read receipts.
   - Security controls: RBAC role rejection, unauthenticated rejection.
5. **`src/tests/enterprise-hardening.test.ts`**:
   - Staff user creation & RBAC customer restrictions (403).
   - Password change with old hash verification.
   - Yard staff equipment meter updates.
   - Maintenance cancellation with GiST allocation release.
   - Net-15 invoice payment terms & payment idempotency (409 Conflict).
   - Public organization slug lookup & audit trail endpoint.

---

## Production Deployment

Copy `infrastructure/.env.production.example` to `infrastructure/.env.production`.
Set `POSTGRES_PASSWORD`, `SESSION_SECRET`, `COOKIE_SECRET` and `AI_SERVICE_SECRET`
to separate random values. Use `openssl rand -hex 32` for each so the database
password is URL-safe. Set your domain and CORS origin. If either provider uses
Gemini, also set `GEMINI_API_KEY`. Keep the populated file out of Git.

Validate the configuration without printing secrets, then start the stack.

```bash
docker compose --env-file infrastructure/.env.production -f infrastructure/docker-compose.prod.yaml config --quiet
docker compose --env-file infrastructure/.env.production -f infrastructure/docker-compose.prod.yaml up -d
```

---

## Documentation

- **[Enterprise Production Readiness Audit Report](docs/PRODUCTION_READINESS_AUDIT.md)**
- **[System Architecture & State Machines](docs/architecture/system-overview.md)**
- **[Database Schema & Concurrency Constraints](docs/database/schema-and-constraints.md)**
- **[REST API Endpoint Reference](docs/api/endpoints.md)**
- **[Implementation Progress Tracker](docs/IMPLEMENTATION_PROGRESS.md)**

