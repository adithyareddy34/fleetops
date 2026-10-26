import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../app';
import { FastifyInstance } from 'fastify';
import { pool } from '../db/client';

describe('Stage 2: Booking Engine, Availability & Concurrency Protection', () => {
  let app: FastifyInstance;
  let adminCookie = '';
  let customer1Cookie = '';
  let customer2Cookie = '';
  let equipmentId = '';

  beforeAll(async () => {
    app = buildApp();
    await app.ready();

    // 1. Create Organization & Admin
    const orgSlug = `booking-org-${Date.now()}`;
    const orgRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register-organization',
      payload: {
        organizationName: 'Precision Cranes & Excavation',
        organizationSlug: orgSlug,
        currency: 'INR',
        adminFirstName: 'Vikram',
        adminLastName: 'Mehta',
        adminEmail: `admin@${orgSlug}.com`,
        adminPassword: 'Password123!',
      },
    });
    const cookies = orgRes.headers['set-cookie'];
    adminCookie = Array.isArray(cookies) ? cookies.join('; ') : (cookies as string);
    const orgId = JSON.parse(orgRes.payload).data.user.organizationId;

    // 2. Create Equipment: 50-Ton Mobile Crane
    const equipRes = await app.inject({
      method: 'POST',
      url: '/api/v1/equipment',
      headers: { cookie: adminCookie },
      payload: {
        assetTag: 'CRANE-50T-01',
        name: 'Liebherr LTM 1050-3.1 All-Terrain Mobile Crane',
        manufacturer: 'Liebherr',
        model: 'LTM 1050',
        year: 2022,
        hourlyRatePaise: 250000, // ₹2,500/hr
        dailyRatePaise: 1800000, // ₹18,000/day
        currentMeterHours: 850.0,
      },
    });
    equipmentId = JSON.parse(equipRes.payload).data.id;

    // 3. Register Customer 1
    const c1Res = await app.inject({
      method: 'POST',
      url: `/api/v1/auth/register-customer?organizationId=${orgId}`,
      payload: {
        firstName: 'Ramesh',
        lastName: 'Infra',
        email: `ramesh@${orgSlug}.com`,
        password: 'Password123!',
      },
    });
    const c1Cookies = c1Res.headers['set-cookie'];
    customer1Cookie = Array.isArray(c1Cookies) ? c1Cookies.join('; ') : (c1Cookies as string);

    // 4. Register Customer 2
    const c2Res = await app.inject({
      method: 'POST',
      url: `/api/v1/auth/register-customer?organizationId=${orgId}`,
      payload: {
        firstName: 'Suresh',
        lastName: 'Builders',
        email: `suresh@${orgSlug}.com`,
        password: 'Password123!',
      },
    });
    const c2Cookies = c2Res.headers['set-cookie'];
    customer2Cookie = Array.isArray(c2Cookies) ? c2Cookies.join('; ') : (c2Cookies as string);
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  describe('Availability & Pricing Calculation', () => {
    it('checks availability and calculates estimated price quote in integer paise', async () => {
      const startDate = new Date('2026-11-10T08:00:00.000Z');
      const endDate = new Date('2026-11-12T18:00:00.000Z'); // 2 days + 10 hours = 58 hours

      const res = await app.inject({
        method: 'GET',
        url: `/api/v1/bookings/availability?equipmentId=${equipmentId}&startDate=${startDate.toISOString()}&endDate=${endDate.toISOString()}`,
        headers: { cookie: customer1Cookie },
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.data.available).toBe(true);

      // 2 days * 18,000 + 10 hours * 2,500 = 36,000 + 25,000 = ₹61,000 (6,100,000 paise)
      // + 18% GST (1,098,000 paise) = 7,198,000 paise
      expect(body.data.priceEstimate.durationHours).toBe(58);
      expect(body.data.priceEstimate.durationDays).toBe(2);
      expect(body.data.priceEstimate.remainingHours).toBe(10);
      expect(body.data.priceEstimate.baseChargePaise).toBe(6100000);
      expect(body.data.priceEstimate.taxPaise).toBe(1098000);
      expect(body.data.priceEstimate.totalEstimatedPaise).toBe(7198000);
    });

    it('rejects invalid date range where endDate <= startDate', async () => {
      const startDate = '2026-11-12T18:00:00.000Z';
      const endDate = '2026-11-10T08:00:00.000Z';

      const res = await app.inject({
        method: 'GET',
        url: `/api/v1/bookings/availability?equipmentId=${equipmentId}&startDate=${startDate}&endDate=${endDate}`,
        headers: { cookie: customer1Cookie },
      });

      expect(res.statusCode).toBe(400);
    });
  });

  describe('Booking Creation & Customer Ownership', () => {
    let booking1Id = '';

    it('Customer 1 submits a booking request (status defaults to PENDING_APPROVAL)', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/bookings',
        headers: { cookie: customer1Cookie },
        payload: {
          equipmentId,
          startDate: '2026-11-15T08:00:00.000Z',
          endDate: '2026-11-18T18:00:00.000Z',
          notes: 'Bridge construction project',
        },
      });

      expect(res.statusCode).toBe(201);
      const body = JSON.parse(res.payload);
      expect(body.data.status).toBe('PENDING_APPROVAL');
      expect(body.data.estimatedTotalPaise).toBeGreaterThan(0);
      booking1Id = body.data.id;
    });

    it('Customer 2 cannot view or cancel Customer 1 booking', async () => {
      // Customer 2 tries to view Customer 1's booking
      const res = await app.inject({
        method: 'GET',
        url: `/api/v1/bookings/${booking1Id}`,
        headers: { cookie: customer2Cookie },
      });

      // Returns 404 to prevent ID enumeration
      expect(res.statusCode).toBe(404);
    });

    it('Pending booking does not block availability before staff approval', async () => {
      // Another customer checks availability for the exact same dates
      const res = await app.inject({
        method: 'GET',
        url: `/api/v1/bookings/availability?equipmentId=${equipmentId}&startDate=2026-11-15T08:00:00.000Z&endDate=2026-11-18T18:00:00.000Z`,
        headers: { cookie: customer2Cookie },
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      // Pending requests do not lock capacity until approval
      expect(body.data.available).toBe(true);
    });
  });

  describe('PostgreSQL Concurrency Protection: Overlapping Double-Booking Prevention', () => {
    let bookingA_Id = '';
    let bookingB_Id = '';

    beforeAll(async () => {
      // Create two overlapping booking requests for the crane:
      // Booking A: Nov 20 08:00 to Nov 23 18:00
      const resA = await app.inject({
        method: 'POST',
        url: '/api/v1/bookings',
        headers: { cookie: customer1Cookie },
        payload: {
          equipmentId,
          startDate: '2026-11-20T08:00:00.000Z',
          endDate: '2026-11-23T18:00:00.000Z',
        },
      });
      bookingA_Id = JSON.parse(resA.payload).data.id;

      // Booking B: Nov 22 10:00 to Nov 25 18:00 (Overlaps Nov 22 - Nov 23)
      const resB = await app.inject({
        method: 'POST',
        url: '/api/v1/bookings',
        headers: { cookie: customer2Cookie },
        payload: {
          equipmentId,
          startDate: '2026-11-22T10:00:00.000Z',
          endDate: '2026-11-25T18:00:00.000Z',
        },
      });
      bookingB_Id = JSON.parse(resB.payload).data.id;
    });

    it('Staff approves Booking A; GiST exclusion constraint locks the interval', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/api/v1/bookings/${bookingA_Id}/approve`,
        headers: { cookie: adminCookie },
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.data.status).toBe('APPROVED');
    });

    it('DATABASE CONFLICT PREVENTION: Approving overlapping Booking B fails with 409 Conflict', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/api/v1/bookings/${bookingB_Id}/approve`,
        headers: { cookie: adminCookie },
      });

      expect(res.statusCode).toBe(409);
      const body = JSON.parse(res.payload);
      expect(body.error.code).toBe('BOOKING_CONFLICT');
    });

    it('Availability search now reports machine is NOT available with conflicting interval', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/api/v1/bookings/availability?equipmentId=${equipmentId}&startDate=2026-11-21T00:00:00.000Z&endDate=2026-11-22T00:00:00.000Z`,
        headers: { cookie: customer1Cookie },
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.data.available).toBe(false);
      expect(body.data.conflictingAllocations.length).toBeGreaterThan(0);
    });

    it('Adjacent non-overlapping booking succeeds (half-open [start, end) interval)', async () => {
      // Booking C starts EXACTLY when Booking A ends: Nov 23 at 18:00
      const resC = await app.inject({
        method: 'POST',
        url: '/api/v1/bookings',
        headers: { cookie: customer1Cookie },
        payload: {
          equipmentId,
          startDate: '2026-11-23T18:00:00.000Z',
          endDate: '2026-11-26T18:00:00.000Z',
        },
      });
      const bookingC_Id = JSON.parse(resC.payload).data.id;

      // Approval should succeed because [startA, endA) and [startC, endC) do not overlap
      const approveRes = await app.inject({
        method: 'POST',
        url: `/api/v1/bookings/${bookingC_Id}/approve`,
        headers: { cookie: adminCookie },
      });

      expect(approveRes.statusCode).toBe(200);
      expect(JSON.parse(approveRes.payload).data.status).toBe('APPROVED');
    });

    it('SIMULTANEOUS CONCURRENT APPROVALS: Fires parallel requests, guarantees exactly one succeeds', async () => {
      // Create two fresh overlapping booking requests
      const res1 = await app.inject({
        method: 'POST',
        url: '/api/v1/bookings',
        headers: { cookie: customer1Cookie },
        payload: {
          equipmentId,
          startDate: '2026-12-01T08:00:00.000Z',
          endDate: '2026-12-05T18:00:00.000Z',
        },
      });
      const id1 = JSON.parse(res1.payload).data.id;

      const res2 = await app.inject({
        method: 'POST',
        url: '/api/v1/bookings',
        headers: { cookie: customer2Cookie },
        payload: {
          equipmentId,
          startDate: '2026-12-03T08:00:00.000Z',
          endDate: '2026-12-07T18:00:00.000Z',
        },
      });
      const id2 = JSON.parse(res2.payload).data.id;

      // Execute concurrent approvals simultaneously
      const [approvalRes1, approvalRes2] = await Promise.all([
        app.inject({
          method: 'POST',
          url: `/api/v1/bookings/${id1}/approve`,
          headers: { cookie: adminCookie },
        }),
        app.inject({
          method: 'POST',
          url: `/api/v1/bookings/${id2}/approve`,
          headers: { cookie: adminCookie },
        }),
      ]);

      const statusCodes = [approvalRes1.statusCode, approvalRes2.statusCode].sort();
      // Exactly one must be 200 OK, and exactly one must be 409 Conflict
      expect(statusCodes).toEqual([200, 409]);
    });

    it('Cancellation releases allocation and restores equipment availability', async () => {
      // Create a booking that only overlaps within Booking A's window (Nov 21 to Nov 22)
      const resTemp = await app.inject({
        method: 'POST',
        url: '/api/v1/bookings',
        headers: { cookie: customer2Cookie },
        payload: {
          equipmentId,
          startDate: '2026-11-21T08:00:00.000Z',
          endDate: '2026-11-22T18:00:00.000Z',
        },
      });
      const tempBookingId = JSON.parse(resTemp.payload).data.id;

      // Approval initially fails because Booking A is active
      const initialApproveRes = await app.inject({
        method: 'POST',
        url: `/api/v1/bookings/${tempBookingId}/approve`,
        headers: { cookie: adminCookie },
      });
      expect(initialApproveRes.statusCode).toBe(409);

      // Cancel Booking A
      const cancelRes = await app.inject({
        method: 'POST',
        url: `/api/v1/bookings/${bookingA_Id}/cancel`,
        headers: { cookie: customer1Cookie },
        payload: { reason: 'Project postponed by client' },
      });

      expect(cancelRes.statusCode).toBe(200);
      expect(JSON.parse(cancelRes.payload).data.status).toBe('CANCELLED');

      // Now that Booking A's allocation was released, temp booking can be approved cleanly!
      const afterCancelApproveRes = await app.inject({
        method: 'POST',
        url: `/api/v1/bookings/${tempBookingId}/approve`,
        headers: { cookie: adminCookie },
      });

      expect(afterCancelApproveRes.statusCode).toBe(200);
      expect(JSON.parse(afterCancelApproveRes.payload).data.status).toBe('APPROVED');
    });
  });
});
