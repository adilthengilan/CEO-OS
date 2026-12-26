import type { DivisionFilterScope } from '../../../shared/domain/models';
import { apiRequest, ApiClientError, type ApiErrorEnvelope } from './client';
import type { ConsolidatedBriefingResponse, ExecutiveAgentId } from './workforceApi';

export interface AIProviderInfo {
  id: 'mock' | 'groq';
  name: string;
  mode: 'DEMO_AI' | 'LIVE_AI';
  configured?: boolean;
  description: string;
}

export interface ProviderCooldownSnapshot {
  providerId: string;
  active: boolean;
  remainingMs: number;
  until: string | null;
  reason: string | null;
  triggerCount: number;
}

export interface TokenBudgetSnapshot {
  windowMs: number;
  maxInputTokens: number;
  maxOutputTokens: number;
  maxRequestsPerMinute: number;
  maxTokensPerMinute: number;
  usedRequestsInWindow: number;
  remainingRequestsInWindow: number;
  usedTokensInWindow: number;
  reservedTokensInWindow: number;
  remainingTokensInWindow: number;
  utilizationPercent: number;
  nextWindowResetMs: number;
  providerLimitTokens?: number;
  providerRemainingTokens?: number;
  providerLimitRequests?: number;
  providerRemainingRequests?: number;
}

export interface RequestQueueSnapshot {
  activeCount: number;
  queueLength: number;
  maxConcurrency: number;
  maxQueueLength: number;
  queueTimeoutMs: number;
  totalEnqueued: number;
  totalCompleted: number;
  totalRejected: number;
  totalTimedOut: number;
  totalCancelled: number;
}

export interface AIJobManagerSummary {
  storageMode: 'IN_MEMORY_RUNTIME_DEMO';
  maxConcurrentJobs: number;
  maxRetainedJobs: number;
  activeJobs: number;
  queuedJobs: number;
  totalJobs: number;
  byStatus: Record<string, number>;
}

export interface AIRateLimitStatusResponse {
  providerId: string;
  storageMode: 'IN_MEMORY_RUNTIME_DEMO';
  updatedAt: string;
  retryPolicy: {
    maxRetries: number;
    baseDelayMs: number;
    maxDelayMs: number;
  };
  cooldown: ProviderCooldownSnapshot;
  tokenBudget: TokenBudgetSnapshot;
  queue: RequestQueueSnapshot;
  totalRateLimitedEvents: number;
  totalRetriesScheduled: number;
  totalInputBudgetRejections: number;
  jobs: AIJobManagerSummary;
}

export interface AIProviderStatusResponse {
  status: 'ok' | 'misconfigured';
  activeProvider: string;
  model?: string;
  configuredGroqModel?: string;
  groqBaseUrl?: string;
  timeoutMs?: number;
  maxRetries?: number;
  maxOutputTokens?: number;
  maxInputTokens?: number;
  maxConcurrency?: number;
  maxRequestsPerMinute?: number;
  maxTokensPerMinute?: number;
  maxQueueLength?: number;
  briefingConcurrency?: number;
  maxConcurrentJobs?: number;
  mode?: 'DEMO_AI' | 'LIVE_AI';
  groqKeyConfigured: boolean;
  fallbackEnabled: boolean;
  executionEnabled: false;
  toolsEnabled: false;
  apiConnectivity?: 'configured' | 'missing_credentials' | 'mock_local';
  availableProviders?: readonly Record<string, unknown>[];
  rateLimitStatus?: Omit<AIRateLimitStatusResponse, 'jobs'>;
  jobsSummary?: AIJobManagerSummary;
  message?: string;
}

export interface AIUsageSummaryResponse {
  mode: 'metadata_only';
  rawPromptsLogged: false;
  storageMode?: 'IN_MEMORY_RUNTIME_DEMO';
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  rateLimitedRequests?: number;
  fallbackCount: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalTokens: number;
  totalEstimatedInputTokens?: number;
  totalTokensSavedByOptimization?: number;
  contextTruncationsCount?: number;
  partialBriefingsCount?: number;
  averageLatencyMs: number;
  queueLength?: number;
  activeJobs?: number;
  cooldown?: ProviderCooldownSnapshot;
  tokenBudget?: TokenBudgetSnapshot;
  jobs?: AIJobManagerSummary;
  byProvider: Record<string, number>;
  byErrorCategory: Record<string, number>;
  recentMetrics: readonly Record<string, unknown>[];
}

