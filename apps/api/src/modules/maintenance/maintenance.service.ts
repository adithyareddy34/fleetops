import { eq, and, desc, count } from 'drizzle-orm';
import { db } from '../../db/client';
import {
  maintenanceRecords,
  equipment,
  equipmentAllocations,
} from '../../db/schema';
import {
  ScheduleMaintenanceInput,
  CompleteMaintenanceInput,
  CancelMaintenanceInput,
  QueryMaintenanceInput,
} from '@fleetops/contracts';
import {
  NotFoundError,
  BadRequestError,
} from '../../common/errors';

export class MaintenanceService {
  async scheduleMaintenance(orgId: string, data: ScheduleMaintenanceInput) {
    const start = new Date(data.startDate);
    const end = new Date(data.endDate);

    const [machine] = await db
      .select()
      .from(equipment)
      .where(and(eq(equipment.id, data.equipmentId), eq(equipment.organizationId, orgId)));

    if (!machine) {
      throw new NotFoundError('Equipment not found.');
    }

    if (machine.status === 'ARCHIVED') {
      throw new BadRequestError('Archived equipment cannot be scheduled for maintenance.');
    }

    return db.transaction(async (tx) => {
      // 1. Create maintenance ticket
      const [record] = await tx
        .insert(maintenanceRecords)
        .values({
          organizationId: orgId,
          equipmentId: data.equipmentId,
          startDate: start,
          endDate: end,
          description: data.description,
          estimatedCostPaise: data.estimatedCostPaise,
          status: 'SCHEDULED',
        })
        .returning();

      if (!record) {
        throw new BadRequestError('Failed to create maintenance ticket.');
      }

      // 2. Insert into equipment_allocations to lock calendar.
      // If an approved booking or maintenance already occupies this time,
      // PostgreSQL's GiST constraint throws 23P01 (exclusion_violation)
      await tx.insert(equipmentAllocations).values({
        organizationId: orgId,
        equipmentId: data.equipmentId,
        maintenanceId: record.id,
        allocationType: 'MAINTENANCE',
        startDate: start,
        endDate: end,
      });

      // 3. Update machine status to MAINTENANCE
      await tx
        .update(equipment)
        .set({
          status: 'MAINTENANCE',
          updatedAt: new Date(),
        })
        .where(eq(equipment.id, machine.id));

      return record;
    });
  }

  async completeMaintenance(
    orgId: string,
    id: string,
    data: CompleteMaintenanceInput
  ) {
    return db.transaction(async (tx) => {
      const [record] = await tx
        .select()
        .from(maintenanceRecords)
        .where(and(eq(maintenanceRecords.id, id), eq(maintenanceRecords.organizationId, orgId)))
        .for('update');

      if (!record) {
        throw new NotFoundError('Maintenance record not found.');
      }

      if (record.status === 'COMPLETED' || record.status === 'CANCELLED') {
        throw new BadRequestError(`Cannot complete maintenance in status '${record.status}'.`);
      }

      // 1. Update maintenance ticket
      const [updated] = await tx
        .update(maintenanceRecords)
        .set({
          status: 'COMPLETED',
          actualCostPaise: data.actualCostPaise,
          notes: data.notes,
          updatedAt: new Date(),
        })
        .where(eq(maintenanceRecords.id, id))
        .returning();

      // 2. Release allocation
      await tx
        .delete(equipmentAllocations)
        .where(eq(equipmentAllocations.maintenanceId, id));

      // 3. Set equipment back to AVAILABLE
      await tx
        .update(equipment)
        .set({
          status: 'AVAILABLE',
          updatedAt: new Date(),
        })
        .where(eq(equipment.id, record.equipmentId));

      return updated;
    });
  }

  async cancelMaintenance(
    orgId: string,
    id: string,
    data: CancelMaintenanceInput
  ) {
    return db.transaction(async (tx) => {
      const [record] = await tx
        .select()
        .from(maintenanceRecords)
        .where(and(eq(maintenanceRecords.id, id), eq(maintenanceRecords.organizationId, orgId)))
        .for('update');

      if (!record) {
        throw new NotFoundError('Maintenance record not found.');
      }

      if (record.status !== 'SCHEDULED' && record.status !== 'IN_PROGRESS') {
        throw new BadRequestError(`Cannot cancel maintenance in status '${record.status}'.`);
      }

      // 1. Update ticket
      const [updated] = await tx
        .update(maintenanceRecords)
        .set({
          status: 'CANCELLED',
          notes: data.reason ? `Cancellation reason: ${data.reason}` : record.notes,
          updatedAt: new Date(),
        })
        .where(eq(maintenanceRecords.id, id))
        .returning();

      // 2. Release GiST allocation lock
      await tx
        .delete(equipmentAllocations)
        .where(eq(equipmentAllocations.maintenanceId, id));

      // 3. Set equipment back to AVAILABLE
      await tx
        .update(equipment)
        .set({
          status: 'AVAILABLE',
          updatedAt: new Date(),
        })
        .where(eq(equipment.id, record.equipmentId));

      return updated;
    });
  }

  async listMaintenance(orgId: string, query: QueryMaintenanceInput) {
    const conditions = [eq(maintenanceRecords.organizationId, orgId)];

    if (query.equipmentId) {
      conditions.push(eq(maintenanceRecords.equipmentId, query.equipmentId));
    }

    if (query.status) {
      conditions.push(eq(maintenanceRecords.status, query.status));
    }

    const page = query.page || 1;
    const limit = query.limit || 20;
    const offset = (page - 1) * limit;

    const [totalRecord] = await db
      .select({ total: count() })
      .from(maintenanceRecords)
      .where(and(...conditions));

    const total = totalRecord?.total ?? 0;

    const items = await db
      .select({
        maintenance: maintenanceRecords,
        equipment: {
          id: equipment.id,
          name: equipment.name,
          assetTag: equipment.assetTag,
          manufacturer: equipment.manufacturer,
          model: equipment.model,
        },
      })
      .from(maintenanceRecords)
      .innerJoin(equipment, eq(maintenanceRecords.equipmentId, equipment.id))
      .where(and(...conditions))
      .limit(limit)
      .offset(offset)
      .orderBy(desc(maintenanceRecords.startDate));

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }
}

export const maintenanceService = new MaintenanceService();
