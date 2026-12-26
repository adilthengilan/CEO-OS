import type { Request } from 'express';
import {
  GoalHorizonEnum,
  GoalStatusEnum,
  TaskPriorityEnum,
  TaskStatusEnum,
  VerificationStatusEnum,
  type CanonicalDivisionId,
  type Department,
  type DivisionFilterScope,
} from '../../../../shared/domain/models';
import { normalizeDivisionId, normalizeDivisionScope } from '../../../../shared/domain/isolation';
import type {
  CreateGoalDemoInput,
  CreateTaskDemoInput,
  RepositoryQueryContext,
  UpdateGoalDemoInput,
  UpdateTaskDemoInput,
} from '../../../../shared/repositories/contracts';
import { assertDivisionAccess } from '../../core/permissions/rbacPolicy';
import { ForbiddenError, ValidationError } from '../../utils/errors';

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const SAFE_STATUS_PATTERN = /^[a-z_]{2,32}$/;
const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]{2,64}$/;
const DEPARTMENTS = new Set<Department['key']>([
  'sales',
  'marketing',
  'operations',
  'finance',
  'technology',
]);
const TASK_PRIORITIES = new Set<string>(Object.values(TaskPriorityEnum));
const TASK_STATUSES = new Set<string>(Object.values(TaskStatusEnum));
const VERIFICATION_STATUSES = new Set<string>(Object.values(VerificationStatusEnum));
const GOAL_HORIZONS = new Set<string>(Object.values(GoalHorizonEnum));
const GOAL_STATUSES = new Set<string>(Object.values(GoalStatusEnum));
const GOAL_UNITS = new Set<string>(['AED', '%', 'count']);

function readQueryString(raw: unknown, field: string): string | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== 'string') {
    throw new ValidationError(`Query parameter "${field}" must be a string.`, { field });
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Builds a strictly isolated RepositoryQueryContext using server-side authContext.
 * Rejects mismatched organizationId or unauthorized divisionId rather than trusting
 * client-supplied query parameters.
 */
export function buildValidatedQueryContext(req: Request): RepositoryQueryContext {
  const auth = req.authContext;
  if (!auth) {
    throw new ForbiddenError('Missing server authorization context.');
  }

  const requestedOrgId = readQueryString(req.query.organizationId, 'organizationId');
  if (requestedOrgId && requestedOrgId !== auth.organizationId) {
    throw new ForbiddenError(
      'Cross-organization data access is denied. organizationId does not match active scope.',
    );
  }

  const rawDivision = readQueryString(req.query.divisionId, 'divisionId');
  const hasAllDivisions =
    auth.allowedDivisions.includes('adziink') && auth.allowedDivisions.includes('tamkin_express');
  let divisionScope: DivisionFilterScope = hasAllDivisions
    ? 'all'
    : (auth.allowedDivisions[0] ?? 'all');

  if (rawDivision !== undefined) {
    const normalized = normalizeDivisionScope(rawDivision);
    if (!normalized) {
      throw new ValidationError(
        'divisionId must be one of: all, adziink, tamkin_express (or legacy alias tamkin).',
        { field: 'divisionId' },
      );
    }
    assertDivisionAccess(auth, normalized);
    divisionScope = normalized;
  }

  const status = readQueryString(req.query.status, 'status');
  if (status && !SAFE_STATUS_PATTERN.test(status)) {
    throw new ValidationError('status contains invalid characters.', { field: 'status' });
  }

  const fromDate = readQueryString(req.query.fromDate, 'fromDate');
  if (fromDate && !ISO_DATE_PATTERN.test(fromDate)) {
    throw new ValidationError('fromDate must use YYYY-MM-DD format.', { field: 'fromDate' });
  }

  const toDate = readQueryString(req.query.toDate, 'toDate');
  if (toDate && !ISO_DATE_PATTERN.test(toDate)) {
    throw new ValidationError('toDate must use YYYY-MM-DD format.', { field: 'toDate' });
  }

  if (fromDate && toDate && fromDate > toDate) {
    throw new ValidationError('fromDate cannot be later than toDate.');
  }

  return {
    organizationId: auth.organizationId,
    authorizedDivisions: auth.allowedDivisions,
    divisionScope,
    status,
    fromDate,
    toDate,
  };
}

export function validateResourceId(rawId: unknown): string {
  if (typeof rawId !== 'string' || !SAFE_ID_PATTERN.test(rawId)) {
    throw new ValidationError('Invalid resource identifier.', { field: 'id' });
  }
  return rawId;
}

function parseDivisionAssignment(
  raw: unknown,
  authorizedDivisions: readonly CanonicalDivisionId[],
): CanonicalDivisionId | 'shared' {
  if (raw === 'shared') return 'shared';
  if (typeof raw !== 'string') {
    throw new ValidationError('divisionId must be adziink, tamkin_express, or shared.', {
      field: 'divisionId',
    });
  }
  const normalized = normalizeDivisionId(raw);
  if (!normalized) {
    throw new ValidationError('divisionId must be adziink, tamkin_express, or shared.', {
      field: 'divisionId',
    });
  }
  if (!authorizedDivisions.includes(normalized)) {
    throw new ForbiddenError(`Not authorized to write to division "${normalized}".`);
  }
  return normalized;
}

function assertObjectBody(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ValidationError('Request body must be a JSON object.');
  }
  return body as Record<string, unknown>;
}

