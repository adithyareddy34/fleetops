import { describe, it, expect } from 'vitest';
import { formatCurrency, formatDate, formatMeterHours, formatFuel } from '../lib/formatters';

describe('FleetOps Formatters Utility', () => {
  describe('formatCurrency', () => {
    it('formats integer paise correctly into INR Rupees', () => {
      // 1500000 paise = ₹15,000.00
      const formatted = formatCurrency(1500000);
      expect(formatted).toContain('15,000.00');
    });

    it('formats zero and small paise amounts', () => {
      expect(formatCurrency(0)).toContain('0.00');
      expect(formatCurrency(50)).toContain('0.50');
      expect(formatCurrency(100)).toContain('1.00');
    });

    it('handles null, undefined, or invalid input gracefully', () => {
      expect(formatCurrency(null)).toContain('0.00');
      expect(formatCurrency(undefined)).toContain('0.00');
      expect(formatCurrency('invalid' as any)).toContain('0.00');
    });
  });

  describe('formatMeterHours', () => {
    it('formats hour meter numbers to 1 decimal place with hrs suffix', () => {
      expect(formatMeterHours(250.5)).toBe('250.5 hrs');
      expect(formatMeterHours(0)).toBe('0.0 hrs');
      expect(formatMeterHours('310.25')).toBe('310.3 hrs');
    });

    it('handles null and undefined', () => {
      expect(formatMeterHours(null)).toBe('0.0 hrs');
    });
  });

  describe('formatFuel', () => {
    it('formats fuel percentage with % suffix', () => {
      expect(formatFuel(100)).toBe('100%');
      expect(formatFuel(85.4)).toBe('85%');
      expect(formatFuel(0)).toBe('0%');
    });

    it('handles null and undefined', () => {
      expect(formatFuel(null)).toBe('0%');
    });
  });

  describe('formatDate', () => {
    it('formats ISO dates to readable date format', () => {
      const formatted = formatDate('2026-10-26T12:00:00Z');
      expect(formatted).not.toBe('—');
      expect(formatted).toContain('2026');
    });

    it('handles null dates with a dash', () => {
      expect(formatDate(null)).toBe('—');
    });
  });
});
