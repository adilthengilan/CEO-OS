import type { NextFunction, Request, Response } from 'express';
import { loadBackendConfig } from '../../config/env';
import { auditService, getRequestCorrelation } from '../../core/audit/auditService';
import type { AuditResourceType } from '../../core/audit/AuditEvent';
import { AppError, ForbiddenError, NotFoundError } from '../../utils/errors';
import { logger } from '../../utils/logger';

export function apiNotFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(new NotFoundError(`No API route matched ${req.method} ${req.path}.`));
}

function classifyDenialAudit(req: Request, message: string): {
  action: string;
  resourceType: AuditResourceType;
} {
  const lower = message.toLowerCase();
  if (lower.includes('cross-organization') || lower.includes('does not belong')) {
    return { action: 'authorization.cross_organization_denied', resourceType: 'authorization' };
  }
  if (lower.includes('division')) {
    return { action: 'authorization.division_denied', resourceType: 'authorization' };
  }
  if (req.path.startsWith('/audit')) {
    return { action: 'audit.access_denied', resourceType: 'audit' };
  }
  return { action: 'authorization.permission_denied', resourceType: 'authorization' };
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const { requestId, correlationId } = getRequestCorrelation(req);

  // Handle malformed JSON from express.json()
  if (
    err instanceof SyntaxError &&
    typeof err === 'object' &&
    err !== null &&
    'status' in err &&
    (err as { status?: number }).status === 400
  ) {
    res.status(400).json({
      status: 'invalid_request',
      message: 'Malformed JSON payload.',
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON payload.',
        requestId,
      },
    });
    return;
  }

  if (err instanceof ForbiddenError && !req.auditRecorded) {
    const auth = req.authContext;
    const config = loadBackendConfig();
    const { action, resourceType } = classifyDenialAudit(req, err.message);
    const divisionScope =
      auth?.allowedDivisions.length === 1 ? auth.allowedDivisions[0] : 'all';

    auditService.recordBestEffort({
      organizationId: auth?.organizationId ?? config.organizationId,
      divisionScope,
      actorId: auth?.actorId ?? 'unauthenticated',
      actorRole: auth?.role ?? 'analyst',
      actorType: auth?.authenticated ? 'human' : 'system',
      action,
      resourceType,
      outcome: 'denied',
      reason: err.message,
      requestId,
      correlationId,
      source: 'API',
      metadata: {
        method: req.method,
        path: req.path,
        errorCode: err.code,
      },
    });
    req.auditRecorded = true;
  }

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      status: err.statusLabel,
      message: err.message,
      error: {
        code: err.code,
        message: err.message,
        requestId,
        ...(err.details ? { details: err.details } : {}),
      },
    });
    return;
  }

  logger.error('api.unhandled_error', {
    requestId,
    method: req.method,
    path: req.path,
    errorName: err instanceof Error ? err.name : 'UnknownError',
  });

  res.status(500).json({
    status: 'error',
    message: 'An unexpected internal server error occurred.',
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected internal server error occurred.',
      requestId,
    },
  });
}
