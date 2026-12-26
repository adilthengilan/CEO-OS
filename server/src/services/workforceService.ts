import { aiJobManager } from '../core/ai/jobs/AIJobManager';
import type { AIJobRecord } from '../core/ai/jobs/AIJobTypes';
import { GroqClientError } from '../core/ai/providers/GroqClient';
import { detectPromptInjectionSignals } from '../core/ai/security/AIPromptSecurity';
import { auditService } from '../core/audit/auditService';
import { assertDivisionAccess, assertPermission } from '../core/permissions/rbacPolicy';
import { WorkforceOrchestrator } from '../core/workforce/orchestration/WorkforceOrchestrator';
import type {
  AgentConsultationResponse,
  ConsolidatedBriefingResponse,
  ExecutiveAgentDefinition,
  ExecutiveAgentId,
} from '../core/workforce/types/agent';
import type { AuthenticatedContext, DivisionScope } from '../types/api';
import { companyDataService } from './companyDataService';

const orchestrator = new WorkforceOrchestrator({
  repositories: companyDataService.repositories,
});

export interface ConsultExecutiveAgentParams {
  readonly requestId: string;
  readonly authContext: AuthenticatedContext;
  readonly agentId: string;
  readonly prompt: string;
  readonly divisionScope: DivisionScope;
}

export interface RequestExecutiveBriefingParams {
  readonly requestId: string;
  readonly authContext: AuthenticatedContext;
  readonly divisionScope: DivisionScope;
  readonly prompt?: string;
  readonly agentIds?: readonly string[];
  readonly concurrency?: number;
}

export function listExecutiveAgents(
  authContext: AuthenticatedContext,
  divisionScope?: DivisionScope,
): ExecutiveAgentDefinition[] {
  assertPermission(authContext, 'intelligence:request');
  if (divisionScope && divisionScope !== 'all') {
    assertDivisionAccess(authContext, divisionScope);
    return orchestrator
      .listAgents(authContext.allowedDivisions)
      .filter((agent) => agent.divisionAccess.includes(divisionScope));
  }
  return orchestrator.listAgents(authContext.allowedDivisions);
}

export function getExecutiveAgentProfile(
  authContext: AuthenticatedContext,
  agentId: string,
): ExecutiveAgentDefinition {
  assertPermission(authContext, 'intelligence:request');
  return orchestrator.getAgentProfile(agentId);
}

/**
 * Coordinates permission checks, division scope enforcement, specialist agent
 * consultation (planning-only), and metadata-only audit logging.
 */
export async function consultExecutiveAgent(
  params: ConsultExecutiveAgentParams,
): Promise<AgentConsultationResponse> {
  assertPermission(params.authContext, 'intelligence:request');
  assertDivisionAccess(params.authContext, params.divisionScope);

  const signalReport = detectPromptInjectionSignals(params.prompt);

  let response: AgentConsultationResponse;
  try {
    response = await orchestrator.consultAgent({
      requestId: params.requestId,
      agentId: params.agentId,
      prompt: params.prompt,
      organizationId: params.authContext.organizationId,
      callerAuthorizedDivisions: params.authContext.allowedDivisions,
      divisionScope: params.divisionScope,
    });
  } catch (err) {
    const isRateLimit =
      err instanceof GroqClientError &&
      (err.category === 'rate_limited' || err.category === 'cooldown_active');
    auditService.recordBestEffort({
      organizationId: params.authContext.organizationId,
      divisionScope: params.divisionScope,
      actorId: params.authContext.actorId,
      actorRole: params.authContext.role,
      actorType: 'AI',
      action: isRateLimit ? 'ai.provider_rate_limited' : 'ai.agent_consultation_failed',
      resourceType: 'workforce',
      resourceId: params.agentId,
      outcome: 'failed',
      reason: err instanceof Error ? err.message : 'Agent consultation failed.',
      requestId: params.requestId,
      correlationId: params.requestId,
      source: 'AI',
      metadata: {
        agentId: params.agentId,
        promptLength: params.prompt.length,
        injectionSignalsDetected: signalReport.injectionSignalsDetected,
      },
    });
    throw err;
  }

  // Metadata-only audit entry — never log raw prompts or personal data.
  auditService.record({
    organizationId: params.authContext.organizationId,
    divisionScope: response.divisionScope,
    actorId: params.authContext.actorId,
    actorRole: params.authContext.role,
    actorType: 'AI',
    action: 'ai.agent_consulted',
    resourceType: 'workforce',
    resourceId: response.agentId,
    newStateSummary: `agent=${response.agentId}, provider=${response.provider}, executionStatus=${response.executionStatus}`,
    outcome: 'success',
    requestId: params.requestId,
    correlationId: params.requestId,
    source: 'AI',
    metadata: {
      agentId: response.agentId,
      promptLength: params.prompt.length,
      provider: response.provider,
      mode: response.mode,
      executionStatus: response.executionStatus,
      approvalRequired: response.approvalRequired,
      injectionSignalsDetected: signalReport.injectionSignalsDetected,
      delimitersEscaped: signalReport.delimitersEscaped,
      ...(signalReport.detectedCategories.length > 0
        ? { securityCategories: signalReport.detectedCategories.join(',') }
        : {}),
    },
  });

  return response;
}