export function validateCreateTaskDemoBody(
  rawBody: unknown,
  authorizedDivisions: readonly CanonicalDivisionId[],
): CreateTaskDemoInput {
  const body = assertObjectBody(rawBody);

  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (title.length < 3 || title.length > 160) {
    throw new ValidationError('title must be between 3 and 160 characters.', { field: 'title' });
  }

  const divisionId = parseDivisionAssignment(body.divisionId, authorizedDivisions);

  const departmentKey = typeof body.departmentKey === 'string' ? body.departmentKey : '';
  if (!DEPARTMENTS.has(departmentKey as Department['key'])) {
    throw new ValidationError('Invalid departmentKey.', { field: 'departmentKey' });
  }

  const priority = typeof body.priority === 'string' ? body.priority : '';
  if (!TASK_PRIORITIES.has(priority)) {
    throw new ValidationError('Invalid priority value.', { field: 'priority' });
  }

  const assigneeName = typeof body.assigneeName === 'string' ? body.assigneeName.trim() : '';
  if (assigneeName.length < 2 || assigneeName.length > 100) {
    throw new ValidationError('assigneeName must be between 2 and 100 characters.', {
      field: 'assigneeName',
    });
  }

  const deadline = typeof body.deadline === 'string' ? body.deadline.trim() : '';
  if (!ISO_DATE_PATTERN.test(deadline)) {
    throw new ValidationError('deadline must use YYYY-MM-DD format.', { field: 'deadline' });
  }

  return {
    title,
    description: typeof body.description === 'string' ? body.description.slice(0, 1000) : undefined,
    divisionId,
    departmentKey: departmentKey as Department['key'],
    assigneeName,
    priority: priority as TaskPriorityEnum,
    deadline,
    expectedOutput:
      typeof body.expectedOutput === 'string' ? body.expectedOutput.slice(0, 300) : undefined,
  };
}

