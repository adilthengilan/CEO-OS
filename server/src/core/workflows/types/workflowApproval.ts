import type { DataOrigin, DivisionAssignment } from '../../../../../shared/domain/models';

export type WorkflowApprovalDecision =
  | 'submitted'
  | 'approved'
  | 'rejected'
  | 'changes_requested'
  | 'cancelled';

export interface WorkflowApprovalRecord {
  readonly approvalId: string;
  readonly workflowId: string;
  readonly requestedBy: string;
  readonly reviewedBy?: string;
  readonly decision: WorkflowApprovalDecision;
  readonly comments: string;
  readonly createdAt: string;
  readonly reviewedAt?: string;
  readonly organizationId: string;
  readonly divisionId: DivisionAssignment;
  readonly dataOrigin: DataOrigin;
  readonly authorizationPolicy: 'local_preview_demo_policy' | 'verified_role_policy';
  readonly executionTriggered: false;
}
