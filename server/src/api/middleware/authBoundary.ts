import type { NextFunction, Request, Response } from 'express';
import { loadBackendConfig } from '../../config/env';
import {
  defaultFirebaseTokenVerifier,
  type TokenVerifier,
} from '../../core/auth/firebaseTokenVerifier';
import {
  defaultLocalDevAuthService,
  isVerifiedLocalRequest,
  LOCAL_DEV_AUTH_MODE,
  LOCAL_DEV_TOKEN_PREFIX,
  type LocalDevAuthService,
} from '../../core/auth/localDevAuth';
import { auditService, getRequestCorrelation } from '../../core/audit/auditService';
import type { AuthenticatedContext } from '../../types/api';
import { ForbiddenError, UnauthorizedError } from '../../utils/errors';

declare global {
  namespace Express {
    interface Request {
      authContext?: AuthenticatedContext;
      authError?: unknown;
      auditRecorded?: boolean;
    }
  }
}

const FORBIDDEN_OVERRIDE_HEADERS = [
  'x-demo-workflow-role',
  'x-user-role',
  'x-role-override',
  'x-auth-role',
  'x-organization-id',
  'x-allowed-divisions',
] as const;

function createUnauthenticatedContext(): AuthenticatedContext {
  const config = loadBackendConfig();
  return {
    authenticated: false,
    authMode: 'unauthenticated',
    actorId: 'unauthenticated',
    role: 'analyst',
    organizationId: config.organizationId,
    allowedDivisions: [],
    accountStatus: 'pending',
  };
}

function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader) return null;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match) return null;
  const token = match[1].trim();
  return token.length > 0 ? token : null;
}

/**
 * Verifies ID tokens from `Authorization: Bearer <token>` using Firebase Admin SDK
 * (or the server-only LocalDevAuthService when explicitly opted in via
 * NODE_ENV=development + LOCAL_AUTH_ENABLED=true in a verified local environment).
 *
 * Security invariants:
 * - Rejects any client-supplied role, organizationId, allowedDivisions, or demo preview headers.
 * - Never decodes unverified JWT payloads.
 * - Always fails closed on missing/invalid/expired tokens or non-local environments.
 */
export function createAuthBoundaryMiddleware(
  tokenVerifier: TokenVerifier = defaultFirebaseTokenVerifier,
  localAuthService: LocalDevAuthService = defaultLocalDevAuthService,
) {
  return async function attachVerifiedAuthBoundary(
    req: Request,
    _res: Response,
    next: NextFunction,
  ): Promise<void> {
    req.authContext = createUnauthenticatedContext();
    req.authError = undefined;
    req.auditRecorded = false;
    const { requestId, correlationId } = getRequestCorrelation(req);

    // Explicitly reject spoofed role/org override headers anywhere on /api/*
    for (const headerName of FORBIDDEN_OVERRIDE_HEADERS) {
      if (req.header(headerName) !== undefined) {
        const err = new ForbiddenError(
          `Client-supplied override header "${headerName}" is forbidden.`,
        );
        req.authError = err;
        auditService.recordBestEffort({
          organizationId: req.authContext.organizationId,
          divisionScope: 'all',
          actorId: 'unauthenticated',
          actorRole: 'analyst',
          actorType: 'system',
          action: 'authorization.override_header_rejected',
          resourceType: 'authorization',
          outcome: 'denied',
          reason: err.message,
          requestId,
          correlationId,
          source: 'API',
          metadata: {
            headerName,
            method: req.method,
            path: req.path,
          },
        });
        req.auditRecorded = true;
        next();
        return;
      }
    }

    const rawAuth = req.header('authorization');
    if (!rawAuth) {
      next();
      return;
    }

    const token = extractBearerToken(rawAuth);
    if (!token) {
      const err = new UnauthorizedError(
        'Authorization header must use "Bearer <token>" format.',
      );
      req.authError = err;
      auditService.recordBestEffort({
        organizationId: req.authContext.organizationId,
        divisionScope: 'all',
        actorId: 'unauthenticated',
        actorRole: 'analyst',
        actorType: 'system',
        action: 'auth.invalid_token',
        resourceType: 'auth',
        outcome: 'denied',
        reason: err.message,
        requestId,
        correlationId,
        source: 'API',
        metadata: { method: req.method, path: req.path },
      });
      req.auditRecorded = true;
      next();
      return;
    }

    try {
      const config = loadBackendConfig();
      if (token.startsWith(LOCAL_DEV_TOKEN_PREFIX)) {
        if (config.localAuthEnabled && config.nodeEnv === 'development') {
          if (!isVerifiedLocalRequest(req, config)) {
            throw new ForbiddenError(
              'Local development sessions are restricted to verified local hosts.',
            );
          }
          const claims = localAuthService.verifySessionToken(token, config);
          req.authContext = {
            authenticated: true,
            authMode: LOCAL_DEV_AUTH_MODE,
            actorId: claims.uid,
            uid: claims.uid,
            email: claims.email,
            emailVerified: claims.emailVerified,
            displayName: claims.displayName,
            role: claims.role,
            organizationId: claims.organizationId,
            allowedDivisions: claims.allowedDivisions,
            accountStatus: claims.accountStatus,
          };
          next();
          return;
        }
        // When local auth is disabled, fall through to fail closed via Firebase token verification.
      }

      const claims = await tokenVerifier.verifyIdToken(token);
      req.authContext = {
        authenticated: true,
        authMode:
          tokenVerifier === defaultFirebaseTokenVerifier
            ? 'firebase-id-token'
            : 'test-verified-token',
        actorId: claims.uid,
        uid: claims.uid,
        email: claims.email,
        emailVerified: claims.emailVerified,
        displayName: claims.displayName,
        role: claims.role,
        organizationId: claims.organizationId,
        allowedDivisions: claims.allowedDivisions,
        accountStatus: claims.accountStatus,
      };
    } catch (err) {
      req.authError = err;
    }

    next();
  };
}

