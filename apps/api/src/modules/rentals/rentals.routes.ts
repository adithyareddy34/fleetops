import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { rentalsService } from './rentals.service';
import { authenticate, requireRole, verifyCsrf } from '../../common/guards/auth';
import { handoverSchema, returnInspectionSchema } from '@fleetops/contracts';

export async function rentalsRoutes(app: FastifyInstance) {
  // Equipment Handover (Check-Out)
  app.post(
    '/handover',
    { preHandler: [authenticate, requireRole('ADMIN', 'STAFF'), verifyCsrf] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const data = handoverSchema.parse(request.body);
      const handover = await rentalsService.performHandover(
        request.organization.id,
        request.user.id,
        data
      );
      return reply.status(201).send({ success: true, data: handover });
    }
  );

  // Equipment Return (Check-In & Invoicing)
  app.post(
    '/return',
    { preHandler: [authenticate, requireRole('ADMIN', 'STAFF'), verifyCsrf] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const data = returnInspectionSchema.parse(request.body);
      const result = await rentalsService.processReturn(
        request.organization.id,
        request.user.id,
        data
      );
      return reply.status(200).send({ success: true, data: result });
    }
  );

  // List Active Rentals
  app.get(
    '/active',
    { preHandler: [authenticate, requireRole('ADMIN', 'STAFF')] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const active = await rentalsService.listActiveRentals(request.organization.id);
      return reply.send({ success: true, data: active });
    }
  );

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
