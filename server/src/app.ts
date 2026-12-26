import express, { type Express } from 'express';
import {
  createAuthBoundaryMiddleware,
  requireVerifiedAuth,
} from './api/middleware/authBoundary';
import { apiRateLimitMiddleware } from './api/middleware/apiRateLimit';
import { apiNotFoundHandler, errorHandler } from './api/middleware/errorHandler';
import { requestIdMiddleware } from './api/middleware/requestId';
import { securityHeadersMiddleware } from './api/middleware/securityHeaders';
import { aiJobRouter } from './api/routes/aiJobRoutes';
import { aiStatusRouter } from './api/routes/aiStatusRoutes';
import { architectureRouter } from './api/routes/architectureRoutes';
import { auditRouter } from './api/routes/auditRoutes';
import { authRouter, createLocalAuthRouter } from './api/routes/authRoutes';
import { automationRouter } from './api/routes/automationRoutes';
import { companyDataRouter } from './api/routes/companyDataRoutes';
import { healthRouter } from './api/routes/healthRoutes';
import { integrationRouter } from './api/routes/integrationRoutes';
import { intelligenceRouter } from './api/routes/intelligenceRoutes';
import { workflowRouter } from './api/routes/workflowRoutes';
import { workforceRouter } from './api/routes/workforceRoutes';
import type { TokenVerifier } from './core/auth/firebaseTokenVerifier';
import type { LocalDevAuthService } from './core/auth/localDevAuth';

export interface MountApiOptions {
  readonly tokenVerifier?: TokenVerifier;
  readonly localAuthService?: LocalDevAuthService;
}

/**
 * Mounts the CEO OS API middleware and routes on /api without intercepting
 * frontend SPA routes. Shared by both the standalone backend entrypoint and
 * the unified port-3000 preview server.
 */
export function mountApiLayer(app: Express, options: MountApiOptions = {}): void {
  app.disable('x-powered-by');
  app.use('/api', requestIdMiddleware);
  app.use('/api', securityHeadersMiddleware);
  app.use('/api', apiRateLimitMiddleware);
  app.use('/api', express.json({ limit: '1mb' }));
  app.use('/api', createAuthBoundaryMiddleware(options.tokenVerifier, options.localAuthService));

  // Public non-secret health readiness probe
  app.use('/api', healthRouter);

  // Opt-in safe local development auth (returns 404 unless NODE_ENV=development + LOCAL_AUTH_ENABLED=true)
  app.use('/api', createLocalAuthRouter(options.localAuthService));

  // Authenticated & verified identity routes (fail closed with HTTP 401/403)
  app.use('/api', requireVerifiedAuth, authRouter);
  app.use('/api', requireVerifiedAuth, aiStatusRouter);
  app.use('/api', requireVerifiedAuth, aiJobRouter);
  app.use('/api', requireVerifiedAuth, architectureRouter);
  app.use('/api', requireVerifiedAuth, auditRouter);
  app.use('/api', requireVerifiedAuth, intelligenceRouter);
  app.use('/api', requireVerifiedAuth, workforceRouter);
  app.use('/api', requireVerifiedAuth, workflowRouter);
  app.use('/api', requireVerifiedAuth, integrationRouter);
  app.use('/api', requireVerifiedAuth, automationRouter);
  app.use('/api', requireVerifiedAuth, companyDataRouter);

  // Unknown /api/* routes return standardized JSON 404 envelope
  app.use('/api', apiNotFoundHandler);
  // Consistent error envelope for all /api/* errors
  app.use('/api', errorHandler);
}

/**
 * Standalone Express application for running the backend independently from Vite.
 */
export function createApiApp(options: MountApiOptions = {}): Express {
  const app = express();
  mountApiLayer(app, options);
  app.use(errorHandler);
  return app;
}
