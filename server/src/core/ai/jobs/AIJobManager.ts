import crypto from 'node:crypto';
import type { DivisionFilterScope } from '../../../../../shared/domain/models';
import { ForbiddenError, NotFoundError } from '../../../utils/errors';
import { loadAIConfig } from '../config/AIConfig';
import type {
  BriefingAgentStatusEntry,
  ConsolidatedBriefingResponse,
  ExecutiveAgentId,
} from '../../workforce/types/agent';
import type {
  AIJobManagerSummary,
  AIJobProgress,
  AIJobRecord,
  AIJobStatus,
} from './AIJobTypes';

const DEFAULT_MAX_RETAINED_JOBS = 50;

export interface AIJobExecutorHelpers {
  readonly signal: AbortSignal;
  readonly onProgress: (entry: BriefingAgentStatusEntry) => void;
  readonly onInitializedAgents: (entries: readonly BriefingAgentStatusEntry[]) => void;
}

interface InternalJobEntry {
  record: AIJobRecord;
  controller: AbortController;
  readonly executor: (helpers: AIJobExecutorHelpers) => Promise<ConsolidatedBriefingResponse>;
}

function computeProgress(statuses: readonly BriefingAgentStatusEntry[]): AIJobProgress {
  let completedAgents = 0;
  let failedAgents = 0;
  let rateLimitedAgents = 0;
  let skippedAgents = 0;
  let cancelledAgents = 0;
  let pendingAgents = 0;
  let runningAgents = 0;

  for (const s of statuses) {
    if (s.status === 'completed') completedAgents += 1;
    else if (s.status === 'failed') failedAgents += 1;
    else if (s.status === 'rate_limited') rateLimitedAgents += 1;
    else if (s.status === 'skipped') skippedAgents += 1;
    else if (s.status === 'cancelled') cancelledAgents += 1;
    else if (s.status === 'running') runningAgents += 1;
    else pendingAgents += 1;
  }

  const totalAgents = statuses.length;
  const terminal = completedAgents + failedAgents + rateLimitedAgents + skippedAgents + cancelledAgents;
  const percentComplete = totalAgents === 0 ? 0 : Math.round((terminal / totalAgents) * 100);

  return {
    totalAgents,
    completedAgents,
    failedAgents,
    rateLimitedAgents,
    skippedAgents,
    cancelledAgents,
    pendingAgents,
    runningAgents,
    percentComplete,
  };
}

function mapBriefingStatusToJobStatus(
  briefing: ConsolidatedBriefingResponse,
  wasAborted: boolean,
): AIJobStatus {
  if (wasAborted) {
    return briefing.agentReports.length > 0 ? 'PARTIALLY_COMPLETED' : 'CANCELLED';
  }
  switch (briefing.briefingStatus) {
    case 'COMPLETED':
      return 'COMPLETED';
    case 'PARTIALLY_COMPLETED':
      return 'PARTIALLY_COMPLETED';
    case 'RATE_LIMITED':
      return 'RATE_LIMITED';
    case 'CANCELLED':
      return 'CANCELLED';
    case 'FAILED':
      return 'FAILED';
    default:
      return 'COMPLETED';
  }
}

/**
 * Lightweight in-memory job manager for asynchronous multi-agent briefings.
 * - Zero Redis, Firestore, or external queue dependencies.
 * - Enforces bounded job concurrency and bounded retention history.
 * - Supports safe AbortController-driven cancellation preserving completed results.
 * - Strictly tenant-scoped (organizationId + authorized divisions).
 */
export class AIJobManager {
  public readonly maxConcurrentJobs: number;
  public readonly maxRetainedJobs: number;

  private readonly jobs = new Map<string, InternalJobEntry>();
  private readonly pendingQueue: string[] = [];
  private activeCount = 0;

  constructor(options?: {
    readonly maxConcurrentJobs?: number;
    readonly maxRetainedJobs?: number;
  }) {
    let defaultMaxJobs = 2;
    try {
      defaultMaxJobs = loadAIConfig().maxConcurrentJobs ?? 2;
    } catch {
      defaultMaxJobs = 2;
    }
    this.maxConcurrentJobs = Math.max(1, Math.min(8, options?.maxConcurrentJobs ?? defaultMaxJobs));
    this.maxRetainedJobs = Math.max(5, Math.min(200, options?.maxRetainedJobs ?? DEFAULT_MAX_RETAINED_JOBS));
  }

