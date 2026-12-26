import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../utils/errors';

interface Bucket {
  count: number;
  resetAt: number;
}

export interface ApiRateLimitOptions {
  readonly windowMs?: number;
  readonly maxRequests?: number;
  readonly maxTrackedKeys?: number;
}

/**
 * Bounded in-memory fixed-window rate limiter protecting /api/* routes from
 * abusive bursts without external infrastructure (no Redis required).
 * Skips /api/health so readiness probes are never throttled.
 */
export function createApiRateLimitMiddleware(options: ApiRateLimitOptions = {}) {
  const windowMs = options.windowMs ?? 60_000;
  const maxRequests = options.maxRequests ?? 240;
  const maxTrackedKeys = options.maxTrackedKeys ?? 2_000;
  const buckets = new Map<string, Bucket>();
  let lastPrune = 0;

  return function apiRateLimit(req: Request, res: Response, next: NextFunction): void {
    if (req.path === '/health' || req.method === 'OPTIONS') {
      next();
      return;
    }

    const now = Date.now();
    if (now - lastPrune > windowMs || buckets.size > maxTrackedKeys) {
      lastPrune = now;
      for (const [k, b] of buckets.entries()) {
        if (b.resetAt <= now) {
          buckets.delete(k);
        }
      }
      if (buckets.size > maxTrackedKeys) {
        const excess = buckets.size - maxTrackedKeys;
        const keys = buckets.keys();
        for (let i = 0; i < excess; i += 1) {
          const k = keys.next().value;
          if (k) buckets.delete(k);
        }
      }
    }

    const key = req.ip || req.socket?.remoteAddress || 'unknown';
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }

    bucket.count += 1;
    const remaining = Math.max(0, maxRequests - bucket.count);
    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(bucket.resetAt / 1000)));

    if (bucket.count > maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      next(
        new AppError({
          message: 'Too many API requests. Please wait before retrying.',
          statusCode: 429,
          code: 'RATE_LIMITED',
          statusLabel: 'error',
          details: { retryAfterSeconds: String(retryAfterSec) },
        }),
      );
      return;
    }

    next();
  };
}

export const apiRateLimitMiddleware = createApiRateLimitMiddleware();
