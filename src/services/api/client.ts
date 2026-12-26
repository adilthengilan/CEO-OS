import { APP_CONFIG } from '../../config/appConfig';

export interface ApiErrorEnvelope {
  error?: {
    code?: string;
    message?: string;
    requestId?: string;
  };
  status?: string;
  message?: string;
}

export class ApiClientError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly requestId?: string;

  constructor(message: string, statusCode: number, code = 'api_error', requestId?: string) {
    super(message);
    this.name = 'ApiClientError';
    this.statusCode = statusCode;
    this.code = code;
    this.requestId = requestId;
  }
}

type TokenProvider = () => Promise<string | null>;
type UnauthorizedHandler = (status: number, message: string) => void;

let authTokenProvider: TokenProvider | null = null;
let unauthorizedHandler: UnauthorizedHandler | null = null;

/**
 * Registers the active Firebase ID token provider so all API calls attach
 * `Authorization: Bearer <idToken>` automatically without storing tokens in localStorage.
 */
export function registerAuthTokenProvider(provider: TokenProvider | null): void {
  authTokenProvider = provider;
}

export function registerUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  unauthorizedHandler = handler;
}

/**
 * Builds a normalized API request URL while preventing double `/api/api/...`
 * prefixes when `VITE_API_BASE_URL` is configured as `"/api"` or ends with `"/api"`.
 */
export function buildApiUrl(baseUrl: string, path: string): string {
  const cleanBase = baseUrl.trim().replace(/\/+$/, '');
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  if (!cleanBase) {
    return cleanPath;
  }
  const baseEndsWithApi = cleanBase === '/api' || cleanBase.endsWith('/api');
  if (baseEndsWithApi && (cleanPath === '/api' || cleanPath.startsWith('/api/'))) {
    return `${cleanBase.slice(0, -4)}${cleanPath}`;
  }
  return `${cleanBase}${cleanPath}`;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<{ ok: boolean; status: number; data: T }> {
  const url = buildApiUrl(APP_CONFIG.apiBaseUrl, path);
  const headers = new Headers(options.headers);
  headers.set('Accept', 'application/json');
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (!headers.has('Authorization') && authTokenProvider) {
    const token = await authTokenProvider();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  const rawText = await response.text();
  let payload = {} as T & ApiErrorEnvelope;
  if (rawText) {
    try {
      payload = JSON.parse(rawText) as T & ApiErrorEnvelope;
    } catch {
      payload = {
        status: response.ok ? 'ok' : 'error',
        message: rawText.slice(0, 200),
      } as T & ApiErrorEnvelope;
    }
  }

  if (response.status === 401 && path !== '/api/auth/me' && unauthorizedHandler) {
    const msg =
      payload?.error?.message ??
      payload?.message ??
      'Session expired or unauthorized. Please sign in again.';
    unauthorizedHandler(response.status, msg);
  }

  return {
    ok: response.ok,
    status: response.status,
    data: payload,
  };
}
