import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  cancelAIJobForCaller,
  createExecutiveBriefingJob,
  getAIJobForCaller,
  listAIJobsForCaller,
} from '../../services/workforceService';
import { ValidationError } from '../../utils/errors';
import { validateBriefingRequest } from '../middleware/validateWorkforceRequest';

export const aiJobRouter = Router();

/**
 * POST /api/ai/jobs/briefing
 * Creates a managed in-memory multi-agent briefing job with bounded concurrency,
 * per-agent progress tracking, and safe cancellation support.
 */
aiJobRouter.post(
  '/ai/jobs/briefing',
  validateBriefingRequest,
  (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.validatedBriefingBody!;
      const rawConcurrency = (req.body as { concurrency?: unknown } | undefined)?.concurrency;
      let concurrency: number | undefined;
      if (rawConcurrency !== undefined) {
        if (
          typeof rawConcurrency !== 'number' ||
          !Number.isInteger(rawConcurrency) ||
          rawConcurrency < 1 ||
          rawConcurrency > 4
        ) {
          throw new ValidationError('concurrency must be an integer between 1 and 4.', {
            field: 'concurrency',
          });
        }
        concurrency = rawConcurrency;
      }

      const job = createExecutiveBriefingJob({
        requestId: req.requestId ?? 'req_unknown',
        authContext: req.authContext!,
        divisionScope: body.divisionScope,
        prompt: body.prompt,
        agentIds: body.agentIds,
        concurrency,
      });

      res.status(202).json(job);
    } catch (err) {
      next(err);
    }
  },
);

/**
 * GET /api/ai/jobs
 * Lists runtime in-memory AI jobs within caller's organization and authorized divisions.
 */
aiJobRouter.get('/ai/jobs', (req: Request, res: Response, next: NextFunction) => {
  try {
    const jobs = listAIJobsForCaller(req.authContext!);
    res.status(200).json({
      storageMode: 'IN_MEMORY_RUNTIME_DEMO',
      count: jobs.length,
      data: jobs,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/ai/jobs/:jobId
 * Returns job status, progress, per-agent outcomes, and preserved partial/completed results.
 */
aiJobRouter.get('/ai/jobs/:jobId', (req: Request, res: Response, next: NextFunction) => {
  try {
    const jobId = String(req.params.jobId || '').trim();
    if (!jobId) {
      throw new ValidationError('jobId is required.', { field: 'jobId' });
    }
    const job = getAIJobForCaller(req.authContext!, jobId);
    res.status(200).json(job);
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/ai/jobs/:jobId/cancel
 * Safely cancels a queued or running briefing job while preserving completed agent results.
 */
aiJobRouter.post('/ai/jobs/:jobId/cancel', (req: Request, res: Response, next: NextFunction) => {
  try {
    const jobId = String(req.params.jobId || '').trim();
    if (!jobId) {
      throw new ValidationError('jobId is required.', { field: 'jobId' });
    }
    const job = cancelAIJobForCaller(req.authContext!, jobId, req.requestId ?? 'req_unknown');
    res.status(200).json(job);
  } catch (err) {
    next(err);
  }
});
