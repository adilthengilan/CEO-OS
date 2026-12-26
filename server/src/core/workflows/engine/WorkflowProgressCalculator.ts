import type { CanonicalDivisionId } from '../../../../../shared/domain/models';
import {
  WorkflowState,
  type WorkflowAnalyticsSummary,
  type WorkflowProgressReport,
  type WorkflowRecord,
} from '../types/workflow';
import { computeOwnerWorkloadSummary } from './TaskAssignmentPlanner';
import { validateAndAnalyzeDependencies } from './TaskDependencyEngine';

function daysBetween(startIso: string, endIso: string): number {
  const start = Date.parse(startIso);
  const end = Date.parse(endIso);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return 0;
  return Math.max(1, Math.round((end - start) / 86_400_000));
}

function isPastDate(dateStr: string, referenceDate: Date): boolean {
  const parsed = Date.parse(`${dateStr.slice(0, 10)}T23:59:59Z`);
  return Number.isFinite(parsed) && parsed < referenceDate.getTime();
}

export function calculateWorkflowProgress(
  workflow: WorkflowRecord,
  referenceDate: Date = new Date(),
): WorkflowProgressReport {
  const totalTasks = workflow.tasks.length;
  const completedDraftTasks = workflow.tasks.filter((t) => t.status === 'completed_demo').length;
  const inProgressDraftTasks = workflow.tasks.filter((t) => t.status === 'in_progress_demo').length;
  const blockedDraftTasks = workflow.tasks.filter((t) => t.status === 'blocked').length;
  const pendingDraftTasks = totalTasks - completedDraftTasks - inProgressDraftTasks - blockedDraftTasks;

  const completionPct =
    totalTasks === 0 ? 0 : Math.round((completedDraftTasks / totalTasks) * 100);

  const overduePlannedMilestones = workflow.milestones.filter(
    (m) =>
      m.status === 'overdue_planned' ||
      (m.status !== 'completed_demo' && isPastDate(m.targetDate, referenceDate)),
  ).length;

  let blockedTaskIds: readonly string[] = [];
  try {
    const depReport = validateAndAnalyzeDependencies(
      workflow.workflowId,
      workflow.tasks,
      workflow.dependencies,
    );
    blockedTaskIds = depReport.blockedTaskIds;
  } catch {
    blockedTaskIds = workflow.tasks.filter((t) => t.status === 'blocked').map((t) => t.taskId);
  }

  return {
    workflowId: workflow.workflowId,
    status: workflow.status,
    totalTasks,
    completedDraftTasks,
    inProgressDraftTasks,
    blockedDraftTasks,
    pendingDraftTasks,
    completionPct,
    totalMilestones: workflow.milestones.length,
    overduePlannedMilestones,
    blockedTaskIds,
    plannedDurationDays: daysBetween(workflow.proposedStartDate, workflow.proposedDueDate),
    mode: 'DEMO_WORKFLOW',
    executionStatus: 'NOT_EXECUTED',
  };
}

export function calculateWorkflowAnalytics(
  workflows: readonly WorkflowRecord[],
  organizationId: string,
  divisionScope: 'all' | CanonicalDivisionId,
  referenceDate: Date = new Date(),
): WorkflowAnalyticsSummary {
  const tasksByDepartment: Record<string, number> = {};
  const allTasks = workflows.flatMap((w) => w.tasks);
  let totalDuration = 0;
  let overduePlannedMilestones = 0;

  for (const task of allTasks) {
    tasksByDepartment[task.departmentId] = (tasksByDepartment[task.departmentId] ?? 0) + 1;
  }

  for (const wf of workflows) {
    totalDuration += daysBetween(wf.proposedStartDate, wf.proposedDueDate);
    overduePlannedMilestones += wf.milestones.filter(
      (m) =>
        m.status === 'overdue_planned' ||
        (m.status !== 'completed_demo' && isPastDate(m.targetDate, referenceDate)),
    ).length;
  }

  return {
    organizationId,
    divisionScope,
    isDemoData: true,
    totalWorkflows: workflows.length,
    draftWorkflows: workflows.filter((w) => w.status === WorkflowState.Draft).length,
    pendingApprovals: workflows.filter((w) => w.status === WorkflowState.PendingApproval).length,
    approvedPlans: workflows.filter((w) => w.status === WorkflowState.Approved).length,
    inProgressWorkflows: workflows.filter((w) => w.status === WorkflowState.InProgress).length,
    blockedWorkflows: workflows.filter((w) => w.status === WorkflowState.Blocked).length,
    completedDemoWorkflows: workflows.filter((w) => w.status === WorkflowState.Completed).length,
    rejectedWorkflows: workflows.filter((w) => w.status === WorkflowState.Rejected).length,
    cancelledWorkflows: workflows.filter((w) => w.status === WorkflowState.Cancelled).length,
    tasksByDepartment,
    workloadByProposedOwner: computeOwnerWorkloadSummary(allTasks),
    averagePlannedDurationDays:
      workflows.length === 0 ? 0 : Math.round(totalDuration / workflows.length),
    overduePlannedMilestones,
    executionEnabled: false,
    mode: 'DEMO_WORKFLOW',
    executionStatus: 'NOT_EXECUTED',
  };
}
