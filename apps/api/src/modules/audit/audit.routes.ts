import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { auditService } from './audit.service';
import { authenticate, requireRole } from '../../common/guards/auth';
import { queryAuditLogsSchema } from '@fleetops/contracts';

export async function auditRoutes(app: FastifyInstance) {
  // Query Audit Trail (Admin only)
  app.get(
    '/',
    { preHandler: [authenticate, requireRole('ADMIN')] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = queryAuditLogsSchema.parse(request.query);
      const result = await auditService.listAuditLogs(request.organization.id, query);
      return reply.send({ success: true, data: result });
    }
  );
}
