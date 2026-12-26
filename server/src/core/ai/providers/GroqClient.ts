import { AppError } from '../../../utils/errors';
import type { AIConfig } from '../config/AIConfig';
import {
  estimateMessagesTokens,
  getDefaultProviderRateLimitManager,
  parseRateLimitHeaders,
  ProviderRateLimitManager,
  RateLimitRejectionError,
  type ParsedRateLimitHeaders,
} from '../rate-limits';
import { resolveGroqModelProfile } from './GroqModelConfig';

export interface GroqMessage {
  readonly role: 'system' | 'user';
  readonly content: string;
}

export interface GroqJsonSchemaSpec {
  readonly name: string;
  readonly schema: Record<string, unknown>;
}

export interface GroqCompletionRequest {
  readonly messages: readonly GroqMessage[];
  readonly jsonSchema?: GroqJsonSchemaSpec;
  readonly maxTokens?: number;
  readonly temperature?: number;
  readonly signal?: AbortSignal;
}

export interface GroqCompletionResult {
  readonly content: string;
  readonly model: string;
  readonly latencyMs: number;
  readonly inputTokens?: number;
  readonly outputTokens?: number;
  readonly totalTokens?: number;
  readonly estimatedInputTokens?: number;
  readonly usedStrictSchema: boolean;
  readonly rateLimitHeaders?: ParsedRateLimitHeaders;
}

export type GroqErrorCategory =
  | 'auth_error'
  | 'bad_request'
  | 'not_found'
  | 'rate_limited'
  | 'cooldown_active'
  | 'token_budget_exceeded'
  | 'queue_full'
  | 'queue_timeout'
  | 'cancelled'
  | 'timeout'
  | 'upstream_error'
  | 'network_error';

export class GroqClientError extends AppError {
  public readonly category: GroqErrorCategory;
  public readonly retryable: boolean;
  public readonly retryAfterMs?: number;
  public readonly headers?: ParsedRateLimitHeaders;

  constructor(params: {
    message: string;
    statusCode: number;
    category: GroqErrorCategory;
    retryable: boolean;
    retryAfterMs?: number;
    headers?: ParsedRateLimitHeaders;
  }) {
    super({
      message: params.message,
      statusCode: params.statusCode,
      code: `GROQ_${params.category.toUpperCase()}`,
      statusLabel: params.statusCode >= 500 ? 'error' : 'invalid_request',
      ...(params.retryAfterMs !== undefined
        ? { details: { retryAfterMs: String(params.retryAfterMs) } }
        : {}),
    });
    this.category = params.category;
    this.retryable = params.retryable;
    this.retryAfterMs = params.retryAfterMs;
    this.headers = params.headers;
  }
}

export interface GroqClientOptions {
  readonly config: AIConfig;
  readonly fetchImpl?: typeof fetch;
  readonly retryBaseDelayMs?: number;
  readonly rateLimitManager?: ProviderRateLimitManager;
}

interface GroqApiResponseShape {
  model?: string;
  choices?: { message?: { content?: string } }[];
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
}

/**
 * Server-side-only HTTP client for Groq Chat Completions.
 * - Never sends tools, functions, or MCP definitions.
 * - Delegates queueing, rolling RPM/TPM token budgeting, Retry-After aware backoff,
 *   and cooldown tracking to ProviderRateLimitManager.
 * - Never logs or exposes API keys, raw prompts, or raw upstream response bodies.
 */
export class GroqClient {
  private readonly config: AIConfig;
  private readonly fetchImpl: typeof fetch;
  private readonly rateLimitManager: ProviderRateLimitManager;

  constructor(options: GroqClientOptions) {
    this.config = options.config;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;

    if (options.rateLimitManager) {
      this.rateLimitManager = options.rateLimitManager;
    } else if (options.fetchImpl || options.retryBaseDelayMs !== undefined) {
      // Isolate custom test mocks/delays from the shared production singleton
      this.rateLimitManager = new ProviderRateLimitManager({
        providerId: 'groq',
        maxConcurrency: options.config.maxConcurrency,
        maxQueueLength: options.config.maxQueueLength ?? 20,
        queueTimeoutMs: options.config.queueTimeoutMs ?? 15_000,
        maxInputTokens: options.config.maxInputTokens ?? 3500,
        maxOutputTokens: options.config.maxOutputTokens,
        maxRequestsPerMinute: options.config.maxRequestsPerMinute ?? 60,
        maxTokensPerMinute: options.config.maxTokensPerMinute ?? 100_000,
        maxRetries: options.config.maxRetries,
        retryBaseDelayMs: options.retryBaseDelayMs ?? options.config.retryBaseDelayMs ?? 250,
        maxRetryDelayMs: options.config.maxRetryDelayMs ?? 10_000,
      });
    } else {
      this.rateLimitManager = getDefaultProviderRateLimitManager();
    }
  }

  getRateLimitManager(): ProviderRateLimitManager {
    return this.rateLimitManager;
  }

  private mapHttpError(status: number, headers?: ParsedRateLimitHeaders): GroqClientError {
    if (status === 401 || status === 403) {
      return new GroqClientError({
        message: 'AI provider authentication failed. Check server-side GROQ_API_KEY configuration.',
        statusCode: 502,
        category: 'auth_error',
        retryable: false,
        headers,
      });
    }
    if (status === 400) {
      return new GroqClientError({
        message: 'AI provider rejected the request format.',
        statusCode: 502,
        category: 'bad_request',
        retryable: false,
        headers,
      });
    }
    if (status === 404) {
      return new GroqClientError({
        message: 'Configured AI model or endpoint was not found on Groq.',
        statusCode: 502,
        category: 'not_found',
        retryable: false,
        headers,
      });
    }
    if (status === 429) {
      const resetWait = Math.max(headers?.resetTokensMs ?? 0, headers?.resetRequestsMs ?? 0);
      const retryAfterMs = headers?.retryAfterMs ?? (resetWait > 0 ? resetWait : undefined);
      const waitHint = retryAfterMs ? ` Retry in ~${Math.ceil(retryAfterMs / 1000)}s.` : '';
      return new GroqClientError({
        message: `AI provider rate limit exceeded.${waitHint}`,
        statusCode: 503,
        category: 'rate_limited',
        retryable: true,
        retryAfterMs,
        headers,
      });
    }
    return new GroqClientError({
      message: 'AI provider encountered a temporary upstream error.',
      statusCode: 502,
      category: 'upstream_error',
      retryable: status >= 500,
      headers,
    });
  }

