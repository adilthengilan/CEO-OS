export interface ParsedRateLimitHeaders {
  readonly retryAfterMs?: number;
  readonly limitRequests?: number;
  readonly remainingRequests?: number;
  readonly resetRequestsMs?: number;
  readonly limitTokens?: number;
  readonly remainingTokens?: number;
  readonly resetTokensMs?: number;
  readonly observedAt: string;
}

export interface ProviderCooldownSnapshot {
  readonly providerId: string;
  readonly active: boolean;
  readonly remainingMs: number;
  readonly until: string | null;
  readonly reason: string | null;
  readonly triggerCount: number;
}

export interface TokenBudgetSnapshot {
  readonly windowMs: number;
  readonly maxInputTokens: number;
  readonly maxOutputTokens: number;
  readonly maxRequestsPerMinute: number;
  readonly maxTokensPerMinute: number;
  readonly usedRequestsInWindow: number;
  readonly remainingRequestsInWindow: number;
  readonly usedTokensInWindow: number;
  readonly reservedTokensInWindow: number;
  readonly remainingTokensInWindow: number;
  readonly utilizationPercent: number;
  readonly nextWindowResetMs: number;
  readonly providerLimitTokens?: number;
  readonly providerRemainingTokens?: number;
  readonly providerLimitRequests?: number;
  readonly providerRemainingRequests?: number;
}

export interface RequestQueueSnapshot {
  readonly activeCount: number;
  readonly queueLength: number;
  readonly maxConcurrency: number;
  readonly maxQueueLength: number;
  readonly queueTimeoutMs: number;
  readonly totalEnqueued: number;
  readonly totalCompleted: number;
  readonly totalRejected: number;
  readonly totalTimedOut: number;
  readonly totalCancelled: number;
}

export interface RateLimitStateSnapshot {
  readonly providerId: string;
  readonly storageMode: 'IN_MEMORY_RUNTIME_DEMO';
  readonly updatedAt: string;
  readonly retryPolicy: {
    readonly maxRetries: number;
    readonly baseDelayMs: number;
    readonly maxDelayMs: number;
  };
  readonly cooldown: ProviderCooldownSnapshot;
  readonly tokenBudget: TokenBudgetSnapshot;
  readonly queue: RequestQueueSnapshot;
  readonly lastProviderHeaders: ParsedRateLimitHeaders | null;
  readonly totalRateLimitedEvents: number;
  readonly totalRetriesScheduled: number;
  readonly totalInputBudgetRejections: number;
}

type HeaderSource = Headers | Record<string, string | undefined | null> | undefined | null;

function readHeader(source: HeaderSource, name: string): string | undefined {
  if (!source) return undefined;
  if (typeof (source as Headers).get === 'function') {
    const val = (source as Headers).get(name);
    return val ?? undefined;
  }
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(source)) {
    if (k.toLowerCase() === target && typeof v === 'string') {
      return v;
    }
  }
  return undefined;
}

function parseOptionalInt(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!/^-?\d+$/.test(trimmed)) return undefined;
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isFinite(parsed) || parsed < 0) return undefined;
  return parsed;
}

/**
 * Parses Retry-After and Groq x-ratelimit-reset-* duration strings into milliseconds.
 * Supported formats:
 * - "6m0s", "1h2m3s", "2m15.3s", "12.5s", "500ms"
 * - Numeric seconds: "12" or "1.5"
 * - HTTP-date string: "Wed, 21 Oct 2026 07:28:00 GMT"
 */
export function parseDurationToMs(
  raw: string | null | undefined,
  nowMs: number = Date.now(),
): number | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  // Plain numeric seconds (RFC 7231 Retry-After delta-seconds)
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const seconds = Number.parseFloat(trimmed);
    return Number.isFinite(seconds) && seconds >= 0 ? Math.round(seconds * 1000) : undefined;
  }

  // Compound Go-style duration (Groq x-ratelimit-reset-*: e.g. "6m0s", "12.34s", "750ms")
  const durationRegex = /(\d+(?:\.\d+)?)(h|ms|m|s)/gi;
  let totalMs = 0;
  let matchedAny = false;
  let matchedChars = 0;
  let match: RegExpExecArray | null;
  while ((match = durationRegex.exec(trimmed)) !== null) {
    matchedAny = true;
    matchedChars += match[0].length;
    const value = Number.parseFloat(match[1]);
    const unit = match[2].toLowerCase();
    if (!Number.isFinite(value)) continue;
    if (unit === 'h') totalMs += value * 3_600_000;
    else if (unit === 'm') totalMs += value * 60_000;
    else if (unit === 's') totalMs += value * 1_000;
    else if (unit === 'ms') totalMs += value;
  }
  if (matchedAny && matchedChars === trimmed.replace(/\s+/g, '').length) {
    return Math.max(0, Math.round(totalMs));
  }

  // Fallback: HTTP-date timestamp
  const parsedDate = Date.parse(trimmed);
  if (Number.isFinite(parsedDate)) {
    return Math.max(0, parsedDate - nowMs);
  }

  return undefined;
}

/**
 * Extracts rate-limit metadata safely from upstream HTTP headers.
 * Never reads or returns Authorization or payload headers.
 */
export function parseRateLimitHeaders(
  headers: HeaderSource,
  nowMs: number = Date.now(),
): ParsedRateLimitHeaders {
  return {
    retryAfterMs: parseDurationToMs(readHeader(headers, 'retry-after'), nowMs),
    limitRequests: parseOptionalInt(readHeader(headers, 'x-ratelimit-limit-requests')),
    remainingRequests: parseOptionalInt(readHeader(headers, 'x-ratelimit-remaining-requests')),
    resetRequestsMs: parseDurationToMs(
      readHeader(headers, 'x-ratelimit-reset-requests'),
      nowMs,
    ),
    limitTokens: parseOptionalInt(readHeader(headers, 'x-ratelimit-limit-tokens')),
    remainingTokens: parseOptionalInt(readHeader(headers, 'x-ratelimit-remaining-tokens')),
    resetTokensMs: parseDurationToMs(readHeader(headers, 'x-ratelimit-reset-tokens'), nowMs),
    observedAt: new Date(nowMs).toISOString(),
  };
}
