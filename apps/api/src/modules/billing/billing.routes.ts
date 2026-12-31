import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { billingService } from './billing.service';
import { authenticate, requireRole, verifyCsrf } from '../../common/guards/auth';
import { recordPaymentSchema, queryInvoicesSchema } from '@fleetops/contracts';
import { z } from 'zod';

export async function billingRoutes(app: FastifyInstance) {
  // List Invoices Handler
  const handleListInvoices = async (request: FastifyRequest, reply: FastifyReply) => {
    const query = queryInvoicesSchema.parse(request.query);
    const result = await billingService.listInvoices(
      request.organization.id,
      request.user.role,
      request.user.id,
      query
    );
    return reply.send({ success: true, data: result });
  };

  app.get('/', { preHandler: [authenticate] }, handleListInvoices);
  app.get('/invoices', { preHandler: [authenticate] }, handleListInvoices);

  // Get Invoice Details with Line Items & Payment History
  const handleGetInvoiceById = async (request: FastifyRequest, reply: FastifyReply) => {
    const paramsSchema = z.object({ id: z.string().uuid() });
    const { id } = paramsSchema.parse(request.params);

    const invoice = await billingService.getInvoiceById(
      request.organization.id,
      request.user.role,
      request.user.id,
      id
    );
    return reply.send({ success: true, data: invoice });
  };

  app.get('/:id', { preHandler: [authenticate] }, handleGetInvoiceById);
  app.get('/invoices/:id', { preHandler: [authenticate] }, handleGetInvoiceById);

  // Record Payment
  const handleRecordPayment = async (request: FastifyRequest, reply: FastifyReply) => {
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
  };

  app.post(
    '/:id/payments',
    { preHandler: [authenticate, requireRole('ADMIN', 'STAFF'), verifyCsrf] },
    handleRecordPayment
  );
  app.post(
    '/invoices/:id/payments',
    { preHandler: [authenticate, requireRole('ADMIN', 'STAFF'), verifyCsrf] },
    handleRecordPayment
  );
}
