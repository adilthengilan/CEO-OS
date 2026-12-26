import { Router, type NextFunction, type Request, type Response } from 'express';
import { auditService, getRequestCorrelation } from '../../core/audit/auditService';
import { assertPermission } from '../../core/permissions/rbacPolicy';
import { companyDataService } from '../../services/companyDataService';
import { NotFoundError } from '../../utils/errors';
import {
  buildValidatedQueryContext,
  validateCreateGoalDemoBody,
  validateCreateTaskDemoBody,
  validateResourceId,
  validateUpdateGoalDemoBody,
  validateUpdateTaskDemoBody,
} from '../middleware/validateDataRequest';

export const companyDataRouter = Router();

function sendDemoList<T>(
  res: Response,
  data: readonly T[],
  meta: {
    organizationId: string;
    divisionScope: string;
    resource: string;
  },
): void {
  res.status(200).json({
    mode: 'DEMO_MODE',
    persistent: false,
    resource: meta.resource,
    organizationId: meta.organizationId,
    divisionScope: meta.divisionScope,
    count: data.length,
    data,
  });
}

function registerListRoute<T>(
  path: string,
  resource: string,
  loader: (ctx: ReturnType<typeof buildValidatedQueryContext>) => Promise<T[]>,
): void {
  companyDataRouter.get(path, async (req: Request, res: Response, next: NextFunction) => {
    try {
      assertPermission(req.authContext!, 'workspace:read');
      const ctx = buildValidatedQueryContext(req);
      const data = await loader(ctx);
      sendDemoList(res, data, {
        organizationId: ctx.organizationId,
        divisionScope: ctx.divisionScope ?? 'all',
        resource,
      });
    } catch (err) {
      next(err);
    }
  });
}

// 12 Validated Core Company Data Endpoints (DEMO MODE — in-memory seed data)
registerListRoute('/organizations', 'organizations', (ctx) =>
  companyDataService.repositories.organizations.list(ctx),
);
registerListRoute('/divisions', 'divisions', (ctx) =>
  companyDataService.repositories.divisions.list(ctx),
);
registerListRoute('/departments', 'departments', (ctx) =>
  companyDataService.repositories.departments.list(ctx),
);
registerListRoute('/agents', 'agents', (ctx) => companyDataService.repositories.agents.list(ctx));
registerListRoute('/goals', 'goals', (ctx) => companyDataService.repositories.goals.list(ctx));
registerListRoute('/tasks', 'tasks', (ctx) => companyDataService.repositories.tasks.list(ctx));
registerListRoute('/clients', 'clients', (ctx) =>
  companyDataService.repositories.clients.list(ctx),
);
registerListRoute('/leads', 'leads', (ctx) => companyDataService.repositories.leads.list(ctx));
registerListRoute('/deals', 'deals', (ctx) => companyDataService.repositories.deals.list(ctx));
registerListRoute('/approvals', 'approvals', (ctx) =>
  companyDataService.repositories.approvals.list(ctx),
);
registerListRoute('/decisions', 'decisions', (ctx) =>
  companyDataService.repositories.decisions.list(ctx),
);
registerListRoute('/kpis', 'kpis', (ctx) => companyDataService.repositories.kpis.list(ctx));

// Consolidated integer-fils revenue breakdown preserving per-division attribution
companyDataRouter.get(
  '/revenue/summary',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      assertPermission(req.authContext!, 'workspace:read');
      const ctx = buildValidatedQueryContext(req);
      const summary = await companyDataService.getRevenueSummary(ctx);
      res.status(200).json({
        mode: 'DEMO_MODE',
        persistent: false,
        note: 'Planning targets are illustrative targets, not actual revenue. All monetary math uses integer fils (1 AED = 100 fils).',
        data: summary,
      });
    } catch (err) {
      next(err);
    }
  },
);

// Explicit DEMO MODE task create/update endpoints (non-persistent in-memory only)
companyDataRouter.post('/tasks', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const auth = req.authContext!;
    const { requestId, correlationId } = getRequestCorrelation(req);
    assertPermission(auth, 'task:mutate');
    const ctx = buildValidatedQueryContext(req);
    const input = validateCreateTaskDemoBody(req.body, auth.allowedDivisions);
    const created = await companyDataService.createTaskDemo(input, ctx, auth.actorId);

    auditService.record({
      requestId,
      correlationId,
      organizationId: auth.organizationId,
      divisionScope: input.divisionId === 'shared' ? 'all' : input.divisionId,
      actorId: auth.actorId,
      actorRole: auth.role,
      actorType: 'human',
      action: 'task.created',
      resourceType: 'task',
      resourceId: created.id,
      newStateSummary: `status=${created.status}, assignee=${created.assigneeName}, priority=${created.priority}`,
      outcome: 'success',
      source: 'API',
      metadata: { taskId: created.id, departmentKey: created.departmentKey, persistent: false },
    });

    res.status(201).json({
      mode: 'DEMO_MODE',
      persistent: false,
      message: 'Task created in volatile DEMO MODE memory only (not saved to an external database).',
      data: created,
    });
  } catch (err) {
    next(err);
  }
});

