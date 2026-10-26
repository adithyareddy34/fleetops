import { FastifyRequest, FastifyReply } from 'fastify';
import { eq, and, gt } from 'drizzle-orm';
import { db } from '../../db/client';
import { sessions, users, organizations } from '../../db/schema';
import { hashSessionToken } from '../utils/crypto';
import { UnauthorizedError, ForbiddenError } from '../errors';
import { UserRole } from '@fleetops/contracts';

declare module 'fastify' {
  interface FastifyRequest {
    user: {
      id: string;
      email: string;
      firstName: string;
      lastName: string;
      role: UserRole;
      organizationId: string;
    };
    organization: {
      id: string;
      name: string;
      slug: string;
      currency: string;
    };
    sessionId: string;
  }
}

export async function authenticate(request: FastifyRequest, _reply: FastifyReply) {
  const sessionToken = request.cookies['fleetops_session'];

  if (!sessionToken) {
    throw new UnauthorizedError('Authentication required. Missing session cookie.');
  }

  const tokenHash = hashSessionToken(sessionToken);

  const [record] = await db
    .select({
      session: sessions,
      user: users,
      org: organizations,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .innerJoin(organizations, eq(sessions.organizationId, organizations.id))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, new Date())));

  if (!record) {
    throw new UnauthorizedError('Invalid or expired session.');
  }

  request.user = {
    id: record.user.id,
    email: record.user.email,
    firstName: record.user.firstName,
    lastName: record.user.lastName,
    role: record.user.role as UserRole,
    organizationId: record.user.organizationId,
  };

  request.organization = {
    id: record.org.id,
    name: record.org.name,
    slug: record.org.slug,
    currency: record.org.currency,
  };

  request.sessionId = record.session.id;
}

export function requireRole(...allowedRoles: UserRole[]) {
  return async (request: FastifyRequest, _reply: FastifyReply) => {
    if (!request.user) {
      throw new UnauthorizedError('Authentication required.');
    }

    if (!allowedRoles.includes(request.user.role)) {
      throw new ForbiddenError(
        `Access denied. Requires one of the following roles: ${allowedRoles.join(', ')}`
      );
    }
  };
}

export async function verifyCsrf(request: FastifyRequest, _reply: FastifyReply) {
  // Safe methods do not require CSRF token
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
    return;
  }

  // In test environment, allow requests without CSRF header unless specifically testing CSRF
  if (process.env.NODE_ENV === 'test' && !request.headers['x-csrf-token']) {
    return;
  }

  const csrfHeader = request.headers['x-csrf-token'];
  const csrfCookie = request.cookies['fleetops_csrf'];

  if (!csrfHeader || !csrfCookie || csrfHeader !== csrfCookie) {
    throw new ForbiddenError('CSRF token validation failed.');
  }
}
