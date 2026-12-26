import crypto from 'node:crypto';
import type { AuthenticatedContext, DivisionId, DivisionScope } from '../types/api';
import { ForbiddenError, NotFoundError, ValidationError } from '../utils/errors';
import { auditService } from '../core/audit/auditService';
import {
  createAutomationSubsystem,
  type AutomationDefinition,
  type AutomationExecution,
} from '../core/automation';
import {
  createIntegrationSubsystem,
  type IntegrationCategory,
  type IntegrationConnection,
  type IntegrationHealthReport,
  type WebhookVerificationResult,
} from '../core/integrations';
import { assertDivisionAccess, assertPermission } from '../core/permissions/rbacPolicy';

const VALID_CATEGORIES = new Set<IntegrationCategory>([
  'communication',
  'productivity',
  'business_operations',
  'automation',
]);

// Ephemeral local-only signing secret for webhook simulation tests (never exposed or logged).
const SANDBOX_WEBHOOK_SIM_SECRET = crypto.randomBytes(32).toString('hex');

export const integrationSubsystem = createIntegrationSubsystem();
export const automationSubsystem = createAutomationSubsystem({
  registry: integrationSubsystem.registry,
  integrationExecution: integrationSubsystem.executionService,
});

function resolveDivisionScope(
  auth: AuthenticatedContext,
  rawScope?: unknown,
): DivisionScope {
  if (typeof rawScope === 'string' && (rawScope === 'all' || rawScope === 'adziink' || rawScope === 'tamkin_express')) {
    assertDivisionAccess(auth, rawScope);
    return rawScope;
  }
  if (
    auth.allowedDivisions.includes('adziink') &&
    auth.allowedDivisions.includes('tamkin_express')
  ) {
    return 'all';
  }
  return auth.allowedDivisions[0] ?? 'adziink';
}

function recordAudit(params: {
  requestId: string;
  auth: AuthenticatedContext;
  action: string;
  resourceType: 'integration' | 'automation' | 'webhook';
  resourceId?: string;
  divisionScope: DivisionScope;
  outcome: 'success' | 'denied' | 'failed';
  reason?: string;
  previousStateSummary?: string;
  newStateSummary?: string;
  metadata?: Record<string, unknown>;
}) {
  auditService.recordBestEffort({
    organizationId: params.auth.organizationId,
    divisionScope: params.divisionScope,
    actorId: params.auth.actorId,
    actorRole: params.auth.role,
    actorType: 'human',
    action: params.action,
    resourceType: params.resourceType,
    resourceId: params.resourceId,
    previousStateSummary: params.previousStateSummary,
    newStateSummary: params.newStateSummary,
    outcome: params.outcome,
    reason: params.reason,
    requestId: params.requestId,
    source: 'API',
    metadata: params.metadata,
  });
}

export async function listIntegrationsForCaller(params: {
  auth: AuthenticatedContext;
  divisionScope?: unknown;
  category?: unknown;
  requestId: string;
}) {
  try {
    const scope = resolveDivisionScope(params.auth, params.divisionScope);
    integrationSubsystem.permissions.assertCanRead(params.auth, scope);

    const category =
      typeof params.category === 'string' && VALID_CATEGORIES.has(params.category as IntegrationCategory)
        ? (params.category as IntegrationCategory)
        : undefined;

    const providers = category
      ? integrationSubsystem.registry.listByCategory(category, scope)
      : integrationSubsystem.registry.list(scope);

    const data = await Promise.all(
      providers.map(async (provider) => {
        const connection: IntegrationConnection =
          await integrationSubsystem.healthService.getOrCreateConnection(
            params.auth.organizationId,
            scope,
            provider.metadata.providerId,
          );
        const credentialRequirements =
          integrationSubsystem.credentialProvider.describeRequiredAuth(
            provider.metadata.providerId,
            provider.metadata.authMethod,
            provider.metadata.configurationRequirements,
          );
        return {
          ...provider.metadata,
          connection,
          credentialRequirements,
        };
      }),
    );

    return {
      organizationId: params.auth.organizationId,
      divisionScope: scope,
      storageMode: 'IN_MEMORY_SANDBOX' as const,
      liveExecutionEnabled: false as const,
      count: data.length,
      data,
    };
  } catch (err) {
    if (err instanceof ForbiddenError) {
      recordAudit({
        requestId: params.requestId,
        auth: params.auth,
        action: 'integration.unauthorized_access',
        resourceType: 'integration',
        divisionScope: 'all',
        outcome: 'denied',
        reason: err.message,
      });
    }
    throw err;
  }
}

