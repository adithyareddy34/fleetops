import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { authService, SessionResult } from './auth.service';
import { authenticate, requireRole, verifyCsrf } from '../../common/guards/auth';
import {
  registerOrganizationSchema,
  registerCustomerSchema,
  loginSchema,
  createStaffSchema,
  changePasswordSchema,
  queryUsersSchema,
} from '@fleetops/contracts';
import { z } from 'zod';

function setSessionCookies(reply: FastifyReply, session: SessionResult) {
  reply.setCookie('fleetops_session', session.sessionToken, {
    path: '/',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    expires: session.expiresAt,
  });

  reply.setCookie('fleetops_csrf', session.csrfToken, {
    path: '/',
    httpOnly: false, // Accessible to JavaScript for double-submit header
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    expires: session.expiresAt,
  });
}

function clearSessionCookies(reply: FastifyReply) {
  reply.clearCookie('fleetops_session', { path: '/' });
  reply.clearCookie('fleetops_csrf', { path: '/' });
}

export async function authRoutes(app: FastifyInstance) {
  // Register Organization + Initial Admin
  const handleRegisterOrg = async (request: FastifyRequest, reply: FastifyReply) => {
    const rawBody = (request.body as Record<string, unknown>) || {};
    let parsedData;
    if ('organizationSlug' in rawBody) {
      parsedData = registerOrganizationSchema.parse(rawBody);
    } else {
      // Map simplified frontend registration input
      const nameParts = ((rawBody.name as string) || '').trim().split(/\s+/);
      const firstName = nameParts[0] || 'Admin';
      const lastName = nameParts.slice(1).join(' ') || 'User';
      parsedData = registerOrganizationSchema.parse({
        organizationName: rawBody.organizationName,
        organizationSlug: rawBody.slug,
        currency: 'INR',
        adminFirstName: firstName,
        adminLastName: lastName,
        adminEmail: rawBody.email,
        adminPassword: rawBody.password,
      });
    }

    const session = await authService.registerOrganization(parsedData);
    setSessionCookies(reply, session);

    return reply.status(201).send({
      success: true,
      data: {
        user: session.user,
        organization: {
          id: session.user.organizationId,
          name: session.user.organizationName,
          slug: session.user.organizationSlug,
        },
        csrfToken: session.csrfToken,
      },
    });
  };

  app.post('/register-organization', handleRegisterOrg);
  app.post('/register', handleRegisterOrg);

  // Register Customer within Organization
  app.post(
    '/register-customer',
    async (
      request: FastifyRequest<{
        Querystring: { organizationId?: string };
        Body: unknown;
      }>,
      reply: FastifyReply
    ) => {
      const querySchema = z.object({ organizationId: z.string().uuid() });
      const { organizationId } = querySchema.parse(request.query);
      const data = registerCustomerSchema.parse(request.body);

      const session = await authService.registerCustomer(organizationId, data);
      setSessionCookies(reply, session);

      return reply.status(201).send({
        success: true,
        data: {
          user: session.user,
          csrfToken: session.csrfToken,
        },
      });
    }
  );

  // Login
  app.post(
    '/login',
    async (
      request: FastifyRequest<{
        Querystring: { orgSlug?: string };
        Body: unknown;
      }>,
      reply: FastifyReply
    ) => {
      const data = loginSchema.parse(request.body);
      const bodyObj = (request.body as Record<string, unknown>) || {};
      const orgSlug =
        request.query.orgSlug ||
        (typeof bodyObj.organizationSlug === 'string' ? bodyObj.organizationSlug : undefined) ||
        (typeof bodyObj.orgSlug === 'string' ? bodyObj.orgSlug : undefined);

      const session = await authService.login(data, orgSlug);
      setSessionCookies(reply, session);

      return reply.status(200).send({
        success: true,
        data: {
          user: session.user,
          organization: {
            id: session.user.organizationId,
            name: session.user.organizationName,
            slug: session.user.organizationSlug,
          },
          csrfToken: session.csrfToken,
        },
      });
    }
  );

  // Logout
  app.post(
    '/logout',
    { preHandler: [authenticate, verifyCsrf] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      if (request.sessionId) {
        await authService.logout(request.sessionId);
      }
      clearSessionCookies(reply);

      return reply.status(200).send({
        success: true,
        data: { message: 'Logged out successfully.' },
      });
    }
  );

  // Current Authenticated User & Tenant Info
  app.get(
    '/me',
    { preHandler: [authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const userProfile = await authService.getUserProfile(
        request.user.id,
        request.organization.id
      );

      return reply.status(200).send({
        success: true,
        data: {
          user: userProfile,
          organization: request.organization,
        },
      });
    }
  );

  // Create Staff Member (Admin only)
  app.post(
    '/staff',
    { preHandler: [authenticate, requireRole('ADMIN'), verifyCsrf] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const rawBody = (request.body as Record<string, unknown>) || {};
      let input = rawBody;
      if (!rawBody.firstName && typeof rawBody.name === 'string') {
        const parts = rawBody.name.trim().split(/\s+/);
        input = {
          ...rawBody,
          firstName: parts[0] || 'Staff',
          lastName: parts.slice(1).join(' ') || 'Member',
        };
      }
      const data = createStaffSchema.parse(input);
      const staffMember = await authService.createStaff(request.organization.id, data);
      return reply.status(201).send({
        success: true,
        data: staffMember,
      });
    }
  );

  // Change Password (Authenticated)
  app.post(
    '/change-password',
    { preHandler: [authenticate, verifyCsrf] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const data = changePasswordSchema.parse(request.body);
      const result = await authService.changePassword(
        request.user.id,
        request.organization.id,
        data
      );
      return reply.status(200).send({
        success: true,
        data: result,
      });
    }
  );

  // List Organization Users (Admin & Staff)
  app.get(
    '/users',
    { preHandler: [authenticate, requireRole('ADMIN', 'STAFF')] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = queryUsersSchema.parse(request.query);
      const result = await authService.listUsers(request.organization.id, query);
      return reply.status(200).send({
        success: true,
        data: result,
      });
    }
  );
}

