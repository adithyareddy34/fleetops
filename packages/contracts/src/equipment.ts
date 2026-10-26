import { z } from 'zod';
import { EQUIPMENT_STATUSES } from './enums.js';

export const createCategorySchema = z.object({
  name: z.string().min(2).max(100),
  description: z.string().max(500).optional(),
});
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

export const createEquipmentSchema = z.object({
  categoryId: z.string().uuid().optional(),
  assetTag: z.string().min(2).max(50),
  name: z.string().min(2).max(200),
  manufacturer: z.string().min(1).max(100),
  model: z.string().min(1).max(100),
  year: z.number().int().min(1950).max(new Date().getFullYear() + 1).optional(),
  serialNumber: z.string().max(100).optional(),
  hourlyRatePaise: z.number().int().min(0),
  dailyRatePaise: z.number().int().min(0),
  currentMeterHours: z.number().min(0).default(0),
  location: z.string().max(200).optional(),
  condition: z.string().max(100).default('GOOD'),
  specifications: z.record(z.unknown()).optional(),
  imageUrl: z.string().url().optional(),
});
export type CreateEquipmentInput = z.infer<typeof createEquipmentSchema>;

export const updateEquipmentSchema = createEquipmentSchema.partial().extend({
  status: z.enum(EQUIPMENT_STATUSES).optional(),
});
export type UpdateEquipmentInput = z.infer<typeof updateEquipmentSchema>;

export const queryEquipmentSchema = z.object({
  categoryId: z.string().uuid().optional(),
  status: z.enum(EQUIPMENT_STATUSES).optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type QueryEquipmentInput = z.infer<typeof queryEquipmentSchema>;
