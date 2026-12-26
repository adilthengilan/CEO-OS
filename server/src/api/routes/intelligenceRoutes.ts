import { Router, type NextFunction, type Request, type Response } from 'express';
import { IntelligenceRequestType } from '../../core/ai/types/intelligence';
import { processIntelligenceRequest } from '../../services/intelligenceService';
import { validateIntelligenceRequest } from '../middleware/validateRequest';

export const intelligenceRouter = Router();

/**
 * POST /api/intelligence/request
 * Phase 4 AI CEO Brain (DEMO_AI planning-only mode).
 * Validates input, enforces organization & division isolation, runs CEOBrain
 * with MockAIProvider, validates output schema, and always returns:
 *   mode = "DEMO_AI"
 *   executionStatus = "NOT_EXECUTED"
 *   approvalRequired = true
 */
intelligenceRouter.post(
  '/intelligence/request',
  validateIntelligenceRequest,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.validatedIntelligenceBody!;
      const authContext = req.authContext!;
      const requestId = req.requestId ?? 'req_unknown';

      const payload = await processIntelligenceRequest({
        requestId,
        authContext,
        requestType:
          (body.requestType as IntelligenceRequestType | undefined) ??
          IntelligenceRequestType.BusinessQuestion,
        prompt: body.prompt,
        divisionScope: body.divisionScope ?? 'all',
        departmentId: body.departmentId,
      });

      res.status(200).json(payload);
    } catch (err) {
      next(err);
    }
  },
);
