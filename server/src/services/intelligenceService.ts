import { CEOBrain } from '../core/ai/orchestration/CEOBrain';
import { detectPromptInjectionSignals } from '../core/ai/security/AIPromptSecurity';
import {
  IntelligenceRequestType,
  type IntelligenceResponsePayload,
} from '../core/ai/types/intelligence';
import { GroqClientError } from '../core/ai/providers/GroqClient';
import { auditService, type AuditResourceType } from '../core/audit/auditService';
import { assertDivisionAccess, assertPermission } from '../core/permissions/rbacPolicy';
import type { AuthenticatedContext, DivisionScope } from '../types/api';
import { companyDataService } from './companyDataService';

export interface ProcessIntelligenceParams {
  readonly requestId: string;
  readonly authContext: AuthenticatedContext;
  readonly requestType: IntelligenceRequestType;
  readonly prompt: string;
  readonly divisionScope: DivisionScope;
  readonly departmentId?: string;
}

const ceoBrain = new CEOBrain({
  repositories: companyDataService.repositories,
});

function resolveSuccessAuditAction(requestType: IntelligenceRequestType): {
  action: string;
  resourceType: AuditResourceType;
} {
  if (requestType === IntelligenceRequestType.GenerateStrategy) {
    return { action: 'ai.strategy_proposal_generated', resourceType: 'strategy' };
  }
  if (requestType === IntelligenceRequestType.GenerateTaskPlan) {
    return { action: 'ai.task_plan_generated', resourceType: 'task' };
  }
  return { action: 'ai.intelligence_requested', resourceType: 'intelligence' };
}

/**
 * Coordinates permission checks, division scope authorization, CEOBrain
 * planning execution (MockAIProvider / GroqAIProvider), and metadata-only auditing.
 */
export async function processIntelligenceRequest(
  params: ProcessIntelligenceParams,
): Promise<IntelligenceResponsePayload> {
  assertPermission(params.authContext, 'intelligence:request');
  assertDivisionAccess(params.authContext, params.divisionScope);

  const signalReport = detectPromptInjectionSignals(params.prompt);

  let response: IntelligenceResponsePayload;
  try {
    response = await ceoBrain.run({
      request: {
        requestId: params.requestId,
        requestType: params.requestType,
        prompt: params.prompt,
        divisionScope: params.divisionScope,
        departmentId: params.departmentId,
      },
      organizationId: params.authContext.organizationId,
      authorizedDivisions: params.authContext.allowedDivisions,
    });
  } catch (err) {
    const isRateLimit = err instanceof GroqClientError && err.category === 'rate_limited';
    auditService.recordBestEffort({
      organizationId: params.authContext.organizationId,
      divisionScope: params.divisionScope,
      actorId: params.authContext.actorId,
      actorRole: params.authContext.role,
      actorType: 'AI',
      action: isRateLimit ? 'ai.provider_rate_limited' : 'ai.provider_failed',
      resourceType: 'intelligence',
      resourceId: params.requestId,
      outcome: 'failed',
      reason: err instanceof Error ? err.message : 'AI provider invocation failed.',
      requestId: params.requestId,
      correlationId: params.requestId,
      source: 'AI',
      metadata: {
        requestType: params.requestType,
        promptLength: params.prompt.length,
        injectionSignalsDetected: signalReport.injectionSignalsDetected,
        delimitersEscaped: signalReport.delimitersEscaped,
      },
    });
    throw err;
  }

  const { action, resourceType } = resolveSuccessAuditAction(params.requestType);

  // Record metadata only — never log raw prompts or personal data.
  auditService.record({
    organizationId: params.authContext.organizationId,
    divisionScope: params.divisionScope,
    actorId: params.authContext.actorId,
    actorRole: params.authContext.role,
    actorType: 'AI',
    action,
    resourceType,
    resourceId: response.requestId,
    newStateSummary: `provider=${response.provider}, mode=${response.mode}, executionStatus=${response.executionStatus}`,
    outcome: 'success',
    requestId: params.requestId,
    correlationId: params.requestId,
    source: 'AI',
    metadata: {
      requestType: params.requestType,
      promptLength: params.prompt.length,
      provider: response.provider,
      mode: response.mode,
      executionStatus: response.executionStatus,
      approvalRequired: response.approvalRequired,
      proposedStrategiesCount: response.proposedStrategies.length,
      proposedTasksCount: response.proposedTasks.length,
      injectionSignalsDetected: signalReport.injectionSignalsDetected,
      delimitersEscaped: signalReport.delimitersEscaped,
      ...(signalReport.detectedCategories.length > 0
        ? { securityCategories: signalReport.detectedCategories.join(',') }
        : {}),
    },
  });

  return response;
}
