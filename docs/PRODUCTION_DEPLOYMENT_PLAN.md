# FleetOps – Production Deployment Plan & Cloud Architecture

**Document Version**: 1.0.0  
**Target Environment**: Production / Staging  
**Classification**: Enterprise Multi-Tenant SaaS  
**Auditor**: Principal Cloud Architect & SRE Lead  

---

## 1. System Architecture Overview

FleetOps is deployed as a secure, containerized multi-tier microservice architecture:

```
                            [ Internet HTTPS Client ]
                                        │
                                        ▼ (Port 443 / TLS Termination)
                             ┌─────────────────────┐
                             │ Nginx Ingress / Web │
                             │  (apps/web dist)    │
                             └──────────┬──────────┘
                                        │
                         ┌──────────────┴──────────────┐
                         │ Reverse Proxy /api/*        │
                         ▼                             ▼
              ┌─────────────────────┐        ┌─────────────────────┐
              │ Fastify Business API│◄──────►│ Python FastAPI AI   │
              │     (apps/api)      │  HMAC  │    (ai-service)     │
              └──────────┬──────────┘        └──────────┬──────────┘
                         │                              │
                         │ PostgreSQL Connection        │ pgvector Cosine
                         │ (Drizzle ORM)                │ (asyncpg)
                         ▼                              ▼
              ┌────────────────────────────────────────────────────┐
              │          PostgreSQL 16 High-Availability           │
              │  - btree_gist (engine exclusion availability)       │
              │  - pgvector (HNSW cosine semantic retrieval)       │
              │  - Multi-tenant isolation (organization_id)        │
              └────────────────────────────────────────────────────┘
```

---

## 2. Infrastructure Hosting Options & Cost Analysis

| Component | Option A: Managed Cloud (AWS) | Option B: Cloud VPS (DigitalOcean / Hetzner) | Option C: Google Cloud Platform (GCP) |
|---|---|---|---|
| **Frontend** | CloudFront + S3 ($5/mo) | Nginx on Droplet ($0 add-on) | Cloud CDN + Cloud Storage ($5/mo) |
| **Business API** | ECS Fargate (0.5 vCPU, 1GB) ($18/mo) | 4GB / 2 vCPU Droplet ($24/mo) | Cloud Run (auto-scaled) ($20/mo) |
| **Python AI** | ECS Fargate (0.5 vCPU, 1.5GB) ($24/mo) | Included in Droplet | Cloud Run (0.5 vCPU, 1.5GB) ($25/mo) |
| **PostgreSQL** | RDS PostgreSQL 16 (db.t4g.small) ($35/mo) | Managed PostgreSQL ($30/mo) or Local ($0) | Cloud SQL for PostgreSQL ($45/mo) |
| **Storage / Backups** | S3 Standard + Glacier ($3/mo) | Spaces Object Storage ($5/mo) | Cloud Storage Nearline ($3/mo) |
| **Gemini AI API** | Pay-as-you-go per million tokens ($5-15/mo) | Pay-as-you-go ($5-15/mo) | Pay-as-you-go ($5-15/mo) |
| **Total Estimated** | **~$90 – $100 / month** | **~$59 – $69 / month** | **~$98 – $113 / month** |

**Recommendation for Initial Production**:
- **Option B (Dedicated Cloud Droplet with Docker Compose)** for staging and early enterprise pilots ($59/mo), scaling to **Option A (AWS Fargate + RDS)** when horizontal replica auto-scaling is needed.

---

## 3. Container Hardening & Runtime Specifications

### 3.1 Container Images
1. **Frontend (`apps/web`)**:
   - Base Builder: `node:22-alpine` (LTS)
   - Runtime: `nginx:1.25-alpine`
   - Execution: Static HTML/JS/CSS served with gzip compression and client-side SPA routing (`try_files $uri $uri/ /index.html;`).
2. **Business API (`apps/api`)**:
   - Base Builder: `node:22-alpine` (LTS)
   - Runtime: `node:22-alpine`
   - Unprivileged User: `fleetops` (UID 10001)
   - Healthcheck: `curl -f http://localhost:4000/api/v1/health || exit 1` (interval 15s, timeout 5s, retries 3)
   - Entry Point: `apps/api/dist/server.js`
3. **AI Microservice (`apps/ai-service`)**:
   - Base Runtime: `python:3.12-slim`
   - Unprivileged User: `fleetops` (UID 10001)
   - Healthcheck: `curl -f http://localhost:8000/health || exit 1`
   - Process Manager: `uvicorn src.main:app --host 0.0.0.0 --port 8000 --workers 2`
4. **Database (`postgres`)**:
   - Base Image: `pgvector/pgvector:pg16`
   - Extensions Enabled: `btree_gist`, `vector`

---

## 4. Production Secret & Environment Configuration

All production credentials must be injected via external environment variables or AWS Secrets Manager / Vault. Never commit secrets to Git.

### 4.1 Master Environment Checklist
- `DATABASE_URL`: Production PostgreSQL URI (`postgresql://...`)
- `AI_DATABASE_URL`: Production asyncpg URI (`postgresql+asyncpg://...`)
- `SESSION_SECRET`: 64+ char random hex string for SHA-256 session signature
- `AI_SERVICE_SECRET`: 64+ char HMAC key for inter-service authentication
- `GEMINI_API_KEY`: Developer-owned Google AI Studio / GCP Gemini key
- `GEMINI_EMBEDDING_MODEL`: `gemini-embedding-001` (Developer API) or `text-embedding-005` (Vertex AI)
- `SECURE_COOKIES`: `true` (enforces HTTPS `__Host-` or `Secure; HttpOnly; SameSite=Lax`)
- `CORS_ORIGIN`: Canonical HTTPS domain (e.g. `https://fleetops.company.com`)
- `COOKIE_DOMAIN`: Production apex or subdomain

---

## 5. Continuous Deployment & Release Pipeline (CI/CD)

The GitHub Actions release workflow (`.github/workflows/ci.yml`) runs on all pushes and PRs to `main`:
1. **Lint & Contract Verification**: `pnpm --filter @fleetops/contracts build`
2. **Backend Automated Vitest**: 84 tests executed against real PostgreSQL container with `btree_gist` and `pgvector`
3. **Frontend Automated Vitest**: 19 tests executed with React Testing Library and JSDOM
4. **AI Microservice Automated Pytest**: 27 tests executed with async SQLAlchemy and mock embedding providers
5. **Production Docker Builds**: Multi-stage image build verification for API, Web, and AI Service
6. **Deployment Trigger**: Tagged releases (`v*.*.*`) trigger automated container registry push and staging rolling update.