export async function getIntegrationStatusForCaller(params: {
  auth: AuthenticatedContext;
  divisionScope?: unknown;
}) {
  const scope = resolveDivisionScope(params.auth, params.divisionScope);
  integrationSubsystem.permissions.assertCanRead(params.auth, scope);
  return integrationSubsystem.healthService.getStatusSummary(params.auth.organizationId, scope);
}

export async function getIntegrationDetailForCaller(params: {
  auth: AuthenticatedContext;
  providerId: string;
  divisionScope?: unknown;
  requestId: string;
}) {
  const scope = resolveDivisionScope(params.auth, params.divisionScope);
  integrationSubsystem.permissions.assertCanRead(params.auth, scope);
  const provider = integrationSubsystem.registry.get(params.providerId);
  if (!provider) {
    throw new NotFoundError(`Integration provider "${params.providerId}" was not found.`);
  }
  try {
    integrationSubsystem.permissions.assertProviderAllowedForDivision(provider.metadata, scope);
  } catch (err) {
    recordAudit({
      requestId: params.requestId,
      auth: params.auth,
      action: 'integration.unauthorized_access',
      resourceType: 'integration',
      resourceId: params.providerId,
      divisionScope: scope,
      outcome: 'denied',
      reason: err instanceof Error ? err.message : 'Division denied.',
    });
    throw err;
  }

  const connection = await integrationSubsystem.healthService.getOrCreateConnection(
    params.auth.organizationId,
    scope,
    params.providerId,
  );
  const credentialRequirements = integrationSubsystem.credentialProvider.describeRequiredAuth(
    provider.metadata.providerId,
    provider.metadata.authMethod,
    provider.metadata.configurationRequirements,
  );

  return {
    ...provider.metadata,
    connection,
    credentialRequirements,
    capabilities: provider.getCapabilities(scope),
  };
}

export function getIntegrationCapabilitiesForCaller(params: {
  auth: AuthenticatedContext;
  providerId: string;
  divisionScope?: unknown;
}) {
  const scope = resolveDivisionScope(params.auth, params.divisionScope);
  integrationSubsystem.permissions.assertCanRead(params.auth, scope);
  const provider = integrationSubsystem.registry.get(params.providerId);
  if (!provider) {
    throw new NotFoundError(`Integration provider "${params.providerId}" was not found.`);
  }
  return {
    providerId: params.providerId,
    divisionScope: scope,
    simulatedOnly: true as const,
    capabilities: provider.getCapabilities(scope),
  };
}

