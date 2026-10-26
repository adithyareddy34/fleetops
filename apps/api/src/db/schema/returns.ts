import { pgTable, uuid, text, integer, numeric, boolean, timestamp } from 'drizzle-orm/pg-core';
import { organizations } from './organizations';
import { bookings } from './bookings';
import { users } from './users';

export const rentalReturns = pgTable('rental_returns', {
  id: uuid('id').primaryKey().defaultRandom(),
  organizationId: uuid('organization_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  bookingId: uuid('booking_id')
    .notNull()
    .unique()
    .references(() => bookings.id, { onDelete: 'cascade' }),
  receivedBy: uuid('received_by')
    .notNull()
    .references(() => users.id, { onDelete: 'restrict' }),
  returnMeterHours: numeric('return_meter_hours', { precision: 10, scale: 2 }).notNull(),
  returnFuelLevel: integer('return_fuel_level').notNull(),
  damageReported: boolean('damage_reported').notNull().default(false),
  damageNotes: text('damage_notes'),
  returnTimestamp: timestamp('return_timestamp', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export type RentalReturn = typeof rentalReturns.$inferSelect;
export type NewRentalReturn = typeof rentalReturns.$inferInsert;
