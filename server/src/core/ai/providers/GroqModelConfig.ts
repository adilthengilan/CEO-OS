/**
 * Model capabilities and JSON Schema support configuration for Groq.
 */
export interface GroqModelProfile {
  readonly modelId: string;
  readonly supportsStrictJsonSchema: boolean;
  readonly defaultTemperature: number;
}

const KNOWN_STRICT_SCHEMA_PREFIXES = [
  'openai/gpt-oss-120b',
  'openai/gpt-oss-20b',
  'meta-llama/llama-4-scout',
  'meta-llama/llama-4-maverick',
];

export function resolveGroqModelProfile(modelId: string): GroqModelProfile {
  const normalized = modelId.trim().toLowerCase();
  const supportsStrictJsonSchema = KNOWN_STRICT_SCHEMA_PREFIXES.some((prefix) =>
    normalized.startsWith(prefix),
  );
  return {
    modelId: modelId.trim(),
    supportsStrictJsonSchema,
    defaultTemperature: 0.2,
  };
}
