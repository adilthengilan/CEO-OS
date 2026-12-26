import { aiUsageTracker } from '../../ai/monitoring/AIUsageTracker';
import type { AgentConsultationResponse } from '../types/agent';
import type { AgentProvider, AgentProviderGenerateParams } from './AgentProvider';

/**
 * Deterministic mock specialist provider for Phase 5/7.
 * Always marks responses as DEMO_AI / NOT_EXECUTED / approvalRequired: true.
 * Never makes external API calls or claims genuine LLM reasoning.
 */
export class MockAgentProvider implements AgentProvider {
  public readonly providerId = 'mock-agent-provider-v1';
  public readonly isMock = true;

  async generateConsultation(
    params: AgentProviderGenerateParams,
  ): Promise<AgentConsultationResponse> {
    const start = Date.now();
    const latencyMs = Math.max(1, Date.now() - start);

    aiUsageTracker.record({
      provider: 'mock',
      model: 'mock-deterministic-v1',
      requestType: 'agent_consultation',
      agentId: params.agent.id,
      latencyMs,
      success: true,
      fallbackUsed: false,
    });

    return {
      ...params.analysisPayload,
      provider: this.providerId,
      model: 'mock-deterministic-v1',
      mode: 'DEMO_AI',
      disclaimer: `DEMO AI OUTPUT generated deterministically by ${this.providerId} for ${params.agent.name} (${params.agent.title}). Not live LLM reasoning, and no actions were executed.`,
      generatedAt: new Date().toISOString(),
      approvalRequired: true,
      executionEnabled: false,
      executionStatus: 'NOT_EXECUTED',
      fallbackUsed: false,
      usage: { latencyMs },
    };
  }
}
