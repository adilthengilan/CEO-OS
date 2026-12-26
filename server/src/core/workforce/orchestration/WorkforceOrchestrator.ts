import type {
  CanonicalDivisionId,
  DivisionFilterScope,
} from '../../../../../shared/domain/models';
import type { CompanyDataRepositories } from '../../../../../shared/repositories/contracts';
import { loadAIConfig } from '../../ai/config/AIConfig';
import { buildCompanyContext } from '../../ai/context/CompanyContextBuilder';
import { buildCompactSharedContext } from '../../ai/context/ContextOptimizer';
import { aiUsageTracker } from '../../ai/monitoring/AIUsageTracker';
import { createAgentProvider } from '../../ai/providers/AIProviderFactory';
import { GroqClientError } from '../../ai/providers/GroqClient';
import { estimateTokens } from '../../ai/rate-limits/TokenBudgetManager';
import { buildAgentAnalysisPayload } from '../analysis/AgentAnalysisEngine';
import { buildAgentContext } from '../context/AgentContextBuilder';
import type { AgentProvider } from '../providers/AgentProvider';
import { agentRegistry, type AgentRegistry } from '../registry/AgentRegistry';
import type {
  AgentConsultationResponse,
  BriefingAgentStatusEntry,
  BriefingAggregateStatus,
  ConsolidatedBriefingResponse,
  ExecutiveAgentDefinition,
  ExecutiveAgentId,
} from '../types/agent';
import {
  validateAgentResponse,
  validateConsolidatedBriefing,
} from '../validation/AgentResponseValidator';

export interface WorkforceOrchestratorDeps {
  readonly repositories: CompanyDataRepositories;
  readonly registry?: AgentRegistry;
  readonly provider?: AgentProvider;
  readonly briefingConcurrency?: number;
}

export interface ConsultAgentParams {
  readonly requestId: string;
  readonly agentId: string;
  readonly prompt: string;
  readonly organizationId: string;
  readonly callerAuthorizedDivisions: readonly CanonicalDivisionId[];
  readonly divisionScope: DivisionFilterScope;
  readonly signal?: AbortSignal;
  readonly sharedBaseSnapshot?: Awaited<ReturnType<typeof buildCompanyContext>>;
}

export interface BriefingParams {
  readonly requestId: string;
  readonly organizationId: string;
  readonly callerAuthorizedDivisions: readonly CanonicalDivisionId[];
  readonly divisionScope: DivisionFilterScope;
  readonly prompt?: string;
  readonly agentIds?: readonly string[];
  readonly concurrency?: number;
  readonly signal?: AbortSignal;
  readonly onInitializedAgents?: (entries: readonly BriefingAgentStatusEntry[]) => void;
  readonly onProgress?: (entry: BriefingAgentStatusEntry) => void;
}

function classifyAgentError(err: unknown): {
  readonly isRateLimited: boolean;
  readonly isCancelled: boolean;
  readonly errorCategory: string;
  readonly errorMessage: string;
  readonly retryAfterMs?: number;
} {
  if (err instanceof GroqClientError) {
    return {
      isRateLimited:
        err.category === 'rate_limited' ||
        err.category === 'cooldown_active' ||
        err.category === 'queue_full',
      isCancelled: err.category === 'cancelled',
      errorCategory: err.category,
      errorMessage: err.message,
      retryAfterMs: err.retryAfterMs,
    };
  }
  if (err instanceof Error && err.name === 'AbortError') {
    return {
      isRateLimited: false,
      isCancelled: true,
      errorCategory: 'cancelled',
      errorMessage: 'Agent request was cancelled.',
    };
  }
  return {
    isRateLimited: false,
    isCancelled: false,
    errorCategory: 'agent_error',
    errorMessage: err instanceof Error ? err.message : 'Agent consultation failed.',
  };
}

