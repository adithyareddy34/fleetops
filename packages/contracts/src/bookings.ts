import { z } from 'zod';
import { BOOKING_STATUSES } from './enums.js';

export const availabilityQuerySchema = z.object({
  equipmentId: z.string().uuid(),
  startDate: z.string().datetime(),
  endDate: z.string().datetime(),
}).refine(
  (data) => new Date(data.endDate) > new Date(data.startDate),
  { message: 'endDate must be after startDate', path: ['endDate'] }
);
export type AvailabilityQueryInput = z.infer<typeof availabilityQuerySchema>;

export const createBookingSchema = z.object({
  equipmentId: z.string().uuid(),
  startDate: z.string().datetime(),
  endDate: z.string().datetime(),
  notes: z.string().max(500).optional(),
}).refine(
  (data) => new Date(data.endDate) > new Date(data.startDate),
  { message: 'endDate must be after startDate', path: ['endDate'] }
);
export type CreateBookingInput = z.infer<typeof createBookingSchema>;

export const rejectBookingSchema = z.object({
  reason: z.string().min(3, 'Rejection reason must be at least 3 characters').max(500),
});
export type RejectBookingInput = z.infer<typeof rejectBookingSchema>;

export const cancelBookingSchema = z.object({
  reason: z.string().min(3, 'Cancellation reason is required').max(500).optional(),
});
export type CancelBookingInput = z.infer<typeof cancelBookingSchema>;

export const queryBookingsSchema = z.object({
  status: z.enum(BOOKING_STATUSES).optional(),
  equipmentId: z.string().uuid().optional(),
  customerId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type QueryBookingsInput = z.infer<typeof queryBookingsSchema>;
