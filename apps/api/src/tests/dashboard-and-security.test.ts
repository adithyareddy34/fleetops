import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../app';
import { FastifyInstance } from 'fastify';
import { pool } from '../db/client';
import { auditService } from '../modules/audit/audit.service';
import { notificationsService } from '../modules/notifications/notifications.service';

describe('Stage 4: Dashboard Metrics, Audit Logs & Security Hardening', () => {
  let app: FastifyInstance;
  let adminCookie = '';
  let customerCookie = '';
  let orgId = '';
  let customerId = '';
  let adminId = '';

  beforeAll(async () => {
    app = buildApp();
    await app.ready();

    // Setup Organization
    const orgSlug = `dashboard-org-${Date.now()}`;
    const orgRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register-organization',
      payload: {
        organizationName: 'Global Heavy Infra Ltd',
        organizationSlug: orgSlug,
        currency: 'INR',
        adminFirstName: 'Sanjay',
        adminLastName: 'Verma',
        adminEmail: `sanjay@${orgSlug}.com`,
        adminPassword: 'Password123!',
      },
    });
    const cookies = orgRes.headers['set-cookie'];
    adminCookie = Array.isArray(cookies) ? cookies.join('; ') : (cookies as string);
    const orgData = JSON.parse(orgRes.payload).data.user;
    orgId = orgData.organizationId;
    adminId = orgData.id;

    // Register Customer
    const custRes = await app.inject({
      method: 'POST',
      url: `/api/v1/auth/register-customer?organizationId=${orgId}`,
      payload: {
        firstName: 'Manoj',
        lastName: 'Enterprises',
        email: `manoj@${orgSlug}.com`,
        password: 'Password123!',
      },
    });
    const custCookies = custRes.headers['set-cookie'];
    customerCookie = Array.isArray(custCookies) ? custCookies.join('; ') : (custCookies as string);
    customerId = JSON.parse(custRes.payload).data.user.id;

    // Create 2 Equipment items
    await app.inject({
      method: 'POST',
      url: '/api/v1/equipment',
      headers: { cookie: adminCookie },
      payload: {
        assetTag: 'GEN-250KVA-01',
        name: 'Cummins 250 kVA Silent Diesel Generator',
        manufacturer: 'Cummins',
        model: 'C250D5',
        hourlyRatePaise: 40000,
        dailyRatePaise: 300000,
        currentMeterHours: 320.0,
      },
    });

    await app.inject({
      method: 'POST',
      url: '/api/v1/equipment',
      headers: { cookie: adminCookie },
      payload: {
        assetTag: 'FORK-5T-01',
        name: 'Godrej 5-Ton Diesel Forklift',
        manufacturer: 'Godrej',
        model: 'GX 500D',
        hourlyRatePaise: 35000,
        dailyRatePaise: 250000,
        currentMeterHours: 540.0,
      },
    });
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  describe('Operational Dashboard Metrics', () => {
    it('GET /api/v1/dashboard/metrics returns calculated metrics derived from PostgreSQL', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/dashboard/metrics',
        headers: { cookie: adminCookie },
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.data.totalEquipment).toBe(2);
      expect(body.data.availableEquipment).toBe(2);
      expect(body.data.rentedEquipment).toBe(0);
      expect(body.data.fleetUtilizationPercent).toBe(0);
      expect(typeof body.data.totalRevenuePaise).toBe('number');
      expect(typeof body.data.outstandingInvoicesPaise).toBe('number');
    });

    it('rejects customer access to dashboard metrics with 403 Forbidden', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/dashboard/metrics',
        headers: { cookie: customerCookie },
      });

      expect(res.statusCode).toBe(403);
    });
  });

  describe('Audit Logging & Security Controls', () => {
    it('Admin can view paginated audit logs', async () => {
      // Create a test audit log
      await auditService.logAction({
        organizationId: orgId,
        actorId: adminId,
        action: 'EQUIPMENT_MAINTENANCE_SCHEDULED',
        targetEntity: 'equipment',
        changes: { status: 'MAINTENANCE' },
      });

      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/dashboard/audit-logs',
        headers: { cookie: adminCookie },
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.data.items.length).toBeGreaterThan(0);
      expect(body.data.pagination).toBeDefined();
    });

    it('Customer cannot access system audit logs (403 Forbidden)', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/dashboard/audit-logs',
        headers: { cookie: customerCookie },
      });

      expect(res.statusCode).toBe(403);
    });
  });

  describe('In-App Notifications', () => {
    let notificationId = '';

    it('creates and lists notifications for a user', async () => {
      const created = await notificationsService.createNotification({
        organizationId: orgId,
        userId: customerId,
        title: 'Booking Confirmed',
        message: 'Your excavator booking has been approved by operations staff.',
        type: 'SUCCESS',
      });
      if (!created) throw new Error('Failed to create notification');
      notificationId = created.id;

      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/notifications',
        headers: { cookie: customerCookie },
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.data.length).toBeGreaterThan(0);
      expect(body.data[0].title).toBe('Booking Confirmed');
      expect(body.data[0].isRead).toBe(false);
    });

    it('marks notification as read', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/api/v1/notifications/${notificationId}/read`,
        headers: { cookie: customerCookie },
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.data.isRead).toBe(true);
    });
  });

  describe('CSRF & Strict Authorization Hardening', () => {
    it('rejects mutating request when invalid x-csrf-token is supplied', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/equipment',
        headers: {
          cookie: `${adminCookie}; fleetops_csrf=legitimate_csrf_token_123`,
          'x-csrf-token': 'attacker_fake_token_999', // Mismatched!
        },
        payload: {
          assetTag: 'FORK-INVALID',
          name: 'Should Not Be Created',
          manufacturer: 'Godrej',
          model: 'GX',
          hourlyRatePaise: 20000,
          dailyRatePaise: 150000,
        },
      });

      expect(res.statusCode).toBe(403);
      const body = JSON.parse(res.payload);
      expect(body.error.message).toContain('CSRF token validation failed');
    });

    it('negative authorization: customer cannot add equipment (403 Forbidden)', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/equipment',
        headers: { cookie: customerCookie },
        payload: {
          assetTag: 'CUSTOMER-HACK-01',
          name: 'Unauthorized Machine Creation',
          manufacturer: 'Unknown',
          model: 'X',
          hourlyRatePaise: 10000,
          dailyRatePaise: 100000,
        },
      });

      expect(res.statusCode).toBe(403);
    });
  });
});
