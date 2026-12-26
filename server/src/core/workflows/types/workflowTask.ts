import type { Department } from '../../../../../shared/domain/models';
import type { WorkflowPriority } from './workflow';

export type WorkflowTaskStatus =
  | 'draft'
  | 'planned'
  | 'in_progress_demo'
  | 'blocked'
  | 'completed_demo';

export type WorkflowTaskApprovalStatus =
  | 'pending_review'
  | 'approved_plan'
  | 'changes_requested'
  | 'rejected';

export interface WorkflowTaskDependency {
  readonly taskId: string;
  readonly dependsOnTaskId: string;
  readonly reason: string;
}

export interface WorkflowTaskDraft {
  readonly taskId: string;
  readonly workflowId: string;
  readonly title: string;
  readonly description: string;
  readonly departmentId: Department['key'];
  readonly proposedAssigneeId: string;
  readonly proposedAssigneeLabel: string;
  readonly priority: WorkflowPriority;
  readonly status: WorkflowTaskStatus;
  readonly estimatedEffort: string;
  readonly proposedDueDate: string;
  readonly dependencies: readonly string[];
  readonly approvalStatus: WorkflowTaskApprovalStatus;
  readonly milestoneId?: string;
}
