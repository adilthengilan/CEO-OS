import crypto from 'node:crypto';
import type { Department } from '../../../../../shared/domain/models';
import {
  WorkflowApprovalStatus,
  WorkflowState,
  type WorkflowPriority,
  type WorkflowRecord,
} from '../types/workflow';
import type { WorkflowApprovalRecord } from '../types/workflowApproval';
import type {
  WorkflowTaskApprovalStatus,
  WorkflowTaskDraft,
  WorkflowTaskStatus,
} from '../types/workflowTask';
import { validateWorkflowRecord } from '../validation/WorkflowValidator';
import { buildMergedDependencies } from './TaskDependencyEngine';
import { assertValidWorkflowTransition } from './WorkflowStateMachine';

export interface PatchWorkflowDraftInput {
  readonly title?: string;
  readonly description?: string;
  readonly objective?: string;
  readonly priority?: WorkflowPriority;
  readonly department?: Department['key'] | 'company';
  readonly proposedOwner?: string;
  readonly proposedStartDate?: string;
  readonly proposedDueDate?: string;
  readonly tasks?: readonly {
    readonly taskId?: string;
    readonly title: string;
    readonly description?: string;
    readonly departmentId: Department['key'];
    readonly proposedAssigneeId?: string;
    readonly proposedAssigneeLabel?: string;
    readonly priority?: WorkflowPriority;
    readonly status?: WorkflowTaskStatus;
    readonly estimatedEffort?: string;
    readonly proposedDueDate: string;
    readonly dependencies?: readonly string[];
    readonly approvalStatus?: WorkflowTaskApprovalStatus;
    readonly milestoneId?: string;
  }[];
  readonly status?: WorkflowState;
}

/**
 * Pure domain state transition engine operating on immutable WorkflowRecord objects.
 * Never touches external systems or Phase 3 operational TaskRepository.
 */
export function applyWorkflowPatch(
  existing: WorkflowRecord,
  patch: PatchWorkflowDraftInput,
  actorLabel: string,
): WorkflowRecord {
  const nowIso = new Date().toISOString();
  let nextStatus = existing.status;
  const stateHistory = [...existing.stateHistory];

  if (patch.status !== undefined && patch.status !== existing.status) {
    assertValidWorkflowTransition(existing.status, patch.status);
    nextStatus = patch.status;
    stateHistory.push({
      id: `wh-${crypto.randomUUID().slice(0, 8)}`,
      timestamp: nowIso,
      action: `workflow.state_changed`,
      fromState: existing.status,
      toState: patch.status,
      actorLabel,
      note: 'Validated demo workflow status update (NOT_EXECUTED).',
    });
  }

  const nextTasks: readonly WorkflowTaskDraft[] = patch.tasks
    ? patch.tasks.map((t, idx) => ({
        taskId: t.taskId?.trim() || `${existing.workflowId}-t${idx + 1}`,
        workflowId: existing.workflowId,
        title: t.title.trim(),
        description: t.description?.trim() ?? '',
        departmentId: t.departmentId,
        proposedAssigneeId: t.proposedAssigneeId?.trim() || 'role-unassigned',
        proposedAssigneeLabel: t.proposedAssigneeLabel?.trim() || 'Proposed Role',
        priority: t.priority ?? existing.priority,
        status: t.status ?? 'draft',
        estimatedEffort: t.estimatedEffort?.trim() || '4h',
        proposedDueDate: t.proposedDueDate,
        dependencies: t.dependencies ? [...t.dependencies] : [],
        approvalStatus: t.approvalStatus ?? 'pending_review',
        milestoneId: t.milestoneId,
      }))
    : existing.tasks;

  const updated: WorkflowRecord = {
    ...existing,
    title: patch.title?.trim() ?? existing.title,
    description: patch.description?.trim() ?? existing.description,
    objective: patch.objective?.trim() ?? existing.objective,
    priority: patch.priority ?? existing.priority,
    department: patch.department ?? existing.department,
    proposedOwner: patch.proposedOwner?.trim() ?? existing.proposedOwner,
    proposedStartDate: patch.proposedStartDate ?? existing.proposedStartDate,
    proposedDueDate: patch.proposedDueDate ?? existing.proposedDueDate,
    tasks: nextTasks,
    dependencies: patch.tasks ? buildMergedDependencies(nextTasks) : existing.dependencies,
    status: nextStatus,
    stateHistory,
    updatedAt: nowIso,
  };

  return validateWorkflowRecord(updated);
}

export function transitionWorkflowApproval(params: {
  readonly existing: WorkflowRecord;
  readonly targetState: WorkflowState;
  readonly targetApprovalStatus: WorkflowApprovalStatus;
  readonly decision: WorkflowApprovalRecord['decision'];
  readonly requestedBy: string;
  readonly reviewedBy?: string;
  readonly comments: string;
  readonly authorizationPolicy: WorkflowApprovalRecord['authorizationPolicy'];
  readonly taskApprovalStatus?: WorkflowTaskApprovalStatus;
}): WorkflowRecord {
  const { existing, targetState } = params;
  assertValidWorkflowTransition(existing.status, targetState);

  const nowIso = new Date().toISOString();
  const approvalRecord: WorkflowApprovalRecord = {
    approvalId: `wapr-${crypto.randomUUID().slice(0, 8)}`,
    workflowId: existing.workflowId,
    requestedBy: params.requestedBy,
    reviewedBy: params.reviewedBy,
    decision: params.decision,
    comments: params.comments.trim() || `${params.decision} in DEMO workflow engine.`,
    createdAt: nowIso,
    reviewedAt: params.reviewedBy ? nowIso : undefined,
    organizationId: existing.organizationId,
    divisionId: existing.divisionId,
    dataOrigin: 'demo_runtime',
    authorizationPolicy: params.authorizationPolicy,
    executionTriggered: false,
  };

  const nextTasks = params.taskApprovalStatus
    ? existing.tasks.map((t) => ({ ...t, approvalStatus: params.taskApprovalStatus! }))
    : existing.tasks;

  const updated: WorkflowRecord = {
    ...existing,
    status: targetState,
    approvalStatus: params.targetApprovalStatus,
    tasks: nextTasks,
    approvalHistory: [approvalRecord, ...existing.approvalHistory],
    stateHistory: [
      {
        id: `wh-${crypto.randomUUID().slice(0, 8)}`,
        timestamp: nowIso,
        action: `workflow.${params.decision}`,
        fromState: existing.status,
        toState: targetState,
        actorLabel: params.reviewedBy ?? params.requestedBy,
        note: approvalRecord.comments,
      },
      ...existing.stateHistory,
    ],
    updatedAt: nowIso,
  };

  return validateWorkflowRecord(updated);
}
