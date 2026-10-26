import { pgTable, uuid, text, integer, numeric, timestamp, jsonb } from 'drizzle-orm/pg-core';
import { organizations } from './organizations';
import { bookings } from './bookings';
import { users } from './users';

export const rentalHandovers = pgTable('rental_handovers', {
  id: uuid('id').primaryKey().defaultRandom(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  bookingId: uuid('booking_id')
    .notNull()
    .unique()
    .references(() => bookings.id, { onDelete: 'cascade' }),
  handedOverBy: uuid('handed_over_by')
    .notNull()
    .references(() => users.id, { onDelete: 'restrict' }),
  startMeterHours: numeric('start_meter_hours', { precision: 10, scale: 2 }).notNull(),
  startFuelLevel: integer('start_fuel_level').notNull(),
  conditionNotes: text('condition_notes'),
  checklist: jsonb('checklist'),
  handoverTimestamp: timestamp('handover_timestamp', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export type RentalHandover = typeof rentalHandovers.$inferSelect;
export type NewRentalHandover = typeof rentalHandovers.$inferInsert;
