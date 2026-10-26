import { eq, and, desc, count } from 'drizzle-orm';
import { db } from '../../db/client';
import {
  invoices,
  invoiceItems,
  paymentRecords,
  bookings,
  users,
} from '../../db/schema';
import {
  RecordPaymentInput,
  QueryInvoicesInput,
} from '@fleetops/contracts';
import {
  NotFoundError,
  BadRequestError,
  ConflictError,
} from '../../common/errors';

export class BillingService {
  async listInvoices(
    orgId: string,
    callerRole: string,
    callerUserId: string,
    query: QueryInvoicesInput
  ) {
    const conditions = [eq(invoices.organizationId, orgId)];

    if (callerRole === 'CUSTOMER') {
      // Join bookings to filter by customerId
      conditions.push(eq(bookings.customerId, callerUserId));
    }

    if (query.paymentStatus) {
      conditions.push(eq(invoices.paymentStatus, query.paymentStatus));
    }

    if (query.bookingId) {
      conditions.push(eq(invoices.bookingId, query.bookingId));
    }

    const page = query.page || 1;
    const limit = query.limit || 20;
    const offset = (page - 1) * limit;

    const [totalRecord] = await db
      .select({ total: count() })
      .from(invoices)
      .innerJoin(bookings, eq(invoices.bookingId, bookings.id))
      .where(and(...conditions));

    const total = totalRecord?.total ?? 0;

    const items = await db
      .select({
        invoice: invoices,
        booking: {
          id: bookings.id,
          status: bookings.status,
          customerId: bookings.customerId,
        },
      })
      .from(invoices)
      .innerJoin(bookings, eq(invoices.bookingId, bookings.id))
      .where(and(...conditions))
      .limit(limit)
      .offset(offset)
      .orderBy(desc(invoices.createdAt));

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

  async getInvoiceById(
    orgId: string,
    callerRole: string,
    callerUserId: string,
    id: string
  ) {
    const [invoice] = await db
      .select({
        invoice: invoices,
        booking: bookings,
      })
      .from(invoices)
      .innerJoin(bookings, eq(invoices.bookingId, bookings.id))
      .where(and(eq(invoices.id, id), eq(invoices.organizationId, orgId)));

    if (!invoice) {
      throw new NotFoundError('Invoice not found.');
    }

    if (callerRole === 'CUSTOMER' && invoice.booking.customerId !== callerUserId) {
      throw new NotFoundError('Invoice not found.');
    }

    const items = await db
      .select()
      .from(invoiceItems)
      .where(eq(invoiceItems.invoiceId, id));

    const payments = await db
      .select({
        payment: paymentRecords,
        recordedBy: {
          id: users.id,
          firstName: users.firstName,
          lastName: users.lastName,
        },
      })
      .from(paymentRecords)
      .innerJoin(users, eq(paymentRecords.recordedBy, users.id))
      .where(eq(paymentRecords.invoiceId, id))
      .orderBy(desc(paymentRecords.paymentTimestamp));

    return {
      ...invoice.invoice,
      booking: invoice.booking,
      items,
      payments,
    };
  }

  async recordPayment(
    orgId: string,
    staffUserId: string,
    invoiceId: string,
    data: RecordPaymentInput
  ) {
    return db.transaction(async (tx) => {
      const [invoice] = await tx
        .select()
        .from(invoices)
        .where(and(eq(invoices.id, invoiceId), eq(invoices.organizationId, orgId)))
        .for('update');

      if (!invoice) {
        throw new NotFoundError('Invoice not found.');
      }

      // 1. Check payment referenceId idempotency first
      if (data.referenceId) {
        const [existingPayment] = await tx
          .select()
          .from(paymentRecords)
          .where(
            and(
              eq(paymentRecords.organizationId, orgId),
              eq(paymentRecords.referenceId, data.referenceId)
            )
          );

        if (existingPayment) {
          throw new ConflictError(
            `A payment with reference ID '${data.referenceId}' has already been processed for this organization.`
          );
        }
      }

      // 2. Validate invoice payment eligibility
      if (invoice.paymentStatus === 'PAID') {
        throw new BadRequestError('This invoice is already fully paid.');
      }

      const currentPaid = invoice.paidAmountPaise;
      const newPaid = currentPaid + data.amountPaise;

      if (newPaid > invoice.totalPaise) {
        throw new BadRequestError(
          `Overpayment rejected. Maximum remaining balance is ₹${(invoice.totalPaise - currentPaid) / 100}.`
        );
      }

      // 1. Insert payment record
      const [payment] = await tx
        .insert(paymentRecords)
        .values({
          organizationId: orgId,
          invoiceId,
          amountPaise: data.amountPaise,
          paymentMethod: data.paymentMethod,
          referenceId: data.referenceId,
          notes: data.notes,
          recordedBy: staffUserId,
        })
        .returning();

      // 2. Update invoice status
      const nextPaymentStatus = newPaid >= invoice.totalPaise ? 'PAID' : 'PARTIALLY_PAID';

      const [updatedInvoice] = await tx
        .update(invoices)
        .set({
          paidAmountPaise: newPaid,
          paymentStatus: nextPaymentStatus,
        })
        .where(eq(invoices.id, invoiceId))
        .returning();

      // 3. If fully paid, transition booking to COMPLETED
      if (nextPaymentStatus === 'PAID') {
        await tx
          .update(bookings)
          .set({
            status: 'COMPLETED',
            updatedAt: new Date(),
          })
          .where(eq(bookings.id, invoice.bookingId));
      }

      return {
        payment,
        invoice: updatedInvoice,
      };
    });
  }
}

export const billingService = new BillingService();
