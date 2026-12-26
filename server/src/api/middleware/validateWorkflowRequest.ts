import type { NextFunction, Request, Response } from 'express';
import { normalizeDivisionId, normalizeDivisionScope } from '../../../../shared/domain/isolation';
import type { Department, DivisionAssignment, DivisionFilterScope } from '../../../../shared/domain/models';
import type { PatchWorkflowDraftInput } from '../../core/workflows/engine/WorkflowEngine';
import type { CreateManualWorkflowInput } from '../../core/workflows/engine/WorkflowPlanner';
import {
  WorkflowSourceType,
  WorkflowState,
  type WorkflowPriority,
} from '../../core/workflows/types/workflow';
import type {
  WorkflowTaskApprovalStatus,
  WorkflowTaskDependency,
  WorkflowTaskStatus,
} from '../../core/workflows/types/workflowTask';
import { ForbiddenError, ValidationError } from '../../utils/errors';

const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]{2,64}$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DEPARTMENTS = new Set<string>(['sales', 'marketing', 'operations', 'finance', 'technology']);
const PRIORITIES = new Set<string>(['critical', 'high', 'medium', 'low']);
const WORKFLOW_STATES = new Set<string>(Object.values(WorkflowState));
const SOURCE_TYPES = new Set<string>(Object.values(WorkflowSourceType));
const TASK_STATUSES = new Set<string>([
  'draft',
  'planned',
  'in_progress_demo',
  'blocked',
  'completed_demo',
]);
const TASK_APPROVAL_STATUSES = new Set<string>([
  'pending_review',
  'approved_plan',
  'changes_requested',
  'rejected',
]);

declare global {
  namespace Express {
    interface Request {
      validatedWorkflowId?: string;
      validatedWorkflowScope?: DivisionFilterScope;
      validatedWorkflowStatusFilter?: WorkflowState;
      validatedCreateWorkflow?: Omit<CreateManualWorkflowInput, 'organizationId' | 'createdBy'>;
      validatedPatchWorkflow?: PatchWorkflowDraftInput;
      validatedGenerateWorkflow?: {
        divisionScope: DivisionFilterScope;
        sourceType: WorkflowSourceType;
        templateId?: string;
        agentId?: string;
        prompt?: string;
        titleOverride?: string;
      };
      validatedWorkflowComment?: string;
    }
  }
}

function assertOrgMatch(req: Request, rawOrg: unknown): void {
  if (rawOrg === undefined) return;
  if (typeof rawOrg !== 'string' || !rawOrg.trim()) {
    throw new ValidationError('organizationId must be a non-empty string.', {
      field: 'organizationId',
    });
  }
  if (req.authContext && rawOrg.trim() !== req.authContext.organizationId) {
    throw new ForbiddenError('Cross-organization workflow access is denied.');
  }
}

function parseScope(raw: unknown): DivisionFilterScope {
  if (raw === undefined) return 'all';
  if (typeof raw !== 'string') {
    throw new ValidationError('divisionScope must be all, adziink, or tamkin_express.');
  }
  const normalized = normalizeDivisionScope(raw);
  if (!normalized) {
    throw new ValidationError('divisionScope must be all, adziink, or tamkin_express.');
  }
  return normalized;
}

function parseDivisionAssignment(raw: unknown): DivisionAssignment {
  if (raw === undefined || raw === 'shared') return 'shared';
  if (typeof raw !== 'string') {
    throw new ValidationError('divisionId must be adziink, tamkin_express, or shared.');
  }
  const normalized = normalizeDivisionId(raw);
  if (!normalized) {
    throw new ValidationError('divisionId must be adziink, tamkin_express, or shared.');
  }
  return normalized;
}

function parseObject(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ValidationError('Request body must be a JSON object.');
  }
  return raw as Record<string, unknown>;
}

function parseOptionalComment(body: Record<string, unknown>): string | undefined {
  if (body.comments === undefined) return undefined;
  if (typeof body.comments !== 'string') {
    throw new ValidationError('comments must be a string.', { field: 'comments' });
  }
  return body.comments.trim().slice(0, 600);
}

