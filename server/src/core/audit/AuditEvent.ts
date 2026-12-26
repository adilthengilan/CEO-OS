import type { DivisionScope, UserRole } from '../../types/api';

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

export type AuditMetadataValue = string | number | boolean;

export interface AuditEvent {
  readonly eventId: string;
  /** Compatibility alias kept equal to eventId. */
  readonly id: string;
  readonly organizationId: string;
  readonly divisionScope: DivisionScope;
  readonly actorId: string;
  readonly actorRole: UserRole;
  readonly actorType: AuditActorType;
  readonly action: string;
  readonly resourceType: AuditResourceType;
  readonly resourceId?: string;
  readonly previousStateSummary?: string;
  readonly newStateSummary?: string;
  readonly outcome: AuditOutcome;
  readonly reason?: string;
  readonly timestamp: string;
  readonly requestId: string;
  readonly correlationId: string;
  readonly source: AuditSource;
  readonly metadata?: Readonly<Record<string, AuditMetadataValue>>;
  readonly integrityHash: string;
  readonly isDemoData: true;
  readonly storageMode: 'IN_MEMORY_DEMO_AUDIT';
}

export interface CreateAuditEventInput {
  readonly organizationId: string;
  readonly divisionScope: DivisionScope;
  readonly actorId: string;
  readonly actorRole: UserRole;
  readonly actorType: AuditActorType;
  readonly action: string;
  readonly resourceType: AuditResourceType;
  readonly resourceId?: string;
  readonly previousStateSummary?: string;
  readonly newStateSummary?: string;
  readonly outcome: AuditOutcome;
  readonly reason?: string;
  readonly requestId: string;
  readonly correlationId?: string;
  readonly source: AuditSource;
  readonly metadata?: Record<string, unknown>;
}
