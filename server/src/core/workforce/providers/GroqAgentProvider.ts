import { logger } from '../../../utils/logger';
import type { AIConfig } from '../../ai/config/AIConfig';
import { optimizeContextPayload } from '../../ai/context/ContextOptimizer';
import { aiUsageTracker } from '../../ai/monitoring/AIUsageTracker';
import { GroqClient, GroqClientError } from '../../ai/providers/GroqClient';
import {
  sanitizeUserPrompt,
  serializeBoundedContext,
  SYSTEM_SECURITY_GUARDRAIL,
} from '../../ai/security/AIPromptSecurity';
import {
  GROQ_EXECUTIVE_JSON_SCHEMA,
  parseGroqNarrativeJson,
} from '../../ai/validation/GroqResponseParser';
import type { AgentConsultationResponse } from '../types/agent';
import type { AgentProvider, AgentProviderGenerateParams } from './AgentProvider';
import { MockAgentProvider } from './MockAgentProvider';

/**
 * Live Groq specialist provider for all 8 AI Executive Workforce advisors.
 * Preserves specialist role, division policy, finance isolation tier, and department restrictions.
 * Overwrites all safety metadata server-side.
 */
export class GroqAgentProvider implements AgentProvider {
  public readonly providerId = 'groq';
  public readonly isMock = false;
  private readonly config: AIConfig;
  private readonly client: GroqClient;
  private readonly fallbackMock: MockAgentProvider;

  constructor(deps: {
    readonly config: AIConfig;
    readonly client?: GroqClient;
    readonly fallbackMock?: MockAgentProvider;
  }) {
    this.config = deps.config;
    this.client = deps.client ?? new GroqClient({ config: deps.config });
    this.fallbackMock = deps.fallbackMock ?? new MockAgentProvider();
  }