export function validateWorkflowQuery(req: Request, _res: Response, next: NextFunction): void {
  try {
    assertOrgMatch(req, req.query.organizationId);
    req.validatedWorkflowScope = parseScope(req.query.divisionScope ?? req.query.divisionId);
    if (req.query.status !== undefined && req.query.status !== '') {
      const rawStatus = String(req.query.status).toUpperCase();
      if (!WORKFLOW_STATES.has(rawStatus)) {
        throw new ValidationError('Invalid workflow status filter.', { field: 'status' });
      }
      req.validatedWorkflowStatusFilter = rawStatus as WorkflowState;
    }
    next();
  } catch (err) {
    next(err);
  }
}

export function validateWorkflowIdParam(req: Request, _res: Response, next: NextFunction): void {
  try {
    assertOrgMatch(req, req.query.organizationId);
    const id = req.params.workflowId;
    if (typeof id !== 'string' || !SAFE_ID_PATTERN.test(id)) {
      throw new ValidationError('Invalid workflowId parameter.', { field: 'workflowId' });
    }
    req.validatedWorkflowId = id;
    req.validatedWorkflowScope = parseScope(req.query.divisionScope ?? req.query.divisionId);
    next();
  } catch (err) {
    next(err);
  }
}

export function validateWorkflowActionBody(req: Request, _res: Response, next: NextFunction): void {
  try {
    const id = req.params.workflowId;
    if (typeof id !== 'string' || !SAFE_ID_PATTERN.test(id)) {
      throw new ValidationError('Invalid workflowId parameter.', { field: 'workflowId' });
    }
    const body = req.body === undefined ? {} : parseObject(req.body);
    assertOrgMatch(req, body.organizationId ?? req.query.organizationId);
    req.validatedWorkflowId = id;
    req.validatedWorkflowScope = parseScope(
      body.divisionScope ?? body.divisionId ?? req.query.divisionScope ?? req.query.divisionId,
    );
    req.validatedWorkflowComment = parseOptionalComment(body);
    next();
  } catch (err) {
    next(err);
  }
}

function parseTaskList(rawTasks: unknown): PatchWorkflowDraftInput['tasks'] {
  if (rawTasks === undefined) return undefined;
  if (!Array.isArray(rawTasks)) {
    throw new ValidationError('tasks must be an array.', { field: 'tasks' });
  }
  return rawTasks.map((item, idx) => {
    const t = parseObject(item);
    const title = typeof t.title === 'string' ? t.title.trim() : '';
    if (title.length < 2 || title.length > 180) {
      throw new ValidationError(`tasks[${idx}].title must be 2–180 characters.`);
    }
    const dept = typeof t.departmentId === 'string' ? t.departmentId : 'operations';
    if (!DEPARTMENTS.has(dept)) {
      throw new ValidationError(`tasks[${idx}].departmentId is invalid.`);
    }
    const due = typeof t.proposedDueDate === 'string' ? t.proposedDueDate.slice(0, 10) : '';
    if (due && !ISO_DATE_PATTERN.test(due)) {
      throw new ValidationError(`tasks[${idx}].proposedDueDate must use YYYY-MM-DD.`);
    }
    const status =
      t.status !== undefined
        ? TASK_STATUSES.has(String(t.status))
          ? (String(t.status) as WorkflowTaskStatus)
          : (() => {
              throw new ValidationError(`tasks[${idx}].status is invalid.`);
            })()
        : undefined;
    const approvalStatus =
      t.approvalStatus !== undefined
        ? TASK_APPROVAL_STATUSES.has(String(t.approvalStatus))
          ? (String(t.approvalStatus) as WorkflowTaskApprovalStatus)
          : (() => {
              throw new ValidationError(`tasks[${idx}].approvalStatus is invalid.`);
            })()
        : undefined;

    return {
      taskId: typeof t.taskId === 'string' ? t.taskId.trim() : undefined,
      title,
      description: typeof t.description === 'string' ? t.description.slice(0, 1000) : undefined,
      departmentId: dept as Department['key'],
      proposedAssigneeId:
        typeof t.proposedAssigneeId === 'string' ? t.proposedAssigneeId.slice(0, 80) : undefined,
      proposedAssigneeLabel:
        typeof t.proposedAssigneeLabel === 'string'
          ? t.proposedAssigneeLabel.slice(0, 100)
          : undefined,
      priority:
        typeof t.priority === 'string' && PRIORITIES.has(t.priority)
          ? (t.priority as WorkflowPriority)
          : 'medium',
      status,
      estimatedEffort:
        typeof t.estimatedEffort === 'string' ? t.estimatedEffort.slice(0, 32) : undefined,
      proposedDueDate: due || new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10),
      dependencies: Array.isArray(t.dependencies)
        ? t.dependencies.filter((d): d is string => typeof d === 'string')
        : [],
      approvalStatus,
      milestoneId: typeof t.milestoneId === 'string' ? t.milestoneId : undefined,
    };
  });
}

