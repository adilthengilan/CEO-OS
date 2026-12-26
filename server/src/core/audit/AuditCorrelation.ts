import type { Request } from 'express';

const SAFE_CORRELATION_PATTERN = /^[a-zA-Z0-9_-]{6,64}$/;

export function getRequestCorrelation(req: Request): {
  readonly requestId: string;
  readonly correlationId: string;
} {
  const requestId = req.requestId ?? 'req_unknown';
  const rawCorrelation = req.header('x-correlation-id');
  const correlationId =
    rawCorrelation && SAFE_CORRELATION_PATTERN.test(rawCorrelation.trim())
      ? rawCorrelation.trim()
      : requestId;
  return { requestId, correlationId };
}
