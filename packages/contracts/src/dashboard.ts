import { z } from 'zod';

export const dashboardMetricsSchema = z.object({
  totalEquipment: z.number().int().min(0),
  availableEquipment: z.number().int().min(0),
  rentedEquipment: z.number().int().min(0),
  maintenanceEquipment: z.number().int().min(0),
  fleetUtilizationPercent: z.number().min(0).max(100),
  pendingBookingsCount: z.number().int().min(0),
  activeRentalsCount: z.number().int().min(0),
  overdueRentalsCount: z.number().int().min(0),
  totalRevenuePaise: z.number().int().min(0),
  outstandingInvoicesPaise: z.number().int().min(0),
});
export type DashboardMetrics = z.infer<typeof dashboardMetricsSchema>;

export const queryAuditLogsSchema = z.object({
  action: z.string().optional(),
  targetEntity: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type QueryAuditLogsInput = z.infer<typeof queryAuditLogsSchema>;
