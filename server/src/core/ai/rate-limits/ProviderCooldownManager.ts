import type { ProviderCooldownSnapshot } from './RateLimitState';

interface CooldownEntry {
  untilMs: number;
  reason: string;
  triggerCount: number;
}

const MAX_COOLDOWN_MS = 10 * 60_000;

/**
 * In-memory per-provider cooldown tracker triggered by 429 or exhausted rate-limit headers.
 * Prevents hammering an upstream provider while its rolling window recovers.
 */
export class ProviderCooldownManager {
  private readonly entries = new Map<string, CooldownEntry>();

  enterCooldown(
    providerId: string,
    durationMs: number,
    reason: string,
    nowMs: number = Date.now(),
  ): ProviderCooldownSnapshot {
    const clampedDuration = Math.max(0, Math.min(MAX_COOLDOWN_MS, Math.round(durationMs)));
    if (clampedDuration === 0) {
      return this.getStatus(providerId, nowMs);
    }

    const existing = this.entries.get(providerId);
    const candidateUntil = nowMs + clampedDuration;
    const isExistingActive = existing !== undefined && existing.untilMs > nowMs;

    const updated: CooldownEntry = {
      untilMs: isExistingActive ? Math.max(existing.untilMs, candidateUntil) : candidateUntil,
      reason,
      triggerCount: (existing?.triggerCount ?? 0) + 1,
    };
    this.entries.set(providerId, updated);
    return this.getStatus(providerId, nowMs);
  }

  isCoolingDown(providerId: string, nowMs: number = Date.now()): boolean {
    const entry = this.entries.get(providerId);
    return entry !== undefined && entry.untilMs > nowMs;
  }

  getRemainingMs(providerId: string, nowMs: number = Date.now()): number {
    const entry = this.entries.get(providerId);
    if (!entry) return 0;
    return Math.max(0, entry.untilMs - nowMs);
  }

  getStatus(providerId: string, nowMs: number = Date.now()): ProviderCooldownSnapshot {
    const entry = this.entries.get(providerId);
    const remainingMs = entry ? Math.max(0, entry.untilMs - nowMs) : 0;
    const active = remainingMs > 0;
    return {
      providerId,
      active,
      remainingMs,
      until: active && entry ? new Date(entry.untilMs).toISOString() : null,
      reason: active && entry ? entry.reason : null,
      triggerCount: entry?.triggerCount ?? 0,
    };
  }

  clear(providerId?: string): void {
    if (providerId) {
      this.entries.delete(providerId);
    } else {
      this.entries.clear();
    }
  }
}