  async completeChat(req: GroqCompletionRequest): Promise<GroqCompletionResult> {
    if (!this.config.groqApiKeyPresent || !this.config.groqApiKey) {
      throw new GroqClientError({
        message: 'GROQ_API_KEY is not configured on the server.',
        statusCode: 503,
        category: 'auth_error',
        retryable: false,
      });
    }

    const modelProfile = resolveGroqModelProfile(this.config.groqModel);
    const useStrictSchema = Boolean(req.jsonSchema && modelProfile.supportsStrictJsonSchema);

    const responseFormat = useStrictSchema
      ? {
          type: 'json_schema',
          json_schema: {
            name: req.jsonSchema!.name,
            strict: true,
            schema: req.jsonSchema!.schema,
          },
        }
      : { type: 'json_object' };

    const maxCompletionTokens = Math.min(
      req.maxTokens ?? this.config.maxOutputTokens,
      this.config.maxOutputTokens,
    );

    // Deliberately NO tools, tool_choice, functions, or MCP fields
    const payload = {
      model: modelProfile.modelId,
      messages: req.messages,
      temperature: req.temperature ?? modelProfile.defaultTemperature,
      max_completion_tokens: maxCompletionTokens,
      response_format: responseFormat,
    };

    const estimatedInputTokens = estimateMessagesTokens(req.messages);
    const url = `${this.config.groqBaseUrl}/chat/completions`;
    const startTime = Date.now();

    try {
      return await this.rateLimitManager.execute<GroqCompletionResult>({
        estimatedInputTokens,
        expectedOutputTokens: Math.min(maxCompletionTokens, 900),
        signal: req.signal,
        task: async () => {
          const controller = new AbortController();
          let abortedByCaller = false;
          const onExternalAbort = () => {
            abortedByCaller = true;
            controller.abort();
          };
          if (req.signal) {
            if (req.signal.aborted) {
              throw new GroqClientError({
                message: 'AI provider request was cancelled.',
                statusCode: 499,
                category: 'cancelled',
                retryable: false,
              });
            }
            req.signal.addEventListener('abort', onExternalAbort, { once: true });
          }

          const timer = setTimeout(() => controller.abort(), this.config.groqTimeoutMs);
          try {
            const response = await this.fetchImpl(url, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${this.config.groqApiKey}`,
                'Content-Type': 'application/json',
                Accept: 'application/json',
              },
              body: JSON.stringify(payload),
              signal: controller.signal,
            });

            const parsedHeaders = parseRateLimitHeaders(response.headers);

            if (!response.ok) {
              throw this.mapHttpError(response.status, parsedHeaders);
            }

            const body = (await response.json()) as GroqApiResponseShape;
            const content = body?.choices?.[0]?.message?.content;
            if (typeof content !== 'string' || content.trim().length === 0) {
              throw new GroqClientError({
                message: 'AI provider returned an empty completion payload.',
                statusCode: 502,
                category: 'upstream_error',
                retryable: false,
                headers: parsedHeaders,
              });
            }

            const totalTokens =
              typeof body.usage?.total_tokens === 'number' ? body.usage.total_tokens : undefined;

            const result: GroqCompletionResult = {
              content,
              model:
                typeof body.model === 'string' && body.model ? body.model : modelProfile.modelId,
              latencyMs: Date.now() - startTime,
              inputTokens:
                typeof body.usage?.prompt_tokens === 'number'
                  ? body.usage.prompt_tokens
                  : undefined,
              outputTokens:
                typeof body.usage?.completion_tokens === 'number'
                  ? body.usage.completion_tokens
                  : undefined,
              totalTokens,
              estimatedInputTokens,
              usedStrictSchema: useStrictSchema,
              rateLimitHeaders: parsedHeaders,
            };

            return {
              result,
              actualTotalTokens: totalTokens,
              headers: parsedHeaders,
            };
          } catch (err: unknown) {
            if (err instanceof GroqClientError) {
              throw err;
            }
            if (err instanceof Error && err.name === 'AbortError') {
              if (abortedByCaller) {
                throw new GroqClientError({
                  message: 'AI provider request was cancelled.',
                  statusCode: 499,
                  category: 'cancelled',
                  retryable: false,
                });
              }
              throw new GroqClientError({
                message: 'AI provider request timed out.',
                statusCode: 504,
                category: 'timeout',
                retryable: true,
              });
            }
            throw new GroqClientError({
              message: 'Unable to reach AI provider endpoint.',
              statusCode: 502,
              category: 'network_error',
              retryable: true,
            });
          } finally {
            clearTimeout(timer);
            if (req.signal) {
              req.signal.removeEventListener('abort', onExternalAbort);
            }
          }
        },
      });
    } catch (err: unknown) {
      if (err instanceof RateLimitRejectionError) {
        throw new GroqClientError({
          message: err.message,
          statusCode: err.statusCode,
          category: err.category,
          retryable: false,
          retryAfterMs: err.retryAfterMs,
        });
      }
      throw err;
    }
  }
}
