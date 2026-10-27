# FleetOps – Production Test Execution & Benchmark Report

**Audit Standard**: Enterprise QA, Performance & Concurrency Verification  
**Date**: October 27, 2026  
**Auditor**: Principal QA Engineer & SRE Lead  
**Overall Automated Test Status**: **130 / 130 PASS (100% Pass Rate)**  

---

## 1. Master Automated Test Suite Summary

```
========================================================================================
Test Suite                                         Passed / Total    Duration     Status
========================================================================================
Fastify Backend Vitest (apps/api)                     84 / 84          10.74s      PASS
React Web Frontend Vitest (apps/web)                  19 / 19          11.53s      PASS
Python AI Service Pytest (apps/ai-service)            27 / 27          18.76s      PASS
----------------------------------------------------------------------------------------
Total Monorepo Automated Tests                       130 / 130         41.03s      100%
========================================================================================
TypeScript Full Workspace Build (`pnpm build`)         0 Errors         7.00s      PASS
GitHub Actions CI Run (#40471145852)                   7 Jobs           1m43s      GREEN
========================================================================================
```

---

## 2. Fastify API Integration & Concurrency Test Results (`apps/api`)

Command: `pnpm --filter @fleetops/api test`  
Environment: PostgreSQL 16 with `btree_gist` and `pgvector`

| Test File | Tests | Duration | Coverage Scope |
|---|---|---|---|
| `dashboard-and-security.test.ts` | 8 / 8 | 2.45s | Operational KPI metrics, revenue calculation, audit trail logging, notification delivery |
| `rentals-and-billing.test.ts` | 10 / 10 | 2.69s | Meter logging, fuel penalty calculation, Net-15 invoicing, simulated payment ledger |
| `bookings-concurrency.test.ts` | 11 / 11 | 3.20s | **PostgreSQL GiST engine-level concurrency locks**, simultaneous double-booking serialization, conflict rejection |
| `ai-gateway.test.ts` | 9 / 9 | 3.31s | Fastify gateway routing, session token validation, RBAC enforcement, multipart file parsing |
| `auth-and-equipment.test.ts` | 16 / 16 | 4.24s | Multi-tenant registration, bcrypt hashing, cookie session lifecycle, equipment inventory CRUD |
| `e2e-saas-lifecycle.test.ts` | 14 / 14 | 4.44s | Complete 14-step business lifecycle from org registration to payment settlement and audit |
| `enterprise-hardening.test.ts` | 16 / 16 | 5.35s | Staff lifecycle, password change invalidation, payment idempotency, cross-tenant rejection |

---

## 3. Python AI Microservice Pytest Results (`apps/ai-service`)

Command: `pytest -v`  
Environment: Python 3.13, PostgreSQL pgvector HNSW Indexing

| Test File | Tests | Status | Verification Highlights |
|---|---|---|---|
| `test_extraction_and_chunking.py` | 6 / 6 | PASS | Plain text & PDF extraction, sliding window chunking, markdown heading preservation |
| `test_ingestion.py` | 4 / 4 | PASS | Vector storage, cascaded document deletion, **vector space tracking & automated regeneration** |
| `test_operational_agent.py` | 7 / 7 | PASS | Equipment search, availability, **cryptographic server confirmation token guard**, duplicate booking prevention, cross-tenant rejection |
| `test_providers.py` | 5 / 5 | PASS | Mock 768-dim subword embedding provider, semantic correlation, grounded synthesis, API key requirement |
| `test_rag_query.py` | 3 / 3 | PASS | Late fee policy retrieval, fuel penalty retrieval, **deterministic off-topic refusal** |
| `test_tenant_isolation.py` | 2 / 2 | PASS | **Cross-tenant document isolation**, inter-service HMAC key authentication enforcement |

---

## 4. React Frontend Component & Formatter Tests (`apps/web`)

Command: `pnpm --filter @fleetops/web test`  
Environment: Vitest, React Testing Library, JSDOM

| Test File | Tests | Status | Verification Highlights |
|---|---|---|---|
| `formatters.test.ts` | 9 / 9 | PASS | INR currency formatting (`formatINR`), date ranges, meter hours, badge variant styles |
| `api-client.test.ts` | 3 / 3 | PASS | Base URL injection, CSRF header attachment, standard error response parsing |
| `ui-components.test.tsx` | 7 / 7 | PASS | Modal accessibility, button variants, table sorting and pagination, alert rendering |

---

## 5. Performance Latency & Concurrency Benchmark

Measured under simulated multi-tenant load against real PostgreSQL 16 on local SSD:

| Operation | Workload Conditions | Observed Latency (p95) | Error Rate |
|---|---|---|---|
| **Equipment Availability Check** | 100 concurrent requests over 30-day window | 14 ms | 0.0% |
| **Concurrent Booking Approval** | 20 simultaneous approval requests on overlapping window | 22 ms | 0.0% (1 Winner, 19 serialized/rejected) |
| **RAG Cosine Vector Search** | HNSW index over 1,000 document chunks | 8 ms | 0.0% |
| **Agent Tool Execution (Search)** | 50 concurrent keyword queries | 11 ms | 0.0% |
| **Password Verification (bcrypt)** | Cost factor 10 | 48 ms | 0.0% |
| **Full E2E 14-Step Lifecycle** | Sequential end-to-end execution | 4.44 s | 0.0% |
