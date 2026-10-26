import { pgTable, uuid, varchar, text, integer, numeric, timestamp, jsonb, uniqueIndex, index } from 'drizzle-orm/pg-core';
import { organizations } from './organizations';
import { equipmentCategories } from './categories';

export const equipment = pgTable(
  'equipment',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id').references(() => equipmentCategories.id, { onDelete: 'set null' }),
    assetTag: varchar('asset_tag', { length: 50 }).notNull(),
    name: varchar('name', { length: 200 }).notNull(),
    manufacturer: varchar('manufacturer', { length: 100 }).notNull(),
    model: varchar('model', { length: 100 }).notNull(),
    year: integer('year'),
    serialNumber: varchar('serial_number', { length: 100 }),
    hourlyRatePaise: integer('hourly_rate_paise').notNull(),
    dailyRatePaise: integer('daily_rate_paise').notNull(),
    currentMeterHours: numeric('current_meter_hours', { precision: 10, scale: 2 }).notNull().default('0.00'),
    location: varchar('location', { length: 200 }),
    condition: varchar('condition', { length: 100 }).notNull().default('GOOD'),
    status: text('status', { enum: ['AVAILABLE', 'RENTED', 'MAINTENANCE', 'ARCHIVED'] }).notNull().default('AVAILABLE'),
    specifications: jsonb('specifications'),
    imageUrl: text('image_url'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('equipment_org_asset_tag_idx').on(table.organizationId, table.assetTag),
    index('equipment_org_status_idx').on(table.organizationId, table.status),
    index('equipment_category_idx').on(table.categoryId),
  ]
);

export type Equipment = typeof equipment.$inferSelect;
export type NewEquipment = typeof equipment.$inferInsert;
