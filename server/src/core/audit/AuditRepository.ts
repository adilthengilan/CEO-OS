import type { DivisionId, DivisionScope } from '../../types/api';
import type {
  AuditActorType,
  AuditEvent,
  AuditOutcome,
  AuditResourceType,
  AuditSource,
} from './AuditEvent';

export interface AuditQueryFilters {
  readonly organizationId: string;
  readonly authorizedDivisions: readonly DivisionId[];
  readonly divisionScope: DivisionScope;
  readonly actorId?: string;
  readonly actorType?: AuditActorType;
  readonly action?: string;
  readonly resourceType?: AuditResourceType;
  readonly outcome?: AuditOutcome;
  readonly source?: AuditSource;
  readonly fromDate?: string;
  readonly toDate?: string;
  readonly search?: string;
  readonly limit: number;
  readonly offset: number;
}

export interface AuditQueryResult {
  readonly events: readonly AuditEvent[];
  readonly total: number;
  readonly limit: number;
  readonly offset: number;
  readonly hasMore: boolean;
}

export interface AuditSummaryResult {
  readonly organizationId: string;
  readonly divisionScope: DivisionScope;
  readonly totalEvents: number;
  readonly countsByOutcome: Readonly<Record<AuditOutcome, number>>;
  readonly countsByActorType: Readonly<Record<AuditActorType, number>>;
  readonly countsByResourceType: Readonly<Record<string, number>>;
  readonly deniedEventsCount: number;
  readonly failedEventsCount: number;
  readonly aiEventsCount: number;
  readonly workflowApprovalEventsCount: number;
  readonly latestEventAt: string | null;
  readonly integrityStatus: 'VERIFIED' | 'TAMPER_DETECTED';
}

export interface AuditIntegrityReport {
  readonly valid: boolean;
  readonly checkedCount: number;
  readonly invalidCount: number;
  readonly invalidEventIds: readonly string[];
}

/**
 * Append-only audit repository abstraction.
 * Intentionally excludes update and delete operations so a future Firestore
 * adapter can replace InMemoryAuditRepository without altering business logic.
 */
export interface AuditRepository {
  append(event: AuditEvent): AuditEvent;
  findById(
    eventId: string,
    organizationId: string,
    authorizedDivisions: readonly DivisionId[],
  ): AuditEvent | null;
  query(filters: AuditQueryFilters): AuditQueryResult;
  summarize(
    organizationId: string,
    authorizedDivisions: readonly DivisionId[],
    divisionScope: DivisionScope,
  ): AuditSummaryResult;
  listRecent(limit?: number): readonly AuditEvent[];
  verifyIntegrity(): AuditIntegrityReport;
}
