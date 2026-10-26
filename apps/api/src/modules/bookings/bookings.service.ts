import { eq, and, sql, count, desc } from 'drizzle-orm';
import { db } from '../../db/client';
import {
  bookings,
  equipment,
  equipmentAllocations,
  users,
} from '../../db/schema';
import {
  CreateBookingInput,
  QueryBookingsInput,
  RejectBookingInput,
  CancelBookingInput,
  AvailabilityQueryInput,
} from '@fleetops/contracts';
import {
  NotFoundError,
  BadRequestError,
  ForbiddenError,
} from '../../common/errors';

export interface PriceEstimate {
  durationHours: number;
  durationDays: number;
  remainingHours: number;
  baseChargePaise: number;
  taxPaise: number;
  totalEstimatedPaise: number;
}

export class BookingsService {
  calculateEstimatedPrice(
    startDate: Date,
    endDate: Date,
    hourlyRatePaise: number,
    dailyRatePaise: number
  ): PriceEstimate {
    const durationMs = endDate.getTime() - startDate.getTime();
    if (durationMs <= 0) {
      throw new BadRequestError('endDate must be strictly after startDate.');
    }

    const durationHours = Math.ceil(durationMs / (1000 * 60 * 60));
    const durationDays = Math.floor(durationHours / 24);
    const remainingHours = durationHours % 24;

    const baseChargePaise =
      durationDays * dailyRatePaise + remainingHours * hourlyRatePaise;
    const taxPaise = Math.round(baseChargePaise * 0.18); // 18% GST estimate
    const totalEstimatedPaise = baseChargePaise + taxPaise;

    return {
      durationHours,
      durationDays,
      remainingHours,
      baseChargePaise,
      taxPaise,
      totalEstimatedPaise,
    };
  }

  async checkAvailability(
    orgId: string,
    query: AvailabilityQueryInput
  ): Promise<{
    available: boolean;
    conflictingAllocations: Array<{ startDate: Date; endDate: Date; type: string }>;
    priceEstimate?: PriceEstimate;
  }> {
    const start = new Date(query.startDate);
    const end = new Date(query.endDate);

    const [machine] = await db
      .select()
      .from(equipment)
      .where(and(eq(equipment.id, query.equipmentId), eq(equipment.organizationId, orgId)));

    if (!machine) {
      throw new NotFoundError('Equipment not found.');
    }

    if (machine.status === 'ARCHIVED') {
      return { available: false, conflictingAllocations: [] };
    }

    // Check for overlapping allocations using PostgreSQL range overlap (&&)
    const conflicts = await db
      .select({
        startDate: equipmentAllocations.startDate,
        endDate: equipmentAllocations.endDate,
        type: equipmentAllocations.allocationType,
      })
      .from(equipmentAllocations)
      .where(
        and(
          eq(equipmentAllocations.equipmentId, query.equipmentId),
          sql`tstzrange(${equipmentAllocations.startDate}, ${equipmentAllocations.endDate}) && tstzrange(${start.toISOString()}::timestamptz, ${end.toISOString()}::timestamptz)`
        )
      );

    const available = conflicts.length === 0;
    let priceEstimate: PriceEstimate | undefined;

    if (available) {
      priceEstimate = this.calculateEstimatedPrice(
        start,
        end,
        machine.hourlyRatePaise,
        machine.dailyRatePaise
      );
    }

    return {
      available,
      conflictingAllocations: conflicts,
      priceEstimate,
    };
  }

  async createBooking(
    orgId: string,
    customerId: string,
    data: CreateBookingInput
  ) {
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
      throw new BadRequestError('This equipment is archived and cannot be booked.');
    }

    const price = this.calculateEstimatedPrice(
      start,
      end,
      machine.hourlyRatePaise,
      machine.dailyRatePaise
    );

    const [booking] = await db
      .insert(bookings)
      .values({
        organizationId: orgId,
        equipmentId: data.equipmentId,
        customerId,
        startDate: start,
        endDate: end,
        estimatedTotalPaise: price.totalEstimatedPaise,
        notes: data.notes,
        status: 'PENDING_APPROVAL',
      })
      .returning();

