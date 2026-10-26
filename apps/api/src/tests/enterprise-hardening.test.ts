import { describe, it, expect, beforeAll } from 'vitest';
import { FastifyInstance } from 'fastify';
import { buildApp } from '../app';

describe('Enterprise Production Hardening & Security Controls', () => {
  let app: FastifyInstance;
  let adminCookie: string;
  let customerCookie: string;
  let staffCookie: string;
  let orgId: string;
  let orgSlug: string;
  let equipmentId: string;

  beforeAll(async () => {
    app = buildApp();
    await app.ready();

    // 1. Register test organization & admin
    orgSlug = `harden-org-${Date.now()}`;
    const regRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register-organization',
      payload: {
        organizationName: 'Hardened Fleet Systems',
        organizationSlug: orgSlug,
        adminFirstName: 'Enterprise',
        adminLastName: 'Admin',
        adminEmail: `admin-${Date.now()}@hardenedfleet.io`,
        adminPassword: 'Password123!',
      },
    });

    expect(regRes.statusCode).toBe(201);
    const regBody = JSON.parse(regRes.payload);
    adminCookie = regRes.headers['set-cookie'] as string;
    orgId = regBody.data.user.organizationId;

    // 2. Register test customer
    const custRes = await app.inject({
      method: 'POST',
      url: `/api/v1/auth/register-customer?organizationId=${orgId}`,
      payload: {
        firstName: 'Alice',
        lastName: 'Customer',
        email: `alice-${Date.now()}@customer.com`,
        password: 'CustomerPass123!',
      },
    });
    expect(custRes.statusCode).toBe(201);
    customerCookie = custRes.headers['set-cookie'] as string;
  });

  describe('1. User & Staff Management Security', () => {
    const staffEmail = `staff-${Date.now()}@hardenedfleet.io`;

    it('Customer cannot create a staff user (403 Forbidden)', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/staff',
        headers: { cookie: customerCookie },
        payload: {
          firstName: 'Unauthorized',
          lastName: 'Staff',
          email: 'unauth@test.com',
          password: 'Password123!',
          role: 'STAFF',
        },
      });

      expect(res.statusCode).toBe(403);
    });

    it('Admin successfully creates a STAFF user', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/staff',
        headers: { cookie: adminCookie },
        payload: {
          firstName: 'Bob',
          lastName: 'YardStaff',
          email: staffEmail,
          password: 'StaffPassword123!',
          phone: '+919876543210',
          role: 'STAFF',
        },
      });

      expect(res.statusCode).toBe(201);
      const body = JSON.parse(res.payload);
      expect(body.success).toBe(true);
      expect(body.data.role).toBe('STAFF');
      expect(body.data.email).toBe(staffEmail.toLowerCase());
      expect(body.data.passwordHash).toBeUndefined(); // Never leak hashes
    });

    it('New staff member logs in successfully', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/api/v1/auth/login?orgSlug=${orgSlug}`,
        payload: {
          email: staffEmail,
          password: 'StaffPassword123!',
        },
      });

      expect(res.statusCode).toBe(200);
      staffCookie = res.headers['set-cookie'] as string;
      const body = JSON.parse(res.payload);
      expect(body.data.user.role).toBe('STAFF');
    });

    it('Staff member changes password and old password is invalidated', async () => {
      // 1. Change password
      const changeRes = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/change-password',
        headers: { cookie: staffCookie },
        payload: {
          currentPassword: 'StaffPassword123!',
          newPassword: 'BrandNewPassword456!',
        },
      });

      expect(changeRes.statusCode).toBe(200);

      // 2. Old password fails
      const oldLoginRes = await app.inject({
        method: 'POST',
        url: `/api/v1/auth/login?orgSlug=${orgSlug}`,
        payload: {
          email: staffEmail,
          password: 'StaffPassword123!',
        },
      });
      expect(oldLoginRes.statusCode).toBe(401);

      // 3. New password succeeds
      const newLoginRes = await app.inject({
        method: 'POST',
        url: `/api/v1/auth/login?orgSlug=${orgSlug}`,
        payload: {
          email: staffEmail,
          password: 'BrandNewPassword456!',
        },
      });
      expect(newLoginRes.statusCode).toBe(200);
      staffCookie = newLoginRes.headers['set-cookie'] as string;
    });

    it('Admin lists organization users with role filter', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/users?role=STAFF',
        headers: { cookie: adminCookie },
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.data.items.length).toBeGreaterThanOrEqual(1);
      expect(body.data.items[0].role).toBe('STAFF');
    });
  });

  describe('2. Staff Equipment Permissions Matrix', () => {
    it('Staff creates an equipment asset successfully', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/equipment',
        headers: { cookie: staffCookie },
        payload: {
          name: 'JCB 3DX Super Backhoe',
          assetTag: `EQ-STAFF-${Date.now()}`,
          serialNumber: `SN-STAFF-${Date.now()}`,
          manufacturer: 'JCB India',
          model: '3DX Super',
          yearOfManufacture: 2023,
          hourlyRatePaise: 150000,
          dailyRatePaise: 1200000,
        },
      });

      expect(res.statusCode).toBe(201);
      const body = JSON.parse(res.payload);
      equipmentId = body.data.id;
    });

    it('Staff patches equipment meter hours', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/api/v1/equipment/${equipmentId}`,
        headers: { cookie: staffCookie },
        payload: {
          currentMeterHours: 250.5,
        },
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(parseFloat(body.data.currentMeterHours)).toBe(250.5);
    });

    it('Staff cannot delete/archive equipment (restricted to ADMIN)', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: `/api/v1/equipment/${equipmentId}`,
        headers: { cookie: staffCookie },
      });

      expect(res.statusCode).toBe(403);
    });
  });

  describe('3. Maintenance Cancellation & Temporal Lock Release', () => {
    let maintenanceTicketId: string;
    const maintStart = '2027-01-10T08:00:00.000Z';
    const maintEnd = '2027-01-15T18:00:00.000Z';

    it('Staff schedules maintenance, locking asset calendar with GiST constraint', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/maintenance',
        headers: { cookie: staffCookie },
        payload: {
          equipmentId,
          startDate: maintStart,
          endDate: maintEnd,
          description: '500-hour hydraulic system overhaul',
          estimatedCostPaise: 4500000,
        },
      });

      expect(res.statusCode).toBe(201);
      const body = JSON.parse(res.payload);
      maintenanceTicketId = body.data.id;
      expect(body.data.status).toBe('SCHEDULED');
    });

    it('Booking during maintenance window is rejected by availability check', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/api/v1/bookings/availability?equipmentId=${equipmentId}&startDate=${maintStart}&endDate=${maintEnd}`,
        headers: { cookie: customerCookie },
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.data.available).toBe(false);
      expect(body.data.conflictingAllocations[0].type).toBe('MAINTENANCE');
    });

    it('Staff cancels maintenance, releasing allocation lock and restoring AVAILABLE status', async () => {
      // 1. Cancel maintenance ticket
      const cancelRes = await app.inject({
        method: 'POST',
        url: `/api/v1/maintenance/${maintenanceTicketId}/cancel`,
        headers: { cookie: staffCookie },
        payload: {
          reason: 'Service parts delayed, rescheduled for next quarter',
        },
      });

      expect(cancelRes.statusCode).toBe(200);
      const cancelBody = JSON.parse(cancelRes.payload);
      expect(cancelBody.data.status).toBe('CANCELLED');

      // 2. Equipment availability is now restored
      const availRes = await app.inject({
        method: 'GET',
        url: `/api/v1/bookings/availability?equipmentId=${equipmentId}&startDate=${maintStart}&endDate=${maintEnd}`,
        headers: { cookie: customerCookie },
      });

      expect(availRes.statusCode).toBe(200);
      const availBody = JSON.parse(availRes.payload);
      expect(availBody.data.available).toBe(true);
      expect(availBody.data.conflictingAllocations.length).toBe(0);
    });
  });

  describe('4. Financial Integrity: Idempotency & Due Dates', () => {
    let invoiceId: string;

    it('Full rental cycle creates an invoice with Net-15 due date', async () => {
      // 1. Customer creates booking
      const bookRes = await app.inject({
        method: 'POST',
        url: '/api/v1/bookings',
        headers: { cookie: customerCookie },
        payload: {
          equipmentId,
          startDate: '2027-02-01T08:00:00.000Z',
          endDate: '2027-02-03T18:00:00.000Z',
        },
      });
      const bookingId = JSON.parse(bookRes.payload).data.id;

      // 2. Staff approves
      await app.inject({
        method: 'POST',
        url: `/api/v1/bookings/${bookingId}/approve`,
        headers: { cookie: staffCookie },
      });

      // 3. Staff performs handover
      await app.inject({
        method: 'POST',
        url: '/api/v1/rentals/handover',
        headers: { cookie: staffCookie },
        payload: {
          bookingId,
          startMeterHours: 250.5,
          startFuelLevel: 100,
          conditionNotes: 'Brand new tires',
          checklist: { hydraulicFluid: true, brakesChecked: true },
        },
      });

      // 4. Staff processes return
      const retRes = await app.inject({
        method: 'POST',
        url: '/api/v1/rentals/return',
        headers: { cookie: staffCookie },
        payload: {
          bookingId,
          returnMeterHours: 265.0,
          returnFuelLevel: 95,
          damageReported: false,
        },
      });

      expect(retRes.statusCode).toBe(200);
      const retBody = JSON.parse(retRes.payload);
      const invoice = retBody.data.invoice;
      invoiceId = invoice.id;

      expect(invoice.dueDate).toBeDefined();
      const dueDate = new Date(invoice.dueDate);
      const now = new Date();
      // Due date should be ~15 days in the future
      const diffDays = Math.round((dueDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
      expect(diffDays).toBeGreaterThanOrEqual(14);
      expect(diffDays).toBeLessThanOrEqual(16);
    });

    it('Payment records idempotently; duplicate reference ID is rejected with 409 Conflict', async () => {
      const paymentRef = `UPI-TXN-${Date.now()}`;

      // 1. First payment succeeds
      const pay1 = await app.inject({
        method: 'POST',
        url: `/api/v1/invoices/${invoiceId}/payments`,
        headers: { cookie: staffCookie },
        payload: {
          amountPaise: 500000,
          paymentMethod: 'UPI',
          referenceId: paymentRef,
          notes: 'Customer paid via PhonePe',
        },
      });

      expect(pay1.statusCode).toBe(201);
      const body1 = JSON.parse(pay1.payload);
      expect(body1.data.payment.referenceId).toBe(paymentRef);

      // 2. Duplicate payment attempt with exact same referenceId is rejected
      const pay2 = await app.inject({
        method: 'POST',
        url: `/api/v1/invoices/${invoiceId}/payments`,
        headers: { cookie: staffCookie },
        payload: {
          amountPaise: 500000,
          paymentMethod: 'UPI',
          referenceId: paymentRef,
          notes: 'Network retry of identical transaction',
        },
      });

      expect(pay2.statusCode).toBe(409);
      const body2 = JSON.parse(pay2.payload);
      expect(body2.error.message).toContain('already been processed');
    });
  });

  describe('5. Organization Routing & Audit Trail Access', () => {
    it('Public client looks up organization by slug without credentials', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/api/v1/organizations/by-slug/${orgSlug}`,
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.data.slug).toBe(orgSlug);
      expect(body.data.name).toBe('Hardened Fleet Systems');
      expect(body.data.currency).toBe('INR');
    });

    it('Non-existent organization slug returns 404', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/organizations/by-slug/does-not-exist-slug-xyz',
      });

      expect(res.statusCode).toBe(404);
    });

    it('Admin can view audit logs; Customer is forbidden (403)', async () => {
      // Admin query
      const adminRes = await app.inject({
        method: 'GET',
        url: '/api/v1/audit',
        headers: { cookie: adminCookie },
      });
      expect(adminRes.statusCode).toBe(200);

      // Customer query
      const custRes = await app.inject({
        method: 'GET',
        url: '/api/v1/audit',
        headers: { cookie: customerCookie },
      });
      expect(custRes.statusCode).toBe(403);
    });
  });
});
