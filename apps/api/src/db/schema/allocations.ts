import { pgTable, uuid, text, timestamp, index } from 'drizzle-orm/pg-core';
import { organizations } from './organizations';
import { equipment } from './equipment';
import { bookings } from './bookings';
import { maintenanceRecords } from './maintenance';

export const equipmentAllocations = pgTable(
  'equipment_allocations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    equipmentId: uuid('equipment_id')
      .notNull()
      .references(() => equipment.id, { onDelete: 'cascade' }),
    bookingId: uuid('booking_id').references(() => bookings.id, { onDelete: 'cascade' }),
    maintenanceId: uuid('maintenance_id').references(() => maintenanceRecords.id, { onDelete: 'cascade' }),
    allocationType: text('allocation_type', { enum: ['BOOKING', 'MAINTENANCE'] }).notNull(),
    startDate: timestamp('start_date', { withTimezone: true }).notNull(),
    endDate: timestamp('end_date', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('allocations_org_idx').on(table.organizationId),
    index('allocations_equipment_idx').on(table.equipmentId),
    index('allocations_booking_idx').on(table.bookingId),
    index('allocations_date_range_idx').on(table.startDate, table.endDate),
  ]
);

export type EquipmentAllocation = typeof equipmentAllocations.$inferSelect;
export type NewEquipmentAllocation = typeof equipmentAllocations.$inferInsert;
