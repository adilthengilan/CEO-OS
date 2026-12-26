import { loadAIConfig, type AIConfig } from '../config/AIConfig';
import { ProviderCooldownManager } from './ProviderCooldownManager';
import type { ParsedRateLimitHeaders, RateLimitStateSnapshot } from './RateLimitState';
import { RequestQueue, RequestQueueError } from './RequestQueue';
import { RetryPolicy } from './RetryPolicy';
import { TokenBudgetManager } from './TokenBudgetManager';

export interface RateLimitManagedError extends Error {
  readonly category: string;
  readonly retryable: boolean;
  readonly retryAfterMs?: number;
  readonly headers?: ParsedRateLimitHeaders;
}

export interface ProviderRateLimitManagerConfig {
  readonly providerId?: string;
  readonly maxConcurrency: number;
  readonly maxQueueLength: number;
  readonly queueTimeoutMs: number;
  readonly maxInputTokens: number;
  readonly maxOutputTokens: number;
  readonly maxRequestsPerMinute: number;
  readonly maxTokensPerMinute: number;
  readonly maxRetries: number;
  readonly retryBaseDelayMs: number;
  readonly maxRetryDelayMs: number;
  readonly windowMs?: number;
  readonly jitterFn?: () => number;
  readonly sleepImpl?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

export class RateLimitRejectionError extends Error {
  public readonly category:
    | 'cooldown_active'
    | 'token_budget_exceeded'
    | 'rate_limited'
    | 'queue_full'
    | 'queue_timeout'
    | 'cancelled';
  public readonly statusCode: number;
  public readonly retryAfterMs?: number;

  constructor(params: {
    category: RateLimitRejectionError['category'];
    message: string;
    statusCode: number;
    retryAfterMs?: number;
  }) {
    super(params.message);
    this.name = 'RateLimitRejectionError';
    this.category = params.category;
    this.statusCode = params.statusCode;
    this.retryAfterMs = params.retryAfterMs;
  }
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new RequestQueueError('cancelled', 'Wait aborted due to cancellation.'));
      return;
    }
    const timer = setTimeout(() => {
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new RequestQueueError('cancelled', 'Wait aborted due to cancellation.'));
    };
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });
}

/**
 * Orchestrates request queueing, rolling RPM/TPM token budgeting, Retry-After aware
 * exponential backoff, and per-provider cooldowns for AI inference calls.
 * Strictly in-memory; never logs raw prompts, payloads, or API keys.
 */
export class ProviderRateLimitManager {
  public readonly providerId: string;
  public readonly cooldownManager: ProviderCooldownManager;
  public readonly tokenBudgetManager: TokenBudgetManager;
  public readonly requestQueue: RequestQueue;
  public readonly retryPolicy: RetryPolicy;
  private readonly sleepImpl: (ms: number, signal?: AbortSignal) => Promise<void>;

  private lastHeaders: ParsedRateLimitHeaders | null = null;
  private totalRateLimitedEvents = 0;
  private totalRetriesScheduled = 0;
  private totalInputBudgetRejections = 0;

  constructor(config: ProviderRateLimitManagerConfig) {
    this.providerId = config.providerId ?? 'groq';
    this.cooldownManager = new ProviderCooldownManager();
    this.tokenBudgetManager = new TokenBudgetManager({
      maxInputTokens: config.maxInputTokens,
      maxOutputTokens: config.maxOutputTokens,
      maxRequestsPerMinute: config.maxRequestsPerMinute,
      maxTokensPerMinute: config.maxTokensPerMinute,
      windowMs: config.windowMs,
    });
    this.requestQueue = new RequestQueue({
      maxConcurrency: config.maxConcurrency,
      maxQueueLength: config.maxQueueLength,
      queueTimeoutMs: config.queueTimeoutMs,
    });
    this.retryPolicy = new RetryPolicy({
      maxRetries: config.maxRetries,
      baseDelayMs: config.retryBaseDelayMs,
      maxDelayMs: config.maxRetryDelayMs,
      jitterFn: config.jitterFn,
    });
    this.sleepImpl = config.sleepImpl ?? defaultSleep;
  }

