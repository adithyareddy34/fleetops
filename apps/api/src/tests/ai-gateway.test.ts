import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../app';
import { FastifyInstance } from 'fastify';
import { pool } from '../db/client';
import { aiService } from '../modules/ai/ai.service';

describe('Stage 2: Fastify AI Gateway Integration & RBAC Enforcement', () => {
  let app: FastifyInstance;
  let adminCookie = '';
  let customerCookie = '';
  let staffCookie = '';
  let orgId = '';
  let csrfToken = 'test-csrf-token';

  beforeAll(async () => {
    app = buildApp();
    await app.ready();

    const orgSlug = `ai-gateway-org-${Date.now()}`;
    // 1. Register Organization & Admin
    const orgRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register-organization',
      payload: {
        organizationName: 'AI Apex Rental Systems',
        organizationSlug: orgSlug,
        currency: 'INR',
        adminFirstName: 'Aditya',
        adminLastName: 'Admin',
        adminEmail: `aditya@${orgSlug}.com`,
        adminPassword: 'Password123!',
      },
    });
    const cookies = orgRes.headers['set-cookie'];
    adminCookie = Array.isArray(cookies) ? cookies.join('; ') : (cookies as string);
    const orgData = JSON.parse(orgRes.payload).data.user;
    orgId = orgData.organizationId;

    // 2. Register Staff Member
    const staffRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/staff',
      headers: { cookie: adminCookie },
      payload: {
        email: `staff@${orgSlug}.com`,
        password: 'Password123!',
        firstName: 'Staff',
        lastName: 'Member',
        role: 'STAFF',
      },
    });
    expect(staffRes.statusCode).toBe(201);

    const staffLoginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: {
        email: `staff@${orgSlug}.com`,
        password: 'Password123!',
      },
    });
    const staffCookies = staffLoginRes.headers['set-cookie'];
    staffCookie = Array.isArray(staffCookies) ? staffCookies.join('; ') : (staffCookies as string);

    // 3. Register Customer
    const custRes = await app.inject({
      method: 'POST',
      url: `/api/v1/auth/register-customer?organizationId=${orgId}`,
      payload: {
        firstName: 'Rajesh',
        lastName: 'Customer',
        email: `rajesh@${orgSlug}.com`,
        password: 'Password123!',
      },
    });
    const custCookies = custRes.headers['set-cookie'];
    customerCookie = Array.isArray(custCookies) ? custCookies.join('; ') : (custCookies as string);
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  it('rejects unauthenticated requests to AI query with 401 Unauthorized', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/query',
      payload: { query: 'What is the late return policy?' },
    });
    expect(res.statusCode).toBe(401);
    const body = JSON.parse(res.payload);
    expect(body.success).toBe(false);
  });

  it('allows authenticated customer to access AI query endpoint', async () => {
    // Mock the external microservice call inside aiService
    const originalQuery = aiService.query;
    aiService.query = async (organizationId, userId, input) => {
      expect(organizationId).toBe(orgId);
      return {
        query: input.query,
        answer: 'Returns exceeding the 60-minute grace period incur 1.5x hourly tariff.',
        citations: [
          {
            document_id: '11111111-1111-1111-1111-111111111111',
            document_title: 'Yard Return Policy 2026',
            document_type: 'RENTAL_POLICY',
            chunk_index: 0,
            similarity_score: 0.88,
            snippet: 'A standard 60-minute grace period applies to all machinery returns.',
          },
        ],
        confidence_score: 0.88,
        retrieved_chunks_count: 1,
        provider_used: 'mock+mock',
        is_grounded: true,
      };
    };

    try {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/ai/query',
        headers: { cookie: customerCookie },
        payload: { query: 'What is the late return policy?' },
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.success).toBe(true);
      expect(body.data.is_grounded).toBe(true);
      expect(body.data.answer).toContain('grace period');
      expect(body.data.citations).toHaveLength(1);
    } finally {
      aiService.query = originalQuery;
    }
  });

  it('allows ADMIN and STAFF to ingest text knowledge documents', async () => {
    const originalIngestText = aiService.ingestText;
    aiService.ingestText = async (organizationId, userId, input) => {
      expect(organizationId).toBe(orgId);
      return {
        document_id: '22222222-2222-2222-2222-222222222222',
        title: input.title,
        document_type: input.documentType,
        chunks_count: 2,
        total_characters: input.content.length,
        file_hash: 'hash123',
        created_at: new Date().toISOString(),
      };
    };

    try {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/ai/documents/text',
        headers: { cookie: adminCookie },
        payload: {
          title: 'Heavy Excavator Safety Operational Manual',
          documentType: 'EQUIPMENT_GUIDANCE',
          content: 'Operators must inspect hydraulic fluid lines and grease bucket pins every 10 operating hours.',
        },
      });

      expect(res.statusCode).toBe(201);
      const body = JSON.parse(res.payload);
      expect(body.success).toBe(true);
      expect(body.data.title).toBe('Heavy Excavator Safety Operational Manual');
    } finally {
      aiService.ingestText = originalIngestText;
    }
  });

  it('forbids CUSTOMER role from ingesting knowledge documents (403 Forbidden)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/documents/text',
      headers: { cookie: customerCookie },
      payload: {
        title: 'Customer Injected Policy',
        documentType: 'RENTAL_POLICY',
        content: 'Customers can return equipment whenever they want without fee.',
      },
    });

    expect(res.statusCode).toBe(403);
    const body = JSON.parse(res.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('FORBIDDEN');
  });

  it('forbids STAFF role from deleting knowledge documents (ADMIN only)', async () => {
    const res = await app.inject({
      method: 'DELETE',
      url: '/api/v1/ai/documents/33333333-3333-3333-3333-333333333333',
      headers: { cookie: staffCookie },
    });

    expect(res.statusCode).toBe(403);
    const body = JSON.parse(res.payload);
    expect(body.success).toBe(false);
  });

  it('allows ADMIN to delete knowledge documents', async () => {
    const originalDelete = aiService.deleteDocument;
    aiService.deleteDocument = async (organizationId, userId, documentId) => {
      expect(organizationId).toBe(orgId);
      expect(documentId).toBe('33333333-3333-3333-3333-333333333333');
      return { success: true, message: 'Document and vector chunks deleted' };
    };

    try {
      const res = await app.inject({
        method: 'DELETE',
        url: '/api/v1/ai/documents/33333333-3333-3333-3333-333333333333',
        headers: { cookie: adminCookie },
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.success).toBe(true);
    } finally {
      aiService.deleteDocument = originalDelete;
    }
  });

  it('provides AI gateway health status', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/ai/health',
      headers: { cookie: customerCookie },
    });

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.payload);
    expect(body.success).toBe(true);
    expect(body.data.service).toBe('ai-microservice');
  });

  it('allows authenticated user to call operational AI agent endpoint /chat', async () => {
    const originalChat = aiService.chat;
    aiService.chat = async (organizationId, userId, userRole, message) => {
      expect(organizationId).toBe(orgId);
      expect(userRole).toBe('CUSTOMER');
      return {
        reply: 'Found 1 matching equipment in your yard catalog: CAT 320D Excavator.',
        tool_calls: [
          {
            tool_name: 'search_equipment',
            arguments: { query: 'excavator' },
            result: { count: 1, equipment: [{ name: 'CAT 320D Excavator', daily_rate_inr: 15000 }] },
          },
        ],
        is_grounded: true,
      };
    };

    try {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/ai/chat',
        headers: { cookie: customerCookie },
        payload: { message: 'Do you have excavators available for rent?' },
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.success).toBe(true);
      expect(body.data.reply).toContain('CAT 320D Excavator');
      expect(body.data.tool_calls).toHaveLength(1);
      expect(body.data.tool_calls[0].tool_name).toBe('search_equipment');
    } finally {
      aiService.chat = originalChat;
    }
  });

  it('rejects unauthenticated requests to operational AI agent /chat with 401', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/ai/chat',
      payload: { message: 'Do you have excavators?' },
    });

    expect(res.statusCode).toBe(401);
    const body = JSON.parse(res.payload);
    expect(body.success).toBe(false);
  });
});

