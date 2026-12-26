import type { AuthenticatedContext, DivisionScope } from '../../types/api';
import { ForbiddenError, NotFoundError } from '../../utils/errors';
import { assertDivisionAccess, assertPermission } from '../permissions/rbacPolicy';
import type {
  AuditActorType,
  AuditEvent,
  AuditOutcome,
  AuditResourceType,
  AuditSource,
} from './AuditEvent';
import type {
  AuditIntegrityReport,
  AuditQueryResult,
  AuditRepository,
  AuditSummaryResult,
} from './AuditRepository';
import {
  clampAuditQueryLimit,
  clampAuditQueryOffset,
  DEFAULT_AUDIT_RETENTION_POLICY,
  type AuditRetentionPolicyConfig,
} from './AuditRetentionPolicy';

export interface AuditListParams {
  readonly requestedOrganizationId?: string;
  readonly divisionScope?: DivisionScope;
  readonly actorId?: string;
  readonly actorType?: AuditActorType;
  readonly action?: string;
  readonly resourceType?: AuditResourceType;
  readonly outcome?: AuditOutcome;
  readonly source?: AuditSource;
  readonly fromDate?: string;
  readonly toDate?: string;
  readonly search?: string;
  readonly limit?: number;
  readonly offset?: number;
}

export interface AuditActivityStreams {
  readonly organizationId: string;
  readonly divisionScope: DivisionScope;
  readonly storageMode: 'IN_MEMORY_DEMO_AUDIT';
  readonly isDemoData: true;
  readonly summary: AuditSummaryResult;
  readonly integrity: AuditIntegrityReport;
  readonly recentEvents: readonly AuditEvent[];
  readonly aiActivity: readonly AuditEvent[];
  readonly workflowApprovals: readonly AuditEvent[];
  readonly securityEvents: readonly AuditEvent[];
  readonly taskAndStrategyChanges: readonly AuditEvent[];
}

function resolveEffectiveScope(
  auth: AuthenticatedContext,
  requestedScope?: DivisionScope,
): DivisionScope {
  if (requestedScope) {
    assertDivisionAccess(auth, requestedScope);
    return requestedScope;
  }
  const hasBoth =
    auth.allowedDivisions.includes('adziink') && auth.allowedDivisions.includes('tamkin_express');
  return hasBoth ? 'all' : (auth.allowedDivisions[0] ?? 'adziink');
}

export class AuditQueryService {
  private readonly repository: AuditRepository;
  private readonly policy: AuditRetentionPolicyConfig;

  constructor(
    repository: AuditRepository,
    policy: AuditRetentionPolicyConfig = DEFAULT_AUDIT_RETENTION_POLICY,
  ) {
    this.repository = repository;
    this.policy = policy;
  }

  listEvents(auth: AuthenticatedContext, params: AuditListParams = {}): AuditQueryResult {
    assertPermission(auth, 'audit:read');

    if (params.requestedOrganizationId && params.requestedOrganizationId !== auth.organizationId) {
      throw new ForbiddenError(
        'Cross-organization audit access is denied. organizationId does not match active scope.',
      );
    }

    const divisionScope = resolveEffectiveScope(auth, params.divisionScope);
    const limit = clampAuditQueryLimit(params.limit, this.policy);
    const offset = clampAuditQueryOffset(params.offset);

    return this.repository.query({
      organizationId: auth.organizationId,
      authorizedDivisions: auth.allowedDivisions,
      divisionScope,
      actorId: params.actorId,
      actorType: params.actorType,
      action: params.action,
      resourceType: params.resourceType,
      outcome: params.outcome,
      source: params.source,
      fromDate: params.fromDate,
      toDate: params.toDate,
      search: params.search,
      limit,
      offset,
    });
  }

  getEventById(
    auth: AuthenticatedContext,
    eventId: string,
    requestedScope?: DivisionScope,
    requestedOrganizationId?: string,
  ): AuditEvent {
    assertPermission(auth, 'audit:read');

    if (requestedOrganizationId && requestedOrganizationId !== auth.organizationId) {
      throw new ForbiddenError('Cross-organization audit access is denied.');
    }

    if (requestedScope) {
      assertDivisionAccess(auth, requestedScope);
    }

    const found = this.repository.findById(eventId, auth.organizationId, auth.allowedDivisions);
    if (!found) {
      throw new NotFoundError(`Audit event "${eventId}" was not found in authorized scope.`);
    }

    if (
      requestedScope &&
      requestedScope !== 'all' &&
      found.divisionScope !== 'all' &&
      found.divisionScope !== requestedScope
    ) {
      throw new NotFoundError(`Audit event "${eventId}" was not found in division "${requestedScope}".`);
    }

    return found;
  }

  getSummary(
    auth: AuthenticatedContext,
    requestedScope?: DivisionScope,
    requestedOrganizationId?: string,
  ): AuditSummaryResult {
    assertPermission(auth, 'audit:read');
    if (requestedOrganizationId && requestedOrganizationId !== auth.organizationId) {
      throw new ForbiddenError('Cross-organization audit access is denied.');
    }
    const divisionScope = resolveEffectiveScope(auth, requestedScope);
    return this.repository.summarize(auth.organizationId, auth.allowedDivisions, divisionScope);
  }

  getActivity(auth: AuthenticatedContext, params: AuditListParams = {}): AuditActivityStreams {
    assertPermission(auth, 'audit:read');
    if (params.requestedOrganizationId && params.requestedOrganizationId !== auth.organizationId) {
      throw new ForbiddenError('Cross-organization audit access is denied.');
    }

    const divisionScope = resolveEffectiveScope(auth, params.divisionScope);
    const limit = clampAuditQueryLimit(params.limit ?? 50, this.policy);

    const recent = this.repository.query({
      organizationId: auth.organizationId,
      authorizedDivisions: auth.allowedDivisions,
      divisionScope,
      fromDate: params.fromDate,
      toDate: params.toDate,
      limit,
      offset: 0,
    });

    const allRecent = this.repository.query({
      organizationId: auth.organizationId,
      authorizedDivisions: auth.allowedDivisions,
      divisionScope,
      fromDate: params.fromDate,
      toDate: params.toDate,
      limit: this.policy.maxQueryLimit,
      offset: 0,
    });

    return {
      organizationId: auth.organizationId,
      divisionScope,
      storageMode: 'IN_MEMORY_DEMO_AUDIT',
      isDemoData: true,
      summary: this.repository.summarize(
        auth.organizationId,
        auth.allowedDivisions,
        divisionScope,
      ),
      integrity: this.repository.verifyIntegrity(),
      recentEvents: recent.events,
      aiActivity: allRecent.events
        .filter(
          (e) =>
            e.actorType === 'AI' ||
            e.resourceType === 'intelligence' ||
            e.resourceType === 'workforce',
        )
        .slice(0, 25),
      workflowApprovals: allRecent.events
        .filter((e) => e.resourceType === 'workflow' || e.resourceType === 'approval')
        .slice(0, 25),
      securityEvents: allRecent.events
        .filter(
          (e) =>
            e.resourceType === 'auth' ||
            e.resourceType === 'authorization' ||
            e.outcome === 'denied' ||
            e.outcome === 'failed',
        )
        .slice(0, 25),
      taskAndStrategyChanges: allRecent.events
        .filter(
          (e) =>
            e.resourceType === 'task' ||
            e.resourceType === 'goal' ||
            e.resourceType === 'strategy',
        )
        .slice(0, 25),
    };
  }
}
