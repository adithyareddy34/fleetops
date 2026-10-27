# FleetOps AI Architecture Specification
**Enterprise Heavy Equipment Rental Management SaaS with Grounded RAG & Operational Voice AI**

---

## 1. Executive Summary & Topography

FleetOps integrates a modern enterprise SaaS architecture with an intelligent, multi-tenant Retrieval-Augmented Generation (RAG) knowledge engine, operational agent tool calling, and hands-free voice interaction.

```mermaid
graph TD
    Client["React 19 Frontend<br/>(Desktop & Yard Tablet)"]
    WebSpeech["Web Speech API<br/>(STT & TTS Engine)"]
    Gateway["Fastify 5 Enterprise Gateway<br/>(:4000)"]
    AIService["FastAPI AI Service<br/>(:8000)"]
    Postgres[("PostgreSQL 16 + pgvector<br/>(:5439)")]

    Client <-->|Microphone / Spoken Audio| WebSpeech
    Client -->|Authenticated HTTP Requests| Gateway
    Gateway -->|Tenant Scoped JWT / Headers| AIService
    Gateway -->|Relational Queries & Auth| Postgres
    AIService -->|Vector Search HNSW / Tool Execution| Postgres
```

### Component Roles & Boundaries

| Component | Technology | Primary Responsibility | Isolation Boundary |
| :--- | :--- | :--- | :--- |
| **Frontend Web** | React 19, Vite, TailwindCSS, Lucide | Responsive UI, interactive drawer, Voice STT/TTS | Browser sandbox, CSRF token handling |
| **API Gateway** | Fastify 5, TypeScript, Drizzle ORM | Session authority, RBAC, CSRF, Audit logging | HTTP-only cookie, SHA-256 tokens |
| **AI Service** | Python 3.12, FastAPI, SQLAlchemy | Document chunking, vector embedding, RAG synthesis, Agent tool execution | TenantContext (`X-Organization-Id`, `X-Internal-Service-Key`) |
| **Database** | PostgreSQL 16, pgvector, btree_gist | Relational state, audit logs, vector embeddings (`vector(768)`) | Row-level `organization_id`, `tstzrange` exclusion |

---

## 2. Multi-Tenant RAG Knowledge Engine

### Ingestion Pipeline
1. **Document Upload**: Multi-format ingestion supporting PDF (via `pypdf`), Markdown, and plain text.
2. **Semantic Chunking**: Configured with `CHUNK_SIZE=600` characters and `CHUNK_OVERLAP=100` characters with section header awareness.
3. **Deterministic & Provider Embeddings**:
   - **MockEmbeddingProvider**: Generates deterministic 768-dimensional normalized vectors using FastText-style subword character 3-grams, suffix stemming (`ing`, `ery`, `ers`, `ed`, `es`, `s`), and interrogative stop-word elimination. Guarantees 100% offline testing with >0.28 cosine similarity on inflected domain terms.
   - **GeminiEmbeddingProvider**: Connects to Google GenAI Python SDK (`google-genai` / `text-embedding-004`) when developer-owned API keys are populated.
4. **Vector Storage**: Stored in `knowledge_documents` and `document_chunks` with `vector(768)`.

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Yard Administrator
    participant Gateway as Fastify AI Gateway
    participant AI as FastAPI AI Service
    participant DB as PostgreSQL pgvector

    Admin->>Gateway: POST /api/v1/ai/documents/upload (PDF/TXT)
    Gateway->>Gateway: Verify RBAC (ADMIN/STAFF) & CSRF Token
    Gateway->>AI: Forward Multipart with X-Organization-Id & Service Key
    AI->>AI: Extract Text, Chunk (600 chars, 100 overlap)
    AI->>AI: Generate 768-dim Embeddings
    AI->>DB: INSERT INTO knowledge_documents & document_chunks (tenant scoped)
    AI-->>Gateway: Ingestion Metadata (Chunks count, File Hash)
    Gateway->>DB: Log Audit Trail (AI_DOCUMENT_INGEST)
    Gateway-->>Admin: 201 Created