  static fromAIConfig(config: AIConfig): ProviderRateLimitManager {
    return new ProviderRateLimitManager({
      providerId: 'groq',
      maxConcurrency: config.maxConcurrency,
      maxQueueLength: config.maxQueueLength ?? 20,
      queueTimeoutMs: config.queueTimeoutMs ?? 15_000,
      maxInputTokens: config.maxInputTokens ?? 3500,
      maxOutputTokens: config.maxOutputTokens,
      maxRequestsPerMinute: config.maxRequestsPerMinute ?? 20,
      maxTokensPerMinute: config.maxTokensPerMinute ?? 6000,
      maxRetries: config.maxRetries,
      retryBaseDelayMs: config.retryBaseDelayMs ?? 500,
      maxRetryDelayMs: config.maxRetryDelayMs ?? 10_000,
    });
  }

  observeHeaders(headers: ParsedRateLimitHeaders): void {
    this.lastHeaders = headers;
    this.tokenBudgetManager.syncFromHeaders(headers);

    // Proactively enter brief cooldown if upstream explicitly reports 0 remaining tokens/requests
    if (
      headers.remainingTokens === 0 &&
      headers.resetTokensMs !== undefined &&
      headers.resetTokensMs > 0
    ) {
      this.cooldownManager.enterCooldown(
        this.providerId,
        headers.resetTokensMs,
        'Upstream provider reported zero remaining tokens in window.',
      );
    } else if (
      headers.remainingRequests === 0 &&
      headers.resetRequestsMs !== undefined &&
      headers.resetRequestsMs > 0
    ) {
      this.cooldownManager.enterCooldown(
        this.providerId,
        headers.resetRequestsMs,
        'Upstream provider reported zero remaining requests in window.',
      );
    }
  }

