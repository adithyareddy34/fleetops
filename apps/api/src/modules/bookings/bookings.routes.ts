import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { bookingsService } from './bookings.service';
import { authenticate, requireRole, verifyCsrf } from '../../common/guards/auth';
import {
  availabilityQuerySchema,
  createBookingSchema,
  queryBookingsSchema,
  rejectBookingSchema,
  cancelBookingSchema,
} from '@fleetops/contracts';
import { z } from 'zod';

export async function bookingsRoutes(app: FastifyInstance) {
  // Check Availability
  app.get(
    '/availability',
    { preHandler: [authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = availabilityQuerySchema.parse(request.query);
      const result = await bookingsService.checkAvailability(
        request.organization.id,
        query
      );
      return reply.send({
        success: true,
        data: {
          ...result,
          isAvailable: result.available,
        },
      });
    }
  );

  // List Bookings
  app.get(
    '/',
    { preHandler: [authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = queryBookingsSchema.parse(request.query);
      const result = await bookingsService.listBookings(
        request.organization.id,
        request.user.role,
        request.user.id,
        query
      );
      return reply.send({ success: true, data: result });
    }
  );

  // Get Booking by ID
  app.get(
    '/:id',
    { preHandler: [authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const paramsSchema = z.object({ id: z.string().uuid() });
      const { id } = paramsSchema.parse(request.params);

      const booking = await bookingsService.getBookingById(
        request.organization.id,
        request.user.role,
        request.user.id,
        id
      );
      return reply.send({ success: true, data: booking });
    }
  );

  // Create Booking Request
  app.post(
    '/',
    { preHandler: [authenticate, verifyCsrf] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const data = createBookingSchema.parse(request.body);
      const booking = await bookingsService.createBooking(
        request.organization.id,
        request.user.id,
        data
      );
      return reply.status(201).send({ success: true, data: booking });
    }
  );

  // Approve Booking (Admin or Staff)
  app.post(
    '/:id/approve',
    { preHandler: [authenticate, requireRole('ADMIN', 'STAFF'), verifyCsrf] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const paramsSchema = z.object({ id: z.string().uuid() });
      const { id } = paramsSchema.parse(request.params);

      const approved = await bookingsService.approveBooking(
        request.organization.id,
        request.user.id,
        id
      );
      return reply.send({ success: true, data: approved });
    }
  );

  // Reject Booking (Admin or Staff)
  app.post(
    '/:id/reject',
    { preHandler: [authenticate, requireRole('ADMIN', 'STAFF'), verifyCsrf] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const paramsSchema = z.object({ id: z.string().uuid() });
      const { id } = paramsSchema.parse(request.params);
      const data = rejectBookingSchema.parse(request.body);

      const rejected = await bookingsService.rejectBooking(
        request.organization.id,
        id,
        data
      );
      return reply.send({ success: true, data: rejected });
    }
  );

  // Cancel Booking
  app.post(
    '/:id/cancel',
    { preHandler: [authenticate, verifyCsrf] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const paramsSchema = z.object({ id: z.string().uuid() });
      const { id } = paramsSchema.parse(request.params);
      const data = cancelBookingSchema.parse(request.body || {});

      const cancelled = await bookingsService.cancelBooking(
        request.organization.id,
        request.user.role,
        request.user.id,
        id,
        data
      );
      return reply.send({ success: true, data: cancelled });
    }
  );
}