export type AIJobStatus =
  | 'QUEUED'
  | 'RUNNING'
  | 'PARTIALLY_COMPLETED'
  | 'COMPLETED'
  | 'RATE_LIMITED'
  | 'FAILED'
  | 'CANCELLED';

export interface AIJobAgentStatus {
  agentId: ExecutiveAgentId;
  agentName: string;
  status: 'pending' | 'running' | 'completed' | 'rate_limited' | 'failed' | 'skipped' | 'cancelled';
  provider?: string;
  model?: string;
  latencyMs?: number;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  errorCategory?: string;
  errorMessage?: string;
  retryAfterMs?: number;
}

export interface AIJobRecord {
  jobId: string;
  type: 'multi_agent_briefing';
  status: AIJobStatus;
  storageMode: 'IN_MEMORY_RUNTIME_DEMO';
  organizationId: string;
  divisionScope: DivisionFilterScope;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  updatedAt: string;
  requestedAgentIds: ExecutiveAgentId[];
  progress: {
    totalAgents: number;
    completedAgents: number;
    failedAgents: number;
    rateLimitedAgents: number;
    skippedAgents: number;
    cancelledAgents: number;
    pendingAgents: number;
    runningAgents: number;
    percentComplete: number;
  };
  agentStatuses: AIJobAgentStatus[];
  errorMessage: string | null;
  retryAfterMs?: number;
  result: ConsolidatedBriefingResponse | null;
  approvalRequired: true;
  executionEnabled: false;
  executionStatus: 'NOT_EXECUTED';
}

function toClientError(status: number, data: unknown, fallback: string): ApiClientError {
  const env = data as ApiErrorEnvelope | undefined;
  return new ApiClientError(
    env?.error?.message ?? env?.message ?? fallback,
    status,
    env?.error?.code ?? 'api_error',
    env?.error?.requestId,
  );
}

export async function fetchAIProviderStatus(): Promise<AIProviderStatusResponse> {
  const res = await apiRequest<AIProviderStatusResponse>('/api/ai/provider/status');
  if (!res.ok && res.status !== 503) {
    throw new Error(`Failed to fetch AI provider status (HTTP ${res.status})`);
  }
  return res.data;
}

export async function fetchAIUsageSummary(): Promise<AIUsageSummaryResponse> {
  const res = await apiRequest<AIUsageSummaryResponse>('/api/ai/usage/summary');
  if (!res.ok) {
    throw new Error(`Failed to fetch AI usage summary (HTTP ${res.status})`);
  }
  return res.data;
}

export async function fetchAIRateLimitStatus(): Promise<AIRateLimitStatusResponse> {
  const res = await apiRequest<AIRateLimitStatusResponse>('/api/ai/rate-limits/status');
  if (!res.ok) {
    throw toClientError(res.status, res.data, `Failed to fetch rate-limit status (HTTP ${res.status})`);
  }
  return res.data;
}

export async function createBriefingJob(params: {
  divisionScope: DivisionFilterScope;
  prompt?: string;
  agentIds?: ExecutiveAgentId[];
  concurrency?: number;
}): Promise<AIJobRecord> {
  const res = await apiRequest<AIJobRecord>('/api/ai/jobs/briefing', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    throw toClientError(res.status, res.data, `Failed to create briefing job (HTTP ${res.status})`);
  }
  return res.data;
}

export async function fetchAIJobStatus(jobId: string): Promise<AIJobRecord> {
  const res = await apiRequest<AIJobRecord>(`/api/ai/jobs/${encodeURIComponent(jobId)}`);
  if (!res.ok) {
    throw toClientError(res.status, res.data, `Failed to fetch AI job status (HTTP ${res.status})`);
  }
  return res.data;
}

export async function cancelAIJob(jobId: string): Promise<AIJobRecord> {
  const res = await apiRequest<AIJobRecord>(`/api/ai/jobs/${encodeURIComponent(jobId)}/cancel`, {
    method: 'POST',
  });
  if (!res.ok) {
    throw toClientError(res.status, res.data, `Failed to cancel AI job (HTTP ${res.status})`);
  }
  return res.data;
}

export async function fetchAIJobs(): Promise<AIJobRecord[]> {
  const res = await apiRequest<{ data: AIJobRecord[] }>('/api/ai/jobs');
  if (!res.ok) {
    throw toClientError(res.status, res.data, `Failed to list AI jobs (HTTP ${res.status})`);
  }
  return res.data.data;
}