export function validateUpdateTaskDemoBody(
  rawBody: unknown,
  authorizedDivisions: readonly CanonicalDivisionId[],
): UpdateTaskDemoInput {
  const body = assertObjectBody(rawBody);
  const patch: {
    title?: string;
    description?: string;
    divisionId?: CanonicalDivisionId | 'shared';
    departmentKey?: Department['key'];
    assigneeId?: string;
    assigneeName?: string;
    priority?: TaskPriorityEnum;
    status?: TaskStatusEnum;
    deadline?: string;
    expectedOutput?: string;
    verificationStatus?: VerificationStatusEnum;
  } = {};

  if (body.title !== undefined) {
    if (typeof body.title !== 'string' || body.title.trim().length < 3 || body.title.trim().length > 160) {
      throw new ValidationError('title must be between 3 and 160 characters.', { field: 'title' });
    }
    patch.title = body.title.trim();
  }
  if (body.description !== undefined) {
    if (typeof body.description !== 'string' || body.description.length > 1000) {
      throw new ValidationError('description must be a string up to 1000 characters.', {
        field: 'description',
      });
    }
    patch.description = body.description;
  }
  if (body.divisionId !== undefined) {
    patch.divisionId = parseDivisionAssignment(body.divisionId, authorizedDivisions);
  }
  if (body.departmentKey !== undefined) {
    if (typeof body.departmentKey !== 'string' || !DEPARTMENTS.has(body.departmentKey as Department['key'])) {
      throw new ValidationError('Invalid departmentKey.', { field: 'departmentKey' });
    }
    patch.departmentKey = body.departmentKey as Department['key'];
  }
  if (body.assigneeId !== undefined) {
    if (typeof body.assigneeId !== 'string' || body.assigneeId.trim().length < 2 || body.assigneeId.trim().length > 100) {
      throw new ValidationError('assigneeId must be between 2 and 100 characters.', {
        field: 'assigneeId',
      });
    }
    patch.assigneeId = body.assigneeId.trim();
  }
  if (body.assigneeName !== undefined) {
    if (typeof body.assigneeName !== 'string' || body.assigneeName.trim().length < 2 || body.assigneeName.trim().length > 100) {
      throw new ValidationError('assigneeName must be between 2 and 100 characters.', {
        field: 'assigneeName',
      });
    }
    patch.assigneeName = body.assigneeName.trim();
  }
  if (body.priority !== undefined) {
    if (typeof body.priority !== 'string' || !TASK_PRIORITIES.has(body.priority)) {
      throw new ValidationError('Invalid priority value.', { field: 'priority' });
    }
    patch.priority = body.priority as TaskPriorityEnum;
  }
  if (body.status !== undefined) {
    if (typeof body.status !== 'string' || !TASK_STATUSES.has(body.status)) {
      throw new ValidationError('Invalid task status.', { field: 'status' });
    }
    patch.status = body.status as TaskStatusEnum;
  }
  if (body.deadline !== undefined) {
    if (typeof body.deadline !== 'string' || !ISO_DATE_PATTERN.test(body.deadline)) {
      throw new ValidationError('deadline must use YYYY-MM-DD format.', { field: 'deadline' });
    }
    patch.deadline = body.deadline;
  }
  if (body.expectedOutput !== undefined) {
    if (typeof body.expectedOutput !== 'string' || body.expectedOutput.length > 300) {
      throw new ValidationError('expectedOutput must be a string up to 300 characters.', {
        field: 'expectedOutput',
      });
    }
    patch.expectedOutput = body.expectedOutput;
  }
  if (body.verificationStatus !== undefined) {
    if (typeof body.verificationStatus !== 'string' || !VERIFICATION_STATUSES.has(body.verificationStatus)) {
      throw new ValidationError('Invalid verificationStatus.', { field: 'verificationStatus' });
    }
    patch.verificationStatus = body.verificationStatus as VerificationStatusEnum;
  }

  return patch;
}

