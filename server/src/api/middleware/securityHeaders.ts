import type { NextFunction, Request, Response } from 'express';
import { loadBackendConfig } from '../../config/env';

/**
 * Sets baseline browser security headers on API responses and enforces explicit
 * origin allowlisting when cross-origin requests are made in standalone mode.
 * Intentionally omits X-Frame-Options to remain compatible with embedded preview iframes.
 */
export function securityHeadersMiddleware(req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

  const isApiRoute =
    req.baseUrl === '/api' ||
    req.originalUrl.startsWith('/api/') ||
    req.path.startsWith('/api/');

  if (isApiRoute) {
    res.setHeader('Cache-Control', 'no-store');
  }

  const config = loadBackendConfig();
  const origin = req.header('origin');
  if (origin && config.allowedOrigins.length > 0) {
    if (config.allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Request-Id');
    }
  }

  if (req.method === 'OPTIONS' && isApiRoute) {
    res.status(204).end();
    return;
  }

  next();
}