export async function testIntegrationConnectionForCaller(params: {
  auth: AuthenticatedContext;
  providerId: string;
  divisionScope?: unknown;
  requestId: string;
}): Promise<IntegrationHealthReport> {
  const scope = resolveDivisionScope(params.auth, params.divisionScope);
  try {
    integrationSubsystem.permissions.assertCanTestConnection(params.auth, scope);
  } catch (err) {
    recordAudit({
      requestId: params.requestId,
      auth: params.auth,
      action: 'integration.connection_test_denied',
      resourceType: 'integration',
      resourceId: params.providerId,
      divisionScope: scope,
      outcome: 'denied',
      reason: err instanceof Error ? err.message : 'Forbidden.',
    });
    throw err;
  }

  const provider = integrationSubsystem.registry.get(params.providerId);
  if (!provider) {
    throw new NotFoundError(`Integration provider "${params.providerId}" was not found.`);
  }

  const report = await integrationSubsystem.healthService.runSimulatedHealthCheck(
    params.auth.organizationId,
    scope,
    params.providerId,
  );

  recordAudit({
    requestId: params.requestId,
    auth: params.auth,
    action: 'integration.connection_test_simulated',
    resourceType: 'integration',
    resourceId: params.providerId,
    divisionScope: scope,
    outcome: 'success',
    newStateSummary: `${report.mode} health check: ${report.healthStatus}`,
    metadata: {
      providerId: params.providerId,
      connectionStatus: report.connectionStatus,
      healthStatus: report.healthStatus,
      mode: report.mode,
      liveApiReachable: false,
      credentialConnected: false,
    },
  });

  return report;
}

export function simulateInboundWebhookForCaller(params: {
  auth: AuthenticatedContext;
  requestId: string;
  body: Record<string, unknown>;
}): WebhookVerificationResult {
  assertPermission(params.auth, 'workforce:manage');
  const divisionId = (params.body.divisionId === 'tamkin_express'
    ? 'tamkin_express'
    : 'adziink') as DivisionId;
  assertDivisionAccess(params.auth, divisionId);

  const eventId = String(params.body.eventId ?? `evt-sim-${crypto.randomUUID().slice(0, 8)}`);
  const eventType = String(params.body.eventType ?? 'lead.created');
  const providerId = String(params.body.providerId ?? 'webhooks');
  const idempotencyKey = String(params.body.idempotencyKey ?? `idem-${eventId}`);
  const payload =
    params.body.payload && typeof params.body.payload === 'object' && !Array.isArray(params.body.payload)
      ? (params.body.payload as Record<string, unknown>)
      : {};
  const rawBody = JSON.stringify(payload);
  const timestampHeader =
    typeof params.body.timestamp === 'string' && params.body.timestamp.trim()
      ? params.body.timestamp.trim()
      : String(Math.floor(Date.now() / 1000));
  const useValidSignature = params.body.simulateInvalidSignature !== true;
  const signatureHeader =
    typeof params.body.signature === 'string'
      ? params.body.signature
      : useValidSignature
        ? integrationSubsystem.webhookVerifier.sign(
            SANDBOX_WEBHOOK_SIM_SECRET,
            timestampHeader,
            rawBody,
          )
        : 'sha256=invalid_signature_simulation';

  const result = integrationSubsystem.webhookProcessor.verifyInbound({
    input: {
      providerId,
      organizationId: String(params.body.organizationId ?? params.auth.organizationId),
      divisionId,
      eventId,
      eventType,
      idempotencyKey,
      timestampHeader,
      signatureHeader,
      rawBody,
      payload,
    },
    expectedOrganizationId: params.auth.organizationId,
    signingSecret: SANDBOX_WEBHOOK_SIM_SECRET,
  });

  recordAudit({
    requestId: params.requestId,
    auth: params.auth,
    action: result.accepted ? 'webhook.simulated_verified' : 'webhook.validation_failed',
    resourceType: 'webhook',
    resourceId: eventId,
    divisionScope: divisionId,
    outcome: result.accepted ? 'success' : 'failed',
    reason: result.reason,
    metadata: {
      providerId,
      eventType,
      status: result.status,
      duplicate: result.duplicate,
      mutatedCompanyData: false,
    },
  });

  return result;
}

// ── Automation Service Methods ───────────────────────────────────────────────