/**
 * Coordinates specialist executive consultations and consolidated CEO briefings.
 * - Reuses a single base CompanyContextSnapshot across briefing agents.
 * - Runs bounded concurrency without failing fast; preserves completed results on partial failure.
 * - Enforces strict access control, registry validation, and zero side effects.
 * - Autonomous agent-to-agent execution is explicitly disallowed.
 */
export class WorkforceOrchestrator {
  private readonly repositories: CompanyDataRepositories;
  private readonly registry: AgentRegistry;
  private readonly provider: AgentProvider;
  private readonly defaultBriefingConcurrency: number;

  constructor(deps: WorkforceOrchestratorDeps) {
    this.repositories = deps.repositories;
    this.registry = deps.registry ?? agentRegistry;
    this.provider = deps.provider ?? createAgentProvider();
    let cfgConcurrency = 1;
    try {
      cfgConcurrency = loadAIConfig().briefingConcurrency ?? 1;
    } catch {
      cfgConcurrency = 1;
    }
    this.defaultBriefingConcurrency = Math.max(
      1,
      Math.min(4, deps.briefingConcurrency ?? cfgConcurrency),
    );
  }

  listAgents(authorizedDivisions?: readonly CanonicalDivisionId[]): ExecutiveAgentDefinition[] {
    return this.registry.list({ authorizedDivisions });
  }

  getAgentProfile(agentId: string): ExecutiveAgentDefinition {
    return this.registry.requireById(agentId);
  }

  async consultAgent(params: ConsultAgentParams): Promise<AgentConsultationResponse> {
    const agent = this.registry.requireById(params.agentId);
    this.registry.assertDivisionCompatibility(agent, params.divisionScope);

    const context = await buildAgentContext({
      agent,
      repositories: this.repositories,
      organizationId: params.organizationId,
      callerAuthorizedDivisions: params.callerAuthorizedDivisions,
      requestedDivisionScope: params.divisionScope,
      sharedBaseSnapshot: params.sharedBaseSnapshot,
    });

    const analysisPayload = buildAgentAnalysisPayload({
      requestId: params.requestId,
      agent,
      prompt: params.prompt,
      context,
    });

    const raw = await this.provider.generateConsultation({
      requestId: params.requestId,
      agent,
      prompt: params.prompt,
      context,
      analysisPayload,
      signal: params.signal,
    });

    return validateAgentResponse(raw);
  }

