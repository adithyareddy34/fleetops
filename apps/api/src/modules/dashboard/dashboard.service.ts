import { eq, and, sql, lt } from 'drizzle-orm';
import { db } from '../../db/client';
import {
  equipment,
  bookings,
  invoices,
} from '../../db/schema';
import { DashboardMetrics } from '@fleetops/contracts';

export class DashboardService {
  async getOperationalMetrics(orgId: string): Promise<DashboardMetrics> {
    const now = new Date();

    // 1. Equipment counts
    const equipRecords = await db
      .select({
        status: equipment.status,
        count: sql<number>`count(*)::int`,
      })
      .from(equipment)
      .where(eq(equipment.organizationId, orgId))
      .groupBy(equipment.status);

    let totalEquipment = 0;
    let availableEquipment = 0;
    let rentedEquipment = 0;
    let maintenanceEquipment = 0;

    for (const record of equipRecords) {
      const count = Number(record.count) || 0;
      totalEquipment += count;
      if (record.status === 'AVAILABLE') availableEquipment = count;
      if (record.status === 'RENTED') rentedEquipment = count;
      if (record.status === 'MAINTENANCE') maintenanceEquipment = count;
    }

    const fleetUtilizationPercent =
      totalEquipment > 0
        ? Math.round((rentedEquipment / totalEquipment) * 10000) / 100
        : 0;

    // 2. Bookings counts
    const [pendingRecord] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(bookings)
      .where(and(eq(bookings.organizationId, orgId), eq(bookings.status, 'PENDING_APPROVAL')));
    const pendingBookingsCount = Number(pendingRecord?.count) || 0;

    const [activeRecord] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(bookings)
      .where(and(eq(bookings.organizationId, orgId), eq(bookings.status, 'ACTIVE')));
    const activeRentalsCount = Number(activeRecord?.count) || 0;

    const [overdueRecord] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(bookings)
      .where(
        and(
          eq(bookings.organizationId, orgId),
          eq(bookings.status, 'ACTIVE'),
          lt(bookings.endDate, now)
        )
      );
    const overdueRentalsCount = Number(overdueRecord?.count) || 0;

    // 3. Revenue and Invoice sums
    const [revenueRecord] = await db
      .select({
        totalRevenue: sql<number>`coalesce(sum(${invoices.paidAmountPaise}), 0)::int`,
        outstanding: sql<number>`coalesce(sum(${invoices.totalPaise} - ${invoices.paidAmountPaise}), 0)::int`,
      })
      .from(invoices)
      .where(eq(invoices.organizationId, orgId));

    const totalRevenuePaise = Number(revenueRecord?.totalRevenue) || 0;
    const outstandingInvoicesPaise = Number(revenueRecord?.outstanding) || 0;

    return {
      totalEquipment,
      availableEquipment,
      rentedEquipment,
      maintenanceEquipment,
      fleetUtilizationPercent,
      pendingBookingsCount,
      activeRentalsCount,
      overdueRentalsCount,
      totalRevenuePaise,
      outstandingInvoicesPaise,
    };
  }
}

export const dashboardService = new DashboardService();
