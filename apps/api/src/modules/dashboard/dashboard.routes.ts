import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { dashboardService } from './dashboard.service';
import { auditService } from '../audit/audit.service';
import { authenticate, requireRole } from '../../common/guards/auth';
import { queryAuditLogsSchema } from '@fleetops/contracts';

export async function dashboardRoutes(app: FastifyInstance) {
  // Operational Metrics (Admin & Staff)
  app.get(
    '/metrics',
    { preHandler: [authenticate, requireRole('ADMIN', 'STAFF')] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const metrics = await dashboardService.getOperationalMetrics(
        request.organization.id
      );
      return reply.send({ success: true, data: metrics });
    }
  );

  // System Audit Logs (Admin only)
  app.get(
    '/audit-logs',
    { preHandler: [authenticate, requireRole('ADMIN')] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = queryAuditLogsSchema.parse(request.query);
      const result = await auditService.listAuditLogs(
        request.organization.id,
        query
      );
      return reply.send({ success: true, data: result });
    }
  );
}