function recordBriefingAudit(
  params: RequestExecutiveBriefingParams,
  briefing: ConsolidatedBriefingResponse,
  signalReport: ReturnType<typeof detectPromptInjectionSignals>,
): void {
  const action =
    briefing.briefingStatus === 'PARTIALLY_COMPLETED'
      ? 'ai.briefing_partially_completed'
      : briefing.briefingStatus === 'RATE_LIMITED'
        ? 'ai.briefing_rate_limited'
        : briefing.briefingStatus === 'FAILED'
          ? 'ai.briefing_failed'
          : briefing.briefingStatus === 'CANCELLED'
            ? 'ai.briefing_cancelled'
            : 'ai.briefing_generated';

  auditService.recordBestEffort({
    organizationId: params.authContext.organizationId,
    divisionScope: briefing.divisionScope,
    actorId: params.authContext.actorId,
    actorRole: params.authContext.role,
    actorType: 'AI',
    action,
    resourceType: 'workforce',
    resourceId: params.requestId,
    newStateSummary: `status=${briefing.briefingStatus ?? 'COMPLETED'}, completed=${briefing.participatingAgentIds.length}, failed=${briefing.failedAgentIds?.length ?? 0}, rateLimited=${briefing.rateLimitedAgentIds?.length ?? 0}`,
    outcome: briefing.briefingStatus === 'FAILED' || briefing.briefingStatus === 'RATE_LIMITED' ? 'failed' : 'success',
    requestId: params.requestId,
    correlationId: params.requestId,
    source: 'AI',
    metadata: {
      briefingStatus: briefing.briefingStatus ?? 'COMPLETED',
      partialResult: Boolean(briefing.partialResult),
      participatingCount: briefing.participatingAgentIds.length,
      failedCount: briefing.failedAgentIds?.length ?? 0,
      rateLimitedCount: briefing.rateLimitedAgentIds?.length ?? 0,
      skippedCount: briefing.skippedAgentIds.length,
      tokensSavedByOptimization: briefing.tokenOptimization?.estimatedTokensSaved ?? 0,
      promptLength: params.prompt?.length ?? 0,
      provider: briefing.provider,
      mode: briefing.mode,
      executionStatus: briefing.executionStatus,
      approvalRequired: briefing.approvalRequired,
      injectionSignalsDetected: signalReport.injectionSignalsDetected,
      delimitersEscaped: signalReport.delimitersEscaped,
      ...(signalReport.detectedCategories.length > 0
        ? { securityCategories: signalReport.detectedCategories.join(',') }
        : {}),
    },
  });
}

/**
 * Runs a consolidated CEO briefing across authorized executive advisors
 * without performing any side effects or agent-to-agent mutations.
 */
export async function requestExecutiveBriefing(
  params: RequestExecutiveBriefingParams,
): Promise<ConsolidatedBriefingResponse> {
  assertPermission(params.authContext, 'intelligence:request');
  assertDivisionAccess(params.authContext, params.divisionScope);

  const signalReport = detectPromptInjectionSignals(params.prompt ?? '');

  let briefing: ConsolidatedBriefingResponse;
  try {
    briefing = await orchestrator.generateConsolidatedBriefing({
      requestId: params.requestId,
      organizationId: params.authContext.organizationId,
      callerAuthorizedDivisions: params.authContext.allowedDivisions,
      divisionScope: params.divisionScope,
      prompt: params.prompt,
      agentIds: params.agentIds,
      concurrency: params.concurrency,
    });
  } catch (err) {
    const isRateLimit =
      err instanceof GroqClientError &&
      (err.category === 'rate_limited' || err.category === 'cooldown_active');
    auditService.recordBestEffort({
      organizationId: params.authContext.organizationId,
      divisionScope: params.divisionScope,
      actorId: params.authContext.actorId,
      actorRole: params.authContext.role,
      actorType: 'AI',
      action: isRateLimit ? 'ai.provider_rate_limited' : 'ai.briefing_failed',
      resourceType: 'workforce',
      outcome: 'failed',
      reason: err instanceof Error ? err.message : 'Executive briefing failed.',
      requestId: params.requestId,
      correlationId: params.requestId,
      source: 'AI',
      metadata: {
        promptLength: params.prompt?.length ?? 0,
        injectionSignalsDetected: signalReport.injectionSignalsDetected,
      },
    });
    throw err;
  }

  recordBriefingAudit(params, briefing, signalReport);
  return briefing;
}