  createBriefingJob(params: {
    readonly organizationId: string;
    readonly divisionScope: DivisionFilterScope;
    readonly requestedByUserId: string;
    readonly requestedAgentIds: readonly ExecutiveAgentId[];
    readonly executor: (helpers: AIJobExecutorHelpers) => Promise<ConsolidatedBriefingResponse>;
  }): AIJobRecord {
    const now = new Date().toISOString();
    const jobId = `aijob-${crypto.randomUUID().slice(0, 12)}`;
    const initialStatuses: BriefingAgentStatusEntry[] = params.requestedAgentIds.map((agentId) => ({
      agentId,
      agentName: agentId,
      status: 'pending',
    }));

    const record: AIJobRecord = {
      jobId,
      type: 'multi_agent_briefing',
      status: 'QUEUED',
      storageMode: 'IN_MEMORY_RUNTIME_DEMO',
      organizationId: params.organizationId,
      divisionScope: params.divisionScope,
      requestedByUserId: params.requestedByUserId,
      createdAt: now,
      startedAt: null,
      completedAt: null,
      updatedAt: now,
      requestedAgentIds: [...params.requestedAgentIds],
      progress: computeProgress(initialStatuses),
      agentStatuses: initialStatuses,
      errorMessage: null,
      result: null,
      approvalRequired: true,
      executionEnabled: false,
      executionStatus: 'NOT_EXECUTED',
    };

    const entry: InternalJobEntry = {
      record,
      controller: new AbortController(),
      executor: params.executor,
    };

    this.jobs.set(jobId, entry);
    this.evictOldTerminalJobsIfNeeded();
    this.pendingQueue.push(jobId);
    this.scheduleNext();

    return entry.record;
  }

  getJob(params: {
    readonly jobId: string;
    readonly organizationId: string;
    readonly authorizedDivisions: readonly string[];
  }): AIJobRecord {
    const entry = this.jobs.get(params.jobId);
    if (!entry) {
      throw new NotFoundError(`AI job "${params.jobId}" was not found.`);
    }
    if (entry.record.organizationId !== params.organizationId) {
      throw new ForbiddenError('Cross-organization access to AI job is denied.');
    }
    if (
      entry.record.divisionScope !== 'all' &&
      !params.authorizedDivisions.includes(entry.record.divisionScope)
    ) {
      throw new ForbiddenError(
        `Caller is not authorized to view AI job for division "${entry.record.divisionScope}".`,
      );
    }
    return entry.record;
  }

  listJobs(params: {
    readonly organizationId: string;
    readonly authorizedDivisions: readonly string[];
    readonly limit?: number;
  }): AIJobRecord[] {
    const limit = Math.max(1, Math.min(50, params.limit ?? 20));
    const list: AIJobRecord[] = [];
    for (const entry of this.jobs.values()) {
      if (entry.record.organizationId !== params.organizationId) continue;
      if (
        entry.record.divisionScope !== 'all' &&
        !params.authorizedDivisions.includes(entry.record.divisionScope)
      ) {
        continue;
      }
      list.push(entry.record);
    }
    return list
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  }

  cancelJob(params: {
    readonly jobId: string;
    readonly organizationId: string;
    readonly authorizedDivisions: readonly string[];
  }): { readonly job: AIJobRecord; readonly cancelledNow: boolean } {
    // Re-use org/division authorization check
    this.getJob(params);
    const entry = this.jobs.get(params.jobId)!;
    const { status } = entry.record;

    if (
      status === 'COMPLETED' ||
      status === 'PARTIALLY_COMPLETED' ||
      status === 'FAILED' ||
      status === 'RATE_LIMITED' ||
      status === 'CANCELLED'
    ) {
      return { job: entry.record, cancelledNow: false };
    }

    const now = new Date().toISOString();

    if (status === 'QUEUED') {
      const qIdx = this.pendingQueue.indexOf(params.jobId);
      if (qIdx !== -1) this.pendingQueue.splice(qIdx, 1);
      entry.controller.abort();
      const updatedStatuses: BriefingAgentStatusEntry[] = entry.record.agentStatuses.map((s) =>
        s.status === 'pending' ? { ...s, status: 'cancelled', completedAt: now } : s,
      );
      entry.record = {
        ...entry.record,
        status: 'CANCELLED',
        completedAt: now,
        updatedAt: now,
        agentStatuses: updatedStatuses,
        progress: computeProgress(updatedStatuses),
        errorMessage: 'Job cancelled while queued before execution.',
      };
      return { job: entry.record, cancelledNow: true };
    }

    // RUNNING: signal cancellation and mark pending agents cancelled; completed reports stay preserved
    entry.controller.abort();
    const updatedStatuses: BriefingAgentStatusEntry[] = entry.record.agentStatuses.map((s) =>
      s.status === 'pending' ? { ...s, status: 'cancelled', completedAt: now } : s,
    );
    entry.record = {
      ...entry.record,
      updatedAt: now,
      agentStatuses: updatedStatuses,
      progress: computeProgress(updatedStatuses),
      errorMessage: 'Cancellation requested — preserving already completed agent reports.',
    };
    return { job: entry.record, cancelledNow: true };
  }

