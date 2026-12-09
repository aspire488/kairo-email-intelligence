import { resolveApiUrl } from './apiBase.ts';
import { getDeviceId, getIdToken } from './auth.ts';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ApiRequestOptions {
  /** Defaults to true. Only health-style calls opt out. */
  auth?: boolean;
}

/**
 * Fetch wrapper for KAIRO server calls. Attaches the verified Firebase ID token
 * and device id, resolves the correct origin for native builds, and turns error
 * payloads into typed exceptions instead of silently-swallowed failures.
 */
export async function apiFetch(
  path: string,
  init: RequestInit = {},
  options: ApiRequestOptions = {}
): Promise<Response> {
  const url = resolveApiUrl(path);
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('x-device-id', getDeviceId());

  if (options.auth !== false) {
    const token = await getIdToken();
    if (token) headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(url, { ...init, headers });

  if (!res.ok) {
    let code = 'request_failed';
    let message = `Request failed with status ${res.status}.`;
    try {
      const payload = await res.json();
      if (payload && typeof payload === 'object') {
        if (typeof (payload as any).error === 'string') code = (payload as any).error;
        if (typeof (payload as any).message === 'string') message = (payload as any).message;
      }
    } catch {
      // Non-JSON error body: keep the generic message.
    }
    throw new ApiError(res.status, code, message);
  }

  return res;
}

export async function apiJson<T>(
  path: string,
  init: RequestInit = {},
  options: ApiRequestOptions = {}
): Promise<T> {
  const res = await apiFetch(path, init, options);
  return (await res.json()) as T;
}
