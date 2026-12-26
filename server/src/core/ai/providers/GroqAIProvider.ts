import { logger } from '../../../utils/logger';
import type { AIConfig } from '../config/AIConfig';
import { optimizeContextPayload } from '../context/ContextOptimizer';
import { aiUsageTracker } from '../monitoring/AIUsageTracker';
import {
  sanitizeUserPrompt,
  serializeBoundedContext,
  SYSTEM_SECURITY_GUARDRAIL,
} from '../security/AIPromptSecurity';
import type { IntelligenceResponsePayload } from '../types/intelligence';
import {
  GROQ_EXECUTIVE_JSON_SCHEMA,
  parseGroqNarrativeJson,
} from '../validation/GroqResponseParser';
import type { AIProvider, AIProviderGenerateParams } from './AIProvider';
import { GroqClient, GroqClientError } from './GroqClient';
import { MockAIProvider } from './MockAIProvider';

/**
 * Live Groq inference provider for CEOBrain (Phase 7 / Phase 8.4).
 * - Preserves deterministic server-side financial calculations (integer fils).
 * - Optimizes context size and records token/rate-limit observability metadata.
 * - Overwrites all safety-critical metadata server-side.
 * - Falls back to MockAIProvider ONLY when AI_FALLBACK_ENABLED=true, labeled DEMO_AI.
 */
export class GroqAIProvider implements AIProvider {
  public readonly providerId = 'groq';
  public readonly isMock = false;
  private readonly config: AIConfig;
  private readonly client: GroqClient;
  private readonly fallbackMock: MockAIProvider;

  constructor(deps: {
    readonly config: AIConfig;
    readonly client?: GroqClient;
    readonly fallbackMock?: MockAIProvider;
  }) {
    this.config = deps.config;
    this.client = deps.client ?? new GroqClient({ config: deps.config });
    this.fallbackMock = deps.fallbackMock ?? new MockAIProvider();
  }

  async generateExecutiveResponse(
    params: AIProviderGenerateParams,
  ): Promise<IntelligenceResponsePayload> {
    const promptCheck = sanitizeUserPrompt(params.request.prompt);
    const maxInputTokens = this.config.maxInputTokens ?? 3500;
    // Reserve ~400 tokens for system instructions + user prompt wrapper
    const maxContextChars = Math.max(2000, Math.min(18_000, Math.floor((maxInputTokens - 400) * 3.5)));

    const optimized = optimizeContextPayload({
      context: {
        ...params.context,
        authoritativeRevenueGapSummary: params.analysisInput.revenueGap,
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
      logger.warn('ai.prompt_security_signal', {
        requestId: params.request.requestId,
        requestType: params.request.requestType,
        injectionSignalsDetected: totalInjectionSignals,
        delimitersEscaped: totalDelimitersEscaped,
        categories: categories.join(','),
      });
    }

    const systemMessage = [
      SYSTEM_SECURITY_GUARDRAIL,
      `Request type: ${params.request.requestType}.`,
      'Interpret the authoritative pre-formatted AED financial summary provided by the backend. Quote AED strings exactly as given; do NOT rescale, multiply, divide, or invent new totals.',
      'Return executiveSummary, evidence[], assumptions[], risks[], recommendationNotes[], and taskSuggestions[].',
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
          name: 'ceo_os_executive_response',
          schema: GROQ_EXECUTIVE_JSON_SCHEMA,
        },
      });

      const parsed = parseGroqNarrativeJson(completion.content);

      aiUsageTracker.record({
        provider: 'groq',
        model: completion.model,
        requestType: params.request.requestType,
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
        : `[LIVE AI OUTPUT] ${parsed.executiveSummary}`;

      // Server strictly overwrites all safety, tenant, and financial metadata
      return {
        ...params.analysisInput,
        executiveSummary: summary,
        evidence:
          parsed.evidence.length > 0 ? parsed.evidence : params.analysisInput.evidence,
        assumptions:
          optimized.truncationNote
            ? [...(parsed.assumptions.length > 0 ? parsed.assumptions : params.analysisInput.assumptions), optimized.truncationNote]
            : parsed.assumptions.length > 0
              ? parsed.assumptions
              : params.analysisInput.assumptions,
        risks: parsed.risks.length > 0 ? parsed.risks : params.analysisInput.risks,
        provider: 'groq',
        model: completion.model,
        mode: 'LIVE_AI',
        disclaimer: `LIVE AI OUTPUT generated via Groq (${completion.model}). Planning-only inference — zero tools enabled, zero actions executed, human approval required.`,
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
        requestType: params.request.requestType,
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
        const mockRes = await this.fallbackMock.generateExecutiveResponse(params);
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
