import type {
  CanonicalDivisionId,
  DataOrigin,
  Department,
  DivisionAssignment,
} from '../../../../../shared/domain/models';
import type { WorkflowApprovalRecord } from './workflowApproval';
import type { WorkflowTaskDependency, WorkflowTaskDraft } from './workflowTask';

export enum WorkflowState {
  Draft = 'DRAFT',
  PendingApproval = 'PENDING_APPROVAL',
  Approved = 'APPROVED',
  InProgress = 'IN_PROGRESS',
  Blocked = 'BLOCKED',
  Completed = 'COMPLETED',
  Rejected = 'REJECTED',
  Cancelled = 'CANCELLED',
}

export enum WorkflowApprovalStatus {
  NotSubmitted = 'NOT_SUBMITTED',
  Pending = 'PENDING',
  Approved = 'APPROVED',
  Rejected = 'REJECTED',
  ChangesRequested = 'CHANGES_REQUESTED',
  Cancelled = 'CANCELLED',
}

export enum WorkflowSourceType {
  CeoIntelligence = 'ceo_intelligence',
  ExecutiveAgent = 'executive_agent',
  ProposedStrategy = 'proposed_strategy',
  TaskPlan = 'task_plan',
  Template = 'template',
  ManualCeo = 'manual_ceo',
}

export type WorkflowPriority = 'critical' | 'high' | 'medium' | 'low';

export interface WorkflowMilestone {
  readonly milestoneId: string;
  readonly title: string;
  readonly targetDate: string;
  readonly successCriteria: string;
  readonly linkedTaskIds: readonly string[];
  readonly status: 'planned' | 'completed_demo' | 'overdue_planned';
}

export interface WorkflowKpiTarget {
  readonly key: string;
  readonly label: string;
  readonly targetValue: string;
  readonly unit: 'AED' | '%' | 'count' | 'days';
  readonly isPlanningAssumption: true;
}

export interface WorkflowHistoryEntry {
  readonly id: string;
  readonly timestamp: string;
  readonly action: string;
  readonly fromState?: WorkflowState;
  readonly toState: WorkflowState;
  readonly actorLabel: string;
  readonly note: string;
}

export interface WorkflowRecord {
  readonly workflowId: string;
  readonly organizationId: string;
  readonly divisionId: DivisionAssignment;
  readonly title: string;
  readonly description: string;
  readonly sourceType: WorkflowSourceType;
  readonly sourceReference: string;
  readonly objective: string;
  readonly priority: WorkflowPriority;
  readonly department: Department['key'] | 'company';
  readonly proposedOwner: string;
  readonly proposedStartDate: string;
  readonly proposedDueDate: string;
  readonly tasks: readonly WorkflowTaskDraft[];
  readonly dependencies: readonly WorkflowTaskDependency[];
  readonly milestones: readonly WorkflowMilestone[];
  readonly successCriteria: readonly string[];
  readonly kpiTargets: readonly WorkflowKpiTarget[];
  readonly risks: readonly string[];
  readonly assumptions: readonly string[];
  readonly status: WorkflowState;
  readonly approvalStatus: WorkflowApprovalStatus;
  readonly approvalHistory: readonly WorkflowApprovalRecord[];
  readonly stateHistory: readonly WorkflowHistoryEntry[];
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly dataOrigin: DataOrigin;
  // Immutable execution safety metadata
  readonly mode: 'DEMO_WORKFLOW';
  readonly executionEnabled: false;
  readonly executionStatus: 'NOT_EXECUTED';
  readonly approvalRequired: true;
  readonly sourceAiMode?: 'DEMO_AI' | 'LIVE_AI';
  readonly sourceAiModel?: string;
}

export interface WorkflowProgressReport {
  readonly workflowId: string;
  readonly status: WorkflowState;
  readonly totalTasks: number;
  readonly completedDraftTasks: number;
  readonly inProgressDraftTasks: number;
  readonly blockedDraftTasks: number;
  readonly pendingDraftTasks: number;
  readonly completionPct: number;
  readonly totalMilestones: number;
  readonly overduePlannedMilestones: number;
  readonly blockedTaskIds: readonly string[];
  readonly plannedDurationDays: number;
  readonly mode: 'DEMO_WORKFLOW';
  readonly executionStatus: 'NOT_EXECUTED';
}

export interface WorkflowAnalyticsSummary {
  readonly organizationId: string;
  readonly divisionScope: 'all' | CanonicalDivisionId;
  readonly isDemoData: true;
  readonly totalWorkflows: number;
  readonly draftWorkflows: number;
  readonly pendingApprovals: number;
  readonly approvedPlans: number;
  readonly inProgressWorkflows: number;
  readonly blockedWorkflows: number;
  readonly completedDemoWorkflows: number;
  readonly rejectedWorkflows: number;
  readonly cancelledWorkflows: number;
  readonly tasksByDepartment: Record<string, number>;
  readonly workloadByProposedOwner: readonly { readonly owner: string; readonly taskCount: number }[];
  readonly averagePlannedDurationDays: number;
  readonly overduePlannedMilestones: number;
  readonly executionEnabled: false;
  readonly mode: 'DEMO_WORKFLOW';
  readonly executionStatus: 'NOT_EXECUTED';
}