export function validateCreateGoalDemoBody(
  rawBody: unknown,
  authorizedDivisions: readonly CanonicalDivisionId[],
): CreateGoalDemoInput {
  const body = assertObjectBody(rawBody);
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (title.length < 3 || title.length > 160) {
    throw new ValidationError('title must be between 3 and 160 characters.', { field: 'title' });
  }

  const divisionId = parseDivisionAssignment(body.divisionId, authorizedDivisions);

  const horizon = typeof body.horizon === 'string' ? body.horizon : '';
  if (!GOAL_HORIZONS.has(horizon)) {
    throw new ValidationError('Invalid goal horizon.', { field: 'horizon' });
  }

  const departmentKey = typeof body.departmentKey === 'string' ? body.departmentKey : '';
  if (departmentKey !== 'company' && !DEPARTMENTS.has(departmentKey as Department['key'])) {
    throw new ValidationError('Invalid departmentKey.', { field: 'departmentKey' });
  }

  const unit = typeof body.unit === 'string' ? body.unit : 'AED';
  if (!GOAL_UNITS.has(unit)) {
    throw new ValidationError('unit must be AED, %, or count.', { field: 'unit' });
  }

  const dueDate = typeof body.dueDate === 'string' ? body.dueDate.trim() : '';
  if (!ISO_DATE_PATTERN.test(dueDate)) {
    throw new ValidationError('dueDate must use YYYY-MM-DD format.', { field: 'dueDate' });
  }

  const ownerName = typeof body.ownerName === 'string' ? body.ownerName.trim() : '';
  if (ownerName.length < 2 || ownerName.length > 100) {
    throw new ValidationError('ownerName must be between 2 and 100 characters.', {
      field: 'ownerName',
    });
  }

  const targetValueAed =
    typeof body.targetValueAed === 'number' && Number.isFinite(body.targetValueAed) && body.targetValueAed >= 0
      ? body.targetValueAed
      : undefined;
  const currentValueAed =
    typeof body.currentValueAed === 'number' && Number.isFinite(body.currentValueAed) && body.currentValueAed >= 0
      ? body.currentValueAed
      : undefined;

  if (unit === 'AED' && targetValueAed === undefined) {
    throw new ValidationError('targetValueAed must be a non-negative number for AED goals.', {
      field: 'targetValueAed',
    });
  }

  return {
    title,
    description: typeof body.description === 'string' ? body.description.slice(0, 1000) : undefined,
    divisionId,
    horizon: horizon as GoalHorizonEnum,
    departmentKey: departmentKey as Department['key'] | 'company',
    targetValueAed,
    currentValueAed,
    targetNumeric: typeof body.targetNumeric === 'number' ? body.targetNumeric : undefined,
    currentNumeric: typeof body.currentNumeric === 'number' ? body.currentNumeric : undefined,
    unit: unit as 'AED' | '%' | 'count',
    dueDate,
    ownerName,
  };
}

export function validateUpdateGoalDemoBody(rawBody: unknown): UpdateGoalDemoInput {
  const body = assertObjectBody(rawBody);
  const patch: {
    title?: string;
    description?: string;
    status?: GoalStatusEnum;
    targetValueAed?: number;
    currentValueAed?: number;
    targetNumeric?: number;
    currentNumeric?: number;
    dueDate?: string;
  } = {};

  if (body.title !== undefined) {
    if (typeof body.title !== 'string' || body.title.trim().length < 3 || body.title.trim().length > 160) {
      throw new ValidationError('title must be between 3 and 160 characters.', { field: 'title' });
    }
    patch.title = body.title.trim();
  }
  if (body.description !== undefined) {
    if (typeof body.description !== 'string' || body.description.length > 1000) {
      throw new ValidationError('description must be a string up to 1000 characters.', {
        field: 'description',
      });
    }
    patch.description = body.description;
  }
  if (body.status !== undefined) {
    if (typeof body.status !== 'string' || !GOAL_STATUSES.has(body.status)) {
      throw new ValidationError('Invalid goal status.', { field: 'status' });
    }
    patch.status = body.status as GoalStatusEnum;
  }
  if (body.targetValueAed !== undefined) {
    if (typeof body.targetValueAed !== 'number' || !Number.isFinite(body.targetValueAed) || body.targetValueAed < 0) {
      throw new ValidationError('targetValueAed must be a non-negative finite number.', {
        field: 'targetValueAed',
      });
    }
    patch.targetValueAed = body.targetValueAed;
  }
  if (body.currentValueAed !== undefined) {
    if (typeof body.currentValueAed !== 'number' || !Number.isFinite(body.currentValueAed) || body.currentValueAed < 0) {
      throw new ValidationError('currentValueAed must be a non-negative finite number.', {
        field: 'currentValueAed',
      });
    }
    patch.currentValueAed = body.currentValueAed;
  }
  if (body.dueDate !== undefined) {
    if (typeof body.dueDate !== 'string' || !ISO_DATE_PATTERN.test(body.dueDate)) {
      throw new ValidationError('dueDate must use YYYY-MM-DD format.', { field: 'dueDate' });
    }
    patch.dueDate = body.dueDate;
  }

  return patch;
}
