import Fastify, { FastifyInstance, FastifyError } from 'fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import multipart from '@fastify/multipart';
import { env } from './config/env';
import { pool } from './db/client';
import { AppError } from './common/errors';
import { ZodError } from 'zod';

export function buildApp(): FastifyInstance {
  const app = Fastify({
    logger: env.NODE_ENV === 'test' ? false : { level: env.LOG_LEVEL },
    trustProxy: true,
  });

  // Security Plugins
  app.register(cors, {
    origin: [env.CORS_ORIGIN, 'http://localhost:5173'],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-csrf-token'],
  });

  app.register(cookie, {
    secret: env.COOKIE_SECRET,
    hook: 'onRequest',
  });

  app.register(rateLimit, {
    max: 1000,
    timeWindow: '1 minute',
  });

  app.register(multipart, {
    limits: {
      fileSize: 10 * 1024 * 1024, // 10MB max upload
    },
  });

  // Health and Readiness Checks
  app.get('/health', async () => {
    return {
      status: 'ok',
      service: 'fleetops-api',
      timestamp: new Date().toISOString(),
    };
  });

  app.get('/ready', async () => {
    try {
      await pool.query('SELECT 1');
      return {
        status: 'ready',
        database: 'connected',
        timestamp: new Date().toISOString(),
      };
    } catch (err) {
      app.log.error(err, 'Database readiness check failed');
      return {
        status: 'error',
        database: 'disconnected',
        timestamp: new Date().toISOString(),
      };
    }
  });

  // Business Modules under /api/v1
  app.register(
    async (v1) => {
      const { authRoutes } = await import('./modules/auth/auth.routes');
      const { organizationsRoutes } = await import('./modules/organizations/organizations.routes');
      const { equipmentRoutes } = await import('./modules/equipment/equipment.routes');
      const { bookingsRoutes } = await import('./modules/bookings/bookings.routes');
      const { rentalsRoutes } = await import('./modules/rentals/rentals.routes');
      const { maintenanceRoutes } = await import('./modules/maintenance/maintenance.routes');
      const { billingRoutes } = await import('./modules/billing/billing.routes');
      const { dashboardRoutes } = await import('./modules/dashboard/dashboard.routes');
      const { auditRoutes } = await import('./modules/audit/audit.routes');
      const { notificationsRoutes } = await import('./modules/notifications/notifications.routes');
      const { aiRoutes } = await import('./modules/ai/ai.routes');

      v1.register(authRoutes, { prefix: '/auth' });
      v1.register(organizationsRoutes, { prefix: '/organizations' });
      v1.register(equipmentRoutes, { prefix: '/equipment' });
      v1.register(bookingsRoutes, { prefix: '/bookings' });
      v1.register(rentalsRoutes, { prefix: '/rentals' });
      v1.register(maintenanceRoutes, { prefix: '/maintenance' });
      v1.register(billingRoutes, { prefix: '/invoices' });
      v1.register(billingRoutes, { prefix: '/billing' });
      v1.register(dashboardRoutes, { prefix: '/dashboard' });
      v1.register(auditRoutes, { prefix: '/audit' });
      v1.register(notificationsRoutes, { prefix: '/notifications' });
      v1.register(aiRoutes, { prefix: '/ai' });
    },
    { prefix: '/api/v1' }
  );

  // Centralized Error Handler
  app.setErrorHandler((error: FastifyError | AppError | Error, _request, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({
        success: false,
        error: {
          code: error.code,
          message: error.message,
          details: error.details,
        },
      });
    }

    if (error instanceof ZodError) {
      return reply.status(400).send({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Request payload validation failed',
          details: error.issues.map((i) => ({
            field: i.path.join('.'),
            message: i.message,
          })),
        },
      });
    }

    // PostgreSQL Constraints
    const pgError = error as { code?: string; detail?: string };
    if (pgError.code === '23P01') {
      // exclusion_violation
      return reply.status(409).send({
        success: false,
        error: {
          code: 'BOOKING_CONFLICT',
          message: 'Equipment is already reserved or in maintenance for the requested time range.',
          details: pgError.detail,
        },
      });
    }

    if (pgError.code === '23505') {
      // unique_violation
      return reply.status(409).send({
        success: false,
        error: {
          code: 'DUPLICATE_RESOURCE',
          message: 'A resource with this unique identifier already exists.',
          details: pgError.detail,
        },
      });
    }

    app.log.error(error);
    const statusCode = (error as FastifyError).statusCode || 500;
    return reply.status(statusCode).send({
      success: false,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: env.NODE_ENV === 'production' ? 'An unexpected internal error occurred.' : error.message,
      },
    });
  });

  return app;
}
