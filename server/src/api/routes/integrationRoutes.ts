import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  getIntegrationCapabilitiesForCaller,
  getIntegrationDetailForCaller,
  getIntegrationStatusForCaller,
  listIntegrationsForCaller,
  simulateInboundWebhookForCaller,
  testIntegrationConnectionForCaller,
} from '../../services/integrationAutomationService';
import { ValidationError } from '../../utils/errors';

export const integrationRouter = Router();

/**
 * GET /api/integrations/status
 * Registered BEFORE /integrations/:providerId to prevent route shadowing.
 */
integrationRouter.get(
  '/integrations/status',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const summary = await getIntegrationStatusForCaller({
        auth: req.authContext!,
        divisionScope: req.query.divisionScope,
      });
      res.status(200).json(summary);
    } catch (err) {
      next(err);
    }
  },
);

/**
 * GET /api/integrations
 */
integrationRouter.get(
  '/integrations',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await listIntegrationsForCaller({
        auth: req.authContext!,
        divisionScope: req.query.divisionScope,
        category: req.query.category,
        requestId: req.requestId ?? 'req_unknown',
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  },
);

/**
 * POST /api/integrations/webhooks/simulate
 * Authenticated local simulation endpoint — never mutates company data.
 */
integrationRouter.post(
  '/integrations/webhooks/simulate',
  (req: Request, res: Response, next: NextFunction) => {
    try {
      const body =
        req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? (req.body as Record<string, unknown>)
          : {};
      const result = simulateInboundWebhookForCaller({
        auth: req.authContext!,
        requestId: req.requestId ?? 'req_unknown',
        body,
      });
      res.status(result.accepted ? 200 : 400).json(result);
    } catch (err) {
      next(err);
    }
  },
);

/**
 * GET /api/integrations/:providerId
 */
integrationRouter.get(
  '/integrations/:providerId',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const providerId = String(req.params.providerId || '').trim();
      if (!providerId) {
        throw new ValidationError('providerId is required.');
      }
      const detail = await getIntegrationDetailForCaller({
        auth: req.authContext!,
        providerId,
        divisionScope: req.query.divisionScope,
        requestId: req.requestId ?? 'req_unknown',
      });
      res.status(200).json(detail);
    } catch (err) {
      next(err);
    }
  },
);

/**
 * GET /api/integrations/:providerId/capabilities
 */
integrationRouter.get(
  '/integrations/:providerId/capabilities',
  (req: Request, res: Response, next: NextFunction) => {
    try {
      const providerId = String(req.params.providerId || '').trim();
      if (!providerId) {
        throw new ValidationError('providerId is required.');
      }
      const caps = getIntegrationCapabilitiesForCaller({
        auth: req.authContext!,
        providerId,
        divisionScope: req.query.divisionScope,
      });
      res.status(200).json(caps);
    } catch (err) {
      next(err);
    }
  },
);

/**
 * POST /api/integrations/:providerId/test
 * Runs a strictly SIMULATED sandbox health check with zero external network calls.
 */
integrationRouter.post(
  '/integrations/:providerId/test',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const providerId = String(req.params.providerId || '').trim();
      if (!providerId) {
        throw new ValidationError('providerId is required.');
      }
      const divisionScope = (req.body as { divisionScope?: unknown } | undefined)?.divisionScope;
      const report = await testIntegrationConnectionForCaller({
        auth: req.authContext!,
        providerId,
        divisionScope,
        requestId: req.requestId ?? 'req_unknown',
      });
      res.status(200).json(report);
    } catch (err) {
      next(err);
    }
  },
);
