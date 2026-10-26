import { eq, and, desc, lt } from 'drizzle-orm';
import { db } from '../../db/client';
import {
  bookings,
  equipment,
  rentalHandovers,
  rentalReturns,
  invoices,
  invoiceItems,
  equipmentAllocations,
  users,
} from '../../db/schema';
import {
  HandoverInput,
  ReturnInspectionInput,
} from '@fleetops/contracts';
import {
  NotFoundError,
  BadRequestError,
  ConflictError,
} from '../../common/errors';

export class RentalsService {
  async performHandover(
    orgId: string,
    staffUserId: string,
    data: HandoverInput
  ) {
    return db.transaction(async (tx) => {
      // 1. Fetch booking with lock
      const [booking] = await tx
        .select()
        .from(bookings)
        .where(and(eq(bookings.id, data.bookingId), eq(bookings.organizationId, orgId)))
        .for('update');

      if (!booking) {
        throw new NotFoundError('Booking not found.');
      }

      if (booking.status !== 'APPROVED') {
        throw new BadRequestError(
          `Cannot handover equipment for booking with status '${booking.status}'. Only APPROVED bookings can be handed over.`
        );
      }

      // Check for duplicate handover
      const [existingHandover] = await tx
        .select()
        .from(rentalHandovers)
        .where(eq(rentalHandovers.bookingId, booking.id));

      if (existingHandover) {
        throw new ConflictError('Equipment has already been handed over for this booking.');
      }

      // 2. Insert handover log
      const [handover] = await tx
        .insert(rentalHandovers)
        .values({
          organizationId: orgId,
          bookingId: booking.id,
          handedOverBy: staffUserId,
          startMeterHours: data.startMeterHours.toString(),
          startFuelLevel: data.startFuelLevel,
          conditionNotes: data.conditionNotes,
          checklist: data.checklist,
        })
        .returning();

      // 3. Update booking status to ACTIVE
      await tx
        .update(bookings)
        .set({
          status: 'ACTIVE',
          updatedAt: new Date(),
        })
        .where(eq(bookings.id, booking.id));

      // 4. Update equipment status to RENTED and meter reading
      await tx
        .update(equipment)
        .set({
          status: 'RENTED',
          currentMeterHours: data.startMeterHours.toString(),
          updatedAt: new Date(),
        })
        .where(eq(equipment.id, booking.equipmentId));

      return handover;
    });
  }

  async processReturn(
    orgId: string,
    staffUserId: string,
    data: ReturnInspectionInput
  ) {
    return db.transaction(async (tx) => {
      // 1. Fetch booking with lock
      const [booking] = await tx
        .select()
        .from(bookings)
        .where(and(eq(bookings.id, data.bookingId), eq(bookings.organizationId, orgId)))
        .for('update');

      if (!booking) {
        throw new NotFoundError('Booking not found.');
      }

      if (booking.status !== 'ACTIVE' && booking.status !== 'OVERDUE') {
        throw new BadRequestError(
          `Cannot process return for booking in status '${booking.status}'. Must be ACTIVE or OVERDUE.`
        );
      }

      // 2. Fetch Handover record to compare meters and fuel
      const [handover] = await tx
        .select()
        .from(rentalHandovers)
        .where(eq(rentalHandovers.bookingId, booking.id));

      if (!handover) {
        throw new BadRequestError('No check-out handover record found for this booking.');
      }

      const startMeters = parseFloat(handover.startMeterHours.toString());
      if (data.returnMeterHours < startMeters) {
        throw new BadRequestError(
          `Return meter reading (${data.returnMeterHours}) cannot be lower than check-out reading (${startMeters}).`
        );
      }

      // 3. Fetch equipment to get rental pricing rates
      const [machine] = await tx
        .select()
        .from(equipment)
        .where(eq(equipment.id, booking.equipmentId));

      if (!machine) {
        throw new NotFoundError('Equipment record not found.');
      }

      // 4. Insert Return Log
      const returnTimestamp = new Date();
      const [returnRecord] = await tx
        .insert(rentalReturns)
        .values({
          organizationId: orgId,
          bookingId: booking.id,
          receivedBy: staffUserId,
          returnMeterHours: data.returnMeterHours.toString(),
          returnFuelLevel: data.returnFuelLevel,
          damageReported: data.damageReported,
          damageNotes: data.damageNotes,
          returnTimestamp,
        })
        .returning();

      // 5. Release capacity allocation
      await tx
        .delete(equipmentAllocations)
        .where(eq(equipmentAllocations.bookingId, booking.id));

      // 6. Update equipment status (AVAILABLE or MAINTENANCE if damaged)
      const nextEquipStatus = data.damageReported ? 'MAINTENANCE' : 'AVAILABLE';
      await tx
        .update(equipment)
        .set({
          status: nextEquipStatus,
          currentMeterHours: data.returnMeterHours.toString(),
          updatedAt: new Date(),
        })
        .where(eq(equipment.id, machine.id));

      // 7. Update booking status to RETURNED
      await tx
        .update(bookings)
        .set({
          status: 'RETURNED',
          updatedAt: new Date(),
        })
        .where(eq(bookings.id, booking.id));

      // 8. Deterministic Invoice Generation
      const invoice = await this.generateFinalInvoice(
        tx,
        orgId,
        booking,
        machine,
        handover,
        data,
        returnTimestamp
      );

      return {
        returnRecord,
        invoice,
      };
    });
  }

