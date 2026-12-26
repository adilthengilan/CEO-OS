import type { DivisionScope, UserRole } from '../../types/domain';
import { ApiClientError, apiRequest } from './client';

export type AuditActorType = 'human' | 'AI' | 'system';
export type AuditOutcome = 'success' | 'denied' | 'failed';
export type AuditSource = 'frontend' | 'API' | 'AI' | 'workflow' | 'system';
export type AuditResourceType =
  | 'auth'
  | 'authorization'
  | 'intelligence'
  | 'workforce'
  | 'approval'
  | 'finance'
  | 'task'
  | 'goal'
  | 'strategy'
  | 'workflow'
  | 'integration'
  | 'automation'
  | 'webhook'
  | 'audit'
  | 'system';

export interface AuditEventRecord {
  eventId: string;
  id: string;
  organizationId: string;
  divisionScope: DivisionScope;
  actorId: string;
  actorRole: UserRole;
  actorType: AuditActorType;
  action: string;
  resourceType: AuditResourceType;
  resourceId?: string;
  previousStateSummary?: string;
  newStateSummary?: string;
  outcome: AuditOutcome;
  reason?: string;
  timestamp: string;
  requestId: string;
  correlationId: string;
  source: AuditSource;
  metadata?: Record<string, string | number | boolean>;
  integrityHash: string;
  isDemoData: true;
  storageMode: 'IN_MEMORY_DEMO_AUDIT';
}

export interface AuditSummaryData {
  organizationId: string;
  divisionScope: DivisionScope;
  totalEvents: number;
  countsByOutcome: Record<AuditOutcome, number>;
  countsByActorType: Record<AuditActorType, number>;
  countsByResourceType: Record<string, number>;
  deniedEventsCount: number;
  failedEventsCount: number;
  aiEventsCount: number;
  workflowApprovalEventsCount: number;
  latestEventAt: string | null;
  integrityStatus: 'VERIFIED' | 'TAMPER_DETECTED';
}

export interface AuditIntegrityStatus {
  valid: boolean;
  checkedCount: number;
  invalidCount: number;
  invalidEventIds: string[];
}

export interface AuditEventsResponse {
  status: string;
  storageMode: 'IN_MEMORY_DEMO_AUDIT';
  persistent: boolean;
  appendOnly: boolean;
  organizationId: string;
  divisionScope: DivisionScope;
  events: AuditEventRecord[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

export interface AuditActivityData {
  organizationId: string;
  divisionScope: DivisionScope;
  storageMode: 'IN_MEMORY_DEMO_AUDIT';
  isDemoData: true;
  summary: AuditSummaryData;
  integrity: AuditIntegrityStatus;
  recentEvents: AuditEventRecord[];
  aiActivity: AuditEventRecord[];
  workflowApprovals: AuditEventRecord[];
  securityEvents: AuditEventRecord[];
  taskAndStrategyChanges: AuditEventRecord[];
}

export interface AuditQueryFilters {
  divisionScope?: DivisionScope;
  actorId?: string;
  actorType?: AuditActorType;
  action?: string;
  resourceType?: AuditResourceType;
  outcome?: AuditOutcome;
  source?: AuditSource;
  fromDate?: string;
  toDate?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

function toQueryString(filters: AuditQueryFilters): string {
  const params = new URLSearchParams();
  if (filters.divisionScope) params.set('divisionScope', filters.divisionScope);
  if (filters.actorId) params.set('actorId', filters.actorId);
  if (filters.actorType) params.set('actorType', filters.actorType);
  if (filters.action) params.set('action', filters.action);
  if (filters.resourceType) params.set('resourceType', filters.resourceType);
  if (filters.outcome) params.set('outcome', filters.outcome);
  if (filters.source) params.set('source', filters.source);
  if (filters.fromDate) params.set('fromDate', filters.fromDate);
  if (filters.toDate) params.set('toDate', filters.toDate);
  if (filters.search) params.set('search', filters.search);
  if (typeof filters.limit === 'number') params.set('limit', String(filters.limit));
  if (typeof filters.offset === 'number') params.set('offset', String(filters.offset));
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

function throwIfFailed<T extends { error?: { message?: string; code?: string; requestId?: string }; message?: string }>(
  ok: boolean,
  status: number,
  data: T,
  fallbackMessage: string,
): void {
  if (!ok) {
    throw new ApiClientError(
      data?.error?.message ?? data?.message ?? fallbackMessage,
      status,
      data?.error?.code ?? 'audit_api_error',
      data?.error?.requestId,
    );
  }
}

export async function fetchAuditEvents(
  filters: AuditQueryFilters = {},
): Promise<AuditEventsResponse> {
  const { ok, status, data } = await apiRequest<
    AuditEventsResponse & { error?: { message?: string; code?: string; requestId?: string }; message?: string }
  >(`/api/audit/events${toQueryString(filters)}`);
  throwIfFailed(ok, status, data, 'Failed to load audit events.');
  return data;
}

export async function fetchAuditActivity(
  filters: AuditQueryFilters = {},
): Promise<AuditActivityData> {
  const { ok, status, data } = await apiRequest<{
    status: string;
    data: AuditActivityData;
    error?: { message?: string; code?: string; requestId?: string };
    message?: string;
  }>(`/api/audit/activity${toQueryString(filters)}`);
  throwIfFailed(ok, status, data, 'Failed to load governance activity.');
  return data.data;
}

export async function fetchAuditEventDetail(
  eventId: string,
  divisionScope?: DivisionScope,
): Promise<AuditEventRecord> {
  const qs = divisionScope ? `?divisionScope=${encodeURIComponent(divisionScope)}` : '';
  const { ok, status, data } = await apiRequest<{
    status: string;
    data: AuditEventRecord;
    error?: { message?: string; code?: string; requestId?: string };
    message?: string;
  }>(`/api/audit/events/${encodeURIComponent(eventId)}${qs}`);
  throwIfFailed(ok, status, data, 'Failed to load audit event details.');
  return data.data;
}