  async generateConsultation(
    params: AgentProviderGenerateParams,
  ): Promise<AgentConsultationResponse> {
    const promptCheck = sanitizeUserPrompt(params.prompt);
    const maxInputTokens = this.config.maxInputTokens ?? 3500;
    const maxContextChars = Math.max(2000, Math.min(18_000, Math.floor((maxInputTokens - 450) * 3.5)));

    const optimized = optimizeContextPayload({
      context: {
        ...params.context,
        authoritativeKpiInsights: params.analysisPayload.kpiInsights,
      },
      maxChars: maxContextChars,
    });

    const boundedContext = serializeBoundedContext(optimized.compactContext, maxContextChars);

    const totalInjectionSignals =
      promptCheck.injectionSignalsDetected + boundedContext.injectionSignalsDetected;
    const totalDelimitersEscaped =
      promptCheck.delimitersEscaped + boundedContext.delimitersEscaped;
    const contextTruncated = optimized.truncated || boundedContext.truncated;

    if (totalInjectionSignals > 0 || totalDelimitersEscaped > 0) {
      const categories = [
        ...new Set([
          ...promptCheck.detectedCategories,
          ...boundedContext.detectedCategories,
        ]),
      ];
      logger.warn('ai.workforce_security_signal', {
        requestId: params.requestId,
        agentId: params.agent.id,
        injectionSignalsDetected: totalInjectionSignals,
        delimitersEscaped: totalDelimitersEscaped,
        categories: categories.join(','),
      });
    }

    const financeScopeInstruction =
      params.context.financeAccessScope === 'none'
        ? 'Financial access scope: NONE. You have zero access to company revenue, targets, cash flow, or department budgets. Do NOT fabricate, estimate, or cite consolidated or division AED figures.'
        : params.context.financeAccessScope === 'division_scoped'
          ? 'Financial access scope: DIVISION_SCOPED. Reference only the scoped commercial figures explicitly present in your context; do NOT infer or cite consolidated group revenue or cash-flow totals.'
          : 'Financial access scope: CONSOLIDATED. Quote provided formatted AED values verbatim. Do NOT multiply, divide, or reinterpret values as fils.';

    const systemMessage = [
      SYSTEM_SECURITY_GUARDRAIL,
      `You are acting as ${params.agent.name} (${params.agent.title}).`,
      `Role: ${params.agent.role}.`,
      `Allowed divisions: ${params.agent.divisionAccess.join(', ')}.`,
      `Department scope: ${params.agent.departmentScope.join(', ')}.`,
      `Specialist knowledge: ${params.agent.specialistKnowledge.join('; ')}.`,
      financeScopeInstruction,
      'Clearly distinguish demo planning data from verified actuals.',
      'Stay strictly within your role and division scope. Recommend only — never claim execution.',
    ].join('\n');

    const userMessage = [
      `<UNTRUSTED_COMPANY_DATA>`,
      boundedContext.json,
      `</UNTRUSTED_COMPANY_DATA>`,
      `<UNTRUSTED_USER_REQUEST>`,
      promptCheck.sanitizedPrompt,
      `</UNTRUSTED_USER_REQUEST>`,
    ].join('\n');

    const start = Date.now();
    try {
      const completion = await this.client.completeChat({
        messages: [
          { role: 'system', content: systemMessage },
          { role: 'user', content: userMessage },
        ],
        jsonSchema: {
          name: 'ceo_os_agent_consultation',
          schema: GROQ_EXECUTIVE_JSON_SCHEMA,
        },
        signal: params.signal,
      });

      const parsed = parseGroqNarrativeJson(completion.content);

      aiUsageTracker.record({
        provider: 'groq',
        model: completion.model,
        requestType: 'agent_consultation',
        agentId: params.agent.id,
        latencyMs: completion.latencyMs,
        inputTokens: completion.inputTokens,
        outputTokens: completion.outputTokens,
        totalTokens: completion.totalTokens,
        estimatedInputTokens: completion.estimatedInputTokens ?? boundedContext.estimatedTokens,
        tokensSavedByOptimization: optimized.tokensSaved,
        contextTruncated,
        success: true,
        fallbackUsed: false,
        injectionSignalsDetected: totalInjectionSignals,
        delimitersEscaped: totalDelimitersEscaped,
      });

      const summary = parsed.executiveSummary.startsWith('[LIVE AI OUTPUT]')
        ? parsed.executiveSummary
        : `[LIVE AI OUTPUT · ${params.agent.name}] ${parsed.executiveSummary}`;

      return {
        ...params.analysisPayload,
        executiveSummary: summary,
        evidence:
          parsed.evidence.length > 0 ? parsed.evidence : params.analysisPayload.evidence,
        assumptions: optimized.truncationNote
          ? [
              ...(parsed.assumptions.length > 0
                ? parsed.assumptions
                : params.analysisPayload.assumptions),
              optimized.truncationNote,
            ]
          : parsed.assumptions.length > 0
            ? parsed.assumptions
            : params.analysisPayload.assumptions,
        risks: parsed.risks.length > 0 ? parsed.risks : params.analysisPayload.risks,
        provider: 'groq',
        model: completion.model,
        mode: 'LIVE_AI',
        disclaimer: `LIVE AI OUTPUT generated via Groq (${completion.model}) for ${params.agent.name}. Recommendations only — not approved company decisions and NOT_EXECUTED.`,
        generatedAt: new Date().toISOString(),
        approvalRequired: true,
        executionEnabled: false,
        executionStatus: 'NOT_EXECUTED',
        fallbackUsed: false,
        usage: {
          inputTokens: completion.inputTokens,
          outputTokens: completion.outputTokens,
          totalTokens: completion.totalTokens,
          latencyMs: completion.latencyMs,
        },
      };
    } catch (err: unknown) {
      const errorCategory =
        err instanceof GroqClientError ? err.category : 'response_validation_error';
      const retryAfterMs = err instanceof GroqClientError ? err.retryAfterMs : undefined;

      aiUsageTracker.record({
        provider: 'groq',
        model: this.config.groqModel,
        requestType: 'agent_consultation',
        agentId: params.agent.id,
        latencyMs: Date.now() - start,
        estimatedInputTokens: boundedContext.estimatedTokens,
        tokensSavedByOptimization: optimized.tokensSaved,
        contextTruncated,
        retryAfterMs,
        success: false,
        errorCategory,
        fallbackUsed: this.config.fallbackEnabled,
        injectionSignalsDetected: totalInjectionSignals,
        delimitersEscaped: totalDelimitersEscaped,
      });

      if (this.config.fallbackEnabled) {
        const mockRes = await this.fallbackMock.generateConsultation(params);
        return {
          ...mockRes,
          fallbackUsed: true,
          executionEnabled: false,
          model: 'mock-deterministic-v1',
          disclaimer: `DEMO AI OUTPUT (FALLBACK): Live Groq request failed (${errorCategory}). Returned deterministic mock response; NOT live LLM output.`,
        };
      }

      throw err;
    }
  }
}
