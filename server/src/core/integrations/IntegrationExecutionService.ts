import crypto from 'node:crypto';
import { ForbiddenError, NotFoundError } from '../../utils/errors';
import { redactCredentialFields } from './IntegrationCredentialProvider';
import type { IntegrationPermissionService } from './IntegrationPermissionService';
import type { IntegrationRegistry } from './IntegrationRegistry';
import type {
  IntegrationEvent,
  IntegrationExecutionRequest,
  IntegrationExecutionResult,
} from './types';

export type IntegrationEventRecorder = (event: IntegrationEvent) => void;

/**
 * Coordinates safe DRY_RUN execution across registered sandbox adapters.
 * Strictly blocks live external execution and requires human approval for writes.
 */
export class IntegrationExecutionService {
  private readonly registry: IntegrationRegistry;
  private readonly permissions: IntegrationPermissionService;
  private readonly onEvent?: IntegrationEventRecorder;
  private readonly events: IntegrationEvent[] = [];

  constructor(deps: {
    readonly registry: IntegrationRegistry;
    readonly permissions: IntegrationPermissionService;
    readonly onEvent?: IntegrationEventRecorder;
  }) {
    this.registry = deps.registry;
    this.permissions = deps.permissions;
    this.onEvent = deps.onEvent;
  }

  private recordEvent(event: IntegrationEvent): void {
    this.events.unshift(event);
    if (this.events.length > 250) {
      this.events.length = 250;
    }
    this.onEvent?.(event);
  }

  listRecentEvents(organizationId: string, limit = 50): readonly IntegrationEvent[] {
    return this.events
      .filter((e) => e.organizationId === organizationId)
      .slice(0, Math.min(Math.max(limit, 1), 100));
  }

  async executeDryRun(request: IntegrationExecutionRequest): Promise<IntegrationExecutionResult> {
    if (request.dryRun !== true) {
      throw new ForbiddenError(
        'Live external execution is disabled in Phase 8.5. Only DRY_RUN execution is permitted.',
      );
    }

    const provider = this.registry.get(request.providerId);
    if (!provider) {
      throw new NotFoundError(`Integration provider "${request.providerId}" was not found.`);
    }

    this.permissions.assertProviderAllowedForDivision(provider.metadata, request.divisionScope);

    const capability = provider
      .getCapabilities(request.divisionScope)
      .find((c) => c.operation === request.operation);
    if (!capability) {
      throw new NotFoundError(
        `Capability "${request.operation}" is not registered on provider "${request.providerId}" for scope "${request.divisionScope}".`,
      );
    }

    const sanitizedPayload = redactCredentialFields(request.payload);

    if (this.permissions.requiresHumanApproval(capability) && !request.approvedByHuman) {
      this.recordEvent({
        eventId: `ievt-${crypto.randomUUID()}`,
        providerId: request.providerId,
        organizationId: request.organizationId,
        divisionScope: request.divisionScope,
        eventType: 'integration.dry_run_blocked_approval_required',
        operation: request.operation,
        outcome: 'DENIED',
        timestamp: new Date().toISOString(),
        requestId: request.requestId,
        idempotencyKey: request.idempotencyKey,
        sanitizedSummary: `DRY_RUN proposal blocked for ${request.providerId}:${request.operation} pending human approval.`,
        metadata: {
          approvalRequired: true,
          dryRun: true,
        },
      });
      throw new ForbiddenError(
        `Operation "${request.operation}" on "${request.providerId}" requires human approval before execution.`,
      );
    }

    const result = await provider.executeDryRun(request, sanitizedPayload);

    this.recordEvent({
      eventId: `ievt-${crypto.randomUUID()}`,
      providerId: request.providerId,
      organizationId: request.organizationId,
      divisionScope: request.divisionScope,
      eventType: 'integration.dry_run_simulated',
      operation: request.operation,
      outcome: 'SIMULATED',
      timestamp: result.executedAt,
      requestId: request.requestId,
      idempotencyKey: request.idempotencyKey,
      sanitizedSummary: result.summary,
      metadata: {
        executionMode: result.executionMode,
        simulationStatus: result.simulationStatus,
        realNetworkCallExecuted: false,
        externalMutationPerformed: false,
      },
    });

    return result;
  }
}
