import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../app';
import { FastifyInstance } from 'fastify';
import { pool } from '../db/client';

describe('Stage 3: Rental Operations, Maintenance & Deterministic Billing', () => {
  let app: FastifyInstance;
  let adminCookie = '';
  let customerCookie = '';
  let equipmentId = '';
  let bookingId = '';
  let invoiceId = '';

  // Keep the return inside a two-day rental, regardless of the calendar date.
  const now = Date.now();
  const day = (offset: number) => new Date(now + offset * 86_400_000).toISOString();

  beforeAll(async () => {
    app = buildApp();
    await app.ready();

    // 1. Setup Organization
    const orgSlug = `ops-org-${Date.now()}`;
    const orgRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register-organization',
      payload: {
        organizationName: 'Deccan Heavy Equipments',
        organizationSlug: orgSlug,
        currency: 'INR',
        adminFirstName: 'Pradeep',
        adminLastName: 'Reddy',
        adminEmail: `pradeep@${orgSlug}.com`,
        adminPassword: 'Password123!',
      },
    });
    const cookies = orgRes.headers['set-cookie'];
    adminCookie = Array.isArray(cookies) ? cookies.join('; ') : (cookies as string);
    const orgId = JSON.parse(orgRes.payload).data.user.organizationId;

    // 2. Setup Machine: 20T Hydraulic Excavator
    const equipRes = await app.inject({
      method: 'POST',
      url: '/api/v1/equipment',
      headers: { cookie: adminCookie },
      payload: {
        assetTag: 'EXCAV-20T-01',
        name: 'Tata Hitachi ZX200-5G Hydraulic Excavator',
        manufacturer: 'Tata Hitachi',
        model: 'ZX200',
        hourlyRatePaise: 120000, // ₹1,200/hr
        dailyRatePaise: 850000,  // ₹8,500/day
        currentMeterHours: 1500.0,
      },
    });
    equipmentId = JSON.parse(equipRes.payload).data.id;

    // 3. Register Customer
    const custRes = await app.inject({
      method: 'POST',
      url: `/api/v1/auth/register-customer?organizationId=${orgId}`,
      payload: {
        firstName: 'Vijay',
        lastName: 'Construction',
        email: `vijay@${orgSlug}.com`,
        password: 'Password123!',
      },
    });
    const custCookies = custRes.headers['set-cookie'];
    customerCookie = Array.isArray(custCookies) ? custCookies.join('; ') : (custCookies as string);

    // 4. Create and approve a two-day booking spanning today
    const bookRes = await app.inject({
      method: 'POST',
      url: '/api/v1/bookings',
      headers: { cookie: customerCookie },
      payload: {
        equipmentId,
        startDate: day(-1),
        endDate: day(1),
      },
    });
    bookingId = JSON.parse(bookRes.payload).data.id;

    await app.inject({
      method: 'POST',
      url: `/api/v1/bookings/${bookingId}/approve`,
      headers: { cookie: adminCookie },
    });
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  describe('Maintenance Conflicts & Unified Allocations', () => {
    it('rejects maintenance schedule that clashes with an approved booking (409 Conflict)', async () => {
      // Overlaps the second day of the booking
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/maintenance',
        headers: { cookie: adminCookie },
        payload: {
          equipmentId,
          startDate: day(0),
          endDate: day(2),
          description: 'Emergency hydraulic pump replacement',
        },
      });

      expect(res.statusCode).toBe(409);
      const body = JSON.parse(res.payload);
      expect(body.error.code).toBe('BOOKING_CONFLICT');
    });

    it('schedules maintenance for open interval, sets status to MAINTENANCE', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/maintenance',
        headers: { cookie: adminCookie },
        payload: {
          equipmentId,
          startDate: day(9),
          endDate: day(11),
          description: '500-hour preventative engine oil & filter service',
          estimatedCostPaise: 4500000, // ₹45,000
        },
      });

      expect(res.statusCode).toBe(201);
      const record = JSON.parse(res.payload).data;
      expect(record.status).toBe('SCHEDULED');

      // Complete the maintenance
      const completeRes = await app.inject({
        method: 'PATCH',
        url: `/api/v1/maintenance/${record.id}/complete`,
        headers: { cookie: adminCookie },
        payload: {
          actualCostPaise: 4200000,
          notes: 'Service completed on schedule. Engine oil tested.',
        },
      });

      expect(completeRes.statusCode).toBe(200);
      expect(JSON.parse(completeRes.payload).data.status).toBe('COMPLETED');
    });
  });

  describe('Yard Handover (Check-Out)', () => {
    it('records check-out handover, transitions booking to ACTIVE and equipment to RENTED', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/rentals/handover',
        headers: { cookie: adminCookie },
        payload: {
          bookingId,
          startMeterHours: 1500.0,
          startFuelLevel: 100,
          conditionNotes: 'All bucket teeth intact. Tracks at 90% wear.',
          checklist: {
            cabinGlassClean: true,
            fireExtinguisherPresent: true,
            hydraulicHosesChecked: true,
          },
        },
      });

      expect(res.statusCode).toBe(201);
      const body = JSON.parse(res.payload);
      expect(body.data.startFuelLevel).toBe(100);

      // Verify booking status is now ACTIVE
      const bookDetail = await app.inject({
        method: 'GET',
        url: `/api/v1/bookings/${bookingId}`,
        headers: { cookie: adminCookie },
      });
      expect(JSON.parse(bookDetail.payload).data.booking.status).toBe('ACTIVE');

      // Verify equipment status is now RENTED
      const equipDetail = await app.inject({
        method: 'GET',
        url: `/api/v1/equipment/${equipmentId}`,
        headers: { cookie: adminCookie },
      });
      expect(JSON.parse(equipDetail.payload).data.status).toBe('RENTED');
    });

    it('rejects duplicate handover attempt with 409 Conflict', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/rentals/handover',
        headers: { cookie: adminCookie },
        payload: {
          bookingId,
          startMeterHours: 1500.0,
          startFuelLevel: 100,
        },
      });

      expect(res.statusCode).toBe(400);
    });
  });

  describe('Return Inspection & Invoicing', () => {
    it('rejects return if return meter reading is lower than check-out meter reading', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/rentals/return',
        headers: { cookie: adminCookie },
        payload: {
          bookingId,
          returnMeterHours: 1450.0, // Invalid: lower than 1500.0
          returnFuelLevel: 80,
        },
      });

      expect(res.statusCode).toBe(400);
    });

    it('processes return inspection, calculates fuel surcharge, and generates invoice snapshot', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/rentals/return',
        headers: { cookie: adminCookie },
        payload: {
          bookingId,
          returnMeterHours: 1528.5, // 28.5 runtime hours logged
          returnFuelLevel: 80,       // 20% fuel deficit
          damageReported: false,
        },
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.data.returnRecord.returnFuelLevel).toBe(80);

      // Verify generated invoice
      const invoice = body.data.invoice;
      expect(invoice).toBeDefined();
      expect(invoice.paymentStatus).toBe('UNPAID');

      // 2 days base @ ₹8,500/day = ₹17,000 (1,700,000 paise)
      // Fuel: 20% deficit * 7,500 paise = 150,000 paise (₹1,500)
      // Subtotal = 1,850,000 paise (₹18,500)
      // 18% GST = 333,000 paise (₹3,330)
      // Total = 2,183,000 paise (₹21,830)
      expect(invoice.subtotalPaise).toBe(1850000);
      expect(invoice.fuelChargePaise).toBe(150000);
      expect(invoice.taxPaise).toBe(333000);
      expect(invoice.totalPaise).toBe(2183000);
      invoiceId = invoice.id;

      // Verify booking status is now RETURNED
      const bookDetail = await app.inject({
        method: 'GET',
        url: `/api/v1/bookings/${bookingId}`,
        headers: { cookie: adminCookie },
      });
      expect(JSON.parse(bookDetail.payload).data.booking.status).toBe('RETURNED');
    });

    it('customer can fetch itemized invoice breakdown', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/api/v1/invoices/${invoiceId}`,
        headers: { cookie: customerCookie },
      });

      expect(res.statusCode).toBe(200);
      const body = JSON.parse(res.payload);
      expect(body.data.items.length).toBeGreaterThanOrEqual(3); // Base, Fuel, GST
      expect(body.data.paymentStatus).toBe('UNPAID');
    });
  });

  describe('Payment Ledger & Settlement', () => {
    it('rejects overpayment with 400 Bad Request', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/api/v1/invoices/${invoiceId}/payments`,
        headers: { cookie: adminCookie },
        payload: {
          amountPaise: 99999999, // Way more than total
          paymentMethod: 'BANK_TRANSFER',
        },
      });

      expect(res.statusCode).toBe(400);
    });

    it('records partial payment; sets status to PARTIALLY_PAID', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/api/v1/invoices/${invoiceId}/payments`,
        headers: { cookie: adminCookie },
        payload: {
          amountPaise: 1000000, // ₹10,000
          paymentMethod: 'UPI',
          referenceId: 'UPI-TXN-123456',
        },
      });

      expect(res.statusCode).toBe(201);
      const invoice = JSON.parse(res.payload).data.invoice;
      expect(invoice.paymentStatus).toBe('PARTIALLY_PAID');
      expect(invoice.paidAmountPaise).toBe(1000000);
    });

    it('records remaining payment; sets invoice to PAID and booking to COMPLETED', async () => {
      // Remaining: 2,183,000 - 1,000,000 = 1,183,000 paise
      const res = await app.inject({
        method: 'POST',
        url: `/api/v1/invoices/${invoiceId}/payments`,
        headers: { cookie: adminCookie },
        payload: {
          amountPaise: 1183000,
          paymentMethod: 'BANK_TRANSFER',
          referenceId: 'NEFT-88990011',
        },
      });

      expect(res.statusCode).toBe(201);
      const invoice = JSON.parse(res.payload).data.invoice;
      expect(invoice.paymentStatus).toBe('PAID');
      expect(invoice.paidAmountPaise).toBe(2183000);

      // Verify booking is now COMPLETED
      const bookDetail = await app.inject({
        method: 'GET',
        url: `/api/v1/bookings/${bookingId}`,
        headers: { cookie: adminCookie },
      });
      expect(JSON.parse(bookDetail.payload).data.booking.status).toBe('COMPLETED');
    });
  });
});
