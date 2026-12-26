export type ConfiguredAIProvider = 'mock' | 'groq';

export interface AIConfig {
  readonly provider: ConfiguredAIProvider;
  readonly groqApiKeyPresent: boolean;
  readonly groqApiKey: string;
  readonly groqModel: string;
  readonly groqBaseUrl: string;
  readonly groqTimeoutMs: number;
  readonly fallbackEnabled: boolean;
  readonly maxRetries: number;
  readonly maxOutputTokens: number;
  readonly maxConcurrency: number;
  readonly maxInputTokens?: number;
  readonly maxRequestsPerMinute?: number;
  readonly maxTokensPerMinute?: number;
  readonly maxQueueLength?: number;
  readonly queueTimeoutMs?: number;
  readonly retryBaseDelayMs?: number;
  readonly maxRetryDelayMs?: number;
  readonly briefingConcurrency?: number;
  readonly maxConcurrentJobs?: number;
}

const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b';
const DEFAULT_GROQ_BASE_URL = 'https://api.groq.com/openai/v1';

function parseBoolean(raw: string | undefined, fallback: boolean): boolean {
  if (!raw) return fallback;
  const v = raw.trim().toLowerCase();
  if (v === 'true' || v === '1' || v === 'yes') return true;
  if (v === 'false' || v === '0' || v === 'no') return false;
  return fallback;
}

function parseClampedInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

function normalizeBaseUrl(raw: string | undefined, env: NodeJS.ProcessEnv = process.env): string {
  const value = (raw?.trim() || DEFAULT_GROQ_BASE_URL).replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('GROQ_BASE_URL must be a valid URL.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('GROQ_BASE_URL must not contain embedded credentials.');
  }
  const isHttps = parsed.protocol === 'https:';
  const isLoopbackHttp =
    parsed.protocol === 'http:' &&
    (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost' || parsed.hostname === '::1');
  if (!isHttps && !(env.NODE_ENV !== 'production' && isLoopbackHttp)) {
    throw new Error('GROQ_BASE_URL must use https:// (http:// is allowed only for loopback in non-production).');
  }
  return value;
}

/**
 * Loads and validates server-side AI configuration from environment variables.
 * Fails closed when AI_PROVIDER=groq and GROQ_API_KEY is missing.
 */
export function loadAIConfig(env: NodeJS.ProcessEnv = process.env): AIConfig {
  const rawProvider = (env.AI_PROVIDER || 'mock').trim().toLowerCase();
  if (rawProvider !== 'mock' && rawProvider !== 'groq') {
    throw new Error(
      `Invalid AI_PROVIDER "${rawProvider}". Allowed values are "mock" or "groq".`,
    );
  }

  const groqApiKey = (env.GROQ_API_KEY || '').trim();
  const groqApiKeyPresent = groqApiKey.length > 0;
  const fallbackEnabled = parseBoolean(env.AI_FALLBACK_ENABLED, false);

  if (rawProvider === 'groq' && !groqApiKeyPresent) {
    throw new Error(
      'Configuration error: AI_PROVIDER is set to "groq", but GROQ_API_KEY is missing. Set GROQ_API_KEY server-side or switch AI_PROVIDER=mock.',
    );
  }

  return {
    provider: rawProvider,
    groqApiKeyPresent,
    groqApiKey,
    groqModel: (env.GROQ_MODEL || DEFAULT_GROQ_MODEL).trim(),
    groqBaseUrl: normalizeBaseUrl(env.GROQ_BASE_URL, env),
    groqTimeoutMs: parseClampedInt(env.GROQ_TIMEOUT_MS, 30_000, 1_000, 120_000),
    fallbackEnabled,
    maxRetries: parseClampedInt(env.AI_MAX_RETRIES, 2, 0, 5),
    maxOutputTokens: parseClampedInt(env.AI_MAX_OUTPUT_TOKENS, 4096, 256, 8192),
    maxInputTokens: parseClampedInt(env.AI_MAX_INPUT_TOKENS, 3500, 256, 16_000),
    maxConcurrency: parseClampedInt(env.AI_MAX_CONCURRENCY, 4, 1, 16),
    maxRequestsPerMinute: parseClampedInt(env.AI_MAX_RPM, 20, 1, 600),
    maxTokensPerMinute: parseClampedInt(env.AI_MAX_TPM, 6000, 500, 200_000),
    maxQueueLength: parseClampedInt(env.AI_MAX_QUEUE_LENGTH, 20, 1, 200),
    queueTimeoutMs: parseClampedInt(env.AI_QUEUE_TIMEOUT_MS, 15_000, 500, 60_000),
    retryBaseDelayMs: parseClampedInt(env.AI_RETRY_BASE_DELAY_MS, 500, 50, 5_000),
    maxRetryDelayMs: parseClampedInt(env.AI_MAX_RETRY_DELAY_MS, 10_000, 250, 60_000),
    briefingConcurrency: parseClampedInt(env.AI_BRIEFING_CONCURRENCY, 1, 1, 4),
    maxConcurrentJobs: parseClampedInt(env.AI_MAX_CONCURRENT_JOBS, 2, 1, 8),
  };
}

/**
 * Safe public summary suitable for API status endpoints — never includes credentials.
 */
export function getSafeAIConfigSummary(config: AIConfig = loadAIConfig()) {
  return {
    activeProvider: config.provider,
    model: config.provider === 'groq' ? config.groqModel : 'mock-deterministic-v1',
    configuredGroqModel: config.groqModel,
    groqBaseUrl: config.groqBaseUrl,
    groqKeyConfigured: config.groqApiKeyPresent,
    fallbackEnabled: config.fallbackEnabled,
    timeoutMs: config.groqTimeoutMs,
    maxRetries: config.maxRetries,
    maxOutputTokens: config.maxOutputTokens,
    maxInputTokens: config.maxInputTokens,
    maxConcurrency: config.maxConcurrency,
    maxRequestsPerMinute: config.maxRequestsPerMinute,
    maxTokensPerMinute: config.maxTokensPerMinute,
    maxQueueLength: config.maxQueueLength,
    briefingConcurrency: config.briefingConcurrency,
    maxConcurrentJobs: config.maxConcurrentJobs,
    mode: config.provider === 'groq' ? ('LIVE_AI' as const) : ('DEMO_AI' as const),
    executionEnabled: false as const,
    toolsEnabled: false as const,
  };
}
