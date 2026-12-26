import type { DivisionId, DivisionScope } from '../../types/api';
import type { AuditActorType, AuditEvent, AuditOutcome } from './AuditEvent';
import { verifyAuditEventIntegrity } from './AuditEventValidator';
import type {
  AuditIntegrityReport,
  AuditQueryFilters,
  AuditQueryResult,
  AuditRepository,
  AuditSummaryResult,
} from './AuditRepository';
import {
  DEFAULT_AUDIT_RETENTION_POLICY,
  type AuditRetentionPolicyConfig,
} from './AuditRetentionPolicy';

function matchesScope(
  eventDivision: DivisionScope,
  authorizedDivisions: readonly DivisionId[],
  requestedScope: DivisionScope,
): boolean {
  const hasAllDivisions =
    authorizedDivisions.includes('adziink') && authorizedDivisions.includes('tamkin_express');

  if (requestedScope === 'all') {
    if (!hasAllDivisions) return false;
    return true;
  }

  if (!authorizedDivisions.includes(requestedScope)) {
    return false;
  }

  return eventDivision === requestedScope || eventDivision === 'all';
}

function cloneFrozenEvent(event: AuditEvent): AuditEvent {
  return Object.freeze({
    ...event,
    metadata: event.metadata ? Object.freeze({ ...event.metadata }) : undefined,
  });
}

/**
 * Append-only bounded in-memory AuditRepository implementation.
 * Phase 8.3 keeps this as the sole active adapter; Firestore remains disconnected.
 */
export class InMemoryAuditRepository implements AuditRepository {
  private readonly events: AuditEvent[] = [];
  private readonly policy: AuditRetentionPolicyConfig;

  constructor(policy: AuditRetentionPolicyConfig = DEFAULT_AUDIT_RETENTION_POLICY) {
    this.policy = policy;
  }

  append(event: AuditEvent): AuditEvent {
    const check = verifyAuditEventIntegrity(event);
    if (!check.valid) {
      throw new Error(`Refusing to append malformed audit event: ${check.reason ?? 'invalid'}`);
    }

    const stored = cloneFrozenEvent(event);
    this.events.push(stored);
    if (this.events.length > this.policy.maxInMemoryEvents) {
      this.events.shift();
    }
    return cloneFrozenEvent(stored);
  }

  findById(
    eventId: string,
    organizationId: string,
    authorizedDivisions: readonly DivisionId[],
  ): AuditEvent | null {
    const match = this.events.find(
      (evt) =>
        evt.eventId === eventId &&
        evt.organizationId === organizationId &&
        (authorizedDivisions.includes('adziink') && authorizedDivisions.includes('tamkin_express')
          ? true
          : evt.divisionScope === 'all' || authorizedDivisions.includes(evt.divisionScope)),
    );
    return match ? cloneFrozenEvent(match) : null;
  }

  query(filters: AuditQueryFilters): AuditQueryResult {
    const filtered = this.events
      .filter((evt) => {
        if (evt.organizationId !== filters.organizationId) return false;
        if (!matchesScope(evt.divisionScope, filters.authorizedDivisions, filters.divisionScope)) {
          return false;
        }
        if (filters.actorId && evt.actorId !== filters.actorId) return false;
        if (filters.actorType && evt.actorType !== filters.actorType) return false;
        if (
          filters.action &&
          !evt.action.toLowerCase().includes(filters.action.toLowerCase())
        ) {
          return false;
        }
        if (filters.resourceType && evt.resourceType !== filters.resourceType) return false;
        if (filters.outcome && evt.outcome !== filters.outcome) return false;
        if (filters.source && evt.source !== filters.source) return false;

        if (filters.fromDate || filters.toDate) {
          const day = evt.timestamp.slice(0, 10);
          if (filters.fromDate && day < filters.fromDate) return false;
          if (filters.toDate && day > filters.toDate) return false;
        }

        if (filters.search) {
          const needle = filters.search.toLowerCase();
          const haystack = [
            evt.eventId,
            evt.actorId,
            evt.actorRole,
            evt.action,
            evt.resourceType,
            evt.resourceId ?? '',
            evt.reason ?? '',
            evt.previousStateSummary ?? '',
            evt.newStateSummary ?? '',
            evt.requestId,
          ]
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(needle)) return false;
        }

        return true;
      })
      .slice()
      .reverse();

    const total = filtered.length;
    const sliced = filtered.slice(filters.offset, filters.offset + filters.limit).map(cloneFrozenEvent);
    return {
      events: sliced,
      total,
      limit: filters.limit,
      offset: filters.offset,
      hasMore: filters.offset + sliced.length < total,
    };
  }

  summarize(
    organizationId: string,
    authorizedDivisions: readonly DivisionId[],
    divisionScope: DivisionScope,
  ): AuditSummaryResult {
    const scoped = this.events.filter(
      (evt) =>
        evt.organizationId === organizationId &&
        matchesScope(evt.divisionScope, authorizedDivisions, divisionScope),
    );

    const countsByOutcome: Record<AuditOutcome, number> = {
      success: 0,
      denied: 0,
      failed: 0,
    };
    const countsByActorType: Record<AuditActorType, number> = {
      human: 0,
      AI: 0,
      system: 0,
    };
    const countsByResourceType: Record<string, number> = {};
    let workflowApprovalEventsCount = 0;

    for (const evt of scoped) {
      countsByOutcome[evt.outcome] = (countsByOutcome[evt.outcome] ?? 0) + 1;
      countsByActorType[evt.actorType] = (countsByActorType[evt.actorType] ?? 0) + 1;
      countsByResourceType[evt.resourceType] = (countsByResourceType[evt.resourceType] ?? 0) + 1;
      if (
        evt.resourceType === 'workflow' &&
        (evt.action.includes('approved') ||
          evt.action.includes('rejected') ||
          evt.action.includes('changes_requested') ||
          evt.action.includes('submitted'))
      ) {
        workflowApprovalEventsCount += 1;
      }
    }

    const integrity = this.verifyIntegrity();
    const latest = scoped.length > 0 ? scoped[scoped.length - 1].timestamp : null;

    return {
      organizationId,
      divisionScope,
      totalEvents: scoped.length,
      countsByOutcome,
      countsByActorType,
      countsByResourceType,
      deniedEventsCount: countsByOutcome.denied,
      failedEventsCount: countsByOutcome.failed,
      aiEventsCount: countsByActorType.AI,
      workflowApprovalEventsCount,
      latestEventAt: latest,
      integrityStatus: integrity.valid ? 'VERIFIED' : 'TAMPER_DETECTED',
    };
  }

  listRecent(limit = 50): readonly AuditEvent[] {
    const safeLimit = Math.max(1, Math.min(limit, this.policy.maxInMemoryEvents));
    return this.events.slice(-safeLimit).reverse().map(cloneFrozenEvent);
  }

  verifyIntegrity(): AuditIntegrityReport {
    const invalidEventIds: string[] = [];
    for (const evt of this.events) {
      const result = verifyAuditEventIntegrity(evt);
      if (!result.valid) {
        invalidEventIds.push(typeof evt.eventId === 'string' ? evt.eventId : 'unknown');
      }
    }
    return {
      valid: invalidEventIds.length === 0,
      checkedCount: this.events.length,
      invalidCount: invalidEventIds.length,
      invalidEventIds,
    };
  }
}