export function listAutomationsForCaller(params: {
  auth: AuthenticatedContext;
  divisionScope?: unknown;
}) {
  const scope = params.divisionScope
    ? resolveDivisionScope(params.auth, params.divisionScope)
    : undefined;
  const data = automationSubsystem.engine.list(params.auth, scope);
  return {
    organizationId: params.auth.organizationId,
    divisionScope: scope ?? 'all',
    storageMode: 'IN_MEMORY_SANDBOX' as const,
    autonomousExecutionEnabled: false as const,
    liveExecutionEnabled: false as const,
    count: data.length,
    data,
  };
}

export function createAutomationForCaller(params: {
  auth: AuthenticatedContext;
  requestId: string;
  body: unknown;
}): AutomationDefinition {
  const created = automationSubsystem.engine.create(params.auth, params.body);
  recordAudit({
    requestId: params.requestId,
    auth: params.auth,
    action: 'automation.created',
    resourceType: 'automation',
    resourceId: created.automationId,
    divisionScope: created.divisionScope,
    outcome: 'success',
    newStateSummary: `state=${created.state}, trigger=${created.trigger.type}, actions=${created.actions.length}`,
    metadata: {
      automationId: created.automationId,
      triggerType: created.trigger.type,
      actionCount: created.actions.length,
      conditionCount: created.conditions.length,
      liveExecutionEnabled: false,
    },
  });
  return created;
}

export function getAutomationForCaller(params: {
  auth: AuthenticatedContext;
  automationId: string;
}): AutomationDefinition {
  return automationSubsystem.engine.getById(params.auth, params.automationId);
}

export function updateAutomationForCaller(params: {
  auth: AuthenticatedContext;
  requestId: string;
  automationId: string;
  body: unknown;
}): AutomationDefinition {
  const prev = automationSubsystem.engine.getById(params.auth, params.automationId);
  const updated = automationSubsystem.engine.update(params.auth, params.automationId, params.body);
  recordAudit({
    requestId: params.requestId,
    auth: params.auth,
    action: 'automation.updated',
    resourceType: 'automation',
    resourceId: updated.automationId,
    divisionScope: updated.divisionScope,
    outcome: 'success',
    previousStateSummary: `state=${prev.state}`,
    newStateSummary: `state=${updated.state}`,
    metadata: {
      automationId: updated.automationId,
      triggerType: updated.trigger.type,
      actionCount: updated.actions.length,
    },
  });
  return updated;
}

export function submitAutomationForCaller(params: {
  auth: AuthenticatedContext;
  requestId: string;
  automationId: string;
  comment?: string;
}): AutomationDefinition {
  const prev = automationSubsystem.engine.getById(params.auth, params.automationId);
  const updated = automationSubsystem.engine.submitForApproval(
    params.auth,
    params.automationId,
    params.comment,
  );
  recordAudit({
    requestId: params.requestId,
    auth: params.auth,
    action: 'automation.submitted',
    resourceType: 'automation',
    resourceId: updated.automationId,
    divisionScope: updated.divisionScope,
    outcome: 'success',
    previousStateSummary: `state=${prev.state}`,
    newStateSummary: `state=${updated.state}`,
  });
  return updated;
}

export function approveAutomationForCaller(params: {
  auth: AuthenticatedContext;
  requestId: string;
  automationId: string;
  comment?: string;
  activate?: boolean;
  actorType?: 'human' | 'AI';
}): AutomationDefinition {
  try {
    const prev = automationSubsystem.engine.getById(params.auth, params.automationId);
    const updated = automationSubsystem.engine.approve(params.auth, params.automationId, {
      comment: params.comment,
      activate: params.activate,
      actorType: params.actorType,
    });
    recordAudit({
      requestId: params.requestId,
      auth: params.auth,
      action: 'automation.approved',
      resourceType: 'automation',
      resourceId: updated.automationId,
      divisionScope: updated.divisionScope,
      outcome: 'success',
      previousStateSummary: `state=${prev.state}`,
      newStateSummary: `state=${updated.state}`,
      metadata: {
        activated: Boolean(params.activate),
        liveExecutionEnabled: false,
      },
    });
    return updated;
  } catch (err) {
    if (err instanceof ForbiddenError) {
      recordAudit({
        requestId: params.requestId,
        auth: params.auth,
        action: 'automation.approval_denied',
        resourceType: 'automation',
        resourceId: params.automationId,
        divisionScope: 'all',
        outcome: 'denied',
        reason: err.message,
      });
    }
    throw err;
  }
}

