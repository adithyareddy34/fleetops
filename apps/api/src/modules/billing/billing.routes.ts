import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { billingService } from './billing.service';
import { authenticate, requireRole, verifyCsrf } from '../../common/guards/auth';
import { recordPaymentSchema, queryInvoicesSchema } from '@fleetops/contracts';
import { z } from 'zod';

export async function billingRoutes(app: FastifyInstance) {
  // List Invoices
  app.get(
    '/',
    { preHandler: [authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = queryInvoicesSchema.parse(request.query);
      const result = await billingService.listInvoices(
        request.organization.id,
        request.user.role,
        request.user.id,
        query
      );
      return reply.send({ success: true, data: result });
    }
  );

  // Get Invoice Details with Line Items & Payment History
  app.get(
    '/:id',
    { preHandler: [authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const paramsSchema = z.object({ id: z.string().uuid() });
      const { id } = paramsSchema.parse(request.params);

      const invoice = await billingService.getInvoiceById(
        request.organization.id,
        request.user.role,
        request.user.id,
        id
      );
      return reply.send({ success: true, data: invoice });
    }
  );

  // Record Payment
  app.post(
    '/:id/payments',
    { preHandler: [authenticate, requireRole('ADMIN', 'STAFF'), verifyCsrf] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const paramsSchema = z.object({ id: z.string().uuid() });
      const { id } = paramsSchema.parse(request.params);
      const data = recordPaymentSchema.parse(request.body);

      const result = await billingService.recordPayment(
        request.organization.id,
        request.user.id,
        id,
        data
      );
      return reply.status(201).send({ success: true, data: result });
    }
  );
}