export const attachAuthBoundary = createAuthBoundaryMiddleware();

/**
 * Fail-closed guard enforced on all protected CEO OS API routes.
 */
export function requireVerifiedAuth(req: Request, _res: Response, next: NextFunction): void {
  const ctx = req.authContext ?? createUnauthenticatedContext();
  const { requestId, correlationId } = getRequestCorrelation(req);

  if (req.authError) {
    if (!req.auditRecorded) {
      const isForbidden = req.authError instanceof ForbiddenError;
      auditService.recordBestEffort({
        organizationId: ctx.organizationId,
        divisionScope: 'all',
        actorId: ctx.actorId,
        actorRole: ctx.role,
        actorType: ctx.authenticated ? 'human' : 'system',
        action: isForbidden ? 'authorization.denied' : 'auth.invalid_token',
        resourceType: isForbidden ? 'authorization' : 'auth',
        outcome: 'denied',
        reason:
          req.authError instanceof Error
            ? req.authError.message
            : 'Authentication verification failed.',
        requestId,
        correlationId,
        source: 'API',
        metadata: { method: req.method, path: req.path },
      });
      req.auditRecorded = true;
    }

    if (req.authError instanceof UnauthorizedError || req.authError instanceof ForbiddenError) {
      next(req.authError);
      return;
    }
    next(new UnauthorizedError('Authentication verification failed.'));
    return;
  }

  if (!req.authContext?.authenticated) {
    if (!req.auditRecorded) {
      auditService.recordBestEffort({
        organizationId: ctx.organizationId,
        divisionScope: 'all',
        actorId: 'unauthenticated',
        actorRole: 'analyst',
        actorType: 'system',
        action: 'auth.unauthorized_access',
        resourceType: 'auth',
        outcome: 'denied',
        reason: 'Verified authentication is required for this endpoint.',
        requestId,
        correlationId,
        source: 'API',
        metadata: { method: req.method, path: req.path },
      });
      req.auditRecorded = true;
    }
    next(
      new UnauthorizedError(
        'Verified authentication is required for this endpoint.',
      ),
    );
    return;
  }

  if (req.authContext.accountStatus !== 'active') {
    if (!req.auditRecorded) {
      auditService.recordBestEffort({
        organizationId: req.authContext.organizationId,
        divisionScope: 'all',
        actorId: req.authContext.actorId,
        actorRole: req.authContext.role,
        actorType: 'human',
        action: 'authorization.account_disabled',
        resourceType: 'authorization',
        outcome: 'denied',
        reason: `Account access is denied (status: ${req.authContext.accountStatus}).`,
        requestId,
        correlationId,
        source: 'API',
        metadata: { method: req.method, path: req.path },
      });
      req.auditRecorded = true;
    }
    next(
      new ForbiddenError(
        `Account access is denied (status: ${req.authContext.accountStatus}).`,
      ),
    );
    return;
  }

  next();
}
