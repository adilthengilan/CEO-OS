import type { ParsedRateLimitHeaders } from './RateLimitState';

export interface RetryPolicyConfig {
  readonly maxRetries: number;
  readonly baseDelayMs: number;
  readonly maxDelayMs: number;
  readonly jitterRatio?: number;
  readonly jitterFn?: () => number;
}

export interface RetryDecision {
  readonly shouldRetry: boolean;
  readonly delayMs: number;
  readonly reason: string;
  readonly recommendedWaitMs?: number;
  readonly usedServerHeader: boolean;
}

const NON_RETRYABLE_CATEGORIES = new Set<string>([
  'auth_error',
  'bad_request',
  'not_found',
  'token_budget_exceeded',
  'queue_full',
  'queue_timeout',
  'cooldown_active',
  'cancelled',
  'response_validation_error',
]);

/**
 * Bounded exponential backoff with jitter and server header awareness.
 * Never retries permanent client/config/budget errors and refuses to sleep longer
 * than maxDelayMs so upstream 429s fail cleanly with retryAfterMs metadata.
 */
export class RetryPolicy {
  public readonly maxRetries: number;
  public readonly baseDelayMs: number;
  public readonly maxDelayMs: number;
  private readonly jitterRatio: number;
  private readonly jitterFn: () => number;

  constructor(config: RetryPolicyConfig) {
    this.maxRetries = Math.max(0, Math.min(5, config.maxRetries));
    this.baseDelayMs = Math.max(0, config.baseDelayMs);
    this.maxDelayMs = Math.max(this.baseDelayMs, config.maxDelayMs);
    this.jitterRatio = Math.max(0, Math.min(0.5, config.jitterRatio ?? 0.25));
    this.jitterFn = config.jitterFn ?? Math.random;
  }

  evaluate(params: {
    readonly attempt: number;
    readonly errorCategory: string;
    readonly retryable: boolean;
    readonly headers?: ParsedRateLimitHeaders;
  }): RetryDecision {
    if (NON_RETRYABLE_CATEGORIES.has(params.errorCategory) || !params.retryable) {
      return {
        shouldRetry: false,
        delayMs: 0,
        reason: `Non-retryable error category: ${params.errorCategory}`,
        usedServerHeader: false,
      };
    }

    const headerWaitMs =
      params.headers?.retryAfterMs ??
      (params.errorCategory === 'rate_limited'
        ? Math.max(params.headers?.resetTokensMs ?? 0, params.headers?.resetRequestsMs ?? 0) ||
          undefined
        : undefined);

    if (params.attempt > this.maxRetries) {
      return {
        shouldRetry: false,
        delayMs: 0,
        reason: `Retry budget exhausted (${this.maxRetries} retries).`,
        recommendedWaitMs: headerWaitMs,
        usedServerHeader: Boolean(headerWaitMs),
      };
    }

    if (headerWaitMs !== undefined) {
      if (headerWaitMs > this.maxDelayMs) {
        return {
          shouldRetry: false,
          delayMs: 0,
          reason: `Provider requested ${headerWaitMs}ms wait, exceeding max retry delay (${this.maxDelayMs}ms).`,
          recommendedWaitMs: headerWaitMs,
          usedServerHeader: true,
        };
      }
      return {
        shouldRetry: true,
        delayMs: Math.max(this.baseDelayMs, Math.min(this.maxDelayMs, headerWaitMs)),
        reason: 'Retrying after server-provided Retry-After / reset delay.',
        recommendedWaitMs: headerWaitMs,
        usedServerHeader: true,
      };
    }

    const expDelay = Math.min(this.maxDelayMs, this.baseDelayMs * Math.pow(2, params.attempt - 1));
    const jitterOffset = Math.round(expDelay * this.jitterRatio * this.jitterFn());
    const boundedDelay = Math.min(this.maxDelayMs, Math.max(0, Math.round(expDelay + jitterOffset)));

    return {
      shouldRetry: true,
      delayMs: boundedDelay,
      reason: `Exponential backoff retry attempt ${params.attempt}/${this.maxRetries}.`,
      usedServerHeader: false,
    };
  }
}
