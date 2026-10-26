import { describe, it, expect, beforeEach } from 'vitest';
import { setCsrfToken, getCsrfToken, ApiClientError } from '../app/api/client';

describe('FleetOps API Client & Security Token Management', () => {
  beforeEach(() => {
    setCsrfToken(null);
    localStorage.clear();
  });

  it('stores and retrieves CSRF token in memory and localStorage', () => {
    expect(getCsrfToken()).toBeNull();

    setCsrfToken('mock_csrf_secret_token_123');
    expect(getCsrfToken()).toBe('mock_csrf_secret_token_123');
    expect(localStorage.getItem('fleetops_csrf_token')).toBe('mock_csrf_secret_token_123');
  });

  it('clears token on logout or session termination', () => {
    setCsrfToken('temp_token');
    expect(getCsrfToken()).toBe('temp_token');

    setCsrfToken(null);
    expect(getCsrfToken()).toBeNull();
    expect(localStorage.getItem('fleetops_csrf_token')).toBeNull();
  });

  it('serializes ApiClientError with HTTP status and details', () => {
    const err = new ApiClientError(409, 'Double-booking conflict detected', 'ConflictError', {
      conflictingBookingId: 'bk_12345',
    });

    expect(err.statusCode).toBe(409);
    expect(err.message).toBe('Double-booking conflict detected');
    expect(err.error).toBe('ConflictError');
    expect((err.details as any).conflictingBookingId).toBe('bk_12345');
    expect(err.name).toBe('ApiClientError');
  });
});
