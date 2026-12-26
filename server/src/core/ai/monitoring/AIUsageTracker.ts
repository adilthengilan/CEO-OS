import crypto from 'node:crypto';
import type { AIRequestMetricRecord, AIUsageSummary } from './AIRequestMetrics';

const MAX_RECORDS = 200;

/**
 * Metadata-only in-memory AI usage tracker.
 * Strictly forbids storing raw prompts, model outputs, API keys, or PII.
 */
export class AIUsageTracker {
  private readonly records: AIRequestMetricRecord[] = [];
  private partialBriefingsCount = 0;

  record(entry: Omit<AIRequestMetricRecord, 'id' | 'timestamp'>): AIRequestMetricRecord {
    const saved: AIRequestMetricRecord = {
      id: `aiu-${crypto.randomUUID().slice(0, 8)}`,
      timestamp: new Date().toISOString(),
      provider: entry.provider,
      model: entry.model,
      requestType: entry.requestType,
      agentId: entry.agentId,
      latencyMs: Math.max(0, Math.round(entry.latencyMs)),
      inputTokens: entry.inputTokens,
      outputTokens: entry.outputTokens,
      totalTokens: entry.totalTokens,
      ...(entry.estimatedInputTokens !== undefined
        ? { estimatedInputTokens: entry.estimatedInputTokens }
        : {}),
      ...(entry.tokensSavedByOptimization !== undefined
        ? { tokensSavedByOptimization: entry.tokensSavedByOptimization }
        : {}),
      ...(entry.contextTruncated !== undefined
        ? { contextTruncated: entry.contextTruncated }
        : {}),
      ...(entry.retryAfterMs !== undefined ? { retryAfterMs: entry.retryAfterMs } : {}),
      success: entry.success,
      errorCategory: entry.errorCategory,
      fallbackUsed: entry.fallbackUsed,
      ...(entry.injectionSignalsDetected !== undefined
        ? { injectionSignalsDetected: entry.injectionSignalsDetected }
        : {}),
      ...(entry.delimitersEscaped !== undefined
        ? { delimitersEscaped: entry.delimitersEscaped }
        : {}),
    };
    this.records.push(saved);
    if (this.records.length > MAX_RECORDS) {
      this.records.shift();
    }
    return saved;
  }

  recordPartialBriefing(): void {
    this.partialBriefingsCount += 1;
  }

  getSummary(): AIUsageSummary {
    const byProvider: Record<string, number> = {};
    const byErrorCategory: Record<string, number> = {};
    let successfulRequests = 0;
    let failedRequests = 0;
    let rateLimitedRequests = 0;
    let fallbackCount = 0;
    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    let totalTokens = 0;
    let totalEstimatedInputTokens = 0;
    let totalTokensSavedByOptimization = 0;
    let contextTruncationsCount = 0;
    let totalLatency = 0;
    let injectionSignalsTotal = 0;

    for (const r of this.records) {
      byProvider[r.provider] = (byProvider[r.provider] ?? 0) + 1;
      if (r.success) successfulRequests += 1;
      else failedRequests += 1;
      if (r.errorCategory === 'rate_limited' || r.errorCategory === 'cooldown_active') {
        rateLimitedRequests += 1;
      }
      if (r.fallbackUsed) fallbackCount += 1;
      if (r.errorCategory) {
        byErrorCategory[r.errorCategory] = (byErrorCategory[r.errorCategory] ?? 0) + 1;
      }
      totalInputTokens += r.inputTokens ?? 0;
      totalOutputTokens += r.outputTokens ?? 0;
      totalTokens += r.totalTokens ?? 0;
      totalEstimatedInputTokens += r.estimatedInputTokens ?? 0;
      totalTokensSavedByOptimization += r.tokensSavedByOptimization ?? 0;
      if (r.contextTruncated) contextTruncationsCount += 1;
      totalLatency += r.latencyMs;
      injectionSignalsTotal += r.injectionSignalsDetected ?? 0;
    }

    return {
      storageMode: 'IN_MEMORY_RUNTIME_DEMO',
      totalRequests: this.records.length,
      successfulRequests,
      failedRequests,
      rateLimitedRequests,
      fallbackCount,
      totalInputTokens,
      totalOutputTokens,
      totalTokens,
      totalEstimatedInputTokens,
      totalTokensSavedByOptimization,
      contextTruncationsCount,
      partialBriefingsCount: this.partialBriefingsCount,
      averageLatencyMs:
        this.records.length === 0 ? 0 : Math.round(totalLatency / this.records.length),
      injectionSignalsTotal,
      byProvider,
      byErrorCategory,
      recentMetrics: this.records.slice(-15).reverse(),
    };
  }

  clear(): void {
    this.records.length = 0;
    this.partialBriefingsCount = 0;
  }
}

export const aiUsageTracker = new AIUsageTracker();