  async generateConsolidatedBriefing(
    params: BriefingParams,
  ): Promise<ConsolidatedBriefingResponse> {
    const briefingStart = Date.now();
    const candidateAgents =
      params.agentIds && params.agentIds.length > 0
        ? params.agentIds.map((id) => this.registry.requireById(id))
        : this.registry.list();

    const concurrency = Math.max(
      1,
      Math.min(4, params.concurrency ?? this.defaultBriefingConcurrency),
    );

    const skipped: { agentId: ExecutiveAgentId; reason: string }[] = [];
    const eligibleAgents: ExecutiveAgentDefinition[] = [];
    const statusMap = new Map<ExecutiveAgentId, BriefingAgentStatusEntry>();

    for (const agent of candidateAgents) {
      const sharesCallerScope = params.callerAuthorizedDivisions.some((d) =>
        agent.divisionAccess.includes(d),
      );
      if (!sharesCallerScope) {
        const reason = 'No shared authorized division with caller.';
        skipped.push({ agentId: agent.id, reason });
        statusMap.set(agent.id, {
          agentId: agent.id,
          agentName: agent.name,
          status: 'skipped',
          errorMessage: reason,
        });
        continue;
      }

      if (
        params.divisionScope !== 'all' &&
        !agent.divisionAccess.includes(params.divisionScope)
      ) {
        const reason = `Agent is not scoped to division "${params.divisionScope}".`;
        skipped.push({ agentId: agent.id, reason });
        statusMap.set(agent.id, {
          agentId: agent.id,
          agentName: agent.name,
          status: 'skipped',
          errorMessage: reason,
        });
        continue;
      }

      eligibleAgents.push(agent);
      statusMap.set(agent.id, {
        agentId: agent.id,
        agentName: agent.name,
        status: 'pending',
      });
    }

    const orderedStatuses = () =>
      candidateAgents.map((a) => statusMap.get(a.id)!);

    params.onInitializedAgents?.(orderedStatuses());

    // Fetch shared company context ONCE for the entire briefing (zero redundant DB calls)
    let sharedBaseSnapshot: Awaited<ReturnType<typeof buildCompanyContext>> | undefined;
    let estimatedTokensBefore = 0;
    let estimatedTokensAfter = 0;

    if (eligibleAgents.length > 0 && !params.signal?.aborted) {
      sharedBaseSnapshot = await buildCompanyContext({
        repositories: this.repositories,
        organizationId: params.organizationId,
        authorizedDivisions: params.callerAuthorizedDivisions,
        divisionScope: params.divisionScope,
      });

      const fullJsonSize = estimateTokens(JSON.stringify(sharedBaseSnapshot));
      const compactShared = buildCompactSharedContext(sharedBaseSnapshot);
      const compactSize = estimateTokens(JSON.stringify(compactShared));
      estimatedTokensBefore = fullJsonSize * eligibleAgents.length;
      estimatedTokensAfter =
        compactSize + Math.max(0, fullJsonSize - compactSize) * Math.min(1, eligibleAgents.length);
    }

    const participatingById = new Map<ExecutiveAgentId, AgentConsultationResponse>();
    let nextIndex = 0;

    const updateStatus = (entry: BriefingAgentStatusEntry): void => {
      statusMap.set(entry.agentId, entry);
      params.onProgress?.(entry);
    };

    const runWorker = async (): Promise<void> => {
      while (true) {
        const currentIndex = nextIndex;
        nextIndex += 1;
        if (currentIndex >= eligibleAgents.length) return;

        const agent = eligibleAgents[currentIndex];
        if (params.signal?.aborted) {
          updateStatus({
            agentId: agent.id,
            agentName: agent.name,
            status: 'cancelled',
            errorCategory: 'cancelled',
            errorMessage: 'Briefing cancelled before this advisor started.',
            completedAt: new Date().toISOString(),
          });
          continue;
        }

        const startedAt = new Date().toISOString();
        const agentStart = Date.now();
        updateStatus({
          agentId: agent.id,
          agentName: agent.name,
          status: 'running',
          provider: this.provider.providerId,
          startedAt,
        });

        try {
          const report = await this.consultAgent({
            requestId: `${params.requestId}_${agent.id}`,
            agentId: agent.id,
            prompt:
              params.prompt ?? 'Provide your concise executive status briefing for the CEO.',
            organizationId: params.organizationId,
            callerAuthorizedDivisions: params.callerAuthorizedDivisions,
            divisionScope: params.divisionScope,
            signal: params.signal,
            sharedBaseSnapshot,
          });
          participatingById.set(agent.id, report);
          updateStatus({
            agentId: agent.id,
            agentName: agent.name,
            status: 'completed',
            provider: report.provider,
            model: report.model,
            latencyMs: report.usage?.latencyMs ?? Date.now() - agentStart,
            inputTokens: report.usage?.inputTokens,
            outputTokens: report.usage?.outputTokens,
            totalTokens: report.usage?.totalTokens,
            startedAt,
            completedAt: new Date().toISOString(),
          });
        } catch (err: unknown) {
          const classified = classifyAgentError(err);
          updateStatus({
            agentId: agent.id,
            agentName: agent.name,
            status: classified.isCancelled
              ? 'cancelled'
              : classified.isRateLimited
                ? 'rate_limited'
                : 'failed',
            provider: this.provider.providerId,
            latencyMs: Date.now() - agentStart,
            errorCategory: classified.errorCategory,
            errorMessage: classified.errorMessage,
            retryAfterMs: classified.retryAfterMs,
            startedAt,
            completedAt: new Date().toISOString(),
          });
        }
      }
    };

    const workerCount = Math.min(concurrency, Math.max(1, eligibleAgents.length));
    await Promise.all(Array.from({ length: workerCount }, () => runWorker()));

    // Preserve canonical agent order in returned reports
    const participating: AgentConsultationResponse[] = [];
    for (const agent of eligibleAgents) {
      const report = participatingById.get(agent.id);
      if (report) participating.push(report);
    }

    const agentStatuses = orderedStatuses();
    const failedAgentIds = agentStatuses
      .filter((s) => s.status === 'failed')
      .map((s) => s.agentId);
    const rateLimitedAgentIds = agentStatuses
      .filter((s) => s.status === 'rate_limited')
      .map((s) => s.agentId);
    const cancelledAgentIds = agentStatuses
      .filter((s) => s.status === 'cancelled')
      .map((s) => s.agentId);

    const anyIncomplete =
      failedAgentIds.length > 0 ||
      rateLimitedAgentIds.length > 0 ||
      cancelledAgentIds.length > 0;

    let briefingStatus: BriefingAggregateStatus;
    if (eligibleAgents.length === 0) {
      briefingStatus = 'COMPLETED';
    } else if (!anyIncomplete && participating.length === eligibleAgents.length) {
      briefingStatus = 'COMPLETED';
    } else if (participating.length > 0) {
      briefingStatus = 'PARTIALLY_COMPLETED';
    } else if (cancelledAgentIds.length === eligibleAgents.length) {
      briefingStatus = 'CANCELLED';
    } else if (rateLimitedAgentIds.length > 0) {
      briefingStatus = 'RATE_LIMITED';
    } else {
      briefingStatus = 'FAILED';
    }

    const partialResult = briefingStatus === 'PARTIALLY_COMPLETED';
    if (partialResult) {
      aiUsageTracker.recordPartialBriefing();
    }

    const crossDepartmentDependencies = participating.flatMap((r) => r.dependencies);
    const totalRecommendations = participating.reduce((s, r) => s + r.recommendations.length, 0);
    const totalProposedTasks = participating.reduce((s, r) => s + r.proposedTasks.length, 0);

    const totalInputTokens = participating.reduce((s, r) => s + (r.usage?.inputTokens ?? 0), 0);
    const totalOutputTokens = participating.reduce((s, r) => s + (r.usage?.outputTokens ?? 0), 0);
    const totalTokens = participating.reduce((s, r) => s + (r.usage?.totalTokens ?? 0), 0);
    const totalLatencyMs = Date.now() - briefingStart;

    const anyLive = participating.some((r) => r.mode === 'LIVE_AI');
    const allLive = participating.length > 0 && participating.every((r) => r.mode === 'LIVE_AI');
    const anyFallback = participating.some((r) => r.fallbackUsed === true);
    const briefingMode: 'LIVE_AI' | 'DEMO_AI' =
      allLive || (participating.length === 0 && this.provider.providerId === 'groq')
        ? 'LIVE_AI'
        : 'DEMO_AI';
    const modeLabel = briefingMode === 'LIVE_AI' ? 'LIVE AI OUTPUT' : 'DEMO AI OUTPUT';
    const activeModel = participating.find((r) => r.model)?.model;

    const statusNotes: string[] = [];
    if (failedAgentIds.length > 0) {
      statusNotes.push(`${failedAgentIds.length} failed`);
    }
    if (rateLimitedAgentIds.length > 0) {
      statusNotes.push(`${rateLimitedAgentIds.length} rate-limited`);
    }
    if (cancelledAgentIds.length > 0) {
      statusNotes.push(`${cancelledAgentIds.length} cancelled`);
    }
    const statusSuffix = statusNotes.length > 0 ? ` · ${statusNotes.join(', ')}` : '';

    const briefing: ConsolidatedBriefingResponse = {
      requestId: params.requestId,
      provider: allLive
        ? this.provider.providerId
        : anyLive
          ? 'mixed-provider'
          : this.provider.providerId,
      model: activeModel,
      mode: briefingMode,
      fallbackUsed: anyFallback,
      disclaimer:
        briefingMode === 'LIVE_AI'
          ? `LIVE AI OUTPUT — Consolidated executive briefing synthesized via Groq (${activeModel ?? 'groq'}). Planning-only; no actions or tasks executed.`
          : 'DEMO AI OUTPUT — Consolidated executive briefing synthesized deterministically from specialist mock reports. No actions or tasks have been executed.',
      organizationId: params.organizationId,
      divisionScope: params.divisionScope,
      generatedAt: new Date().toISOString(),
      participatingAgentIds: participating.map((r) => r.agentId),
      skippedAgentIds: skipped,
      executiveSummary: `[${modeLabel}] Consolidated CEO Briefing (${params.divisionScope}) [${briefingStatus}]: ${participating.length}/${eligibleAgents.length} eligible advisor(s) completed (${skipped.length} skipped by scope${statusSuffix}), surfacing ${totalRecommendations} proposal(s), ${totalProposedTasks} draft task(s), and ${crossDepartmentDependencies.length} cross-department dependency note(s).`,
      crossDepartmentDependencies,
      agentReports: participating,
      evidence: [
        `Organization: ${params.organizationId}`,
        `Division scope: ${params.divisionScope}`,
        `Briefing status: ${briefingStatus}`,
        `Shared company context reads: ${sharedBaseSnapshot ? 1 : 0} (avoided ${Math.max(0, eligibleAgents.length - 1)} redundant snapshot read(s))`,
        `Participating advisors: ${participating.length > 0 ? participating.map((r) => r.agentId).join(', ') : 'none'}`,
      ],
      assumptions: [
        'All underlying data reflects clearly labeled DEMO seed records and illustrative planning targets.',
        'Agent consultations execute independently in planning-only mode with zero agent-to-agent mutations.',
        ...(partialResult
          ? [
              'Partial result preserved: completed advisor reports remain valid while failed/rate-limited/cancelled advisors can be retried individually.',
            ]
          : []),
      ],
      risks: [
        briefingMode === 'LIVE_AI'
          ? 'LLM outputs may contain inaccuracies and require human verification.'
          : 'Deterministic MockAgentProvider output is not genuine LLM reasoning.',
        ...(rateLimitedAgentIds.length > 0
          ? [
              `Rate limiting affected ${rateLimitedAgentIds.length} advisor(s); retry after provider cooldown window resets.`,
            ]
          : []),
        'Recommendations require explicit human approval before creating operational work.',
      ],
      approvalRequired: true,
      executionEnabled: false,
      executionStatus: 'NOT_EXECUTED',
      briefingStatus,
      partialResult,
      failedAgentIds,
      rateLimitedAgentIds,
      cancelledAgentIds,
      agentStatuses,
      concurrencyUsed: workerCount,
      latencyMs: totalLatencyMs,
      usage: {
        inputTokens: totalInputTokens,
        outputTokens: totalOutputTokens,
        totalTokens,
        estimatedInputTokens: estimatedTokensAfter,
        latencyMs: totalLatencyMs,
      },
      tokenOptimization: {
        sharedContextReused: Boolean(sharedBaseSnapshot),
        baseContextReads: sharedBaseSnapshot ? 1 : 0,
        naiveContextReadsAvoided: Math.max(0, eligibleAgents.length - 1),
        estimatedTokensBeforeOptimization: estimatedTokensBefore,
        estimatedTokensAfterOptimization: estimatedTokensAfter,
        estimatedTokensSaved: Math.max(0, estimatedTokensBefore - estimatedTokensAfter),
        truncatedAgentsCount: 0,
      },
    };

    return validateConsolidatedBriefing(briefing);
  }
}
