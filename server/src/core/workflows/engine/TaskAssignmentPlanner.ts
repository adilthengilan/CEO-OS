import type { Department } from '../../../../../shared/domain/models';
import type { WorkflowTaskDraft } from '../types/workflowTask';

const PROPOSED_ROLE_BY_DEPT: Record<Department['key'], { id: string; label: string }> = {
  sales: { id: 'role-sales-lead', label: 'Sales Lead (Proposed)' },
  marketing: { id: 'role-marketing-lead', label: 'Digital Marketing Lead (Proposed)' },
  operations: { id: 'role-ops-manager', label: 'Operations Manager (Proposed)' },
  finance: { id: 'role-finance-controller', label: 'Finance Controller (Proposed)' },
  technology: { id: 'role-tech-lead', label: 'Technology Lead (Proposed)' },
};

/**
 * Recommends role-based proposed owners for workflow draft tasks.
 * Never assigns tasks to real employee records automatically.
 */
export function suggestProposedOwner(departmentId: Department['key']): {
  readonly proposedAssigneeId: string;
  readonly proposedAssigneeLabel: string;
} {
  const suggestion = PROPOSED_ROLE_BY_DEPT[departmentId] ?? PROPOSED_ROLE_BY_DEPT.operations;
  return {
    proposedAssigneeId: suggestion.id,
    proposedAssigneeLabel: suggestion.label,
  };
}

export function groupTasksByDepartment(
  tasks: readonly WorkflowTaskDraft[],
): Record<string, WorkflowTaskDraft[]> {
  const grouped: Record<string, WorkflowTaskDraft[]> = {};
  for (const task of tasks) {
    if (!grouped[task.departmentId]) {
      grouped[task.departmentId] = [];
    }
    grouped[task.departmentId].push(task);
  }
  return grouped;
}

export function computeOwnerWorkloadSummary(
  tasks: readonly WorkflowTaskDraft[],
): readonly { readonly owner: string; readonly taskCount: number }[] {
  const counts = new Map<string, number>();
  for (const task of tasks) {
    const key = task.proposedAssigneeLabel || task.proposedAssigneeId || 'Unassigned Role';
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([owner, taskCount]) => ({ owner, taskCount }))
    .sort((a, b) => b.taskCount - a.taskCount);
}
