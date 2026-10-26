import { z } from 'zod';
import { PAYMENT_STATUSES } from './enums.js';

export const recordPaymentSchema = z.object({
  amountPaise: z.number().int().min(1, 'Amount must be greater than zero'),
  paymentMethod: z.enum(['CASH', 'BANK_TRANSFER', 'UPI', 'CHEQUE', 'CARD']).default('BANK_TRANSFER'),
  referenceId: z.string().max(100).optional(),
  notes: z.string().max(500).optional(),
});
export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;

export const queryInvoicesSchema = z.object({
  paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
  bookingId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type QueryInvoicesInput = z.infer<typeof queryInvoicesSchema>;