export function pauseAutomationForCaller(params: {
  auth: AuthenticatedContext;
  requestId: string;
  automationId: string;
  comment?: string;
}): AutomationDefinition {
  const prev = automationSubsystem.engine.getById(params.auth, params.automationId);
  const updated = automationSubsystem.engine.pause(
    params.auth,
    params.automationId,
    params.comment,
  );
  recordAudit({
    requestId: params.requestId,
    auth: params.auth,
    action: 'automation.paused',
    resourceType: 'automation',
    resourceId: updated.automationId,
    divisionScope: updated.divisionScope,
    outcome: 'success',
    previousStateSummary: `state=${prev.state}`,
    newStateSummary: `state=${updated.state}`,
  });
  return updated;
}

export function disableAutomationForCaller(params: {
  auth: AuthenticatedContext;
  requestId: string;
  automationId: string;
  comment?: string;
}): AutomationDefinition {
  const prev = automationSubsystem.engine.getById(params.auth, params.automationId);
  const updated = automationSubsystem.engine.disable(
    params.auth,
    params.automationId,
    params.comment,
  );
  recordAudit({
    requestId: params.requestId,
    auth: params.auth,
    action: 'automation.disabled',
    resourceType: 'automation',
    resourceId: updated.automationId,
    divisionScope: updated.divisionScope,
    outcome: 'success',
    previousStateSummary: `state=${prev.state}`,
    newStateSummary: `state=${updated.state}`,
  });
  return updated;
}

export async function runAutomationDryRunForCaller(params: {
  auth: AuthenticatedContext;
  requestId: string;
  automationId: string;
  triggerContext?: Record<string, unknown>;
  humanApprovedForRun?: boolean;
}): Promise<AutomationExecution> {
  if (
    params.triggerContext !== undefined &&
    (typeof params.triggerContext !== 'object' ||
      params.triggerContext === null ||
      Array.isArray(params.triggerContext))
  ) {
    throw new ValidationError('triggerContext must be an object.');
  }

  const execution = await automationSubsystem.engine.runDryRun({
    auth: params.auth,
    automationId: params.automationId,
    requestId: params.requestId,
    triggerContext: params.triggerContext,
    humanApprovedForRun: params.humanApprovedForRun,
  });

  recordAudit({
    requestId: params.requestId,
    auth: params.auth,
    action: 'automation.dry_run_executed',
    resourceType: 'automation',
    resourceId: params.automationId,
    divisionScope: execution.divisionScope,
    outcome: execution.status === 'FAILED' ? 'failed' : 'success',
    newStateSummary: `mode=DRY_RUN, status=${execution.status}, proposals=${execution.proposals.length}`,
    metadata: {
      executionId: execution.executionId,
      mode: execution.mode,
      status: execution.status,
      conditionsMatched: execution.conditionsMatched,
      proposalCount: execution.proposals.length,
      realExternalActionsExecuted: 0,
    },
  });

  return execution;
}

export function getAutomationHistoryForCaller(params: {
  auth: AuthenticatedContext;
  automationId: string;
  limit?: number;
}) {
  // Ensures 404/403 when automation is outside caller scope
  automationSubsystem.engine.getById(params.auth, params.automationId);
  const data = automationSubsystem.engine.getHistory(
    params.auth,
    params.automationId,
    params.limit ?? 25,
  );
  return {
    automationId: params.automationId,
    mode: 'DRY_RUN_HISTORY' as const,
    count: data.length,
    data,
  };
}
