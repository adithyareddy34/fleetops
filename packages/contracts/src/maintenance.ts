import { z } from 'zod';
import { MAINTENANCE_STATUSES } from './enums.js';

export const scheduleMaintenanceSchema = z.object({
  equipmentId: z.string().uuid(),
  startDate: z.string().datetime(),
  endDate: z.string().datetime(),
  description: z.string().min(3).max(1000),
  estimatedCostPaise: z.number().int().min(0).default(0),
}).refine(
  (data) => new Date(data.endDate) > new Date(data.startDate),
  { message: 'endDate must be after startDate', path: ['endDate'] }
);
export type ScheduleMaintenanceInput = z.infer<typeof scheduleMaintenanceSchema>;

export const completeMaintenanceSchema = z.object({
  actualCostPaise: z.number().int().min(0),
  notes: z.string().max(1000).optional(),
});
export type CompleteMaintenanceInput = z.infer<typeof completeMaintenanceSchema>;

export const queryMaintenanceSchema = z.object({
  equipmentId: z.string().uuid().optional(),
  status: z.enum(MAINTENANCE_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type QueryMaintenanceInput = z.infer<typeof queryMaintenanceSchema>;

export const cancelMaintenanceSchema = z.object({
  reason: z.string().max(500).optional(),
});
export type CancelMaintenanceInput = z.infer<typeof cancelMaintenanceSchema>;

