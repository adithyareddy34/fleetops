# FleetOps – Database Schema & Concurrency Constraints

## 1. Relational Schema Architecture

The database is built on PostgreSQL 16 utilizing the `btree_gist` extension for temporal constraints and strict relational integrity.

### 15 Core Tables

1. **`organizations`**: Multi-tenant isolation boundary (`id`, `name`, `slug`, `gstin`, `address`, `contact_email`, `contact_phone`, `currency`).
2. **`users`**: Platform users scoped by organization (`id`, `organization_id`, `email`, `password_hash`, `role` [SUPER_ADMIN, ADMIN, STAFF, CUSTOMER], `full_name`, `phone`, `status`).
3. **`sessions`**: Cryptographically secure authentication sessions (`id`, `user_id`, `organization_id`, `session_token_hash` [SHA-256], `ip_address`, `user_agent`, `expires_at`).
4. **`equipment_categories`**: Hierarchical classification (`id`, `organization_id`, `name`, `slug`, `description`).
5. **`equipment`**: Fleet physical assets (`id`, `organization_id`, `category_id`, `serial_number`, `model_name`, `manufacturer`, `year_of_manufacture`, `status` [AVAILABLE, RENTED, UNDER_MAINTENANCE, DECOMMISSIONED], `meter_hours`, `fuel_type`, `hourly_rate_paise`, `daily_rate_paise`, `weekly_rate_paise`, `deposit_paise`).
6. **`bookings`**: Customer reservations (`id`, `organization_id`, `customer_id`, `equipment_id`, `status` [DRAFT, CONFIRMED, IN_PROGRESS, COMPLETED, CANCELLED], `start_date`, `end_date`, `total_estimated_paise`, `deposit_paise`).
7. **`equipment_allocations`**: Dedicated temporal locking table (`id`, `organization_id`, `equipment_id`, `booking_id`, `maintenance_record_id`, `allocation_type` [BOOKING, MAINTENANCE], `start_date`, `end_date`).
8. **`rental_handovers`**: Yard dispatch records (`id`, `organization_id`, `booking_id`, `operator_id`, `handover_date`, `meter_hours`, `fuel_level_percent`, `inspection_checklist_json`, `digital_signature_url`).
9. **`rental_returns`**: Yard check-in & condition verification (`id`, `organization_id`, `booking_id`, `operator_id`, `return_date`, `meter_hours`, `fuel_level_percent`, `condition_status` [EXCELLENT, GOOD, FAIR, DAMAGED], `damages_description`, `inspection_checklist_json`).
10. **`maintenance_records`**: Servicing log and downtime locking (`id`, `organization_id`, `equipment_id`, `maintenance_type` [ROUTINE, REPAIR, OVERHAUL, INSPECTION], `status` [SCHEDULED, IN_PROGRESS, COMPLETED, CANCELLED], `scheduled_start`, `scheduled_end`, `actual_completion_date`, `cost_paise`, `description`).
11. **`invoices`**: Financial accounting documents (`id`, `organization_id`, `booking_id`, `customer_id`, `invoice_number`, `status` [DRAFT, ISSUED, PAID, PARTIALLY_PAID, VOID], `subtotal_paise`, `tax_paise` [18% GST], `total_paise`, `paid_paise`, `due_date`).
12. **`invoice_items`**: Line item audit (`id`, `organization_id`, `invoice_id`, `description`, `item_type` [BASE_RENTAL, EXTRA_HOURS, FUEL_PENALTY, DAMAGE_CHARGE, LATE_RETURN_FEE], `unit_price_paise`, `quantity`, `total_paise`).
13. **`payment_records`**: Immutable transaction ledger (`id`, `organization_id`, `invoice_id`, `payment_method` [UPI, NET_BANKING, CARD, CASH, BANK_TRANSFER], `transaction_reference`, `amount_paise`, `payment_date`, `notes`).
14. **`audit_logs`**: Append-only compliance log (`id`, `organization_id`, `actor_user_id`, `action`, `entity_type`, `entity_id`, `metadata_json`, `ip_address`, `created_at`).
15. **`notifications`**: Real-time user alert dispatch (`id`, `organization_id`, `user_id`, `title`, `message`, `notification_type` [BOOKING, MAINTENANCE, BILLING, SYSTEM], `read`, `metadata_json`).

---

## 2. Temporal Concurrency Protection & GiST Exclusion

### Exclusion Constraint Syntax
The table `equipment_allocations` carries the database-level exclusion constraint:

```sql
ALTER TABLE equipment_allocations
ADD CONSTRAINT no_overlapping_equipment_allocations
EXCLUDE USING gist (
  equipment_id WITH =,
  tstzrange(start_date, end_date) WITH &&
);
```

### How PostgreSQL Enforces Zero Overlaps
1. **Half-Open Intervals**: Timestamps are bounded as `[start_date, end_date)`, meaning a return at `14:00` seamlessly allows a new rental to commence at `14:00` without collision.
2. **Atomic Serialization**: When concurrent requests attempt to reserve or allocate the same asset, PostgreSQL serializes the GiST index check. The second concurrent transaction is immediately aborted with error code `23P01` (`exclusion_violation`).
3. **Application Layer Handling**: FleetOps intercepts `23P01` in the database adapter and converts it into an HTTP `409 Conflict` with a human-readable diagnostic message.