export function validateCreateWorkflowBody(req: Request, _res: Response, next: NextFunction): void {
  try {
    const body = parseObject(req.body);
    assertOrgMatch(req, body.organizationId);
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    if (title.length < 3 || title.length > 160) {
      throw new ValidationError('title must be between 3 and 160 characters.', { field: 'title' });
    }
    const divisionId = parseDivisionAssignment(body.divisionId ?? body.divisionScope);
    const dept = typeof body.department === 'string' ? body.department : 'company';
    if (dept !== 'company' && !DEPARTMENTS.has(dept)) {
      throw new ValidationError('Invalid department value.', { field: 'department' });
    }
    const priority = typeof body.priority === 'string' ? body.priority : 'medium';
    if (!PRIORITIES.has(priority)) {
      throw new ValidationError('Invalid priority value.', { field: 'priority' });
    }
    const dependencies: WorkflowTaskDependency[] | undefined = Array.isArray(body.dependencies)
      ? body.dependencies.map((edge) => {
          const e = parseObject(edge);
          if (typeof e.taskId !== 'string' || typeof e.dependsOnTaskId !== 'string') {
            throw new ValidationError('Each dependency requires taskId and dependsOnTaskId.');
          }
          return {
            taskId: e.taskId.trim(),
            dependsOnTaskId: e.dependsOnTaskId.trim(),
            reason: typeof e.reason === 'string' ? e.reason.slice(0, 200) : 'Prerequisite task',
          };
        })
      : undefined;

    const tasks = parseTaskList(body.tasks);
    req.validatedCreateWorkflow = {
      divisionId,
      title,
      description: typeof body.description === 'string' ? body.description.slice(0, 1500) : '',
      objective:
        typeof body.objective === 'string' && body.objective.trim()
          ? body.objective.trim().slice(0, 500)
          : title,
      priority: priority as WorkflowPriority,
      department: dept as Department['key'] | 'company',
      proposedOwner:
        typeof body.proposedOwner === 'string' ? body.proposedOwner.slice(0, 120) : undefined,
      proposedStartDate:
        typeof body.proposedStartDate === 'string' ? body.proposedStartDate.slice(0, 10) : undefined,
      proposedDueDate:
        typeof body.proposedDueDate === 'string' ? body.proposedDueDate.slice(0, 10) : undefined,
      sourceType:
        typeof body.sourceType === 'string' && SOURCE_TYPES.has(body.sourceType)
          ? (body.sourceType as WorkflowSourceType)
          : WorkflowSourceType.ManualCeo,
      sourceReference:
        typeof body.sourceReference === 'string' ? body.sourceReference.slice(0, 120) : undefined,
      tasks,
      dependencies,
      successCriteria: Array.isArray(body.successCriteria)
        ? body.successCriteria.filter((s): s is string => typeof s === 'string').slice(0, 10)
        : undefined,
      risks: Array.isArray(body.risks)
        ? body.risks.filter((s): s is string => typeof s === 'string').slice(0, 10)
        : undefined,
      assumptions: Array.isArray(body.assumptions)
        ? body.assumptions.filter((s): s is string => typeof s === 'string').slice(0, 10)
        : undefined,
    };
    next();
  } catch (err) {
    next(err);
  }
}

