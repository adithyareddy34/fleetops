import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { notificationsService } from './notifications.service';
import { authenticate } from '../../common/guards/auth';
import { z } from 'zod';

export async function notificationsRoutes(app: FastifyInstance) {
  // List Notifications for Current User
  app.get(
    '/',
    { preHandler: [authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const records = await notificationsService.listUserNotifications(
        request.organization.id,
        request.user.id
      );
      return reply.send({ success: true, data: records });
    }
  );

  // Mark as Read
  app.patch(
    '/:id/read',
    { preHandler: [authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const paramsSchema = z.object({ id: z.string().uuid() });
      const { id } = paramsSchema.parse(request.params);

      const updated = await notificationsService.markAsRead(
        request.organization.id,
        request.user.id,
        id
      );
      return reply.send({ success: true, data: updated });
    }
  );
}
