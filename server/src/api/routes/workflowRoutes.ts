import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  approveWorkflowPlan,
  cancelWorkflowPlan,
  createWorkflowDraft,
  generateWorkflowDraft,
  getWorkflowAnalytics,
  getWorkflowDependencies,
  getWorkflowDetail,
  getWorkflowProgress,
  listPendingWorkflowApprovals,
  listWorkflows,
  listWorkflowTemplates,
  rejectWorkflowPlan,
  requestWorkflowChanges,
  submitWorkflowForApproval,
  updateWorkflowDraft,
} from '../../services/workflowService';
import {
  validateCreateWorkflowBody,
  validateGenerateWorkflowBody,
  validatePatchWorkflowBody,
  validateWorkflowActionBody,
  validateWorkflowIdParam,
  validateWorkflowQuery,
} from '../middleware/validateWorkflowRequest';

export const workflowRouter = Router();

const META = {
  mode: 'DEMO_WORKFLOW' as const,
  executionEnabled: false as const,
  executionStatus: 'NOT_EXECUTED' as const,
  approvalRequired: true as const,
};

// Static routes MUST be registered before /workflows/:workflowId
workflowRouter.get(
  '/workflows/templates',
  validateWorkflowQuery,
  (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = listWorkflowTemplates(req.authContext!, req.validatedWorkflowScope ?? 'all');
      res.status(200).json({ ...META, count: data.length, data });
    } catch (err) {
      next(err);
    }
  },
);

workflowRouter.get(
  '/workflows/analytics',
  validateWorkflowQuery,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await getWorkflowAnalytics(req.authContext!, req.validatedWorkflowScope ?? 'all');
      res.status(200).json(data);
    } catch (err) {
      next(err);
    }
  },
);

workflowRouter.get(
  '/workflows/approvals/pending',
  validateWorkflowQuery,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await listPendingWorkflowApprovals(
        req.authContext!,
        req.validatedWorkflowScope ?? 'all',
      );
      res.status(200).json({ ...META, count: data.length, data });
    } catch (err) {
      next(err);
    }
  },
);

workflowRouter.post(
  '/workflows/generate',
  validateGenerateWorkflowBody,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const workflow = await generateWorkflowDraft({
        requestId: req.requestId ?? 'req_unknown',
        authContext: req.authContext!,
        input: req.validatedGenerateWorkflow!,
      });
      res.status(201).json({ ...META, data: workflow });
    } catch (err) {
      next(err);
    }
  },
);

workflowRouter.get(
  '/workflows',
  validateWorkflowQuery,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await listWorkflows(
        req.authContext!,
        req.validatedWorkflowScope ?? 'all',
        req.validatedWorkflowStatusFilter,
      );
      res.status(200).json({ ...META, count: data.length, data });
    } catch (err) {
      next(err);
    }
  },
);

workflowRouter.post(
  '/workflows',
  validateCreateWorkflowBody,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const workflow = await createWorkflowDraft({
        requestId: req.requestId ?? 'req_unknown',
        authContext: req.authContext!,
        input: req.validatedCreateWorkflow!,
      });
      res.status(201).json({ ...META, data: workflow });
    } catch (err) {
      next(err);
    }
  },
);

workflowRouter.get(
  '/workflows/:workflowId',
  validateWorkflowIdParam,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await getWorkflowDetail(
        req.authContext!,
        req.validatedWorkflowId!,
        req.validatedWorkflowScope ?? 'all',
      );
      res.status(200).json({ ...META, data });
    } catch (err) {
      next(err);
    }
  },
);

workflowRouter.patch(
  '/workflows/:workflowId',
  validatePatchWorkflowBody,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await updateWorkflowDraft({
        requestId: req.requestId ?? 'req_unknown',
        authContext: req.authContext!,
        workflowId: req.validatedWorkflowId!,
        divisionScope: req.validatedWorkflowScope ?? 'all',
        patch: req.validatedPatchWorkflow!,
      });
      res.status(200).json({ ...META, data });
    } catch (err) {
      next(err);
    }
  },
);

workflowRouter.post(
  '/workflows/:workflowId/submit',
  validateWorkflowActionBody,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await submitWorkflowForApproval({
        requestId: req.requestId ?? 'req_unknown',
        authContext: req.authContext!,
        workflowId: req.validatedWorkflowId!,
        divisionScope: req.validatedWorkflowScope ?? 'all',
        comments: req.validatedWorkflowComment,
      });
      res.status(200).json({ ...META, data });
    } catch (err) {
      next(err);
    }
  },
);

workflowRouter.post(
  '/workflows/:workflowId/approve',
  validateWorkflowActionBody,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await approveWorkflowPlan({
        requestId: req.requestId ?? 'req_unknown',
        authContext: req.authContext!,
        workflowId: req.validatedWorkflowId!,
        divisionScope: req.validatedWorkflowScope ?? 'all',
        comments: req.validatedWorkflowComment,
      });
      res.status(200).json({ ...META, data });
    } catch (err) {
      next(err);
    }
  },
);

workflowRouter.post(
  '/workflows/:workflowId/reject',
  validateWorkflowActionBody,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await rejectWorkflowPlan({
        requestId: req.requestId ?? 'req_unknown',
        authContext: req.authContext!,
        workflowId: req.validatedWorkflowId!,
        divisionScope: req.validatedWorkflowScope ?? 'all',
        comments: req.validatedWorkflowComment,
      });
      res.status(200).json({ ...META, data });
    } catch (err) {
      next(err);
    }
  },
);

workflowRouter.post(
  '/workflows/:workflowId/request-changes',
  validateWorkflowActionBody,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await requestWorkflowChanges({
        requestId: req.requestId ?? 'req_unknown',
        authContext: req.authContext!,
        workflowId: req.validatedWorkflowId!,
        divisionScope: req.validatedWorkflowScope ?? 'all',
        comments: req.validatedWorkflowComment,
      });
      res.status(200).json({ ...META, data });
    } catch (err) {
      next(err);
    }
  },
);

workflowRouter.post(
  '/workflows/:workflowId/cancel',
  validateWorkflowActionBody,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await cancelWorkflowPlan({
        requestId: req.requestId ?? 'req_unknown',
        authContext: req.authContext!,
        workflowId: req.validatedWorkflowId!,
        divisionScope: req.validatedWorkflowScope ?? 'all',
        comments: req.validatedWorkflowComment,
      });
      res.status(200).json({ ...META, data });
    } catch (err) {
      next(err);
    }
  },
);

workflowRouter.get(
  '/workflows/:workflowId/progress',
  validateWorkflowIdParam,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await getWorkflowProgress(
        req.authContext!,
        req.validatedWorkflowId!,
        req.validatedWorkflowScope ?? 'all',
      );
      res.status(200).json(data);
    } catch (err) {
      next(err);
    }
  },
);

workflowRouter.get(
  '/workflows/:workflowId/dependencies',
  validateWorkflowIdParam,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await getWorkflowDependencies(
        req.authContext!,
        req.validatedWorkflowId!,
        req.validatedWorkflowScope ?? 'all',
      );
      res.status(200).json({ ...META, data });
    } catch (err) {
      next(err);
    }
  },
);
