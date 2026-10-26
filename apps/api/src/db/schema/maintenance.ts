import { pgTable, uuid, text, integer, timestamp, index } from 'drizzle-orm/pg-core';
import { organizations } from './organizations';
import { equipment } from './equipment';

export const maintenanceRecords = pgTable(
  'maintenance_records',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    equipmentId: uuid('equipment_id')
      .notNull()
      .references(() => equipment.id, { onDelete: 'cascade' }),
    startDate: timestamp('start_date', { withTimezone: true }).notNull(),
    endDate: timestamp('end_date', { withTimezone: true }).notNull(),
    description: text('description').notNull(),
    estimatedCostPaise: integer('estimated_cost_paise').notNull().default(0),
    actualCostPaise: integer('actual_cost_paise'),
    status: text('status', { enum: ['SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'] })
      .notNull()
      .default('SCHEDULED'),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('maintenance_org_idx').on(table.organizationId),
    index('maintenance_equipment_idx').on(table.equipmentId),
    index('maintenance_status_idx').on(table.status),
  ]
);

export type MaintenanceRecord = typeof maintenanceRecords.$inferSelect;
export type NewMaintenanceRecord = typeof maintenanceRecords.$inferInsert;