  private async generateFinalInvoice(
    tx: any,
    orgId: string,
    booking: any,
    machine: any,
    handover: any,
    returnData: ReturnInspectionInput,
    actualReturnTime: Date
  ) {
    const scheduledEnd = new Date(booking.endDate);
    const start = new Date(booking.startDate);

    // Duration calculation
    const scheduledHours = Math.ceil((scheduledEnd.getTime() - start.getTime()) / (1000 * 60 * 60));
    const scheduledDays = Math.floor(scheduledHours / 24);
    const remainingHours = scheduledHours % 24;

    const baseChargePaise =
      scheduledDays * machine.dailyRatePaise + remainingHours * machine.hourlyRatePaise;

    // Grace Period: 60 minutes
    const gracePeriodMs = 60 * 60 * 1000;
    const overdueMs = actualReturnTime.getTime() - (scheduledEnd.getTime() + gracePeriodMs);
    let lateFeePaise = 0;
    let lateHours = 0;

    if (overdueMs > 0) {
      lateHours = Math.ceil(overdueMs / (1000 * 60 * 60));
      // 1.5x hourly rate penalty per late hour
      lateFeePaise = Math.round(lateHours * machine.hourlyRatePaise * 1.5);
    }

    // Fuel penalty: ₹75 (7500 paise) per 1% deficit
    let fuelChargePaise = 0;
    const fuelDeficit = handover.startFuelLevel - returnData.returnFuelLevel;
    if (fuelDeficit > 0) {
      fuelChargePaise = fuelDeficit * 7500;
    }

    const subtotalPaise = baseChargePaise + lateFeePaise + fuelChargePaise;
    const taxPaise = Math.round(subtotalPaise * 0.18); // 18% GST
    const totalPaise = subtotalPaise + taxPaise;

    const invoiceNumber = `INV-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;

    const dueDate = new Date();
    dueDate.setDate(dueDate.getDate() + 15); // Standard Net-15 payment terms

    const [newInvoice] = await tx
      .insert(invoices)
      .values({
        organizationId: orgId,
        bookingId: booking.id,
        invoiceNumber,
        subtotalPaise,
        taxPaise,
        lateFeePaise,
        fuelChargePaise,
        totalPaise,
        paymentStatus: 'UNPAID',
        dueDate,
      })
      .returning();

    // Create itemized line items
    await tx.insert(invoiceItems).values([
      {
        invoiceId: newInvoice.id,
        description: `Base Rental: ${machine.name} (${scheduledDays}d ${remainingHours}h)`,
        quantity: '1.00',
        unitPricePaise: baseChargePaise,
        totalPaise: baseChargePaise,
      },
      ...(lateFeePaise > 0
        ? [
            {
              invoiceId: newInvoice.id,
              description: `Late Return Penalty (${lateHours} hours overdue @ 1.5x rate)`,
              quantity: lateHours.toString(),
              unitPricePaise: Math.round(machine.hourlyRatePaise * 1.5),
              totalPaise: lateFeePaise,
            },
          ]
        : []),
      ...(fuelChargePaise > 0
        ? [
            {
              invoiceId: newInvoice.id,
              description: `Fuel Refill Charge (${fuelDeficit}% fuel deficit)`,
              quantity: fuelDeficit.toString(),
              unitPricePaise: 7500,
              totalPaise: fuelChargePaise,
            },
          ]
        : []),
      {
        invoiceId: newInvoice.id,
        description: 'Estimated Goods and Services Tax (GST 18%)',
        quantity: '1.00',
        unitPricePaise: taxPaise,
        totalPaise: taxPaise,
      },
    ]);

    return newInvoice;
  }

  async listActiveRentals(orgId: string) {
    return db
      .select({
        booking: bookings,
        equipment: equipment,
        handover: rentalHandovers,
        customer: {
          id: users.id,
          firstName: users.firstName,
          lastName: users.lastName,
          email: users.email,
        },
      })
      .from(bookings)
      .innerJoin(equipment, eq(bookings.equipmentId, equipment.id))
      .innerJoin(users, eq(bookings.customerId, users.id))
      .innerJoin(rentalHandovers, eq(bookings.id, rentalHandovers.bookingId))
      .where(and(eq(bookings.organizationId, orgId), eq(bookings.status, 'ACTIVE')))
      .orderBy(desc(bookings.startDate));
  }

  async listOverdueRentals(orgId: string) {
    const now = new Date();
    return db
      .select({
        booking: bookings,
        equipment: equipment,
        customer: {
          id: users.id,
          firstName: users.firstName,
          lastName: users.lastName,
          email: users.email,
          phone: users.phone,
        },
      })
      .from(bookings)
      .innerJoin(equipment, eq(bookings.equipmentId, equipment.id))
      .innerJoin(users, eq(bookings.customerId, users.id))
      .where(
        and(
          eq(bookings.organizationId, orgId),
          eq(bookings.status, 'ACTIVE'),
          lt(bookings.endDate, now)
        )
      )
      .orderBy(bookings.endDate);
  }
}

export const rentalsService = new RentalsService();