/**
 * Creates a lightweight in-memory asynchronous multi-agent briefing job with bounded concurrency,
 * per-agent progress tracking, and safe AbortController cancellation.
 */
export function createExecutiveBriefingJob(
  params: RequestExecutiveBriefingParams,
): AIJobRecord {
  assertPermission(params.authContext, 'intelligence:request');
  assertDivisionAccess(params.authContext, params.divisionScope);

  const signalReport = detectPromptInjectionSignals(params.prompt ?? '');
  const requestedAgentIds: ExecutiveAgentId[] =
    params.agentIds && params.agentIds.length > 0
      ? params.agentIds.map((id) => orchestrator.getAgentProfile(id).id)
      : orchestrator.listAgents(params.authContext.allowedDivisions).map((a) => a.id);

  const job = aiJobManager.createBriefingJob({
    organizationId: params.authContext.organizationId,
    divisionScope: params.divisionScope,
    requestedByUserId: params.authContext.actorId,
    requestedAgentIds,
    executor: async (helpers) => {
      const result = await orchestrator.generateConsolidatedBriefing({
        requestId: params.requestId,
        organizationId: params.authContext.organizationId,
        callerAuthorizedDivisions: params.authContext.allowedDivisions,
        divisionScope: params.divisionScope,
        prompt: params.prompt,
        agentIds: params.agentIds,
        concurrency: params.concurrency,
        signal: helpers.signal,
        onInitializedAgents: helpers.onInitializedAgents,
        onProgress: helpers.onProgress,
      });
      recordBriefingAudit(params, result, signalReport);
      return result;
    },
  });

  auditService.recordBestEffort({
    organizationId: params.authContext.organizationId,
    divisionScope: params.divisionScope,
    actorId: params.authContext.actorId,
    actorRole: params.authContext.role,
    actorType: 'human',
    action: 'ai.job_created',
    resourceType: 'workforce',
    resourceId: job.jobId,
    newStateSummary: `type=${job.type}, agents=${job.requestedAgentIds.length}, status=${job.status}`,
    outcome: 'success',
    requestId: params.requestId,
    correlationId: params.requestId,
    source: 'API',
    metadata: {
      jobId: job.jobId,
      agentCount: job.requestedAgentIds.length,
      executionEnabled: false,
      approvalRequired: true,
    },
  });

  return job;
}

export function listAIJobsForCaller(authContext: AuthenticatedContext): AIJobRecord[] {
  assertPermission(authContext, 'workspace:read');
  return aiJobManager.listJobs({
    organizationId: authContext.organizationId,
    authorizedDivisions: authContext.allowedDivisions,
  });
}

export function getAIJobForCaller(authContext: AuthenticatedContext, jobId: string): AIJobRecord {
  assertPermission(authContext, 'workspace:read');
  return aiJobManager.getJob({
    jobId,
    organizationId: authContext.organizationId,
    authorizedDivisions: authContext.allowedDivisions,
  });
}

export function cancelAIJobForCaller(
  authContext: AuthenticatedContext,
  jobId: string,
  requestId: string,
): AIJobRecord {
  assertPermission(authContext, 'intelligence:request');
  const { job, cancelledNow } = aiJobManager.cancelJob({
    jobId,
    organizationId: authContext.organizationId,
    authorizedDivisions: authContext.allowedDivisions,
  });

  if (cancelledNow) {
    auditService.recordBestEffort({
      organizationId: authContext.organizationId,
      divisionScope: job.divisionScope,
      actorId: authContext.actorId,
      actorRole: authContext.role,
      actorType: 'human',
      action: 'ai.job_cancelled',
      resourceType: 'workforce',
      resourceId: job.jobId,
      newStateSummary: `status=${job.status}, completedAgents=${job.progress.completedAgents}`,
      outcome: 'success',
      requestId,
      correlationId: requestId,
      source: 'API',
      metadata: {
        jobId: job.jobId,
        completedAgentsPreserved: job.progress.completedAgents,
      },
    });
  }

  return job;
}