  async execute<T>(params: {
    readonly estimatedInputTokens: number;
    readonly expectedOutputTokens?: number;
    readonly signal?: AbortSignal;
    readonly task: (attempt: number) => Promise<{
      readonly result: T;
      readonly actualTotalTokens?: number;
      readonly headers?: ParsedRateLimitHeaders;
    }>;
  }): Promise<T> {
    if (params.signal?.aborted) {
      throw new RateLimitRejectionError({
        category: 'cancelled',
        message: 'AI request was cancelled before execution.',
        statusCode: 499,
      });
    }

    const cooldown = this.cooldownManager.getStatus(this.providerId);
    if (cooldown.active) {
      this.totalRateLimitedEvents += 1;
      throw new RateLimitRejectionError({
        category: 'cooldown_active',
        message: `AI provider "${this.providerId}" is cooling down for ~${Math.ceil(cooldown.remainingMs / 1000)}s after rate limiting. Please retry after cooldown expires.`,
        statusCode: 503,
        retryAfterMs: cooldown.remainingMs,
      });
    }

    if (params.estimatedInputTokens > this.tokenBudgetManager.maxInputTokens) {
      this.totalInputBudgetRejections += 1;
      throw new RateLimitRejectionError({
        category: 'token_budget_exceeded',
        message: `Estimated input size (${params.estimatedInputTokens} tokens) exceeds max input token budget (${this.tokenBudgetManager.maxInputTokens}).`,
        statusCode: 413,
      });
    }

    try {
      return await this.requestQueue.run(async () => {
        const maxAttempts = this.retryPolicy.maxRetries + 1;
        let lastErr: unknown;

        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
          if (params.signal?.aborted) {
            throw new RateLimitRejectionError({
              category: 'cancelled',
              message: 'AI request was cancelled.',
              statusCode: 499,
            });
          }

          const activeCooldown = this.cooldownManager.getStatus(this.providerId);
          if (activeCooldown.active) {
            this.totalRateLimitedEvents += 1;
            throw new RateLimitRejectionError({
              category: 'cooldown_active',
              message: `AI provider "${this.providerId}" entered cooldown (~${Math.ceil(activeCooldown.remainingMs / 1000)}s remaining).`,
              statusCode: 503,
              retryAfterMs: activeCooldown.remainingMs,
            });
          }

          const reservation = this.tokenBudgetManager.reserve({
            estimatedInputTokens: params.estimatedInputTokens,
            expectedOutputTokens: params.expectedOutputTokens,
          });

          if (!reservation.allowed) {
            if (reservation.reason === 'input_too_large') {
              this.totalInputBudgetRejections += 1;
              throw new RateLimitRejectionError({
                category: 'token_budget_exceeded',
                message: reservation.message ?? 'Input exceeds token budget.',
                statusCode: 413,
              });
            }
            this.totalRateLimitedEvents += 1;
            throw new RateLimitRejectionError({
              category: 'rate_limited',
              message: reservation.message ?? 'Local rate limit budget exhausted.',
              statusCode: 503,
              retryAfterMs: reservation.retryAfterMs,
            });
          }

          try {
            const outcome = await params.task(attempt);
            if (outcome.headers) {
              this.observeHeaders(outcome.headers);
            }
            this.tokenBudgetManager.reconcile(
              reservation.reservationId,
              outcome.actualTotalTokens,
            );
            return outcome.result;
          } catch (err: unknown) {
            this.tokenBudgetManager.release(reservation.reservationId);
            lastErr = err;

            const managed = err as Partial<RateLimitManagedError>;
            const category = typeof managed?.category === 'string' ? managed.category : 'upstream_error';
            const retryable = Boolean(managed?.retryable);
            const headers = managed?.headers;

            if (headers) {
              this.lastHeaders = headers;
              this.tokenBudgetManager.syncFromHeaders(headers);
            }

            if (category === 'rate_limited') {
              this.totalRateLimitedEvents += 1;
            }

            const decision = this.retryPolicy.evaluate({
              attempt,
              errorCategory: category,
              retryable,
              headers,
            });

            if (!decision.shouldRetry || attempt === maxAttempts) {
              if (category === 'rate_limited') {
                const headerReset = Math.max(
                  headers?.resetTokensMs ?? 0,
                  headers?.resetRequestsMs ?? 0,
                );
                const cooldownMs =
                  managed?.retryAfterMs ??
                  headers?.retryAfterMs ??
                  (headerReset > 0 ? headerReset : undefined) ??
                  Math.max(this.retryPolicy.baseDelayMs, 2000);
                this.cooldownManager.enterCooldown(
                  this.providerId,
                  cooldownMs,
                  'Upstream HTTP 429 rate limit response.',
                );
              }
              throw err;
            }

            this.totalRetriesScheduled += 1;
            await this.sleepImpl(decision.delayMs, params.signal);
          }
        }

        throw lastErr;
      }, params.signal);
    } catch (err: unknown) {
      if (err instanceof RequestQueueError) {
        throw new RateLimitRejectionError({
          category: err.code,
          message: err.message,
          statusCode: err.code === 'cancelled' ? 499 : 503,
          retryAfterMs: err.code === 'queue_full' ? 2000 : undefined,
        });
      }
      throw err;
    }
  }

  getStatus(providerId: string = this.providerId): RateLimitStateSnapshot {
    return {
      providerId,
      storageMode: 'IN_MEMORY_RUNTIME_DEMO',
      updatedAt: new Date().toISOString(),
      retryPolicy: {
        maxRetries: this.retryPolicy.maxRetries,
        baseDelayMs: this.retryPolicy.baseDelayMs,
        maxDelayMs: this.retryPolicy.maxDelayMs,
      },
      cooldown: this.cooldownManager.getStatus(providerId),
      tokenBudget: this.tokenBudgetManager.getSnapshot(),
      queue: this.requestQueue.getSnapshot(),
      lastProviderHeaders: this.lastHeaders,
      totalRateLimitedEvents: this.totalRateLimitedEvents,
      totalRetriesScheduled: this.totalRetriesScheduled,
      totalInputBudgetRejections: this.totalInputBudgetRejections,
    };
  }

  resetForTests(): void {
    this.cooldownManager.clear();
    this.tokenBudgetManager.clear();
    this.lastHeaders = null;
    this.totalRateLimitedEvents = 0;
    this.totalRetriesScheduled = 0;
    this.totalInputBudgetRejections = 0;
  }
}

let singletonManager: ProviderRateLimitManager | null = null;

export function getDefaultProviderRateLimitManager(): ProviderRateLimitManager {
  if (!singletonManager) {
    try {
      singletonManager = ProviderRateLimitManager.fromAIConfig(loadAIConfig());
    } catch {
      singletonManager = new ProviderRateLimitManager({
        providerId: 'groq',
        maxConcurrency: 4,
        maxQueueLength: 20,
        queueTimeoutMs: 15_000,
        maxInputTokens: 3500,
        maxOutputTokens: 4096,
        maxRequestsPerMinute: 20,
        maxTokensPerMinute: 6000,
        maxRetries: 2,
        retryBaseDelayMs: 500,
        maxRetryDelayMs: 10_000,
      });
    }
  }
  return singletonManager;
}
