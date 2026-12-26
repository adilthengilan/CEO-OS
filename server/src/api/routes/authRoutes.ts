import { Router, type NextFunction, type Request, type Response } from 'express';
import { loadBackendConfig } from '../../config/env';
import { auditService, getRequestCorrelation } from '../../core/audit/auditService';
import {
  assertLocalDevAuthActive,
  defaultLocalDevAuthService,
  LOCAL_DEV_AUTH_MODE,
  LOCAL_DEV_TOKEN_PREFIX,
  type LocalDevAuthService,
} from '../../core/auth/localDevAuth';
import { getPermissionsForRole } from '../../core/permissions/rbacPolicy';
import { ForbiddenError, NotFoundError, ValidationError } from '../../utils/errors';
import { requireVerifiedAuth } from '../middleware/authBoundary';

export const authRouter = Router();

const FORBIDDEN_CLIENT_IDENTITY_FIELDS = [
  'role',
  'organizationId',
  'allowedDivisions',
  'permissions',
  'uid',
  'accountStatus',
  'authMode',
  'email',
  'displayName',
] as const;

/**
 * GET /api/auth/me
 * Returns the server-verified identity, organization, role, authorized divisions,
 * account status, and effective backend RBAC permissions.
 */
authRouter.get('/auth/me', requireVerifiedAuth, (req: Request, res: Response) => {
  const auth = req.authContext!;
  res.status(200).json({
    status: 'ok',
    user: {
      uid: auth.uid ?? auth.actorId,
      email: auth.email ?? null,
      emailVerified: Boolean(auth.emailVerified),
      displayName: auth.displayName ?? auth.email ?? auth.actorId,
      organizationId: auth.organizationId,
      role: auth.role,
      allowedDivisions: auth.allowedDivisions,
      accountStatus: auth.accountStatus,
      authMode: auth.authMode,
      sessionLabel:
        auth.authMode === LOCAL_DEV_AUTH_MODE ? LOCAL_DEV_AUTH_MODE : 'FIREBASE_VERIFIED',
      permissions: getPermissionsForRole(auth.role),
    },
  });
});

/**
 * Local development authentication routes.
 * Disabled by default; returns HTTP 404 unless NODE_ENV=development and
 * LOCAL_AUTH_ENABLED=true in a verified local development environment.
 */
export function createLocalAuthRouter(
  localAuthService: LocalDevAuthService = defaultLocalDevAuthService,
): Router {
  const router = Router();

  router.get('/auth/local/profiles', (req: Request, res: Response, next: NextFunction) => {
    try {
      const config = assertLocalDevAuthActive(req);
      const profiles = localAuthService.listPublicProfiles(config);
      res.status(200).json({
        status: 'ok',
        authMode: LOCAL_DEV_AUTH_MODE,
        organizationId: config.organizationId,
        profiles,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/auth/local/session', (req: Request, res: Response, next: NextFunction) => {
    const { requestId, correlationId } = getRequestCorrelation(req);
    try {
      const config = assertLocalDevAuthActive(req);
      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        throw new ValidationError('Request body must be a JSON object.');
      }

      const body = req.body as Record<string, unknown>;
      for (const forbiddenKey of FORBIDDEN_CLIENT_IDENTITY_FIELDS) {
        if (forbiddenKey in body) {
          throw new ForbiddenError(
            `Client-controlled "${forbiddenKey}" is forbidden. Identities are defined strictly on the server.`,
          );
        }
      }

      const profileId = typeof body.profileId === 'string' ? body.profileId.trim() : '';
      if (!profileId) {
        throw new ValidationError('profileId is required.', { field: 'profileId' });
      }

      const issued = localAuthService.issueSession(profileId, config);
      auditService.record({
        organizationId: issued.claims.organizationId,
        divisionScope: 'all',
        actorId: issued.claims.uid,
        actorRole: issued.claims.role,
        actorType: 'human',
        action: 'auth.local.login_succeeded',
        resourceType: 'auth',
        resourceId: issued.claims.uid,
        newStateSummary: `authMode=${LOCAL_DEV_AUTH_MODE}, role=${issued.claims.role}`,
        outcome: 'success',
        requestId,
        correlationId,
        source: 'API',
        metadata: {
          authMode: LOCAL_DEV_AUTH_MODE,
          role: issued.claims.role,
        },
      });

      res.status(200).json({
        status: 'ok',
        authMode: LOCAL_DEV_AUTH_MODE,
        token: issued.token,
        expiresAt: issued.expiresAt,
        user: {
          uid: issued.claims.uid,
          email: issued.claims.email ?? null,
          emailVerified: issued.claims.emailVerified,
          displayName: issued.claims.displayName ?? issued.claims.uid,
          organizationId: issued.claims.organizationId,
          role: issued.claims.role,
          allowedDivisions: issued.claims.allowedDivisions,
          accountStatus: issued.claims.accountStatus,
          authMode: LOCAL_DEV_AUTH_MODE,
          sessionLabel: LOCAL_DEV_AUTH_MODE,
          permissions: issued.permissions,
        },
      });
    } catch (err) {
      if (!(err instanceof NotFoundError)) {
        const cfg = loadBackendConfig();
        const isDenied = err instanceof ForbiddenError;
        auditService.recordBestEffort({
          organizationId: cfg.organizationId,
          divisionScope: 'all',
          actorId: 'unauthenticated',
          actorRole: 'analyst',
          actorType: 'system',
          action: isDenied ? 'auth.local.login_denied' : 'auth.local.login_failed',
          resourceType: 'auth',
          outcome: isDenied ? 'denied' : 'failed',
          reason: err instanceof Error ? err.message : 'Local login failed.',
          requestId,
          correlationId,
          source: 'API',
        });
        req.auditRecorded = true;
      }
      next(err);
    }
  });

  router.post('/auth/local/logout', (req: Request, res: Response, next: NextFunction) => {
    const { requestId, correlationId } = getRequestCorrelation(req);
    try {
      const config = assertLocalDevAuthActive(req);
      const rawAuth = req.header('authorization');
      if (rawAuth) {
        const match = /^Bearer\s+(.+)$/i.exec(rawAuth.trim());
        const token = match?.[1]?.trim();
        if (token && token.startsWith(LOCAL_DEV_TOKEN_PREFIX)) {
          let actorId = 'local_dev_session';
          let actorRole: 'owner' | 'ceo' | 'department_lead' | 'manager' | 'employee' | 'analyst' =
            'analyst';
          try {
            const claims = localAuthService.verifySessionToken(token, config);
            actorId = claims.uid;
            actorRole = claims.role;
          } catch {
            // Revoke regardless
          }
          localAuthService.revokeSessionToken(token);
          auditService.recordBestEffort({
            organizationId: config.organizationId,
            divisionScope: 'all',
            actorId,
            actorRole,
            actorType: 'human',
            action: 'auth.local.logout',
            resourceType: 'auth',
            resourceId: actorId,
            outcome: 'success',
            requestId,
            correlationId,
            source: 'API',
            metadata: { authMode: LOCAL_DEV_AUTH_MODE },
          });
        }
      }
      res.status(200).json({ status: 'ok', authMode: LOCAL_DEV_AUTH_MODE });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
