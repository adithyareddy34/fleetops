import { z } from 'zod';

export const handoverSchema = z.object({
  bookingId: z.string().uuid(),
  startMeterHours: z.number().min(0, 'Start meter hours must be positive'),
  startFuelLevel: z.number().int().min(0).max(100, 'Fuel level must be between 0 and 100%'),
  conditionNotes: z.string().max(1000).optional(),
  checklist: z.record(z.boolean()).optional(),
});
export type HandoverInput = z.infer<typeof handoverSchema>;

export const returnInspectionSchema = z.object({
  bookingId: z.string().uuid(),
  returnMeterHours: z.number().min(0, 'Return meter hours must be positive'),
  returnFuelLevel: z.number().int().min(0).max(100, 'Fuel level must be between 0 and 100%'),
  damageReported: z.boolean().default(false),
  damageNotes: z.string().max(1000).optional(),
});
export type ReturnInspectionInput = z.infer<typeof returnInspectionSchema>;
