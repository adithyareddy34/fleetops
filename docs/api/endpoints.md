# FleetOps – REST API Endpoint Reference

All endpoints are hosted under `/api/v1` and communicate via JSON request and response payloads with cookie-based sessions.

---

## 1. Authentication & Session (`/api/v1/auth`)

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `POST` | `/api/v1/auth/register-organization` | Public | Register new organization & admin user |
| `POST` | `/api/v1/auth/register-customer`| Public | Register new customer under an organization |
| `POST` | `/api/v1/auth/login` | Public | Login with email & password, sets HTTP-only session cookie |
| `POST` | `/api/v1/auth/logout` | Authenticated | Invalidate session in database and clear cookies |
| `GET` | `/api/v1/auth/me` | Authenticated | Retrieve currently authenticated user & organization profile |

---

## 2. Equipment & Categories (`/api/v1/equipment`)

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/v1/equipment/categories` | Authenticated | List all machinery categories |
| `POST` | `/api/v1/equipment/categories` | Admin | Create category |
| `GET` | `/api/v1/equipment` | Authenticated | List equipment (supports category, status, search, pagination) |
| `POST` | `/api/v1/equipment` | Admin/Staff | Create new equipment asset with serial uniqueness |
| `GET` | `/api/v1/equipment/:id` | Authenticated | Get equipment asset detail |
| `PATCH` | `/api/v1/equipment/:id` | Admin/Staff | Update equipment specifications or status |
| `DELETE`| `/api/v1/equipment/:id` | Admin | Decommission / soft-delete asset |

---

## 3. Bookings & Availability (`/api/v1/bookings`)

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/v1/bookings/availability` | Authenticated | Check if an asset is free in a specific `[startDate, endDate)` interval |
| `GET` | `/api/v1/bookings` | Authenticated | List bookings (scoped by role: customer sees self, admin sees org) |
| `POST` | `/api/v1/bookings` | Authenticated | Request a booking with status `PENDING_APPROVAL` |
| `GET` | `/api/v1/bookings/:id` | Authenticated | View booking details |
| `POST` | `/api/v1/bookings/:id/approve` | Admin/Staff | Atomically lock asset with GiST temporal exclusion constraint |
| `POST` | `/api/v1/bookings/:id/cancel` | Authenticated | Cancel booking and release temporal allocation locks |

---

## 4. Rental Operations (`/api/v1/rentals`)

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `POST` | `/api/v1/rentals/handover` | Admin/Staff | Dispatch equipment: record start meter hours, fuel level, checklist |
| `POST` | `/api/v1/rentals/return` | Admin/Staff | Return equipment: inspect condition, record final meters, generate invoice |
| `GET` | `/api/v1/rentals/active` | Admin/Staff | List all ongoing rentals currently deployed in the field |

---

## 5. Maintenance (`/api/v1/maintenance`)

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `POST` | `/api/v1/maintenance` | Admin/Staff | Schedule maintenance window with GiST collision prevention |
| `GET` | `/api/v1/maintenance` | Admin/Staff | List maintenance records and equipment downtime schedules |
| `POST` | `/api/v1/maintenance/:id/complete`| Admin/Staff | Complete maintenance, log servicing costs, restore equipment to `AVAILABLE` |

---

## 6. Billing & Invoicing (`/api/v1/billing`)

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/v1/billing` | Authenticated | List invoices with status, totals, and balances in paise |
| `GET` | `/api/v1/billing/:id` | Authenticated | Get detailed invoice with line items (base, late fee, fuel penalty) |
| `POST` | `/api/v1/billing/:id/payments` | Admin/Staff | Record payment (UPI, Bank Transfer, Card), guard against overpayment |

---

## 7. Operational Dashboard (`/api/v1/dashboard`)

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/v1/dashboard/metrics` | Admin/Staff | Fleet utilization, active rentals, overdue count and total payments |
| `GET` | `/api/v1/dashboard/audit-logs` | Admin | Filter audit events for the organization |

---

## 8. Audit & Notifications

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/v1/audit` | Admin | Query organization audit logs with filtering |
| `GET` | `/api/v1/notifications` | Authenticated | List current user's notification stream |
| `PATCH` | `/api/v1/notifications/:id/read` | Authenticated | Mark notification as read |

## 9. AI assistant and documents

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `POST` | `/api/v1/ai/chat` | Authenticated | Route a message to an agent tool or policy retrieval |
| `POST` | `/api/v1/ai/query` | Authenticated | Ask a policy question and retrieve citations |
| `GET` | `/api/v1/ai/documents` | Admin/Staff | List the organization's documents |
| `POST` | `/api/v1/ai/documents/text` | Admin/Staff | Index plain text |
| `POST` | `/api/v1/ai/documents/upload` | Admin/Staff | Upload PDF, TXT or Markdown as multipart form data |
| `DELETE` | `/api/v1/ai/documents/:id` | Admin | Remove a document |
| `POST` | `/api/v1/ai/documents/:id/regenerate` | Admin | Regenerate the document's embeddings |
