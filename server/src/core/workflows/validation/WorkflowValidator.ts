import { ValidationError } from '../../../utils/errors';
import { validateAndAnalyzeDependencies } from '../engine/TaskDependencyEngine';
import { assertWorkflowSafetyInvariants } from '../policies/WorkflowExecutionPolicy';
import type { WorkflowRecord } from '../types/workflow';

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validates complete workflow structure, org/division alignment, dates,
 * task dependencies (missing refs & cycles), and planning-only invariants.
 */
export function validateWorkflowRecord(workflow: WorkflowRecord): WorkflowRecord {
  assertWorkflowSafetyInvariants(workflow);

  if (!workflow.workflowId || !workflow.organizationId || !workflow.title.trim()) {
    throw new ValidationError('Workflow requires workflowId, organizationId, and title.');
  }

  if (!ISO_DATE_PATTERN.test(workflow.proposedStartDate.slice(0, 10))) {
    throw new ValidationError('proposedStartDate must use YYYY-MM-DD format.', {
      field: 'proposedStartDate',
    });
  }

  if (!ISO_DATE_PATTERN.test(workflow.proposedDueDate.slice(0, 10))) {
    throw new ValidationError('proposedDueDate must use YYYY-MM-DD format.', {
      field: 'proposedDueDate',
    });
  }

  if (workflow.proposedDueDate.slice(0, 10) < workflow.proposedStartDate.slice(0, 10)) {
    throw new ValidationError('proposedDueDate cannot precede proposedStartDate.', {
      field: 'proposedDueDate',
    });
  }

  for (const task of workflow.tasks) {
    if (task.workflowId !== workflow.workflowId) {
      throw new ValidationError(
        `Draft task "${task.taskId}" workflowId mismatch (${task.workflowId} !== ${workflow.workflowId}).`,
      );
    }
    if (!task.title.trim()) {
      throw new ValidationError(`Draft task "${task.taskId}" must have a non-empty title.`);
    }
    if (!ISO_DATE_PATTERN.test(task.proposedDueDate.slice(0, 10))) {
      throw new ValidationError(
        `Draft task "${task.taskId}" proposedDueDate must use YYYY-MM-DD format.`,
      );
    }
  }

  // Validate task references and reject circular dependencies
  validateAndAnalyzeDependencies(workflow.workflowId, workflow.tasks, workflow.dependencies);

  const taskIds = new Set(workflow.tasks.map((t) => t.taskId));
  for (const milestone of workflow.milestones) {
    for (const tid of milestone.linkedTaskIds) {
      if (!taskIds.has(tid)) {
        throw new ValidationError(
          `Milestone "${milestone.milestoneId}" references unknown taskId "${tid}".`,
        );
      }
    }
  }

  return workflow;
}
