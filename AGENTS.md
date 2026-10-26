# FleetOps – Engineering & Agent Workflow Guidelines

## Core Principles
1. **Autonomous Development Loop**:
   INSPECT → PLAN SUBTASK → IMPLEMENT → RUN TESTS → FIX ERRORS → RE-TEST → UPDATE PROGRESS → CONTINUE.
2. **Production-Grade Standard**:
   - Strict TypeScript everywhere (`noImplicitAny`, `strictNullChecks`).
   - Modular Monolith architecture: Routes → Validation Schemas → Services → Repositories → Database Constraints.
   - Never put business logic directly inside route handlers.
   - Currency: Indian Rupee (INR) stored as integer minor units (**paise**: ₹1 = 100 paise) to prevent floating-point rounding errors.
   - Availability & Concurrency: Enforced at PostgreSQL engine level using `tstzrange` and `btree_gist` exclusion constraints. No naive application-level boolean availability flags.
   - Multi-Tenancy: Strict tenant isolation (`organization_id` on all tables, filtered in all queries).
   - Sessions: Cryptographically random tokens stored as SHA-256 hashes in database, served via secure HTTP-only cookies.
3. **Verification**:
   - Never claim tests passed without executing them.
   - Run integration tests against real PostgreSQL.
   - Maintain `docs/IMPLEMENTATION_PROGRESS.md` after each completed milestone.
