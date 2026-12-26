import type { DivisionFilterScope } from '../../../../../shared/domain/models';
import type {
  BriefingAgentStatusEntry,
  BriefingTokenOptimizationSummary,
  BriefingUsageSummary,
  ConsolidatedBriefingResponse,
  ExecutiveAgentId,
} from '../../workforce/types/agent';

export type AIJobStatus =
  | 'QUEUED'
  | 'RUNNING'
  | 'PARTIALLY_COMPLETED'
  | 'COMPLETED'
  | 'RATE_LIMITED'
  | 'FAILED'
  | 'CANCELLED';

export type AIJobType = 'multi_agent_briefing';

export interface AIJobProgress {
  readonly totalAgents: number;
  readonly completedAgents: number;
  readonly failedAgents: number;
  readonly rateLimitedAgents: number;
  readonly skippedAgents: number;
  readonly cancelledAgents: number;
  readonly pendingAgents: number;
  readonly runningAgents: number;
  readonly percentComplete: number;
}

export interface AIJobRecord {
  readonly jobId: string;
  readonly type: AIJobType;
  readonly status: AIJobStatus;
  readonly storageMode: 'IN_MEMORY_RUNTIME_DEMO';
  readonly organizationId: string;
  readonly divisionScope: DivisionFilterScope;
  readonly requestedByUserId: string;
  readonly createdAt: string;
  readonly startedAt: string | null;
  readonly completedAt: string | null;
  readonly updatedAt: string;
  readonly requestedAgentIds: readonly ExecutiveAgentId[];
  readonly progress: AIJobProgress;
  readonly agentStatuses: readonly BriefingAgentStatusEntry[];
  readonly errorMessage: string | null;
  readonly retryAfterMs?: number;
  readonly result: ConsolidatedBriefingResponse | null;
  readonly usage?: BriefingUsageSummary;
  readonly tokenOptimization?: BriefingTokenOptimizationSummary;
  readonly approvalRequired: true;
  readonly executionEnabled: false;
  readonly executionStatus: 'NOT_EXECUTED';
}

export interface AIJobManagerSummary {
  readonly storageMode: 'IN_MEMORY_RUNTIME_DEMO';
  readonly maxConcurrentJobs: number;
  readonly maxRetainedJobs: number;
  readonly activeJobs: number;
  readonly queuedJobs: number;
  readonly totalJobs: number;
  readonly byStatus: Record<AIJobStatus, number>;
}