```

### pgvector Query & Similarity Search
- **Indexing Strategy**: HNSW (Hierarchical Navigable Small World) index with cosine distance operator `<=>`:
  ```sql
  CREATE INDEX IF NOT EXISTS idx_document_chunks_embedding 
  ON document_chunks USING hnsw (embedding vector_cosine_ops);
  ```
- **Strict Tenant Scoping**: Every vector search query enforces `WHERE organization_id = :org_id` at the database engine level, preventing cross-tenant information leakage.

---

## 3. Operational AI Agent & Tool Calling Architecture

The Operational AI Agent enables site dispatchers and customers to execute authoritative business inquiries and draft workflows through natural language.

```mermaid
flowchart TD
    UserQuery["User Natural Query / Voice Transcript"] --> AgentService["Operational Agent Orchestrator"]
    AgentService --> IntentDetect{"Intent Classifier"}
    
    IntentDetect -->|"Equipment Search"| ToolSearch["search_equipment"]
    IntentDetect -->|"Schedule Check"| ToolAvail["check_availability"]
    IntentDetect -->|"Price Quote"| ToolPrice["estimate_price"]
    IntentDetect -->|"Booking Inquiry"| ToolStatus["get_booking_status"]
    IntentDetect -->|"Billing Inquiry"| ToolInvoices["get_customer_invoices"]
    IntentDetect -->|"Booking Request"| ToolBook["create_booking_request"]
    IntentDetect -->|"General Policy / Manual"| FallbackRAG["pgvector RAG Retrieval"]
    
    ToolSearch --> ReturnJSON["Structured Tool Result + Natural Summary"]
    ToolAvail --> ReturnJSON
    ToolPrice --> ReturnJSON
    ToolStatus --> ReturnJSON
    ToolInvoices --> ReturnJSON
    ToolBook --> HumanGuard{"Confirmed by User?"}
    HumanGuard -->|No| PromptConfirm["Return Status: CONFIRMATION_REQUIRED<br/>Tariff & Deposit Breakdown"]
    HumanGuard -->|Yes| InsertDraft["Insert DRAFT Booking<br/>Status: REQUESTED"]
    FallbackRAG --> ReturnJSON
```

### Implemented Tool Specifications

| Tool Name | Scope / Permissions | Functionality | Deterministic Guarantees |
| :--- | :--- | :--- | :--- |
| `search_equipment` | CUSTOMER, STAFF, ADMIN | Search active fleet by query, make, model, or max rate | Tenant-isolated, excludes decommissioned units |
| `check_availability` | CUSTOMER, STAFF, ADMIN | Checks rental window against active bookings using PostgreSQL `&&` exclusion | Zero booking collisions |
| `estimate_price` | CUSTOMER, STAFF, ADMIN | Calculates rental days, subtotal, 18% GST, and security deposit | Authoritative integer paise arithmetic; zero LLM hallucination |
| `get_booking_status` | Role-Scored (CUSTOMER restricted to own records) | Fetches real-time status of bookings by ID or number | Customer tenant boundary strictly enforced |
| `get_customer_invoices` | Role-Scoped | Lists customer bills, due dates, and payment states | Restricted to authenticated customer identity |
| `create_booking_request` | CUSTOMER | Creates initial reservation request | **Confirmation Required Guard**: Never creates booking without explicit confirmation. Inserts `DRAFT` status only; never auto-approves. |

---

## 4. Voice AI Assistant (Hands-Free Site UX)

### Audio Interaction Lifecycle
1. **Microphone Capture**: Zero-dependency browser Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) tuned to `en-IN` / `en-US`.
2. **Real-Time Interim Feedback**: Interim transcription displayed live in transcript bubbles with pulsing recording indicator.
3. **Agent Coordination**: Transcribed text dispatched to Fastify Gateway `/api/v1/ai/chat`.
4. **Speech Synthesis (TTS)**: Spoken response via `window.speechSynthesis`.
   - Cleans markdown formatting, citations, and symbols for natural spoken delivery.
   - Voice selection favoring clear Indian English accents (`en-IN`) or natural system voices.
   - Interactive mute toggle and stop button with animated audio wave state.

---

## 5. Security & Threat Mitigation (OWASP Alignment)

### OWASP Top 10 for Large Language Models

| LLM Vulnerability | Mitigation in FleetOps Architecture |
| :--- | :--- |
| **LLM01: Prompt Injection** | System instructions isolate user context; tool parameters are strictly validated via Pydantic schemas; SQL is never dynamically generated from LLM text. |
| **LLM02: Sensitive Information Disclosure** | Tenant isolation enforced at database query level (`organization_id`); LLM never receives cross-tenant context. |
| **LLM06: Excessive Agency** | Agent tool execution enforces confirmation boundaries; mutations are limited to `DRAFT` state; payment operations and approvals are prohibited via AI. |
| **LLM08: Vector & Embedding Weaknesses** | Cosine similarity threshold (`SIMILARITY_THRESHOLD=0.35`) prevents low-relevance retrieval; tenant ID indexed alongside vector embeddings. |