    return booking;
  }

  async listBookings(
    orgId: string,
    callerRole: string,
    callerUserId: string,
    query: QueryBookingsInput
  ) {
    const conditions = [eq(bookings.organizationId, orgId)];

    // Customers only see their own bookings
    if (callerRole === 'CUSTOMER') {
      conditions.push(eq(bookings.customerId, callerUserId));
    } else if (query.customerId) {
      conditions.push(eq(bookings.customerId, query.customerId));
    }

    if (query.status) {
      conditions.push(eq(bookings.status, query.status));
    }

    if (query.equipmentId) {
      conditions.push(eq(bookings.equipmentId, query.equipmentId));
    }

    const page = query.page || 1;
    const limit = query.limit || 20;
    const offset = (page - 1) * limit;

    const [totalRecord] = await db
      .select({ total: count() })
      .from(bookings)
      .where(and(...conditions));

    const total = totalRecord?.total ?? 0;

    const items = await db
      .select({
        booking: bookings,
        equipment: {
          id: equipment.id,
          name: equipment.name,
          assetTag: equipment.assetTag,
          manufacturer: equipment.manufacturer,
          model: equipment.model,
        },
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
      .where(and(...conditions))
      .limit(limit)
      .offset(offset)
      .orderBy(desc(bookings.createdAt));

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

  async getBookingById(
    orgId: string,
    callerRole: string,
    callerUserId: string,
    id: string
  ) {
    const [record] = await db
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
      .where(and(eq(bookings.id, id), eq(bookings.organizationId, orgId)));

    if (!record) {
      throw new NotFoundError('Booking not found.');
    }

    if (callerRole === 'CUSTOMER' && record.booking.customerId !== callerUserId) {
      throw new NotFoundError('Booking not found.'); // Prevent cross-customer enumeration
    }

    return record;
  }

  async approveBooking(
    orgId: string,
    approverId: string,
    bookingId: string
  ) {
    // Run inside database transaction for atomic allocation lock
    return db.transaction(async (tx) => {
      // Fetch booking with lock
      const [booking] = await tx
        .select()
        .from(bookings)
        .where(and(eq(bookings.id, bookingId), eq(bookings.organizationId, orgId)))
        .for('update');

      if (!booking) {
        throw new NotFoundError('Booking not found.');
      }

      if (booking.status !== 'PENDING_APPROVAL') {
        throw new BadRequestError(
          `Cannot approve booking with status '${booking.status}'. Only PENDING_APPROVAL can be approved.`
        );
      }

      // Insert into equipment_allocations.
      // If another overlapping allocation was committed, PostgreSQL throws 23P01 (exclusion_violation)
      await tx.insert(equipmentAllocations).values({
        organizationId: orgId,
        equipmentId: booking.equipmentId,
        bookingId: booking.id,
        allocationType: 'BOOKING',
        startDate: booking.startDate,
        endDate: booking.endDate,
      });

      // Update booking status
      const [updated] = await tx
        .update(bookings)
        .set({
          status: 'APPROVED',
          approvedBy: approverId,
          approvedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(bookings.id, booking.id))
        .returning();

      return updated;
    });
  }

  async rejectBooking(
    orgId: string,
    bookingId: string,
    data: RejectBookingInput
  ) {
    const [booking] = await db
      .select()
      .from(bookings)
      .where(and(eq(bookings.id, bookingId), eq(bookings.organizationId, orgId)));

    if (!booking) {
      throw new NotFoundError('Booking not found.');
    }

    if (booking.status !== 'PENDING_APPROVAL') {
      throw new BadRequestError(`Cannot reject booking in status '${booking.status}'.`);
    }

    const [updated] = await db
      .update(bookings)
      .set({
        status: 'REJECTED',
        rejectionReason: data.reason,
        updatedAt: new Date(),
      })
      .where(eq(bookings.id, bookingId))
      .returning();

    return updated;
  }

  async cancelBooking(
    orgId: string,
    callerRole: string,
    callerUserId: string,
    bookingId: string,
    data: CancelBookingInput
  ) {
    return db.transaction(async (tx) => {
      const [booking] = await tx
        .select()
        .from(bookings)
        .where(and(eq(bookings.id, bookingId), eq(bookings.organizationId, orgId)))
        .for('update');

      if (!booking) {
        throw new NotFoundError('Booking not found.');
      }

      if (callerRole === 'CUSTOMER' && booking.customerId !== callerUserId) {
        throw new ForbiddenError('You can only cancel your own bookings.');
      }

      if (booking.status !== 'PENDING_APPROVAL' && booking.status !== 'APPROVED') {
        throw new BadRequestError(
          `Cannot cancel booking in status '${booking.status}'. Active or completed rentals cannot be cancelled.`
        );
      }

      // If approved, release allocation lock
      if (booking.status === 'APPROVED') {
        await tx
          .delete(equipmentAllocations)
          .where(eq(equipmentAllocations.bookingId, booking.id));
      }

      const [cancelled] = await tx
        .update(bookings)
        .set({
          status: 'CANCELLED',
          cancellationReason: data.reason || 'Cancelled by user',
          updatedAt: new Date(),
        })
        .where(eq(bookings.id, booking.id))
        .returning();

      return cancelled;
    });
  }
}

export const bookingsService = new BookingsService();
