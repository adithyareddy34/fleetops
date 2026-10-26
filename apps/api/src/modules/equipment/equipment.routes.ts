import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { equipmentService } from './equipment.service';
import { authenticate, requireRole, verifyCsrf } from '../../common/guards/auth';
import {
  createEquipmentSchema,
  updateEquipmentSchema,
  queryEquipmentSchema,
  createCategorySchema,
} from '@fleetops/contracts';
import { z } from 'zod';

export async function equipmentRoutes(app: FastifyInstance) {
  // Category Endpoints
  app.get(
    '/categories',
    { preHandler: [authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const categories = await equipmentService.listCategories(request.organization.id);
      return reply.send({ success: true, data: categories });
    }
  );

  app.post(
    '/categories',
    { preHandler: [authenticate, requireRole('ADMIN'), verifyCsrf] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const data = createCategorySchema.parse(request.body);
      const category = await equipmentService.createCategory(request.organization.id, data);
      return reply.status(201).send({ success: true, data: category });
    }
  );

  // Equipment Inventory Endpoints
  app.get(
    '/',
    { preHandler: [authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = queryEquipmentSchema.parse(request.query);
      const result = await equipmentService.listEquipment(request.organization.id, query);
      return reply.send({ success: true, data: result });
    }
  );

  app.get(
    '/:id',
    { preHandler: [authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const paramsSchema = z.object({ id: z.string().uuid() });
      const { id } = paramsSchema.parse(request.params);

      const item = await equipmentService.getEquipmentById(request.organization.id, id);
      return reply.send({ success: true, data: item });
    }
  );

  app.post(
    '/',
    { preHandler: [authenticate, requireRole('ADMIN', 'STAFF'), verifyCsrf] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const data = createEquipmentSchema.parse(request.body);
      const item = await equipmentService.createEquipment(request.organization.id, data);
      return reply.status(201).send({ success: true, data: item });
    }
  );

  app.patch(
    '/:id',
    { preHandler: [authenticate, requireRole('ADMIN', 'STAFF'), verifyCsrf] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const paramsSchema = z.object({ id: z.string().uuid() });
      const { id } = paramsSchema.parse(request.params);
      const data = updateEquipmentSchema.parse(request.body);

      const item = await equipmentService.updateEquipment(request.organization.id, id, data);
      return reply.send({ success: true, data: item });
    }
  );

  app.delete(
    '/:id',
    { preHandler: [authenticate, requireRole('ADMIN'), verifyCsrf] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const paramsSchema = z.object({ id: z.string().uuid() });
      const { id } = paramsSchema.parse(request.params);

      const item = await equipmentService.archiveEquipment(request.organization.id, id);
      return reply.send({ success: true, data: item });
    }
  );
}
