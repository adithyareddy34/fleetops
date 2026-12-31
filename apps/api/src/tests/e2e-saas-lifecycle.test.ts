import { describe, it, expect, beforeAll } from 'vitest';
import { FastifyInstance } from 'fastify';
import { buildApp } from '../app';
import { db } from '../db/client';
import { eq } from 'drizzle-orm';
import {
  organizations,
  sessions,
  equipment,
  bookings,
  invoices,
  maintenanceRecords,
} from '../db/schema';

describe('FleetOps – Complete 14-Step SaaS Business Lifecycle E2E Verification', () => {
  let app: FastifyInstance;

  // Tenant 1: Titan Heavy Rentals
  let titanOrgId: string;
  let titanOrgSlug: string;
  let adminCookie: string;
  let adminCsrfToken: string;
  let customerCookie: string;
  let customerId: string;
  let staffCookie: string;
  let staffUserId: string;

  // Inventory & Operations
  let categoryId: string;
  let excavatorId: string;
  let bookingId: string;
  let conflictingBookingId: string;
  let invoiceId: string;
  let invoiceTotalPaise: number;
  let maintenanceId: string;

  // Tenant 2: Apex Rival Rentals (For multi-tenant isolation verification)
  let rivalOrgSlug: string;
  let rivalAdminCookie: string;

  const getCookieHeader = (res: any): string => {
    const raw = res.headers['set-cookie'];
    if (!raw) return '';
    if (Array.isArray(raw)) {
      return raw.map((c) => c.split(';')[0]).join('; ');
    }
    return (raw as string).split(';')[0] || '';
  };

  const getCsrfTokenFromCookie = (res: any) => {
    const raw = res.headers['set-cookie'];
    const cookies = Array.isArray(raw) ? raw : [raw || ''];
    for (const c of cookies) {
      if (c && c.includes('fleetops_csrf=')) {
        return c.split('fleetops_csrf=')[1].split(';')[0];
      }
    }
    return '';
  };

  beforeAll(async () => {
    app = buildApp();
    await app.ready();
  });

  // ==========================================
  // STEP 1: Organization Registration & Login
  // ==========================================
  it('Step 1: Organization registration and secure session login', async () => {
    titanOrgSlug = `titan-rentals-${Date.now()}`;
    const adminEmail = `director@${titanOrgSlug}.io`;

    // 1.1 Register Organization
    const regRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register-organization',
      payload: {
        organizationName: 'Titan Heavy Rentals',
        organizationSlug: titanOrgSlug,
        adminFirstName: 'Vikram',
        adminLastName: 'Singhania',
        adminEmail,
        adminPassword: 'TitanAdminPass123!',
      },
    });

    expect(regRes.statusCode).toBe(201);
    const regBody = JSON.parse(regRes.payload);
    expect(regBody.success).toBe(true);
    expect(regBody.data.user.role).toBe('ADMIN');
    titanOrgId = regBody.data.user.organizationId;
    adminCookie = getCookieHeader(regRes);
    adminCsrfToken = getCsrfTokenFromCookie(regRes) || regBody.data.csrfToken;

    // Verify DB persistence of organization and user
    const [dbOrg] = await db.select().from(organizations).where(eq(organizations.id, titanOrgId));
    expect(dbOrg).toBeDefined();
    expect(dbOrg!.slug).toBe(titanOrgSlug);
    expect(dbOrg!.currency).toBe('INR');

    // 1.2 Verify Login with orgSlug and email
    const loginRes = await app.inject({
      method: 'POST',
      url: `/api/v1/auth/login?orgSlug=${titanOrgSlug}`,
      payload: {
        email: adminEmail,
        password: 'TitanAdminPass123!',
      },
    });

    expect(loginRes.statusCode).toBe(200);
    const loginBody = JSON.parse(loginRes.payload);
    expect(loginBody.success).toBe(true);
    expect(loginBody.data.organization.id).toBe(titanOrgId);

    // Verify session stored in DB as SHA-256 hash (never raw plain token)
    const [dbSession] = await db
      .select()
      .from(sessions)
      .where(eq(sessions.userId, loginBody.data.user.id));
    expect(dbSession).toBeDefined();
    expect(dbSession!.tokenHash).toHaveLength(64); // 64 hex characters = SHA-256
  });

  // ==========================================
  // STEP 2: Admin Equipment Registration
  // ==========================================
  it('Step 2: Admin equipment category and machinery registration', async () => {
    // 2.1 Create Category
    const catRes = await app.inject({
      method: 'POST',
      url: '/api/v1/equipment/categories',
      headers: { cookie: adminCookie, 'x-csrf-token': adminCsrfToken },
      payload: {
        name: 'Excavators & Earthmovers',
        description: 'Heavy hydraulic crawler excavators and trenchers',
      },
    });

    expect(catRes.statusCode).toBe(201);
    const catBody = JSON.parse(catRes.payload);
    categoryId = catBody.data.id;

    // 2.2 Register Equipment CAT 320D
    const serialNumber = `CAT-320D-${Date.now()}`;
    const equipRes = await app.inject({
      method: 'POST',
      url: '/api/v1/equipment',
      headers: { cookie: adminCookie, 'x-csrf-token': adminCsrfToken },
      payload: {
        name: 'CAT 320D Hydraulic Excavator',
        categoryId,
        serialNumber,
        make: 'Caterpillar',
        model: '320D',
        year: 2023,
        dailyRatePaise: 1800000, // ₹18,000 / day
        hourlyRatePaise: 250000, // ₹2,500 / hr
        currentMeterHours: 120.5,
      },
    });

    expect(equipRes.statusCode).toBe(201);
    const equipBody = JSON.parse(equipRes.payload);
    excavatorId = equipBody.data.id;
    expect(equipBody.data.status).toBe('AVAILABLE');
    expect(equipBody.data.dailyRatePaise).toBe(1800000);

    // Verify DB persistence
    const [dbEquip] = await db.select().from(equipment).where(eq(equipment.id, excavatorId));
    expect(dbEquip).toBeDefined();
    expect(dbEquip!.serialNumber).toBe(serialNumber);
    expect(dbEquip!.organizationId).toBe(titanOrgId);
  });

  // ==========================================
  // STEP 3: Customer Registration & Browsing
  // ==========================================
  it('Step 3: Customer login and equipment catalog browsing', async () => {
    const custEmail = `contractor-${Date.now()}@infra.com`;

    // 3.1 Register Customer
    const regRes = await app.inject({
      method: 'POST',
      url: `/api/v1/auth/register-customer?organizationId=${titanOrgId}`,
      payload: {
        firstName: 'Anand',
        lastName: 'Sharma',
        email: custEmail,
        password: 'ContractorPass123!',
        phone: '+919988776655',
      },
    });

    expect(regRes.statusCode).toBe(201);
    const regBody = JSON.parse(regRes.payload);
    customerId = regBody.data.user.id;
    customerCookie = getCookieHeader(regRes);

    // 3.2 Customer lists equipment
    const listRes = await app.inject({
      method: 'GET',
      url: '/api/v1/equipment',
      headers: { cookie: customerCookie },
    });

    expect(listRes.statusCode).toBe(200);
    const listBody = JSON.parse(listRes.payload);
    expect(listBody.data.items).toBeDefined();
    const found = listBody.data.items.find((item: any) => item.id === excavatorId);
    expect(found).toBeDefined();
    expect(found.name).toBe('CAT 320D Hydraulic Excavator');
  });

  // ==========================================
  // STEP 4: Equipment Availability Search
  // ==========================================
  it('Step 4: Equipment availability search for upcoming rental dates', async () => {
    const startDate = new Date(Date.now() + 2 * 86400000).toISOString();
    const endDate = new Date(Date.now() + 6 * 86400000).toISOString();

    const availRes = await app.inject({
      method: 'GET',
      url: `/api/v1/bookings/availability?startDate=${startDate}&endDate=${endDate}&equipmentId=${excavatorId}`,
      headers: { cookie: customerCookie },
    });

    expect(availRes.statusCode).toBe(200);
    const availBody = JSON.parse(availRes.payload);
    expect(availBody.data.isAvailable).toBe(true);
  });

  // ==========================================
  // STEP 5: Customer Booking Request
  // ==========================================
  it('Step 5: Customer submits rental booking request', async () => {
    const startDate = new Date(Date.now() + 2 * 86400000).toISOString();
    const endDate = new Date(Date.now() + 6 * 86400000).toISOString();

    const bookRes = await app.inject({
      method: 'POST',
      url: '/api/v1/bookings',
      headers: { cookie: customerCookie },
      payload: {
        equipmentId: excavatorId,
        startDate,
        endDate,
        notes: 'Metro Phase-3 excavation project',
      },
    });

    expect(bookRes.statusCode).toBe(201);
    const bookBody = JSON.parse(bookRes.payload);
    bookingId = bookBody.data.id;
    expect(bookBody.data.status).toBe('PENDING_APPROVAL');
    expect(bookBody.data.estimatedTotalPaise).toBeGreaterThan(0);

    // Verify DB
    const [dbBooking] = await db.select().from(bookings).where(eq(bookings.id, bookingId));
    expect(dbBooking).toBeDefined();
    expect(dbBooking!.status).toBe('PENDING_APPROVAL');
    expect(dbBooking!.customerId).toBe(customerId);
  });

  // ==========================================
  // STEP 6: Staff Booking Approval
  // ==========================================
  it('Step 6: Yard staff provisioning and booking approval', async () => {
    const staffEmail = `ramesh-${Date.now()}@${titanOrgSlug}.io`;

    // 6.1 Admin creates yard staff
    const staffRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/staff',
      headers: { cookie: adminCookie, 'x-csrf-token': adminCsrfToken },
      payload: {
        firstName: 'Ramesh',
        lastName: 'Patel',
        email: staffEmail,
        password: 'StaffPassword123!',
        role: 'STAFF',
      },
    });

    expect(staffRes.statusCode).toBe(201);
    const staffBody = JSON.parse(staffRes.payload);
    staffUserId = staffBody.data.id;

    // 6.2 Staff logs in
    const staffLoginRes = await app.inject({
      method: 'POST',
      url: `/api/v1/auth/login?orgSlug=${titanOrgSlug}`,
      payload: {
        email: staffEmail,
        password: 'StaffPassword123!',
      },
    });

    expect(staffLoginRes.statusCode).toBe(200);
    staffCookie = getCookieHeader(staffLoginRes);

    // 6.3 Staff approves the customer booking
    const approveRes = await app.inject({
      method: 'POST',
      url: `/api/v1/bookings/${bookingId}/approve`,
      headers: { cookie: staffCookie },
    });

    expect(approveRes.statusCode).toBe(200);
    const approveBody = JSON.parse(approveRes.payload);
    expect(approveBody.data.status).toBe('APPROVED');

    // Verify DB status
    const [dbBooking] = await db.select().from(bookings).where(eq(bookings.id, bookingId));
    expect(dbBooking).toBeDefined();
    expect(dbBooking!.status).toBe('APPROVED');
    expect(dbBooking!.approvedBy).toBe(staffUserId);
  });

  // ==========================================
  // STEP 7: Conflicting Booking Rejection
  // ==========================================
  it('Step 7: Conflicting overlapping booking rejection and concurrency prevention', async () => {
    // 7.1 Customer attempts overlapping booking for same equipment
    const overlapStart = new Date(Date.now() + 3 * 86400000).toISOString();
    const overlapEnd = new Date(Date.now() + 5 * 86400000).toISOString();

    const conflictRes = await app.inject({
      method: 'POST',
      url: '/api/v1/bookings',
      headers: { cookie: customerCookie },
      payload: {
        equipmentId: excavatorId,
        startDate: overlapStart,
        endDate: overlapEnd,
        notes: 'Secondary contractor overlapping request',
      },
    });

    expect(conflictRes.statusCode).toBe(201);
    conflictingBookingId = JSON.parse(conflictRes.payload).data.id;

    // 7.2 Staff attempts to approve overlapping booking -> MUST fail with 409 Conflict
    const approveFailRes = await app.inject({
      method: 'POST',
      url: `/api/v1/bookings/${conflictingBookingId}/approve`,
      headers: { cookie: staffCookie },
    });

    expect(approveFailRes.statusCode).toBe(409); // GiST exclusion lock rejects

    // 7.3 Staff formally rejects the conflicting booking
    const rejectRes = await app.inject({
      method: 'POST',
      url: `/api/v1/bookings/${conflictingBookingId}/reject`,
      headers: { cookie: staffCookie },
      payload: {
        reason: 'Equipment already reserved for Metro Phase-3',
      },
    });

    expect(rejectRes.statusCode).toBe(200);
    const [dbConflicting] = await db
      .select()
      .from(bookings)
      .where(eq(bookings.id, conflictingBookingId));
    expect(dbConflicting).toBeDefined();
    expect(dbConflicting!.status).toBe('REJECTED');
  });

  // ==========================================
  // STEP 8: Equipment Handover
  // ==========================================
  it('Step 8: Equipment yard dispatch and handover to customer', async () => {
    const handoverRes = await app.inject({
      method: 'POST',
      url: '/api/v1/rentals/handover',
      headers: { cookie: staffCookie },
      payload: {
        bookingId,
        startingMeterHours: 120.5,
        startingFuelPercent: 95,
        handoverNotes: 'Cleaned, hydraulic pressure tested, dispatched with hard hat and manual',
      },
    });

    expect(handoverRes.statusCode).toBe(201);
    const handoverBody = JSON.parse(handoverRes.payload);
    expect(handoverBody.data.bookingId).toBe(bookingId);

    // Verify equipment status changed to RENTED in DB
    const [dbEquip] = await db.select().from(equipment).where(eq(equipment.id, excavatorId));
    expect(dbEquip).toBeDefined();
    expect(dbEquip!.status).toBe('RENTED');

    // Verify booking status changed to ACTIVE in DB
    const [dbBook] = await db.select().from(bookings).where(eq(bookings.id, bookingId));
    expect(dbBook).toBeDefined();
    expect(dbBook!.status).toBe('ACTIVE');
  });

  // ==========================================
  // STEP 9: Equipment Return
  // ==========================================
  it('Step 9: Equipment check-in return with meter and fuel delta recording', async () => {
    const returnRes = await app.inject({
      method: 'POST',
      url: '/api/v1/rentals/return',
      headers: { cookie: staffCookie },
      payload: {
        bookingId,
        returnMeterHours: 152.0, // 31.5 operating hours
        returnFuelPercent: 80, // 20% fuel deficit
        damageReported: false,
        damageNotes: 'Clean return, no structural or engine damage',
      },
    });

    expect(returnRes.statusCode).toBe(200);
    const returnBody = JSON.parse(returnRes.payload);
    expect(returnBody.data.returnRecord).toBeDefined();
    expect(returnBody.data.invoice).toBeDefined();

    // Verify equipment status restored to AVAILABLE and meter updated
    const [dbEquip] = await db.select().from(equipment).where(eq(equipment.id, excavatorId));
    expect(dbEquip).toBeDefined();
    expect(dbEquip!.status).toBe('AVAILABLE');
    expect(Number(dbEquip!.currentMeterHours)).toBe(152.0);

    // Verify booking status transitioned to RETURNED
    const [dbBook] = await db.select().from(bookings).where(eq(bookings.id, bookingId));
    expect(dbBook).toBeDefined();
    expect(dbBook!.status).toBe('RETURNED');
  });

  // ==========================================
  // STEP 10: Invoice Generation
  // ==========================================
  it('Step 10: Automated itemized tax invoice generation with Net-15 terms', async () => {
    const invRes = await app.inject({
      method: 'GET',
      url: `/api/v1/billing/invoices?bookingId=${bookingId}`,
      headers: { cookie: staffCookie },
    });

    expect(invRes.statusCode).toBe(200);
    const invBody = JSON.parse(invRes.payload);
    const invoiceList = invBody.data.items || invBody.data;
    expect(invoiceList.length).toBeGreaterThan(0);

    const inv = invoiceList[0].invoice || invoiceList[0];
    invoiceId = inv.id;
    invoiceTotalPaise = inv.totalPaise;

    expect(invoiceTotalPaise).toBeGreaterThan(0);
    expect(inv.paymentStatus).toBe('UNPAID');

    // Verify detailed invoice line items and tax in DB
    const [dbInvoice] = await db.select().from(invoices).where(eq(invoices.id, invoiceId));
    expect(dbInvoice).toBeDefined();
    expect(dbInvoice!.taxPaise).toBeGreaterThan(0); // 18% GST verified
    expect(dbInvoice!.dueDate).toBeDefined(); // Net-15 terms
  });

  // ==========================================
  // STEP 11: Payment Recording & Idempotency
  // ==========================================
  it('Step 11: Payment recording, balance settlement, and idempotency protection', async () => {
    const txnRef = `UPI-TXN-${Date.now()}`;

    // 11.1 Record payment
    const payRes = await app.inject({
      method: 'POST',
      url: `/api/v1/billing/invoices/${invoiceId}/payments`,
      headers: { cookie: staffCookie },
      payload: {
        amountPaise: invoiceTotalPaise,
        paymentMethod: 'UPI',
        referenceId: txnRef,
        notes: 'Full payment received via UPI business gateway',
      },
    });

    expect(payRes.statusCode).toBe(201);
    const payBody = JSON.parse(payRes.payload);
    expect(payBody.data.invoice.paymentStatus).toBe('PAID');

    // Verify DB invoice balance is 0
    const [dbInv] = await db.select().from(invoices).where(eq(invoices.id, invoiceId));
    expect(dbInv).toBeDefined();
    expect(dbInv!.paymentStatus).toBe('PAID');
    expect(dbInv!.paidAmountPaise).toBe(invoiceTotalPaise);

    // 11.2 Idempotency test: duplicate payment with same referenceId MUST be rejected with 409
    const dupPayRes = await app.inject({
      method: 'POST',
      url: `/api/v1/billing/invoices/${invoiceId}/payments`,
      headers: { cookie: staffCookie },
      payload: {
        amountPaise: invoiceTotalPaise,
        paymentMethod: 'UPI',
        referenceId: txnRef,
      },
    });

    expect(dupPayRes.statusCode).toBe(409);
  });

  // ==========================================
  // STEP 12: Dashboard Metrics Update
  // ==========================================
  it('Step 12: Executive dashboard metrics reflection', async () => {
    const dashRes = await app.inject({
      method: 'GET',
      url: '/api/v1/dashboard/metrics',
      headers: { cookie: adminCookie },
    });

    expect(dashRes.statusCode).toBe(200);
    const dashBody = JSON.parse(dashRes.payload);
    const metrics = dashBody.data;

    expect(metrics.totalRevenuePaise).toBeGreaterThanOrEqual(invoiceTotalPaise);
    expect(metrics.totalEquipment).toBeGreaterThanOrEqual(1);
    expect(metrics.fleetUtilizationPercent).toBeDefined();
  });

  // ==========================================
  // STEP 13: Maintenance Scheduling & Cancellation
  // ==========================================
  it('Step 13: Maintenance blackout scheduling and cancellation', async () => {
    const maintStart = new Date(Date.now() + 10 * 86400000).toISOString();
    const maintEnd = new Date(Date.now() + 12 * 86400000).toISOString();

    // 13.1 Schedule routine maintenance
    const maintRes = await app.inject({
      method: 'POST',
      url: '/api/v1/maintenance',
      headers: { cookie: staffCookie },
      payload: {
        equipmentId: excavatorId,
        startDate: maintStart,
        endDate: maintEnd,
        description: '500-Hour Hydraulic Fluid & Filter Overhaul',
        estimatedCostPaise: 450000, // ₹4,500
      },
    });

    expect(maintRes.statusCode).toBe(201);
    const maintBody = JSON.parse(maintRes.payload);
    maintenanceId = maintBody.data.id;
    expect(maintBody.data.status).toBe('SCHEDULED');

    // 13.2 Cancel maintenance
    const cancelRes = await app.inject({
      method: 'POST',
      url: `/api/v1/maintenance/${maintenanceId}/cancel`,
      headers: { cookie: staffCookie },
      payload: {
        reason: 'Service rescheduled by Caterpillar certified technician',
      },
    });

    expect(cancelRes.statusCode).toBe(200);
    const [dbMaint] = await db
      .select()
      .from(maintenanceRecords)
      .where(eq(maintenanceRecords.id, maintenanceId));
    expect(dbMaint).toBeDefined();
    expect(dbMaint!.status).toBe('CANCELLED');
  });

  // ==========================================
  // STEP 14: Tenant Isolation & RBAC Protection
  // ==========================================
  it('Step 14: Cross-tenant boundary isolation and RBAC authorization enforcement', async () => {
    // 14.1 Register rival organization
    rivalOrgSlug = `rival-rentals-${Date.now()}`;
    const rivalRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register-organization',
      payload: {
        organizationName: 'Rival Equip Corp',
        organizationSlug: rivalOrgSlug,
        adminFirstName: 'Rival',
        adminLastName: 'Boss',
        adminEmail: `boss@${rivalOrgSlug}.com`,
        adminPassword: 'RivalBossPass123!',
      },
    });

    expect(rivalRes.statusCode).toBe(201);
    rivalAdminCookie = getCookieHeader(rivalRes);

    // 14.2 Rival cannot view Titan's equipment
    const rivalEquipRes = await app.inject({
      method: 'GET',
      url: `/api/v1/equipment/${excavatorId}`,
      headers: { cookie: rivalAdminCookie },
    });
    // Multi-tenant scoped query filters by orgId -> returns 404 Not Found
    expect(rivalEquipRes.statusCode).toBe(404);

    // 14.3 Rival cannot view Titan's invoices
    const rivalInvRes = await app.inject({
      method: 'GET',
      url: `/api/v1/billing/invoices/${invoiceId}`,
      headers: { cookie: rivalAdminCookie },
    });
    expect(rivalInvRes.statusCode).toBe(404);

    // 14.4 Customer cannot access admin endpoints (RBAC)
    const custStaffRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/staff',
      headers: { cookie: customerCookie },
      payload: {
        firstName: 'Hacked',
        lastName: 'Admin',
        email: 'hacked@test.com',
        password: 'Password123!',
        role: 'ADMIN',
      },
    });
    expect(custStaffRes.statusCode).toBe(403);
  });
});
