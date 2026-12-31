# FleetOps – Production Security & Threat Model Audit

**Audit Standard**: OWASP ASVS 5.0, OWASP API Top 10, OWASP LLM Applications Top 10  
**Date**: October 27, 2026  
**Auditor**: Principal DevSecOps & AI Systems Security Engineer  
**Security Status**: **PASSED – ALL REMEDIATIONS VERIFIED**  

---

## 1. Executive Security Summary

An exhaustive security and threat model evaluation was performed across the FleetOps application monorepo, covering the React web application, Fastify API gateway, Python AI microservice, PostgreSQL pgvector database, and external Gemini AI boundaries.

### Remediated Security Findings
| ID | Finding Description | Severity | Remediation | Status |
|---|---|---|---|---|
| **SEC-01** | LLM independent mutation vulnerability: LLM-generated arguments could trigger bookings without server quote validation | **P0** | Implemented HMAC-SHA256 cryptographically signed `confirmation_token` bound to customer, equipment, interval, and price. | **FIXED & TESTED** |
| **SEC-02** | Docker entry point mismatch in `apps/api/Dockerfile` targeting non-existent `index.js` | **P1** | Corrected entry point to `server.js` and included `packages/contracts` workspace build. | **FIXED & TESTED** |
| **SEC-03** | Gemini Developer API model incompatibility (`text-embedding-005` vs `gemini-embedding-001`) | **P1** | Set default model to `gemini-embedding-001` with explicit 768-dim output and flexible env override. | **FIXED & TESTED** |
| **SEC-04** | Missing fastify gateway endpoint for administrative document embedding migration | **P2** | Added `POST /api/v1/ai/documents/:id/regenerate` with `ADMIN` RBAC and audit logging. | **FIXED & TESTED** |

---

## 2. OWASP ASVS 5.0 Control Verification

### 2.1 V2: Authentication & Session Management
- **Cryptographic Session Tokens**: Sessions use 32-byte cryptographically random tokens hashed via SHA-256 before storage in PostgreSQL (`sessions` table). Raw tokens are never logged or persisted.
- **Secure Cookie Flags**: Cookies are served with `HttpOnly`, `SameSite=Lax`, and `Secure` (in production).
- **Password Hashing**: Uses `bcryptjs` with a work factor of 10. Passwords require minimum 8 characters with digit and special character checks.
- **Self-Serve Rotation**: `POST /api/v1/auth/change-password` requires current password validation before updating the hash, immediately revoking all other active sessions.

### 2.2 V4: Access Control & Multi-Tenancy (BOLA / IDOR)
- **Tenant Isolation**: Every database table (`users`, `equipment`, `bookings`, `invoices`, `knowledge_documents`, `document_chunks`, `audit_logs`) includes a mandatory `organization_id` column.
- **Query Scoping**: Every SQL query and Drizzle ORM query filters explicitly by `eq(table.organizationId, req.organization.id)`.
- **Negative Testing Evidence**: Integration tests in `enterprise-hardening.test.ts` and `test_tenant_isolation.py` confirm that attempts by Organization B to read or modify Organization A's records return `404 Not Found` or `ToolExecutionError`.

### 2.3 V8: Data Protection & Financial Integrity
- **Paise Precision**: All monetary values are strictly represented as 64-bit integer minor units (**paise**: ₹1 = 100 paise) across PostgreSQL, Fastify, TypeScript contracts, and the Python AI agent. Floating-point rounding errors are impossible by design.
- **Payment Idempotency**: Payment ledger records require unique client `referenceId` values. Duplicate submissions for the same payment reference return `409 Conflict`.
- **Concurrency Protection**: Equipment availability is governed at the PostgreSQL engine level via `btree_gist` exclusion constraints over `tstzrange` intervals. Simultaneous booking race conditions are physically serialized by the database engine.

---

## 3. OWASP Top 10 for LLM Applications Audit

### 3.1 LLM01: Prompt Injection Resistance
- **Architecture**: The Python agent strictly separates user queries from system prompts.
- **Tool Parameter Boundary**: The LLM cannot execute raw SQL or arbitrary code. It can only emit structured JSON tool call parameters validated by Pydantic schemas.
- **Confirmation Token Guard (SEC-01)**: Even if a malicious prompt tricks the LLM into returning `confirmed=True`, the Python executor checks the cryptographically signed `confirmation_token`. Because the LLM does not possess the server's private HMAC key, forged confirmation parameters are immediately rejected with `ToolExecutionError`.

### 3.2 LLM02: Sensitive Information Disclosure
- **Tenant-Filtered Retrieval**: Vector similarity searches query only chunks matching `WHERE organization_id = :org_id`. Cross-tenant prompt grounding is architecturally prevented.
- **Audit Logging**: All agent interactions, tool calls, and RAG questions are logged to immutable append-only `audit_logs` without storing sensitive customer authentication credentials.

### 3.3 LLM06: Excessive Agency / Unauthorized Tool Execution
- **Strict Role Boundaries**:
  - `CUSTOMER`: Can search equipment, estimate price, check booking status for own bookings, view own invoices, and draft booking requests with confirmed token.
  - `STAFF`: Can view yard inventory, inspect machines, approve bookings, record handovers, and check returns.
  - `ADMIN`: Can manage staff, update tariffs, delete equipment, delete knowledge documents, and trigger vector re-embedding migrations.

---

## 4. Dependency Vulnerability Assessment (`pnpm audit`)

| Package | Version | Advisory | Real World Impact in FleetOps | Recommendation |
|---|---|---|---|---|
| `drizzle-orm` | 0.38.4 | GHSA-gpj5-g38j-94v9 | Zero impact: All queries use static schema objects with parameterized values, not dynamic table names. | Upgrade to 0.45+ during scheduled maintenance. |
| `zod` | 3.24.2 | GHSA-mrhx-c7xc-m3w5 | Zero impact: Fastify enforces `bodyLimit: 1048576` (1MB) and all schemas enforce bounded max string/array lengths. | Upgrade to Zod 4 when released stable. |

---

## 5. Security Verdict

The FleetOps application exhibits defense-in-depth across all tiers:
- Cryptographic session and confirmation tokens
- Engine-level exclusion locks for booking concurrency
- Strict tenant filtering on all queries and pgvector searches
- Verified non-root Docker execution with health checks

**Security Audit Verdict**: **APPROVED FOR ENTERPRISE STAGING AND PRODUCTION**.
