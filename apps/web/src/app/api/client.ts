export class ApiClientError extends Error {
  statusCode: number;
  error?: string;
  details?: unknown;

  constructor(statusCode: number, message: string, error?: string, details?: unknown) {
    super(message);
    this.name = 'ApiClientError';
    this.statusCode = statusCode;
    this.error = error;
    this.details = details;
  }
}

// In-memory CSRF token fallback
let memoryCsrfToken: string | null = null;

export function setCsrfToken(token: string | null) {
  memoryCsrfToken = token;
  if (token) {
    try {
      localStorage.setItem('fleetops_csrf_token', token);
    } catch {
      // Ignore storage errors
    }
  } else {
    try {
      localStorage.removeItem('fleetops_csrf_token');
    } catch {
      // Ignore
    }
  }
}

export function getCsrfToken(): string | null {
  if (memoryCsrfToken) return memoryCsrfToken;

  // Try reading from document.cookie 'fleetops_csrf'
  if (typeof document !== 'undefined') {
    const match = document.cookie.match(/fleetops_csrf=([^;]+)/);
    if (match && match[1]) {
      memoryCsrfToken = decodeURIComponent(match[1]);
      return memoryCsrfToken;
    }
  }

  // Fallback to localStorage
  try {
    const stored = localStorage.getItem('fleetops_csrf_token');
    if (stored) {
      memoryCsrfToken = stored;
      return stored;
    }
  } catch {
    // Ignore
  }

  return null;
}

const BASE_URL = '/api/v1';

async function request<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const url = `${BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
  
  const headers = new Headers(options.headers || {});
  
  if (options.body !== undefined && !headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  // Attach CSRF header for mutating HTTP verbs
  const method = (options.method || 'GET').toUpperCase();
  if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(method)) {
    const csrf = getCsrfToken();
    if (csrf) {
      headers.set('x-csrf-token', csrf);
    }
  }

  const response = await fetch(url, {
    ...options,
    headers,
    credentials: 'include', // Ensures HTTP-only session cookie is sent/received
  });

  // Handle No-Content
  if (response.status === 204) {
    return null as unknown as T;
  }

  let data: any = null;
  const contentType = response.headers.get('content-type');
  if (contentType && contentType.includes('application/json')) {
    data = await response.json();
  } else {
    data = await response.text();
  }

  if (!response.ok) {
    const message = data?.message || data?.error?.message || data?.error || 'An error occurred during API request';
    const errType = data?.error?.name || data?.error || 'HttpError';
    const details = data?.details || data?.error?.details;
    throw new ApiClientError(response.status, message, errType, details);
  }

  // Check if response contains a new CSRF token and cache it
  if (data && typeof data === 'object') {
    if ('csrfToken' in data && typeof data.csrfToken === 'string') {
      setCsrfToken(data.csrfToken);
    } else if (
      'data' in data &&
      data.data &&
      typeof data.data === 'object' &&
      'csrfToken' in data.data &&
      typeof data.data.csrfToken === 'string'
    ) {
      setCsrfToken(data.data.csrfToken);
    }
  }

  // Unwrap Fastify envelope { success: true, data: T }
  if (data && typeof data === 'object' && 'success' in data && 'data' in data) {
    return data.data as T;
  }

  return data as T;
}

export const api = {
  get: <T>(endpoint: string, options?: RequestInit) => request<T>(endpoint, { ...options, method: 'GET' }),
  post: <T>(endpoint: string, body?: unknown, options?: RequestInit) =>
    request<T>(endpoint, {
      ...options,
      method: 'POST',
      body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
    }),
  patch: <T>(endpoint: string, body?: unknown, options?: RequestInit) =>
    request<T>(endpoint, {
      ...options,
      method: 'PATCH',
      body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
    }),
  put: <T>(endpoint: string, body?: unknown, options?: RequestInit) =>
    request<T>(endpoint, {
      ...options,
      method: 'PUT',
      body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
    }),
  delete: <T>(endpoint: string, options?: RequestInit) =>
    request<T>(endpoint, { ...options, method: 'DELETE' }),
};
