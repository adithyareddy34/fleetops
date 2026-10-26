import { pgTable, uuid, text, integer, timestamp, index } from 'drizzle-orm/pg-core';
import { organizations } from './organizations';
import { equipment } from './equipment';
import { users } from './users';

export const bookings = pgTable(
  'bookings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    equipmentId: uuid('equipment_id')
      .notNull()
      .references(() => equipment.id, { onDelete: 'restrict' }),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: text('status', {
      enum: [
        'PENDING_APPROVAL',
        'APPROVED',
        'REJECTED',
        'ACTIVE',
        'RETURNED',
        'COMPLETED',
        'CANCELLED',
        'OVERDUE',
        'DISPUTED',
      ],
    })
      .notNull()
      .default('PENDING_APPROVAL'),
    startDate: timestamp('start_date', { withTimezone: true }).notNull(),
    endDate: timestamp('end_date', { withTimezone: true }).notNull(),
    estimatedTotalPaise: integer('estimated_total_paise').notNull().default(0),
    notes: text('notes'),
    rejectionReason: text('rejection_reason'),
    cancellationReason: text('cancellation_reason'),
    approvedBy: uuid('approved_by').references(() => users.id, { onDelete: 'set null' }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('bookings_org_idx').on(table.organizationId),
    index('bookings_equipment_idx').on(table.equipmentId),
    index('bookings_customer_idx').on(table.customerId),
    index('bookings_status_idx').on(table.status),
    index('bookings_date_range_idx').on(table.startDate, table.endDate),
  ]
);

export type Booking = typeof bookings.$inferSelect;
export type NewBooking = typeof bookings.$inferInsert;