companyDataRouter.patch('/tasks/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const auth = req.authContext!;
    const { requestId, correlationId } = getRequestCorrelation(req);
    assertPermission(auth, 'task:mutate');
    const ctx = buildValidatedQueryContext(req);
    const id = validateResourceId(req.params.id);
    const patch = validateUpdateTaskDemoBody(req.body, auth.allowedDivisions);

    const existingList = await companyDataService.repositories.tasks.list(ctx);
    const previous = existingList.find((t) => t.id === id);

    const updated = await companyDataService.updateTaskDemo(id, patch, ctx);
    if (!updated) {
      throw new NotFoundError(`Task "${id}" not found in authorized scope.`);
    }

    const statusChanged =
      patch.status !== undefined && previous && patch.status !== previous.status;
    const assigneeChanged =
      patch.assigneeName !== undefined && previous && patch.assigneeName !== previous.assigneeName;
    const action = statusChanged
      ? 'task.status_changed'
      : assigneeChanged
        ? 'task.assigned'
        : 'task.updated';

    auditService.record({
      requestId,
      correlationId,
      organizationId: auth.organizationId,
      divisionScope: updated.divisionId === 'shared' ? 'all' : updated.divisionId,
      actorId: auth.actorId,
      actorRole: auth.role,
      actorType: 'human',
      action,
      resourceType: 'task',
      resourceId: updated.id,
      previousStateSummary: previous
        ? `status=${previous.status}, assignee=${previous.assigneeName}, priority=${previous.priority}`
        : undefined,
      newStateSummary: `status=${updated.status}, assignee=${updated.assigneeName}, priority=${updated.priority}`,
      outcome: 'success',
      source: 'API',
      metadata: { taskId: updated.id, persistent: false },
    });

    res.status(200).json({
      mode: 'DEMO_MODE',
      persistent: false,
      message: 'Task updated in volatile DEMO MODE memory only (not saved to an external database).',
      data: updated,
    });
  } catch (err) {
    next(err);
  }
});

// Explicit DEMO MODE goal create/update endpoints (non-persistent in-memory only)
companyDataRouter.post('/goals', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const auth = req.authContext!;
    const { requestId, correlationId } = getRequestCorrelation(req);
    assertPermission(auth, 'strategy:mutate');
    const ctx = buildValidatedQueryContext(req);
    const input = validateCreateGoalDemoBody(req.body, auth.allowedDivisions);
    const created = await companyDataService.createGoalDemo(input, ctx, auth.actorId);

    auditService.record({
      requestId,
      correlationId,
      organizationId: auth.organizationId,
      divisionScope: input.divisionId === 'shared' ? 'all' : input.divisionId,
      actorId: auth.actorId,
      actorRole: auth.role,
      actorType: 'human',
      action: 'goal.created',
      resourceType: 'goal',
      resourceId: created.id,
      newStateSummary: `horizon=${created.horizon}, status=${created.status}`,
      outcome: 'success',
      source: 'API',
      metadata: { goalId: created.id, horizon: created.horizon, persistent: false },
    });

    res.status(201).json({
      mode: 'DEMO_MODE',
      persistent: false,
      message: 'Goal created in volatile DEMO MODE memory only (not saved to an external database).',
      data: created,
    });
  } catch (err) {
    next(err);
  }
});

companyDataRouter.patch('/goals/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const auth = req.authContext!;
    const { requestId, correlationId } = getRequestCorrelation(req);
    assertPermission(auth, 'strategy:mutate');
    const ctx = buildValidatedQueryContext(req);
    const id = validateResourceId(req.params.id);
    const patch = validateUpdateGoalDemoBody(req.body);

    const existingList = await companyDataService.repositories.goals.list(ctx);
    const previous = existingList.find((g) => g.id === id);

    const updated = await companyDataService.updateGoalDemo(id, patch, ctx);
    if (!updated) {
      throw new NotFoundError(`Goal "${id}" not found in authorized scope.`);
    }

    auditService.record({
      requestId,
      correlationId,
      organizationId: auth.organizationId,
      divisionScope: updated.divisionId === 'shared' ? 'all' : updated.divisionId,
      actorId: auth.actorId,
      actorRole: auth.role,
      actorType: 'human',
      action: 'goal.updated',
      resourceType: 'goal',
      resourceId: updated.id,
      previousStateSummary: previous ? `status=${previous.status}` : undefined,
      newStateSummary: `status=${updated.status}`,
      outcome: 'success',
      source: 'API',
      metadata: { goalId: updated.id, persistent: false },
    });

    res.status(200).json({
      mode: 'DEMO_MODE',
      persistent: false,
      message: 'Goal updated in volatile DEMO MODE memory only (not saved to an external database).',
      data: updated,
    });
  } catch (err) {
    next(err);
  }
});
