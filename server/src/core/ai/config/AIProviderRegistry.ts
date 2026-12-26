export interface ProviderDescriptor {
  readonly id: string;
  readonly label: string;
  readonly mode: 'DEMO_AI' | 'LIVE_AI';
  readonly supportsStructuredSchema: boolean;
  readonly isMock: boolean;
  readonly description: string;
}

export const AI_PROVIDER_REGISTRY: readonly ProviderDescriptor[] = [
  {
    id: 'mock',
    label: 'Mock Provider (Deterministic)',
    mode: 'DEMO_AI',
    supportsStructuredSchema: true,
    isMock: true,
    description: 'Local deterministic planning provider for development, tests, and safe fallback.',
  },
  {
    id: 'groq',
    label: 'Groq Chat Completions',
    mode: 'LIVE_AI',
    supportsStructuredSchema: true,
    isMock: false,
    description: 'Server-side inference-only Groq API integration with strict schema validation and zero tool calling.',
  },
];

export function getProviderDescriptor(provider: 'mock' | 'groq'): ProviderDescriptor {
  return AI_PROVIDER_REGISTRY.find((p) => p.id === provider) ?? AI_PROVIDER_REGISTRY[0];
}
