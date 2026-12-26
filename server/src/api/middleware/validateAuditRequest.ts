import type { Request } from 'express';
import { normalizeDivisionScope } from '../../../../shared/domain/isolation';
import type {
  AuditActorType,
  AuditOutcome,
  AuditResourceType,
  AuditSource,
  AuditListParams,
} from '../../core/audit/auditService';
import type { DivisionScope } from '../../types/api';
import { ValidationError } from '../../utils/errors';

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const SAFE_EVENT_ID_PATTERN = /^aud-[a-zA-Z0-9-]{4,80}$/;
const SAFE_ACTOR_PATTERN = /^[a-zA-Z0-9._:@-]{1,128}$/;
const SAFE_ACTION_PATTERN = /^[a-zA-Z0-9._-]{1,80}$/;

const ACTOR_TYPES = new Set<AuditActorType>(['human', 'AI', 'system']);
const OUTCOMES = new Set<AuditOutcome>(['success', 'denied', 'failed']);
const SOURCES = new Set<AuditSource>(['frontend', 'API', 'AI', 'workflow', 'system']);
const RESOURCE_TYPES = new Set<AuditResourceType>([
  'auth',
  'authorization',
  'intelligence',
  'workforce',
  'approval',
  'finance',
  'task',
  'goal',
  'strategy',
  'workflow',
  'audit',
  'system',
]);

function readOptionalQueryString(raw: unknown, field: string): string | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== 'string') {
    throw new ValidationError(`Query parameter "${field}" must be a string.`, { field });
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function readOptionalInteger(raw: unknown, field: string): number | undefined {
  const str = readOptionalQueryString(raw, field);
  if (str === undefined) return undefined;
  if (!/^-?\d+$/.test(str)) {
    throw new ValidationError(`Query parameter "${field}" must be an integer.`, { field });
  }
  return Number(str);
}

export function validateAuditEventIdParam(rawEventId: unknown): string {
  if (typeof rawEventId !== 'string' || !SAFE_EVENT_ID_PATTERN.test(rawEventId.trim())) {
    throw new ValidationError('Invalid audit eventId format.', { field: 'eventId' });
  }
  return rawEventId.trim();
}

export function validateAuditQueryParams(req: Request): AuditListParams {
  const requestedOrganizationId = readOptionalQueryString(req.query.organizationId, 'organizationId');

  const rawDivisionScope = readOptionalQueryString(req.query.divisionScope, 'divisionScope');
  const rawDivisionId = readOptionalQueryString(req.query.divisionId, 'divisionId');
  let divisionScope: DivisionScope | undefined;
  if (rawDivisionScope !== undefined || rawDivisionId !== undefined) {
    const normalizedScope = rawDivisionScope ? normalizeDivisionScope(rawDivisionScope) : undefined;
    const normalizedId = rawDivisionId ? normalizeDivisionScope(rawDivisionId) : undefined;
    if ((rawDivisionScope && !normalizedScope) || (rawDivisionId && !normalizedId)) {
      throw new ValidationError(
        'divisionScope must be one of: all, adziink, tamkin_express (or legacy alias tamkin).',
        { field: rawDivisionScope ? 'divisionScope' : 'divisionId' },
      );
    }
    if (normalizedScope && normalizedId && normalizedScope !== normalizedId) {
      throw new ValidationError('Conflicting divisionScope and divisionId parameters.', {
        field: 'divisionScope',
      });
    }
    divisionScope = normalizedScope ?? normalizedId ?? undefined;
  }

  const actorId = readOptionalQueryString(req.query.actorId, 'actorId');
  if (actorId && !SAFE_ACTOR_PATTERN.test(actorId)) {
    throw new ValidationError('actorId contains invalid characters.', { field: 'actorId' });
  }

  const rawActorType = readOptionalQueryString(req.query.actorType, 'actorType');
  if (rawActorType && !ACTOR_TYPES.has(rawActorType as AuditActorType)) {
    throw new ValidationError('actorType must be one of: human, AI, system.', {
      field: 'actorType',
    });
  }

  const action = readOptionalQueryString(req.query.action, 'action');
  if (action && !SAFE_ACTION_PATTERN.test(action)) {
    throw new ValidationError('action contains invalid characters.', { field: 'action' });
  }

  const rawResourceType = readOptionalQueryString(req.query.resourceType, 'resourceType');
  if (rawResourceType && !RESOURCE_TYPES.has(rawResourceType as AuditResourceType)) {
    throw new ValidationError('Invalid resourceType filter.', { field: 'resourceType' });
  }

  const rawOutcome = readOptionalQueryString(req.query.outcome, 'outcome');
  if (rawOutcome && !OUTCOMES.has(rawOutcome as AuditOutcome)) {
    throw new ValidationError('outcome must be one of: success, denied, failed.', {
      field: 'outcome',
    });
  }

  const rawSource = readOptionalQueryString(req.query.source, 'source');
  if (rawSource && !SOURCES.has(rawSource as AuditSource)) {
    throw new ValidationError('source must be one of: frontend, API, AI, workflow, system.', {
      field: 'source',
    });
  }

  const fromDate = readOptionalQueryString(req.query.fromDate, 'fromDate');
  if (fromDate && !ISO_DATE_PATTERN.test(fromDate)) {
    throw new ValidationError('fromDate must use YYYY-MM-DD format.', { field: 'fromDate' });
  }

  const toDate = readOptionalQueryString(req.query.toDate, 'toDate');
  if (toDate && !ISO_DATE_PATTERN.test(toDate)) {
    throw new ValidationError('toDate must use YYYY-MM-DD format.', { field: 'toDate' });
  }

  if (fromDate && toDate && fromDate > toDate) {
    throw new ValidationError('fromDate cannot be later than toDate.');
  }

  const rawSearch = readOptionalQueryString(req.query.search, 'search');
  const search = rawSearch ? rawSearch.slice(0, 100) : undefined;

  const limit = readOptionalInteger(req.query.limit, 'limit');
  if (limit !== undefined && (limit < 1 || limit > 100)) {
    throw new ValidationError('limit must be between 1 and 100.', { field: 'limit' });
  }

  const offset = readOptionalInteger(req.query.offset, 'offset');
  if (offset !== undefined && offset < 0) {
    throw new ValidationError('offset must be a non-negative integer.', { field: 'offset' });
  }

  return {
    requestedOrganizationId,
    divisionScope,
    actorId,
    actorType: rawActorType as AuditActorType | undefined,
    action,
    resourceType: rawResourceType as AuditResourceType | undefined,
    outcome: rawOutcome as AuditOutcome | undefined,
    source: rawSource as AuditSource | undefined,
    fromDate,
    toDate,
    search,
    limit,
    offset,
  };
}
