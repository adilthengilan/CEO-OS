import { ValidationError } from '../../../utils/errors';
import type { WorkflowTaskDependency, WorkflowTaskDraft } from '../types/workflowTask';

export interface DependencyGraphReport {
  readonly workflowId: string;
  readonly nodeCount: number;
  readonly edgeCount: number;
  readonly topologicalOrder: readonly string[];
  readonly edges: readonly WorkflowTaskDependency[];
  readonly blockedTaskIds: readonly string[];
  readonly rootTaskIds: readonly string[];
}

/**
 * Validates task dependency graphs, rejects unknown references and cycles,
 * and computes topological ordering and blocked task summaries.
 */
export function buildMergedDependencies(
  tasks: readonly WorkflowTaskDraft[],
  explicitEdges: readonly WorkflowTaskDependency[] = [],
): WorkflowTaskDependency[] {
  const seen = new Set<string>();
  const merged: WorkflowTaskDependency[] = [];

  for (const edge of explicitEdges) {
    const key = `${edge.taskId}->${edge.dependsOnTaskId}`;
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(edge);
    }
  }

  for (const task of tasks) {
    for (const depId of task.dependencies) {
      const key = `${task.taskId}->${depId}`;
      if (!seen.has(key)) {
        seen.add(key);
        merged.push({
          taskId: task.taskId,
          dependsOnTaskId: depId,
          reason: 'Prerequisite draft task',
        });
      }
    }
  }

  return merged;
}

export function validateAndAnalyzeDependencies(
  workflowId: string,
  tasks: readonly WorkflowTaskDraft[],
  explicitEdges: readonly WorkflowTaskDependency[] = [],
): DependencyGraphReport {
  const taskMap = new Map<string, WorkflowTaskDraft>();
  for (const task of tasks) {
    if (taskMap.has(task.taskId)) {
      throw new ValidationError(`Duplicate draft task ID "${task.taskId}" in workflow.`);
    }
    taskMap.set(task.taskId, task);
  }

  const edges = buildMergedDependencies(tasks, explicitEdges);
  const prereqsByTask = new Map<string, string[]>();
  for (const id of taskMap.keys()) {
    prereqsByTask.set(id, []);
  }

  for (const edge of edges) {
    if (!taskMap.has(edge.taskId)) {
      throw new ValidationError(
        `Dependency references unknown taskId "${edge.taskId}".`,
        { field: 'dependencies' },
      );
    }
    if (!taskMap.has(edge.dependsOnTaskId)) {
      throw new ValidationError(
        `Task "${edge.taskId}" depends on unknown taskId "${edge.dependsOnTaskId}".`,
        { field: 'dependencies' },
      );
    }
    if (edge.taskId === edge.dependsOnTaskId) {
      throw new ValidationError(
        `Circular dependency detected: task "${edge.taskId}" cannot depend on itself.`,
        { field: 'dependencies' },
      );
    }
    prereqsByTask.get(edge.taskId)!.push(edge.dependsOnTaskId);
  }

  // 3-color DFS cycle detection + topological sort (prerequisites first)
  // 0 = unvisited, 1 = visiting, 2 = visited
  const color = new Map<string, number>();
  const order: string[] = [];

  const visit = (id: string, stack: string[]) => {
    const state = color.get(id) ?? 0;
    if (state === 1) {
      const cycleStart = stack.indexOf(id);
      const cycle = [...stack.slice(cycleStart), id].join(' -> ');
      throw new ValidationError(`Circular dependency detected: ${cycle}`, {
        field: 'dependencies',
      });
    }
    if (state === 2) return;

    color.set(id, 1);
    stack.push(id);
    for (const prereq of prereqsByTask.get(id) ?? []) {
      visit(prereq, stack);
    }
    stack.pop();
    color.set(id, 2);
    order.push(id);
  };

  for (const id of taskMap.keys()) {
    if ((color.get(id) ?? 0) === 0) {
      visit(id, []);
    }
  }

  const rootTaskIds = Array.from(taskMap.keys()).filter(
    (id) => (prereqsByTask.get(id)?.length ?? 0) === 0,
  );

  // A draft task is considered blocked if explicitly marked blocked or has an incomplete prerequisite
  const blockedTaskIds: string[] = [];
  for (const task of tasks) {
    if (task.status === 'blocked') {
      blockedTaskIds.push(task.taskId);
      continue;
    }
    const prereqs = prereqsByTask.get(task.taskId) ?? [];
    const hasIncompletePrereq = prereqs.some((depId) => {
      const depTask = taskMap.get(depId);
      return depTask && depTask.status !== 'completed_demo';
    });
    if (hasIncompletePrereq && task.status === 'in_progress_demo') {
      blockedTaskIds.push(task.taskId);
    }
  }

  return {
    workflowId,
    nodeCount: tasks.length,
    edgeCount: edges.length,
    topologicalOrder: order,
    edges,
    blockedTaskIds,
    rootTaskIds,
  };
}
