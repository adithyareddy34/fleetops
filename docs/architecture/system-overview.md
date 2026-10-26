# FleetOps – Architecture & System Overview

## 1. Architectural Philosophy: Modular Monolith
FleetOps is structured as a **Modular Monolith** designed for high cohesion and loose coupling across domain modules. Rather than prematurely introducing microservices complexity, network boundaries, distributed transactions, and latency overhead, FleetOps enforces strict logical isolation within a unified, type-safe Node.js / TypeScript / Fastify runtime.

### Domain Separation
All domain logic is partitioned into dedicated vertical feature slices:
- **Auth**: Organization creation, customer registration, cryptographically hashed session tokens, cookie management, role-based access control.
- **Equipment**: Heavy machinery inventory, category management, serial tracking, rates (hourly, daily, weekly), operational status lifecycle.
- **Bookings**: Reservation engine with continuous availability computation and atomic temporal allocation.
- **Rentals**: Physical yard dispatch operations (meter hours, fuel levels, checklist inspections) and return processing.
- **Maintenance**: Routine servicing, overhaul intervals, and blocking maintenance temporal windows.
- **Billing**: Deterministic INR paise invoice generation, penalty calculations, itemization, and immutable payment records.
- **Audit**: Tamper-evident, append-only operational log recording all mutating actors, actions, and entities.
- **Notifications**: In-app dispatch for operational alerts, booking status changes, and invoice generation.
- **Dashboard**: Aggregated business metrics, fleet utilization percentages, overdue tracking, and revenue calculation.

---

## 2. High-Level Architecture Diagram

```mermaid
graph TD
    Client[Web Application / TanStack Router] -->|HTTP / JSON + Secure Cookie| Fastify[Fastify 5 Server /api/v1]
    
    subgraph Security Layer
        Fastify --> RateLimit[@fastify/rate-limit]
        Fastify --> Cors[@fastify/cors]
        Fastify --> Cookies[@fastify/cookie]
        Fastify --> CSRF[Double-Submit Cookie CSRF Guard]
        Fastify --> AuthGuard[Session Authenticate & RBAC Guard]
    end

    subgraph Modular Domain Services
        AuthGuard --> AuthMod[Auth Service]
        AuthGuard --> EquipMod[Equipment Service]
        AuthGuard --> BookingMod[Booking & Allocation Service]
        AuthGuard --> RentalMod[Rental Ops Service]
        AuthGuard --> MaintMod[Maintenance Service]
        AuthGuard --> BillingMod[Billing & Invoicing Service]
        AuthGuard --> DashMod[Dashboard Service]
        AuthGuard --> AuditMod[Audit Logger]
        AuthGuard --> NotifMod[Notification Service]
    end

    subgraph Data & Concurrency Layer
        AuthMod --> Drizzle[Drizzle ORM]
        EquipMod --> Drizzle
        BookingMod --> Drizzle
        RentalMod --> Drizzle
        MaintMod --> Drizzle
        BillingMod --> Drizzle
        DashMod --> Drizzle
        AuditMod --> Drizzle
        NotifMod --> Drizzle

        Drizzle --> PG[(PostgreSQL 16 Engine)]
        PG --> GistConstraint["EXCLUDE USING gist (equipment_id WITH =, tstzrange(start_date, end_date) WITH &&)"]
        PG --> TenantFilter["Multi-Tenant Isolation (organization_id)"]
    end
```

---

## 3. Equipment & Booking Lifecycle State Machine

```mermaid
stateDiagram-v2
    [*] --> DRAFT: Customer requests booking
    DRAFT --> CONFIRMED: Org Admin approves (GiST Allocation locked)
    DRAFT --> CANCELLED: Customer / Admin cancels
    
    CONFIRMED --> IN_PROGRESS: Equipment Dispatched (Handover complete, Odometer & Fuel recorded)
    CONFIRMED --> CANCELLED: Cancelled prior to pickup (Allocation released)
    
    IN_PROGRESS --> COMPLETED: Equipment Returned (Inspection complete, Invoiced & Paid)
    
    state "Equipment Status" as ES {
        AVAILABLE --> RENTED: Handover created
        RENTED --> AVAILABLE: Return verified
        AVAILABLE --> UNDER_MAINTENANCE: Maintenance window starts
        UNDER_MAINTENANCE --> AVAILABLE: Maintenance completed
    }
```

---

## 4. Monetary Arithmetic: Integer Paise Principle
To eliminate IEEE 754 floating-point rounding errors common in enterprise billing, FleetOps strictly enforces:
- All prices, rates, taxes, and payments are stored and manipulated as integer **paise** (1 INR = 100 paise).
- GST is deterministically calculated as `Math.round(taxableAmount * 18 / 100)`.
- Line items are individually calculated and totaled without floating-point accumulation.

---

## 5. Temporal Concurrency Protection
Rather than naive application-level checks susceptible to race conditions under concurrent requests:
- Booking allocations use PostgreSQL native `tstzrange` intervals `[start_date, end_date)`.
- The database enforces an exclusion constraint powered by the `btree_gist` extension:
  `EXCLUDE USING gist (equipment_id WITH =, tstzrange(start_date, end_date) WITH &&)`
- Any overlapping booking or maintenance window is atomically rejected at the PostgreSQL transaction serialization level with code `23P01`.
