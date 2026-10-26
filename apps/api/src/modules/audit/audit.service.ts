import { eq, and, desc, count } from 'drizzle-orm';
import { db } from '../../db/client';
import { auditLogs, users } from '../../db/schema';
import { QueryAuditLogsInput } from '@fleetops/contracts';

export class AuditService {
  async logAction(params: {
    organizationId: string;
    actorId?: string;
    action: string;
    targetEntity: string;
    targetId?: string;
    changes?: Record<string, unknown>;
    ipAddress?: string;
  }) {
    try {
      await db.insert(auditLogs).values({
        organizationId: params.organizationId,
        actorId: params.actorId,
        action: params.action,
        targetEntity: params.targetEntity,
        targetId: params.targetId,
        changes: params.changes,
        ipAddress: params.ipAddress,
      });
    } catch (err) {
      // Audit logging should not crash the primary transaction, but be logged
      console.error('Failed to write audit log:', err);
    }
  }

  async listAuditLogs(orgId: string, query: QueryAuditLogsInput) {
    const conditions = [eq(auditLogs.organizationId, orgId)];

    if (query.action) {
      conditions.push(eq(auditLogs.action, query.action));
    }

    if (query.targetEntity) {
      conditions.push(eq(auditLogs.targetEntity, query.targetEntity));
    }

    const page = query.page || 1;
    const limit = query.limit || 50;
    const offset = (page - 1) * limit;

    const [totalRecord] = await db
      .select({ total: count() })
      .from(auditLogs)
      .where(and(...conditions));

    const total = totalRecord?.total ?? 0;

    const items = await db
      .select({
        log: auditLogs,
        actor: {
          id: users.id,
          firstName: users.firstName,
          lastName: users.lastName,
          email: users.email,
          role: users.role,
        },
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.actorId, users.id))
      .where(and(...conditions))
      .limit(limit)
      .offset(offset)
      .orderBy(desc(auditLogs.createdAt));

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
}

export const auditService = new AuditService();
