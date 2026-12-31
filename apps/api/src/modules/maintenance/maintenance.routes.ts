import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { maintenanceService } from './maintenance.service';
import { authenticate, requireRole, verifyCsrf } from '../../common/guards/auth';
import {
  scheduleMaintenanceSchema,
  completeMaintenanceSchema,
  queryMaintenanceSchema,
} from '@fleetops/contracts';
import { z } from 'zod';

export async function maintenanceRoutes(app: FastifyInstance) {
  // Schedule Maintenance Window
  app.post(
    '/',
    { preHandler: [authenticate, requireRole('ADMIN', 'STAFF'), verifyCsrf] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const rawBody = (request.body as Record<string, unknown>) || {};
      const payload = {
        ...rawBody,
        startDate: rawBody.startDate || rawBody.scheduledStartDate,
        endDate: rawBody.endDate || rawBody.scheduledEndDate,
        description: rawBody.description || rawBody.title || 'Preventative Maintenance',
      };
      const data = scheduleMaintenanceSchema.parse(payload);
      const record = await maintenanceService.scheduleMaintenance(
        request.organization.id,
        data
      );
      return reply.status(201).send({ success: true, data: record });
    }
  );

  // Complete Maintenance Ticket Handler (supports both PATCH and POST)
  const handleCompleteMaintenance = async (request: FastifyRequest, reply: FastifyReply) => {
    const paramsSchema = z.object({ id: z.string().uuid() });
    const { id } = paramsSchema.parse(request.params);
    const rawBody = (request.body as Record<string, unknown>) || {};
    const payload = {
      ...rawBody,
      notes: rawBody.notes || rawBody.resolutionNotes,
    };
    const data = completeMaintenanceSchema.parse(payload);

    const record = await maintenanceService.completeMaintenance(
      request.organization.id,
      id,
      data
    );
    return reply.send({ success: true, data: record });
  };

  app.patch('/:id/complete', { preHandler: [authenticate, requireRole('ADMIN', 'STAFF'), verifyCsrf] }, handleCompleteMaintenance);
  app.post('/:id/complete', { preHandler: [authenticate, requireRole('ADMIN', 'STAFF'), verifyCsrf] }, handleCompleteMaintenance);

  // Cancel Maintenance Ticket & Release Lock
  app.post(
    '/:id/cancel',
    { preHandler: [authenticate, requireRole('ADMIN', 'STAFF'), verifyCsrf] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const paramsSchema = z.object({ id: z.string().uuid() });
      const { id } = paramsSchema.parse(request.params);
      const data = (request.body || {}) as { reason?: string };

      const record = await maintenanceService.cancelMaintenance(
        request.organization.id,
        id,
        data
      );
      return reply.send({ success: true, data: record });
    }
  );

  // List Maintenance Records
  app.get(
    '/',
    { preHandler: [authenticate, requireRole('ADMIN', 'STAFF')] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = queryMaintenanceSchema.parse(request.query);
      const result = await maintenanceService.listMaintenance(
        request.organization.id,
        query
      );
      return reply.send({ success: true, data: result });
    }
  );
}
