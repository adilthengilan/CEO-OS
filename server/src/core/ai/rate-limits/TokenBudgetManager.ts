import crypto from 'node:crypto';
import type { ParsedRateLimitHeaders, TokenBudgetSnapshot } from './RateLimitState';

export interface TokenBudgetConfig {
  readonly maxInputTokens: number;
  readonly maxOutputTokens: number;
  readonly maxRequestsPerMinute: number;
  readonly maxTokensPerMinute: number;
  readonly windowMs?: number;
}

export interface TokenReservationResult {
  readonly allowed: boolean;
  readonly reservationId?: string;
  readonly reason?: 'input_too_large' | 'rpm_exhausted' | 'tpm_exhausted';
  readonly message?: string;
  readonly retryAfterMs?: number;
  readonly estimatedTotalTokens: number;
}

interface UsageEntry {
  readonly id: string;
  readonly timestampMs: number;
  tokens: number;
  reserved: boolean;
}

/**
 * Conservative heuristic token estimator (~3.5 chars per token for mixed JSON/English text).
 * Always rounds up to avoid under-counting against tight TPM windows.
 */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 3.5));
}

export function estimateMessagesTokens(
  messages: readonly { readonly role: string; readonly content: string }[],
): number {
  let total = 4; // framing overhead
  for (const msg of messages) {
    total += 4 + estimateTokens(msg.role) + estimateTokens(msg.content);
  }
  return total;
}

/**
 * Tracks rolling RPM/TPM usage and enforces pre-request input/output token budgets.
 * Supports reserve -> reconcile (with actual provider usage) -> release lifecycle.
 */
export class TokenBudgetManager {
  public readonly maxInputTokens: number;
  public readonly maxOutputTokens: number;
  public readonly maxRequestsPerMinute: number;
  public readonly maxTokensPerMinute: number;
  public readonly windowMs: number;

  private readonly entries: UsageEntry[] = [];
  private providerLimitTokens?: number;
  private providerRemainingTokens?: number;
  private providerLimitRequests?: number;
  private providerRemainingRequests?: number;
  private providerObservedAtMs = 0;

  constructor(config: TokenBudgetConfig) {
    this.maxInputTokens = Math.max(64, config.maxInputTokens);
    this.maxOutputTokens = Math.max(64, config.maxOutputTokens);
    this.maxRequestsPerMinute = Math.max(1, config.maxRequestsPerMinute);
    this.maxTokensPerMinute = Math.max(256, config.maxTokensPerMinute);
    this.windowMs = config.windowMs ?? 60_000;
  }

  private prune(nowMs: number): void {
    const cutoff = nowMs - this.windowMs;
    while (this.entries.length > 0 && this.entries[0].timestampMs <= cutoff) {
      this.entries.shift();
    }
  }

  reserve(params: {
    readonly estimatedInputTokens: number;
    readonly expectedOutputTokens?: number;
    readonly nowMs?: number;
  }): TokenReservationResult {
    const nowMs = params.nowMs ?? Date.now();
    this.prune(nowMs);

    const estInput = Math.max(0, Math.round(params.estimatedInputTokens));
    // Reserve realistic output tokens (capped at half maxOutputTokens when unspecified so
    // a single planning call doesn't needlessly block the whole 6k TPM budget)
    const estOutput = Math.min(
      this.maxOutputTokens,
      Math.max(
        1,
        Math.round(params.expectedOutputTokens ?? Math.min(this.maxOutputTokens, 900)),
      ),
    );
    const estimatedTotalTokens = estInput + estOutput;

    if (estInput > this.maxInputTokens) {
      return {
        allowed: false,
        reason: 'input_too_large',
        message: `Estimated input size (${estInput} tokens) exceeds configured maximum input budget (${this.maxInputTokens} tokens). Reduce prompt or scope.`,
        estimatedTotalTokens,
      };
    }

    if (this.entries.length >= this.maxRequestsPerMinute) {
      const oldest = this.entries[0];
      const retryAfterMs = Math.max(250, oldest.timestampMs + this.windowMs - nowMs);
      return {
        allowed: false,
        reason: 'rpm_exhausted',
        message: `Local request-per-minute budget (${this.maxRequestsPerMinute} RPM) reached. Wait before retrying.`,
        retryAfterMs,
        estimatedTotalTokens,
      };
    }

    const usedAndReserved = this.entries.reduce((sum, e) => sum + e.tokens, 0);
    // Only block on TPM when at least one request is already in the rolling window
    // (a single request <= maxInputTokens + maxOutputTokens is still allowed when window is empty)
    if (this.entries.length > 0 && usedAndReserved + estimatedTotalTokens > this.maxTokensPerMinute) {
      const oldest = this.entries[0];
      const retryAfterMs = Math.max(250, oldest.timestampMs + this.windowMs - nowMs);
      return {
        allowed: false,
        reason: 'tpm_exhausted',
        message: `Rolling token budget (${this.maxTokensPerMinute} TPM) is temporarily full (${usedAndReserved} used/reserved, ${estimatedTotalTokens} needed). Wait before retrying.`,
        retryAfterMs,
        estimatedTotalTokens,
      };
    }

    const reservationId = `tok-${crypto.randomUUID().slice(0, 8)}`;
    this.entries.push({
      id: reservationId,
      timestampMs: nowMs,
      tokens: estimatedTotalTokens,
      reserved: true,
    });

    return {
      allowed: true,
      reservationId,
      estimatedTotalTokens,
    };
  }

