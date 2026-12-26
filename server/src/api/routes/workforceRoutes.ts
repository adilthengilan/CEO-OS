import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  consultExecutiveAgent,
  getExecutiveAgentProfile,
  listExecutiveAgents,
  requestExecutiveBriefing,
} from '../../services/workforceService';
import {
  validateAgentIdParam,
  validateAnalyzeRequest,
  validateBriefingRequest,
  validateConsultRequest,
  validateListAgentsQuery,
} from '../middleware/validateWorkforceRequest';

export const workforceRouter = Router();

/**
 * GET /api/workforce/agents
 * Lists all planning-only executive AI advisor definitions within authorized division scope.
 */
workforceRouter.get(
  '/workforce/agents',
  validateListAgentsQuery,
  (req: Request, res: Response, next: NextFunction) => {
    try {
      const authContext = req.authContext!;
      const divisionScope = req.validatedWorkforceDivisionScope ?? 'all';
      const data = listExecutiveAgents(authContext, divisionScope);
      res.status(200).json({
        mode: 'DEMO_AI',
        executionStatus: 'NOT_EXECUTED',
        approvalRequired: true,
        divisionScope,
        count: data.length,
        data,
      });
    } catch (err) {
      next(err);
    }
  },
);

/**
 * GET /api/workforce/agents/:agentId
 * Returns the full specification, KPI definitions, scope, and safety boundaries for one agent.
 */
workforceRouter.get(
  '/workforce/agents/:agentId',
  validateAgentIdParam,
  (req: Request, res: Response, next: NextFunction) => {
    try {
      const authContext = req.authContext!;
      const agentId = req.validatedAgentIdParam!;
      const data = getExecutiveAgentProfile(authContext, agentId);
      res.status(200).json({
        mode: 'DEMO_AI',
        executionStatus: 'NOT_EXECUTED',
        approvalRequired: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  },
);

/**
 * POST /api/workforce/consult
 * Submits a scoped executive question to a specialist AI advisor in planning-only DEMO_AI mode.
 */
workforceRouter.post(
  '/workforce/consult',
  validateConsultRequest,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.validatedConsultBody!;
      const authContext = req.authContext!;
      const requestId = req.requestId ?? 'req_unknown';
      const response = await consultExecutiveAgent({
        requestId,
        authContext,
        agentId: body.agentId,
        prompt: body.prompt,
        divisionScope: body.divisionScope,
      });
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  },
);

/**
 * POST /api/workforce/briefing
 * Synthesizes a consolidated CEO executive briefing across authorized specialist advisors.
 */
workforceRouter.post(
  '/workforce/briefing',
  validateBriefingRequest,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.validatedBriefingBody!;
      const authContext = req.authContext!;
      const requestId = req.requestId ?? 'req_unknown';
      const response = await requestExecutiveBriefing({
        requestId,
        authContext,
        divisionScope: body.divisionScope,
        prompt: body.prompt,
        agentIds: body.agentIds,
      });
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  },
);

/**
 * POST /api/workforce/agents/:agentId/analyze
 * Runs a specialist diagnostic analysis using the agent's default analysis prompt if none is supplied.
 */
workforceRouter.post(
  '/workforce/agents/:agentId/analyze',
  validateAnalyzeRequest,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = req.validatedAnalyzeBody!;
      const authContext = req.authContext!;
      const requestId = req.requestId ?? 'req_unknown';
      const response = await consultExecutiveAgent({
        requestId,
        authContext,
        agentId: body.agentId,
        prompt:
          body.prompt ??
          `Run a structured executive diagnostic analysis covering your specialist KPIs, key risks, cross-department dependencies, and prioritized recommendations.`,
        divisionScope: body.divisionScope,
      });
      res.status(200).json(response);
    } catch (err) {
      next(err);
    }
  },
);
