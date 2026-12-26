import type {
  CompanyContextSnapshot,
  IntelligenceRequestInput,
  IntelligenceResponsePayload,
} from '../types/intelligence';

export interface AIProviderGenerateParams {
  readonly request: IntelligenceRequestInput;
  readonly context: CompanyContextSnapshot;
  readonly analysisInput: Omit<
    IntelligenceResponsePayload,
    'provider' | 'mode' | 'disclaimer' | 'generatedAt' | 'approvalRequired' | 'executionStatus'
  >;
}

/**
 * Provider abstraction so future live LLM providers (e.g. OpenAI, Gemini, etc.)
 * can be plugged in behind server-side policy and response validation without
 * changing CEOBrain, analyzers, planners, or API routes.
 */
export interface AIProvider {
  readonly providerId: string;
  readonly isMock: boolean;
  generateExecutiveResponse(params: AIProviderGenerateParams): Promise<IntelligenceResponsePayload>;
}
