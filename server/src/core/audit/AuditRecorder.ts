import type { DivisionScope, UserRole } from '../../types/api';
import type {
  AuditActorType,
  AuditEvent,
  AuditOutcome,
  AuditResourceType,
  AuditSource,
  CreateAuditEventInput,
} from './AuditEvent';
import { validateAndBuildAuditEvent } from './AuditEventValidator';
import type { AuditRepository } from './AuditRepository';
import {
  DEFAULT_AUDIT_RETENTION_POLICY,
  type AuditRetentionPolicyConfig,
} from './AuditRetentionPolicy';
import { InMemoryAuditRepository } from './InMemoryAuditRepository';

export interface LegacyAuditAppendInput {
  readonly requestId: string;
  readonly organizationId: string;
  readonly divisionScope: DivisionScope;
  readonly actorId: string;
  readonly actorRole: UserRole;
  readonly actorType?: AuditActorType;
  readonly action: string;
  readonly resourceType: AuditResourceType;
  readonly resourceId?: string;
  readonly previousStateSummary?: string;
  readonly newStateSummary?: string;
  readonly outcome: AuditOutcome | 'recorded' | 'blocked_phase_gate';
  readonly reason?: string;
  readonly correlationId?: string;
  readonly source?: AuditSource;
  readonly metadata?: Record<string, unknown>;
}

function normalizeLegacyOutcome(
  raw: LegacyAuditAppendInput['outcome'],
): AuditOutcome {
  if (raw === 'recorded') return 'success';
  if (raw === 'blocked_phase_gate') return 'denied';
  return raw;
}

function inferActorType(input: LegacyAuditAppendInput): AuditActorType {
  if (input.actorType) return input.actorType;
  if (
    input.action.startsWith('ai.') ||
    input.action.startsWith('intelligence.') ||
    input.action.startsWith('workforce.')
  ) {
    return 'AI';
  }
  if (input.actorId === 'unauthenticated' || input.actorId === 'system') {
    return 'system';
  }
  return 'human';
}

function inferSource(input: LegacyAuditAppendInput): AuditSource {
  if (input.source) return input.source;
  if (input.resourceType === 'workflow') return 'workflow';
  if (input.resourceType === 'intelligence' || input.resourceType === 'workforce') return 'AI';
  if (input.actorId === 'system') return 'system';
  return 'API';
}

/**
 * Append-only audit recording service.
 * Enforces server-side validation, secret redaction, and SHA-256 integrity hashing.
 */
export class AuditService {
  readonly repository: AuditRepository;
  private readonly policy: AuditRetentionPolicyConfig;

  constructor(
    repository: AuditRepository = new InMemoryAuditRepository(),
    policy: AuditRetentionPolicyConfig = DEFAULT_AUDIT_RETENTION_POLICY,
  ) {
    this.repository = repository;
    this.policy = policy;
  }

  record(input: CreateAuditEventInput): AuditEvent {
    const event = validateAndBuildAuditEvent(input, this.policy);
    return this.repository.append(event);
  }

  /**
   * Records security/denial/failure telemetry safely without letting secondary
   * audit formatting failures mask the original security error or grant access.
   */
  recordBestEffort(input: CreateAuditEventInput): AuditEvent | null {
    try {
      return this.record(input);
    } catch {
      return null;
    }
  }

  /**
   * Backward-compatible append helper supporting both legacy Phase 2–8.2
   * fields and structured Phase 8.3 fields.
   */
  append(input: LegacyAuditAppendInput): AuditEvent {
    return this.record({
      organizationId: input.organizationId,
      divisionScope: input.divisionScope,
      actorId: input.actorId,
      actorRole: input.actorRole,
      actorType: inferActorType(input),
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      previousStateSummary: input.previousStateSummary,
      newStateSummary: input.newStateSummary,
      outcome: normalizeLegacyOutcome(input.outcome),
      reason: input.reason,
      requestId: input.requestId,
      correlationId: input.correlationId,
      source: inferSource(input),
      metadata: input.metadata,
    });
  }

  listRecent(limit = 50): readonly AuditEvent[] {
    return this.repository.listRecent(limit);
  }
}
