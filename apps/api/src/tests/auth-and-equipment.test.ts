import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../app';
import { FastifyInstance } from 'fastify';
import { pool } from '../db/client';

describe('Stage 1: Foundation, Auth & Equipment Management', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = buildApp();
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  describe('Health Checks', () => {
    it('GET /health returns 200 OK', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/health',
      });
      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.status).toBe('ok');
      expect(body.service).toBe('fleetops-api');
    });

    it('GET /ready returns 200 with database connected', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/ready',
      });
      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.status).toBe('ready');
      expect(body.database).toBe('connected');
    });
  });

  describe('Authentication & Multi-Tenancy Scoping', () => {
    const orgSlug = `test-org-${Date.now()}`;
    let adminCookie = '';
    let customerCookie = '';
    let orgId = '';

    it('registers a new organization and admin account', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register-organization',
        payload: {
          organizationName: 'Titan Heavy Rentals',
          organizationSlug: orgSlug,
          currency: 'INR',
          adminFirstName: 'Rajesh',
          adminLastName: 'Kumar',
          adminEmail: `admin@${orgSlug}.com`,
          adminPassword: 'Password123!',
        },
      });

      expect(res.statusCode).toBe(201);
      const body = JSON.parse(res.payload);
      expect(body.success).toBe(true);
      expect(body.data.user.role).toBe('ADMIN');
      expect(body.data.user.organizationSlug).toBe(orgSlug);

      orgId = body.data.user.organizationId;
      const cookies = res.headers['set-cookie'];
      expect(cookies).toBeDefined();
      adminCookie = Array.isArray(cookies) ? cookies.join('; ') : (cookies as string);
      expect(adminCookie).toContain('fleetops_session=');
    });

    it('rejects duplicate organization slug with 409 Conflict', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register-organization',
        payload: {
          organizationName: 'Duplicate Org',
          organizationSlug: orgSlug,
          currency: 'INR',
          adminFirstName: 'Test',
          adminLastName: 'User',
          adminEmail: `other@${orgSlug}.com`,
          adminPassword: 'Password123!',
        },
      });

      expect(res.statusCode).toBe(409);
      const body = JSON.parse(res.payload);
      expect(body.error.code).toBe('RESOURCE_CONFLICT');
    });

    it('registers a customer under the organization', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/api/v1/auth/register-customer?organizationId=${orgId}`,
        payload: {
          firstName: 'Anil',
          lastName: 'Sharma',
          email: `anil.sharma@${orgSlug}.com`,
          password: 'Password123!',
          phone: '+919876543210',
        },
      });

      expect(res.statusCode).toBe(201);
      const body = JSON.parse(res.payload);
      expect(body.data.user.role).toBe('CUSTOMER');
      expect(body.data.user.organizationId).toBe(orgId);

      const cookies = res.headers['set-cookie'];
      customerCookie = Array.isArray(cookies) ? cookies.join('; ') : (cookies as string);
    });

    it('returns authenticated user profile via GET /api/v1/auth/me', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/me',
        headers: { cookie: adminCookie },
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.data.user.role).toBe('ADMIN');
      expect(body.data.organization.slug).toBe(orgSlug);
    });

    it('rejects unauthenticated request to /api/v1/auth/me with 401', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/me',
      });
      expect(res.statusCode).toBe(401);
    });

    it('customer profile has role CUSTOMER', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/me',
        headers: { cookie: customerCookie },
      });
      expect(res.statusCode).toBe(200);
      expect(JSON.parse(res.payload).data.user.role).toBe('CUSTOMER');
    });

    it('logs in successfully and returns session', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/api/v1/auth/login?orgSlug=${orgSlug}`,
        payload: {
          email: `admin@${orgSlug}.com`,
          password: 'Password123!',
        },
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.data.user.role).toBe('ADMIN');
    });

    it('rejects invalid password with 401 Unauthorized', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/api/v1/auth/login?orgSlug=${orgSlug}`,
        payload: {
          email: `admin@${orgSlug}.com`,
          password: 'WrongPassword!',
        },
      });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('Equipment Management & Multi-Tenant Isolation', () => {
    let orgA_Cookie = '';
    let orgB_Cookie = '';
    let equipmentA_Id = '';

    beforeAll(async () => {
      // Create Org A
      const slugA = `org-a-${Date.now()}`;
      const resA = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register-organization',
        payload: {
          organizationName: 'Org A Depot',
          organizationSlug: slugA,
          currency: 'INR',
          adminFirstName: 'Alice',
          adminLastName: 'Admin',
          adminEmail: `alice@${slugA}.com`,
          adminPassword: 'Password123!',
        },
      });
      const cookieA = resA.headers['set-cookie'];
      orgA_Cookie = Array.isArray(cookieA) ? cookieA.join('; ') : (cookieA as string);

      // Create Org B
      const slugB = `org-b-${Date.now()}`;
      const resB = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register-organization',
        payload: {
          organizationName: 'Org B Depot',
          organizationSlug: slugB,
          currency: 'INR',
          adminFirstName: 'Bob',
          adminLastName: 'Admin',
          adminEmail: `bob@${slugB}.com`,
          adminPassword: 'Password123!',
        },
      });
      const cookieB = resB.headers['set-cookie'];
      orgB_Cookie = Array.isArray(cookieB) ? cookieB.join('; ') : (cookieB as string);
    });

    it('Admin of Org A can create equipment with rates in paise', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/equipment',
        headers: { cookie: orgA_Cookie },
        payload: {
          assetTag: 'JCB-3DX-01',
          name: 'JCB 3DX Super EcoXcellence Backhoe Loader',
          manufacturer: 'JCB',
          model: '3DX Super',
          year: 2023,
          hourlyRatePaise: 65000, // ₹650.00/hr
          dailyRatePaise: 480000, // ₹4,800.00/day
          currentMeterHours: 1240.5,
          location: 'Main Yard Mumbai',
          condition: 'EXCELLENT',
        },
      });

      expect(res.statusCode).toBe(201);
      const body = JSON.parse(res.payload);
      expect(body.data.assetTag).toBe('JCB-3DX-01');
      expect(body.data.hourlyRatePaise).toBe(65000);
      expect(body.data.dailyRatePaise).toBe(480000);
      expect(body.data.status).toBe('AVAILABLE');
      equipmentA_Id = body.data.id;
    });

    it('rejects duplicate asset tag within same organization with 409 Conflict', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/equipment',
        headers: { cookie: orgA_Cookie },
        payload: {
          assetTag: 'JCB-3DX-01',
          name: 'Another JCB with duplicate tag',
          manufacturer: 'JCB',
          model: '3DX',
          hourlyRatePaise: 60000,
          dailyRatePaise: 450000,
        },
      });

      expect(res.statusCode).toBe(409);
    });

    it('STRICT MULTI-TENANT ISOLATION: Org B cannot access Org A equipment', async () => {
      // Org B attempts to fetch equipment belonging to Org A
      const res = await app.inject({
        method: 'GET',
        url: `/api/v1/equipment/${equipmentA_Id}`,
        headers: { cookie: orgB_Cookie },
      });

      // Must return 404 Not Found to prevent ID enumeration across tenants
      expect(res.statusCode).toBe(404);
    });

    it('Org A listing returns equipment, while Org B listing is empty', async () => {
      const resA = await app.inject({
        method: 'GET',
        url: '/api/v1/equipment',
        headers: { cookie: orgA_Cookie },
      });
      const bodyA = JSON.parse(resA.payload);
      expect(bodyA.data.items.length).toBe(1);
      expect(bodyA.data.items[0].id).toBe(equipmentA_Id);

      const resB = await app.inject({
        method: 'GET',
        url: '/api/v1/equipment',
        headers: { cookie: orgB_Cookie },
      });
      const bodyB = JSON.parse(resB.payload);
      expect(bodyB.data.items.length).toBe(0);
    });

    it('updates equipment details and hourly rates', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: `/api/v1/equipment/${equipmentA_Id}`,
        headers: { cookie: orgA_Cookie },
        payload: {
          hourlyRatePaise: 70000, // ₹700.00
          location: 'Pune Depot',
        },
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.data.hourlyRatePaise).toBe(70000);
      expect(body.data.location).toBe('Pune Depot');
    });

    it('archives equipment safely (status becomes ARCHIVED)', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: `/api/v1/equipment/${equipmentA_Id}`,
        headers: { cookie: orgA_Cookie },
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.data.status).toBe('ARCHIVED');
    });
  });
});
