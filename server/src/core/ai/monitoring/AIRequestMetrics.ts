export interface AIRequestMetricRecord {
  readonly id: string;
  readonly timestamp: string;
  readonly provider: 'mock' | 'groq';
  readonly model: string;
  readonly requestType: string;
  readonly agentId?: string;
  readonly latencyMs: number;
  readonly inputTokens?: number;
  readonly outputTokens?: number;
  readonly totalTokens?: number;
  readonly estimatedInputTokens?: number;
  readonly tokensSavedByOptimization?: number;
  readonly contextTruncated?: boolean;
  readonly retryAfterMs?: number;
  readonly success: boolean;
  readonly errorCategory?: string;
  readonly fallbackUsed: boolean;
  readonly injectionSignalsDetected?: number;
  readonly delimitersEscaped?: number;
}

export interface AIUsageSummary {
  readonly storageMode: 'IN_MEMORY_RUNTIME_DEMO';
  readonly totalRequests: number;
  readonly successfulRequests: number;
  readonly failedRequests: number;
  readonly rateLimitedRequests: number;
  readonly fallbackCount: number;
  readonly totalInputTokens: number;
  readonly totalOutputTokens: number;
  readonly totalTokens: number;
  readonly totalEstimatedInputTokens: number;
  readonly totalTokensSavedByOptimization: number;
  readonly contextTruncationsCount: number;
  readonly partialBriefingsCount: number;
  readonly averageLatencyMs: number;
  readonly injectionSignalsTotal: number;
  readonly byProvider: Record<string, number>;
  readonly byErrorCategory: Record<string, number>;
  readonly recentMetrics: readonly AIRequestMetricRecord[];
}
