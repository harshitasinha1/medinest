import { ENV } from '@/config/env';
import { ApiError, type ApiErrorBody } from '@/types/api';

const TOKEN_STORAGE_KEY = 'medinest_access_token';
let refreshPromise: Promise<string | null> | null = null;

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined>;
  idempotencyKey?: string;
  skipRefresh?: boolean;
}

function buildUrl(path: string, query?: RequestOptions['query']): string {
  const base = ENV.apiBaseUrl.replace(/\/$/, '');
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const url = new URL(`${base}${cleanPath}`);
  if (query) {
    Object.entries(query).forEach(([k, v]) => {
      if (v !== undefined && v !== '') url.searchParams.set(k, String(v));
    });
  }
  return url.toString();
}

async function tryRefreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      const res = await fetch(buildUrl('/auth/refresh'), {
        method: 'POST',
        credentials: ENV.apiCredentials,
      });
      if (!res.ok) {
        setStoredToken(null);
        return null;
      }
      const payload = (await res.json()) as { data?: { accessToken?: string } };
      const newToken = payload.data?.accessToken ?? null;
      setStoredToken(newToken);
      return newToken;
    } catch {
      setStoredToken(null);
      return null;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

export async function httpRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, query, idempotencyKey, skipRefresh = false, headers, ...rest } = options;
  const token = getStoredToken();

  const finalHeaders = new Headers(headers);
  if (body !== undefined && !finalHeaders.has('Content-Type')) {
    finalHeaders.set('Content-Type', 'application/json');
  }
  if (token) {
    finalHeaders.set('Authorization', `Bearer ${token}`);
  }
  if (idempotencyKey) {
    finalHeaders.set('Idempotency-Key', idempotencyKey);
  }

  const res = await fetch(buildUrl(path, query), {
    ...rest,
    headers: finalHeaders,
    credentials: ENV.apiCredentials,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  // Automatically rotate access token using httpOnly refresh cookie once
  if (res.status === 401 && !skipRefresh && !path.startsWith('/auth/')) {
    const newToken = await tryRefreshAccessToken();
    if (newToken) {
      return httpRequest<T>(path, { ...options, skipRefresh: true });
    }
  }

  if (!res.ok) {
    let errBody: ApiErrorBody | undefined;
    try {
      errBody = (await res.json()) as ApiErrorBody;
    } catch {
      // non-JSON response
    }
    throw new ApiError(
      res.status,
      errBody?.error?.code ?? `HTTP_${res.status}`,
      errBody?.error?.message ?? res.statusText ?? 'Request failed',
      errBody?.error?.fieldErrors,
      errBody?.error?.requestId
    );
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export function createIdempotencyKey(prefix = 'mn'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}