  reconcile(
    reservationId: string | undefined,
    actualTotalTokens: number | undefined,
  ): void {
    if (!reservationId) return;
    const entry = this.entries.find((e) => e.id === reservationId);
    if (!entry) return;
    entry.reserved = false;
    if (typeof actualTotalTokens === 'number' && Number.isFinite(actualTotalTokens) && actualTotalTokens >= 0) {
      entry.tokens = Math.round(actualTotalTokens);
    }
  }

  release(reservationId: string | undefined): void {
    if (!reservationId) return;
    const idx = this.entries.findIndex((e) => e.id === reservationId);
    if (idx !== -1) {
      this.entries.splice(idx, 1);
    }
  }

  syncFromHeaders(headers: ParsedRateLimitHeaders, nowMs: number = Date.now()): void {
    if (headers.limitTokens !== undefined) this.providerLimitTokens = headers.limitTokens;
    if (headers.remainingTokens !== undefined) this.providerRemainingTokens = headers.remainingTokens;
    if (headers.limitRequests !== undefined) this.providerLimitRequests = headers.limitRequests;
    if (headers.remainingRequests !== undefined) this.providerRemainingRequests = headers.remainingRequests;
    this.providerObservedAtMs = nowMs;
  }

  getSnapshot(nowMs: number = Date.now()): TokenBudgetSnapshot {
    this.prune(nowMs);
    let usedTokens = 0;
    let reservedTokens = 0;
    for (const entry of this.entries) {
      if (entry.reserved) reservedTokens += entry.tokens;
      else usedTokens += entry.tokens;
    }
    const totalConsumed = usedTokens + reservedTokens;
    const nextWindowResetMs =
      this.entries.length > 0
        ? Math.max(0, this.entries[0].timestampMs + this.windowMs - nowMs)
        : 0;
    const headersFresh = nowMs - this.providerObservedAtMs <= this.windowMs * 2;

    return {
      windowMs: this.windowMs,
      maxInputTokens: this.maxInputTokens,
      maxOutputTokens: this.maxOutputTokens,
      maxRequestsPerMinute: this.maxRequestsPerMinute,
      maxTokensPerMinute: this.maxTokensPerMinute,
      usedRequestsInWindow: this.entries.length,
      remainingRequestsInWindow: Math.max(0, this.maxRequestsPerMinute - this.entries.length),
      usedTokensInWindow: usedTokens,
      reservedTokensInWindow: reservedTokens,
      remainingTokensInWindow: Math.max(0, this.maxTokensPerMinute - totalConsumed),
      utilizationPercent: Math.min(
        100,
        Math.round((totalConsumed / this.maxTokensPerMinute) * 100),
      ),
      nextWindowResetMs,
      ...(headersFresh && this.providerLimitTokens !== undefined
        ? { providerLimitTokens: this.providerLimitTokens }
        : {}),
      ...(headersFresh && this.providerRemainingTokens !== undefined
        ? { providerRemainingTokens: this.providerRemainingTokens }
        : {}),
      ...(headersFresh && this.providerLimitRequests !== undefined
        ? { providerLimitRequests: this.providerLimitRequests }
        : {}),
      ...(headersFresh && this.providerRemainingRequests !== undefined
        ? { providerRemainingRequests: this.providerRemainingRequests }
        : {}),
    };
  }

  clear(): void {
    this.entries.length = 0;
    this.providerLimitTokens = undefined;
    this.providerRemainingTokens = undefined;
    this.providerLimitRequests = undefined;
    this.providerRemainingRequests = undefined;
    this.providerObservedAtMs = 0;
  }
}
