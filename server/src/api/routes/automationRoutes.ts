import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  approveAutomationForCaller,
  createAutomationForCaller,
  disableAutomationForCaller,
  getAutomationForCaller,
  getAutomationHistoryForCaller,
  listAutomationsForCaller,
  pauseAutomationForCaller,
  runAutomationDryRunForCaller,
  submitAutomationForCaller,
  updateAutomationForCaller,
} from '../../services/integrationAutomationService';
import { ValidationError } from '../../utils/errors';

export const automationRouter = Router();

automationRouter.get('/automations', (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = listAutomationsForCaller({
      auth: req.authContext!,
      divisionScope: req.query.divisionScope,
    });
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

automationRouter.post('/automations', (req: Request, res: Response, next: NextFunction) => {
  try {
    const created = createAutomationForCaller({
      auth: req.authContext!,
      requestId: req.requestId ?? 'req_unknown',
      body: req.body,
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

automationRouter.get(
  '/automations/:automationId',
  (req: Request, res: Response, next: NextFunction) => {
    try {
      const automationId = String(req.params.automationId || '').trim();
      if (!automationId) throw new ValidationError('automationId is required.');
      const def = getAutomationForCaller({ auth: req.authContext!, automationId });
      res.status(200).json(def);
    } catch (err) {
      next(err);
    }
  },
);

automationRouter.patch(
  '/automations/:automationId',
  (req: Request, res: Response, next: NextFunction) => {
    try {
      const automationId = String(req.params.automationId || '').trim();
      if (!automationId) throw new ValidationError('automationId is required.');
      const updated = updateAutomationForCaller({
        auth: req.authContext!,
        requestId: req.requestId ?? 'req_unknown',
        automationId,
        body: req.body,
      });
      res.status(200).json(updated);
    } catch (err) {
      next(err);
    }
  },
);

automationRouter.post(
  '/automations/:automationId/submit',
  (req: Request, res: Response, next: NextFunction) => {
    try {
      const automationId = String(req.params.automationId || '').trim();
      const comment =
        typeof req.body?.comment === 'string' ? req.body.comment : undefined;
      const updated = submitAutomationForCaller({
        auth: req.authContext!,
        requestId: req.requestId ?? 'req_unknown',
        automationId,
        comment,
      });
      res.status(200).json(updated);
    } catch (err) {
      next(err);
    }
  },
);

automationRouter.post(
  '/automations/:automationId/approve',
  (req: Request, res: Response, next: NextFunction) => {
    try {
      const automationId = String(req.params.automationId || '').trim();
      const body = (req.body ?? {}) as {
        comment?: unknown;
        activate?: unknown;
        actorType?: unknown;
      };
      const updated = approveAutomationForCaller({
        auth: req.authContext!,
        requestId: req.requestId ?? 'req_unknown',
        automationId,
        comment: typeof body.comment === 'string' ? body.comment : undefined,
        activate: body.activate === true,
        actorType: body.actorType === 'AI' ? 'AI' : 'human',
      });
      res.status(200).json(updated);
    } catch (err) {
      next(err);
    }
  },
);

automationRouter.post(
  '/automations/:automationId/pause',
  (req: Request, res: Response, next: NextFunction) => {
    try {
      const automationId = String(req.params.automationId || '').trim();
      const comment =
        typeof req.body?.comment === 'string' ? req.body.comment : undefined;
      const updated = pauseAutomationForCaller({
        auth: req.authContext!,
        requestId: req.requestId ?? 'req_unknown',
        automationId,
        comment,
      });
      res.status(200).json(updated);
    } catch (err) {
      next(err);
    }
  },
);

automationRouter.post(
  '/automations/:automationId/disable',
  (req: Request, res: Response, next: NextFunction) => {
    try {
      const automationId = String(req.params.automationId || '').trim();
      const comment =
        typeof req.body?.comment === 'string' ? req.body.comment : undefined;
      const updated = disableAutomationForCaller({
        auth: req.authContext!,
        requestId: req.requestId ?? 'req_unknown',
        automationId,
        comment,
      });
      res.status(200).json(updated);
    } catch (err) {
      next(err);
    }
  },
);

automationRouter.post(
  '/automations/:automationId/dry-run',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const automationId = String(req.params.automationId || '').trim();
      const body = (req.body ?? {}) as {
        triggerContext?: Record<string, unknown>;
        humanApprovedForRun?: unknown;
      };
      const execution = await runAutomationDryRunForCaller({
        auth: req.authContext!,
        requestId: req.requestId ?? 'req_unknown',
        automationId,
        triggerContext: body.triggerContext,
        humanApprovedForRun: body.humanApprovedForRun === true,
      });
      res.status(200).json(execution);
    } catch (err) {
      next(err);
    }
  },
);

automationRouter.get(
  '/automations/:automationId/history',
  (req: Request, res: Response, next: NextFunction) => {
    try {
      const automationId = String(req.params.automationId || '').trim();
      const limitRaw = Number(req.query.limit);
      const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? limitRaw : 25;
      const history = getAutomationHistoryForCaller({
        auth: req.authContext!,
        automationId,
        limit,
      });
      res.status(200).json(history);
    } catch (err) {
      next(err);
    }
  },
);
