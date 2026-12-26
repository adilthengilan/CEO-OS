import type {
  AgentConsultationResponse,
  AgentContextView,
  ExecutiveAgentDefinition,
} from '../types/agent';

export interface AgentProviderGenerateParams {
  readonly requestId: string;
  readonly agent: ExecutiveAgentDefinition;
  readonly prompt: string;
  readonly context: AgentContextView;
  readonly analysisPayload: Omit<
    AgentConsultationResponse,
    'provider' | 'mode' | 'disclaimer' | 'generatedAt' | 'approvalRequired' | 'executionStatus'
  >;
  readonly signal?: AbortSignal;
}

/**
 * Replaceable provider boundary for executive specialist agents.
 * Allows plugging in a real LLM backend later without modifying registry,
 * context isolation, validation, or API routes.
 */
export interface AgentProvider {
  readonly providerId: string;
  readonly isMock: boolean;
  generateConsultation(params: AgentProviderGenerateParams): Promise<AgentConsultationResponse>;
}
