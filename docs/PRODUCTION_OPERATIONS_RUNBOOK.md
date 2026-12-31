# FleetOps – Production Operations & Incident Response Runbook

**Audience**: Site Reliability Engineers (SRE), DevOps Engineers, Platform Administrators  
**Classification**: Enterprise Standard Operating Procedure (SOP)  
**System**: FleetOps Equipment Rental SaaS + AI Assistant  

---

## 1. System Health & Observability

### 1.1 Health Check Endpoints
| Component | Endpoint | Protocol | Expected Status |
|---|---|---|---|
| **Fastify API Gateway** | `GET /health` | HTTP/1.1 | `200 OK` `{"status":"ok","timestamp":"..."}` |
| **Python AI Service** | `GET /health` | HTTP/1.1 | `200 OK` `{"status":"healthy","service":"fleetops-ai-service"}` |
| **AI Gateway Health** (signed-in session) | `GET /api/v1/ai/health` | HTTP/1.1 | `200 OK` `{"status":"healthy","service":"ai-microservice"}` |
| **PostgreSQL Database** | `pg_isready -h localhost -p 5432 -U fleetops_user` | TCP | Exit Code 0 |

### 1.2 Structured Logging Standard
- Fastify logs structured JSON using **Pino** (`pino.info({ organizationId, userId, action })`).
- FastAPI logs structured text and JSON with timestamps and log levels.
- All mutating operations generate append-only records in PostgreSQL `audit_logs`.

---

## 2. Database Maintenance & Migration Runbook

### 2.1 Applying Database Migrations
Migrations are managed via Drizzle ORM. Execute forward migrations inside the API container:
```bash
# In production container or CI CD runner:
node apps/api/dist/db/migrate.js
```
*Rule*: Never run destructive down migrations on a live database without full verified backup.

### 2.2 Backup & Recovery Procedures
Schedule [backup.sh](../infrastructure/scripts/backup.sh) on the host that runs the database.

**Manual On-Demand Backup**:
```bash
export POSTGRES_PASSWORD="production_db_password"
export BACKUP_DIR="/var/backups/fleetops"
bash infrastructure/scripts/backup.sh
```

**Disaster Recovery Restore**:
```bash
export POSTGRES_PASSWORD="production_db_password"
bash infrastructure/scripts/restore.sh /var/backups/fleetops/fleetops_db_backup_20261027_020000.dump
```

---

## 3. Vector Space Migration & Model Upgrade SOP

When upgrading or changing embedding models (e.g. from `mock` to `gemini-embedding-001` or `text-embedding-005`):

### 3.1 Understanding Vector Space Compatibility
Different embedding models produce vectors in incompatible geometric coordinates. The database tracks vector identity in `knowledge_documents.embedding_model` and `document_chunks.embedding_model` using canonical identifiers:
- `mock:subword-768-v1:768`
- `gemini:gemini-embedding-001:768`
- `gemini:text-embedding-005:768`

### 3.2 Executing Zero-Downtime Re-Embedding
1. Update `GEMINI_EMBEDDING_MODEL` in the AI Service environment variables.
2. Restart the AI Service container (`docker compose restart ai-service`).
3. For each document requiring vector migration, invoke the administrative regeneration endpoint via Fastify API:
   ```bash
   curl -X POST https://fleetops.yourdomain.com/api/v1/ai/documents/{document_id}/regenerate \
     -H "Cookie: fleetops_session=..." \
     -H "X-CSRF-Token: ..."
   ```
4. The endpoint re-chunks and re-embeds the text in the active vector space and updates `document_chunks.embedding_model`. Existing chunks remain queryable until replaced.

---

## 4. Operational Troubleshooting Playbooks

### Playbook A: Booking Concurrency Conflict Spikes
- **Symptom**: Customers receive `409 Conflict: Equipment already allocated`.
- **Root Cause**: Multiple customers or staff attempting to reserve overlapping date ranges for the same machine.
- **Resolution**:
  1. Inspect the equipment availability timeline via `/api/v1/bookings/availability?equipmentId=...`.
  2. Verify if a pending `DRAFT` or `PENDING_APPROVAL` booking has blocked the slot.
  3. Reject or cancel unconfirmed bookings to release the GiST allocation exclusion lock.

### Playbook B: AI Microservice Unavailability / Fallback
- **Symptom**: Chat drawer displays `Unable to process request: The AI service is temporarily unavailable.`
- **Diagnosis**:
  1. Check AI service container logs: `docker logs fleetops-ai-service-prod`.
  2. Check `/api/v1/ai/health` from a signed-in session or probe `http://localhost:8000/health` inside the AI container.
  3. Verify database connectivity: Ensure PostgreSQL container is healthy and port 5432 is accessible.
- **Fallback**: The core SaaS rental workflows (bookings, dispatch, return, billing) operate 100% independently of the AI service. If the AI service is offline, all non-AI business functions continue working without disruption.

### Playbook C: Gemini API Rate Limiting (HTTP 429)
- **Symptom**: AI responses show `HTTP 429: Resource has been exhausted`.
- **Mitigation**:
  1. AI Service automatically handles rate limits by falling back to grounded rule synthesis or returning a clear user notification.
  2. To handle high traffic, upgrade Google AI Studio tier or configure Vertex AI quotas.
  3. Alternatively, switch `EMBEDDING_PROVIDER=mock` and `LLM_PROVIDER=mock` for instant zero-cost offline operation.