  getSummary(): AIJobManagerSummary {
    const byStatus: Record<AIJobStatus, number> = {
      QUEUED: 0,
      RUNNING: 0,
      PARTIALLY_COMPLETED: 0,
      COMPLETED: 0,
      RATE_LIMITED: 0,
      FAILED: 0,
      CANCELLED: 0,
    };
    for (const entry of this.jobs.values()) {
      byStatus[entry.record.status] += 1;
    }
    return {
      storageMode: 'IN_MEMORY_RUNTIME_DEMO',
      maxConcurrentJobs: this.maxConcurrentJobs,
      maxRetainedJobs: this.maxRetainedJobs,
      activeJobs: this.activeCount,
      queuedJobs: this.pendingQueue.length,
      totalJobs: this.jobs.size,
      byStatus,
    };
  }

  private scheduleNext(): void {
    while (this.activeCount < this.maxConcurrentJobs && this.pendingQueue.length > 0) {
      const nextId = this.pendingQueue.shift()!;
      const entry = this.jobs.get(nextId);
      if (!entry || entry.record.status !== 'QUEUED') continue;
      void this.runEntry(entry);
    }
  }

  private async runEntry(entry: InternalJobEntry): Promise<void> {
    this.activeCount += 1;
    const startedAt = new Date().toISOString();
    entry.record = {
      ...entry.record,
      status: 'RUNNING',
      startedAt,
      updatedAt: startedAt,
    };

    const mergeStatus = (updated: BriefingAgentStatusEntry): void => {
      const list = [...entry.record.agentStatuses];
      const idx = list.findIndex((s) => s.agentId === updated.agentId);
      if (idx === -1) list.push(updated);
      else list[idx] = updated;
      entry.record = {
        ...entry.record,
        updatedAt: new Date().toISOString(),
        agentStatuses: list,
        progress: computeProgress(list),
      };
    };

    try {
      const result = await entry.executor({
        signal: entry.controller.signal,
        onInitializedAgents: (entries) => {
          entry.record = {
            ...entry.record,
            updatedAt: new Date().toISOString(),
            requestedAgentIds: entries.map((e) => e.agentId),
            agentStatuses: [...entries],
            progress: computeProgress(entries),
          };
        },
        onProgress: mergeStatus,
      });

      const completedAt = new Date().toISOString();
      const finalStatuses = result.agentStatuses ?? entry.record.agentStatuses;
      const finalStatus = mapBriefingStatusToJobStatus(result, entry.controller.signal.aborted);
      const retryAfterMs = finalStatuses.find((s) => s.retryAfterMs !== undefined)?.retryAfterMs;

      entry.record = {
        ...entry.record,
        status: finalStatus,
        completedAt,
        updatedAt: completedAt,
        agentStatuses: [...finalStatuses],
        progress: computeProgress(finalStatuses),
        result,
        usage: result.usage,
        tokenOptimization: result.tokenOptimization,
        retryAfterMs,
        errorMessage:
          finalStatus === 'COMPLETED'
            ? null
            : finalStatus === 'CANCELLED'
              ? 'Job cancelled by caller.'
              : finalStatus === 'RATE_LIMITED'
                ? 'Provider rate limit prevented completion. Retry after cooldown.'
                : finalStatus === 'PARTIALLY_COMPLETED'
                  ? 'Briefing completed partially; completed agent results are preserved.'
                  : 'All advisor requests failed during briefing generation.',
      };
    } catch (err: unknown) {
      const completedAt = new Date().toISOString();
      const message =
        err instanceof Error ? err.message : 'Unexpected failure during AI briefing job.';
      const status: AIJobStatus = entry.controller.signal.aborted ? 'CANCELLED' : 'FAILED';
      const updatedStatuses: BriefingAgentStatusEntry[] = entry.record.agentStatuses.map((s) =>
        s.status === 'pending' || s.status === 'running'
          ? {
              ...s,
              status: status === 'CANCELLED' ? 'cancelled' : 'failed',
              errorMessage: message,
              completedAt,
            }
          : s,
      );
      entry.record = {
        ...entry.record,
        status,
        completedAt,
        updatedAt: completedAt,
        agentStatuses: updatedStatuses,
        progress: computeProgress(updatedStatuses),
        errorMessage: message,
      };
    } finally {
      this.activeCount = Math.max(0, this.activeCount - 1);
      this.scheduleNext();
    }
  }

  private evictOldTerminalJobsIfNeeded(): void {
    if (this.jobs.size <= this.maxRetainedJobs) return;
    const terminal = [...this.jobs.values()]
      .filter((e) => e.record.status !== 'QUEUED' && e.record.status !== 'RUNNING')
      .sort((a, b) => a.record.createdAt.localeCompare(b.record.createdAt));

    let toRemove = this.jobs.size - this.maxRetainedJobs;
    for (const item of terminal) {
      if (toRemove <= 0) break;
      this.jobs.delete(item.record.jobId);
      toRemove -= 1;
    }
  }

  clearForTests(): void {
    for (const entry of this.jobs.values()) {
      entry.controller.abort();
    }
    this.jobs.clear();
    this.pendingQueue.length = 0;
    this.activeCount = 0;
  }
}

export const aiJobManager = new AIJobManager();
