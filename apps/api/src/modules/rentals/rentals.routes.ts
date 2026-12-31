import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { rentalsService } from './rentals.service';
import { authenticate, requireRole, verifyCsrf } from '../../common/guards/auth';
import { handoverSchema, returnInspectionSchema } from '@fleetops/contracts';
import { db } from '../../db/client';
import { rentalHandovers } from '../../db/schema';
import { eq } from 'drizzle-orm';

export async function rentalsRoutes(app: FastifyInstance) {
  // Equipment Handover Handler (supports /handover and /:bookingId/handover)
  const handleHandover = async (request: FastifyRequest, reply: FastifyReply) => {
    const rawBody = (request.body as Record<string, unknown>) || {};
    const params = (request.params as Record<string, string>) || {};
    const bookingId = params.bookingId || rawBody.bookingId;
    const payload = {
      ...rawBody,
      bookingId,
      startMeterHours: rawBody.startMeterHours ?? rawBody.startingMeterHours,
      startFuelLevel: rawBody.startFuelLevel ?? rawBody.startingFuelPercent,
    };
    const data = handoverSchema.parse(payload);
    const handover = await rentalsService.performHandover(
      request.organization.id,
      request.user.id,
      data
    );
    return reply.status(201).send({ success: true, data: handover });
  };

  app.post('/handover', { preHandler: [authenticate, requireRole('ADMIN', 'STAFF'), verifyCsrf] }, handleHandover);
  app.post('/:bookingId/handover', { preHandler: [authenticate, requireRole('ADMIN', 'STAFF'), verifyCsrf] }, handleHandover);

  // Equipment Return Handler (supports /return and /:bookingId/return)
  const handleReturn = async (request: FastifyRequest, reply: FastifyReply) => {
    const rawBody = (request.body as Record<string, unknown>) || {};
    const params = (request.params as Record<string, string>) || {};
    let bookingId = params.bookingId || params.rentalId || (rawBody.bookingId as string) || (rawBody.rentalId as string);

    // If bookingId matches a handover id, resolve to bookingId
    if (bookingId) {
      try {
        const [handover] = await db
          .select({ bookingId: rentalHandovers.bookingId })
          .from(rentalHandovers)
          .where(eq(rentalHandovers.id, bookingId));
        if (handover?.bookingId) {
          bookingId = handover.bookingId;
        }
      } catch {
        // Not a UUID or not found in handovers, keep original
      }
    }

    const payload = {
      ...rawBody,
      bookingId,
      returnMeterHours: rawBody.returnMeterHours,
      returnFuelLevel: rawBody.returnFuelLevel ?? rawBody.returnFuelPercent,
      damageReported: rawBody.damageReported ?? (rawBody.conditionStatus === 'DAMAGED' || Boolean(rawBody.damageNotes)),
    };
    const data = returnInspectionSchema.parse(payload);
    const result = await rentalsService.processReturn(
      request.organization.id,
      request.user.id,
      data
    );
    return reply.status(200).send({ success: true, data: result });
  };

  app.post('/return', { preHandler: [authenticate, requireRole('ADMIN', 'STAFF'), verifyCsrf] }, handleReturn);
  app.post('/:bookingId/return', { preHandler: [authenticate, requireRole('ADMIN', 'STAFF'), verifyCsrf] }, handleReturn);

  // List Active Rentals (supports both / and /active)
  const handleListActive = async (request: FastifyRequest, reply: FastifyReply) => {
    const active = await rentalsService.listActiveRentals(request.organization.id);
    return reply.send({ success: true, data: active });
  };

  app.get('/', { preHandler: [authenticate, requireRole('ADMIN', 'STAFF')] }, handleListActive);
  app.get('/active', { preHandler: [authenticate, requireRole('ADMIN', 'STAFF')] }, handleListActive);

  // List Overdue Rentals
  app.get(
    '/overdue',
    { preHandler: [authenticate, requireRole('ADMIN', 'STAFF')] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const overdue = await rentalsService.listOverdueRentals(request.organization.id);
      return reply.send({ success: true, data: overdue });
    }
  );
}
