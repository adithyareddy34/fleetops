import { pgTable, uuid, varchar, text, integer, numeric, timestamp, index } from 'drizzle-orm/pg-core';
import { organizations } from './organizations';
import { bookings } from './bookings';

export const invoices = pgTable(
  'invoices',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    bookingId: uuid('booking_id')
      .notNull()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    invoiceNumber: varchar('invoice_number', { length: 50 }).notNull().unique(),
    subtotalPaise: integer('subtotal_paise').notNull(),
    taxPaise: integer('tax_paise').notNull(),
    lateFeePaise: integer('late_fee_paise').notNull().default(0),
    fuelChargePaise: integer('fuel_charge_paise').notNull().default(0),
    totalPaise: integer('total_paise').notNull(),
    paidAmountPaise: integer('paid_amount_paise').notNull().default(0),
    paymentStatus: text('payment_status', { enum: ['UNPAID', 'PARTIALLY_PAID', 'PAID', 'REFUNDED'] })
      .notNull()
      .default('UNPAID'),
    dueDate: timestamp('due_date', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('invoices_org_idx').on(table.organizationId),
    index('invoices_booking_idx').on(table.bookingId),
    index('invoices_payment_status_idx').on(table.paymentStatus),
  ]
);

export const invoiceItems = pgTable('invoice_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  invoiceId: uuid('invoice_id')
    .notNull()
    .references(() => invoices.id, { onDelete: 'cascade' }),
  description: varchar('description', { length: 255 }).notNull(),
  quantity: numeric('quantity', { precision: 10, scale: 2 }).notNull().default('1.00'),
  unitPricePaise: integer('unit_price_paise').notNull(),
  totalPaise: integer('total_paise').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export type Invoice = typeof invoices.$inferSelect;
export type NewInvoice = typeof invoices.$inferInsert;
export type InvoiceItem = typeof invoiceItems.$inferSelect;
export type NewInvoiceItem = typeof invoiceItems.$inferInsert;
