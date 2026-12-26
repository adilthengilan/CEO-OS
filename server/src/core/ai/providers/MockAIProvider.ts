import { aiUsageTracker } from '../monitoring/AIUsageTracker';
import type { AIProvider, AIProviderGenerateParams } from './AIProvider';
import type { IntelligenceResponsePayload } from '../types/intelligence';

/**
 * Deterministic mock AI provider for Phase 4/7 planning mode.
 * Clearly marks every response as DEMO_AI / NOT_EXECUTED.
 * Never makes external API calls and never claims to be live LLM reasoning.
 */
export class MockAIProvider implements AIProvider {
  public readonly providerId = 'mock-ai-provider-v1';
  public readonly isMock = true;

  async generateExecutiveResponse(
    params: AIProviderGenerateParams,
  ): Promise<IntelligenceResponsePayload> {
    const start = Date.now();
    const { analysisInput } = params;
    const latencyMs = Math.max(1, Date.now() - start);

    aiUsageTracker.record({
      provider: 'mock',
      model: 'mock-deterministic-v1',
      requestType: params.request.requestType,
      latencyMs,
      success: true,
      fallbackUsed: false,
    });

    return {
      ...analysisInput,
      provider: this.providerId,
      model: 'mock-deterministic-v1',
      mode: 'DEMO_AI',
      disclaimer:
        'DEMO AI OUTPUT generated deterministically by MockAIProvider from demo repository records. Not genuine LLM reasoning, and no actions have been executed.',
      generatedAt: new Date().toISOString(),
      approvalRequired: true,
      executionEnabled: false,
      executionStatus: 'NOT_EXECUTED',
      fallbackUsed: false,
      usage: { latencyMs },
    };
  }
}