export function validatePatchWorkflowBody(req: Request, _res: Response, next: NextFunction): void {
  try {
    const id = req.params.workflowId;
    if (typeof id !== 'string' || !SAFE_ID_PATTERN.test(id)) {
      throw new ValidationError('Invalid workflowId parameter.', { field: 'workflowId' });
    }
    const body = parseObject(req.body);
    assertOrgMatch(req, body.organizationId ?? req.query.organizationId);
    req.validatedWorkflowId = id;
    req.validatedWorkflowScope = parseScope(
      body.divisionScope ?? body.divisionId ?? req.query.divisionScope ?? req.query.divisionId,
    );

    const patch: {
      title?: string;
      description?: string;
      objective?: string;
      priority?: WorkflowPriority;
      department?: Department['key'] | 'company';
      proposedOwner?: string;
      proposedStartDate?: string;
      proposedDueDate?: string;
      tasks?: PatchWorkflowDraftInput['tasks'];
      status?: WorkflowState;
    } = {};

    if (body.title !== undefined) {
      if (typeof body.title !== 'string' || body.title.trim().length < 3) {
        throw new ValidationError('title must be at least 3 characters.');
      }
      patch.title = body.title.trim();
    }
    if (body.description !== undefined && typeof body.description === 'string') {
      patch.description = body.description.slice(0, 1500);
    }
    if (body.objective !== undefined && typeof body.objective === 'string') {
      patch.objective = body.objective.slice(0, 500);
    }
    if (body.priority !== undefined) {
      if (!PRIORITIES.has(String(body.priority))) {
        throw new ValidationError('Invalid priority value.');
      }
      patch.priority = String(body.priority) as WorkflowPriority;
    }
    if (body.department !== undefined) {
      const dept = String(body.department);
      if (dept !== 'company' && !DEPARTMENTS.has(dept)) {
        throw new ValidationError('Invalid department value.');
      }
      patch.department = dept as Department['key'] | 'company';
    }
    if (body.proposedOwner !== undefined && typeof body.proposedOwner === 'string') {
      patch.proposedOwner = body.proposedOwner.slice(0, 120);
    }
    if (body.proposedStartDate !== undefined && typeof body.proposedStartDate === 'string') {
      patch.proposedStartDate = body.proposedStartDate.slice(0, 10);
    }
    if (body.proposedDueDate !== undefined && typeof body.proposedDueDate === 'string') {
      patch.proposedDueDate = body.proposedDueDate.slice(0, 10);
    }
    if (body.status !== undefined) {
      const rawStatus = String(body.status).toUpperCase();
      if (!WORKFLOW_STATES.has(rawStatus)) {
        throw new ValidationError('Invalid workflow status.');
      }
      patch.status = rawStatus as WorkflowState;
    }
    if (body.tasks !== undefined) {
      patch.tasks = parseTaskList(body.tasks);
    }

    req.validatedPatchWorkflow = patch;
    next();
  } catch (err) {
    next(err);
  }
}

export function validateGenerateWorkflowBody(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  try {
    const body = parseObject(req.body);
    assertOrgMatch(req, body.organizationId);
    const sourceType = typeof body.sourceType === 'string' ? body.sourceType : '';
    if (!SOURCE_TYPES.has(sourceType)) {
      throw new ValidationError(
        `sourceType must be one of: ${Array.from(SOURCE_TYPES).join(', ')}.`,
        { field: 'sourceType' },
      );
    }
    req.validatedGenerateWorkflow = {
      divisionScope: parseScope(body.divisionScope ?? body.divisionId),
      sourceType: sourceType as WorkflowSourceType,
      templateId: typeof body.templateId === 'string' ? body.templateId.trim() : undefined,
      agentId: typeof body.agentId === 'string' ? body.agentId.trim() : undefined,
      prompt: typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 1500) : undefined,
      titleOverride:
        typeof body.titleOverride === 'string' ? body.titleOverride.trim().slice(0, 160) : undefined,
    };
    next();
  } catch (err) {
    next(err);
  }
}
