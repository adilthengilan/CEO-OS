import crypto from 'node:crypto';
import type { Department, DivisionAssignment } from '../../../../../shared/domain/models';
import { suggestProposedOwner } from '../engine/TaskAssignmentPlanner';
import { buildMergedDependencies } from '../engine/TaskDependencyEngine';
import { assertSafeInitialWorkflowState } from '../engine/WorkflowStateMachine';
import { WORKFLOW_EXECUTION_POLICY } from '../policies/WorkflowExecutionPolicy';
import type { WorkflowTemplate } from '../registry/WorkflowTemplateRegistry';
import {
  WorkflowApprovalStatus,
  WorkflowSourceType,
  WorkflowState,
  type WorkflowMilestone,
  type WorkflowPriority,
  type WorkflowRecord,
} from '../types/workflow';
import type { WorkflowTaskDependency, WorkflowTaskDraft } from '../types/workflowTask';
import { validateWorkflowRecord } from '../validation/WorkflowValidator';

function addDaysIso(baseDate: Date, days: number): string {
  const next = new Date(baseDate.getTime() + days * 86_400_000);
  return next.toISOString().slice(0, 10);
}

export interface CreateManualWorkflowInput {
  readonly organizationId: string;
  readonly divisionId: DivisionAssignment;
  readonly title: string;
  readonly description: string;
  readonly objective: string;
  readonly priority: WorkflowPriority;
  readonly department: Department['key'] | 'company';
  readonly proposedOwner?: string;
  readonly proposedStartDate?: string;
  readonly proposedDueDate?: string;
  readonly sourceType?: WorkflowSourceType;
  readonly sourceReference?: string;
  readonly createdBy: string;
  readonly tasks?: readonly {
    readonly taskId?: string;
    readonly title: string;
    readonly description?: string;
    readonly departmentId: Department['key'];
    readonly priority?: WorkflowPriority;
    readonly estimatedEffort?: string;
    readonly proposedDueDate?: string;
    readonly dependencies?: readonly string[];
    readonly proposedAssigneeLabel?: string;
  }[];
  readonly dependencies?: readonly WorkflowTaskDependency[];
  readonly successCriteria?: readonly string[];
  readonly risks?: readonly string[];
  readonly assumptions?: readonly string[];
}

export function buildWorkflowFromTemplate(params: {
  readonly template: WorkflowTemplate;
  readonly organizationId: string;
  readonly divisionId?: DivisionAssignment;
  readonly createdBy: string;
  readonly titleOverride?: string;
  readonly sourceType?: WorkflowSourceType;
  readonly sourceReference?: string;
  readonly baseDate?: Date;
}): WorkflowRecord {
  const now = params.baseDate ?? new Date();
  const nowIso = now.toISOString();
  const workflowId = `wf-${crypto.randomUUID().slice(0, 8)}`;
  const startDate = addDaysIso(now, 0);
  const dueDate = addDaysIso(now, params.template.plannedDurationDays);

  const taskKeyToId = new Map<string, string>();
  for (const spec of params.template.tasks) {
    taskKeyToId.set(spec.key, `${workflowId}-${spec.key}`);
  }

  const milestoneKeyToId = new Map<string, string>();
  for (const m of params.template.milestones) {
    milestoneKeyToId.set(m.key, `${workflowId}-${m.key}`);
  }

  const tasks: WorkflowTaskDraft[] = params.template.tasks.map((spec) => {
    const owner = suggestProposedOwner(spec.departmentId);
    return {
      taskId: taskKeyToId.get(spec.key)!,
      workflowId,
      title: spec.title,
      description: spec.description,
      departmentId: spec.departmentId,
      proposedAssigneeId: owner.proposedAssigneeId,
      proposedAssigneeLabel: owner.proposedAssigneeLabel,
      priority: spec.priority,
      status: 'draft',
      estimatedEffort: spec.estimatedEffort,
      proposedDueDate: addDaysIso(now, spec.dayOffset),
      dependencies: spec.dependsOnKeys.map((k) => taskKeyToId.get(k)!),
      approvalStatus: 'pending_review',
      milestoneId: milestoneKeyToId.get(spec.milestoneKey),
    };
  });

  const milestones: WorkflowMilestone[] = params.template.milestones.map((m) => ({
    milestoneId: milestoneKeyToId.get(m.key)!,
    title: m.title,
    targetDate: addDaysIso(now, m.dayOffset),
    successCriteria: m.successCriteria,
    linkedTaskIds: tasks
      .filter((t) => t.milestoneId === milestoneKeyToId.get(m.key))
      .map((t) => t.taskId),
    status: 'planned',
  }));

  const dependencies = buildMergedDependencies(tasks);

  const record: WorkflowRecord = {
    workflowId,
    organizationId: params.organizationId,
    divisionId: params.divisionId ?? params.template.divisionId,
    title: params.titleOverride?.trim() || params.template.name,
    description: params.template.description,
    sourceType: params.sourceType ?? WorkflowSourceType.Template,
    sourceReference: params.sourceReference ?? params.template.templateId,
    objective: params.template.objective,
    priority: params.template.priority,
    department: params.template.primaryDepartment,
    proposedOwner:
      params.template.primaryDepartment === 'company'
        ? 'CEO / Executive Office (Proposed)'
        : suggestProposedOwner(params.template.primaryDepartment).proposedAssigneeLabel,
    proposedStartDate: startDate,
    proposedDueDate: dueDate,
    tasks,
    dependencies,
    milestones,
    successCriteria: [...params.template.successCriteria],
    kpiTargets: [
      {
        key: 'planned_completion',
        label: 'Planned Milestone Completion',
        targetValue: '100%',
        unit: '%',
        isPlanningAssumption: true,
      },
      {
        key: 'target_duration',
        label: 'Planned Cycle Duration',
        targetValue: String(params.template.plannedDurationDays),
        unit: 'days',
        isPlanningAssumption: true,
      },
    ],
    risks: [...params.template.risks],
    assumptions: [...params.template.assumptions],
    status: WorkflowState.Draft,
    approvalStatus: WorkflowApprovalStatus.NotSubmitted,
    approvalHistory: [],
    stateHistory: [
      {
        id: `wh-${crypto.randomUUID().slice(0, 8)}`,
        timestamp: nowIso,
        action: 'workflow.created_from_template',
        toState: WorkflowState.Draft,
        actorLabel: params.createdBy,
        note: `Created planning draft from DEMO template ${params.template.templateId}.`,
      },
    ],
    createdAt: nowIso,
    updatedAt: nowIso,
    createdBy: params.createdBy,
    dataOrigin: 'demo_runtime',
    mode: WORKFLOW_EXECUTION_POLICY.mode,
    executionEnabled: WORKFLOW_EXECUTION_POLICY.executionEnabled,
    executionStatus: WORKFLOW_EXECUTION_POLICY.executionStatus,
    approvalRequired: WORKFLOW_EXECUTION_POLICY.approvalRequired,
  };

  assertSafeInitialWorkflowState(record.status);
  return validateWorkflowRecord(record);
}

export function buildManualWorkflowDraft(
  input: CreateManualWorkflowInput,
  baseDate: Date = new Date(),
): WorkflowRecord {
  const nowIso = baseDate.toISOString();
  const workflowId = `wf-${crypto.randomUUID().slice(0, 8)}`;
  const startDate = input.proposedStartDate ?? addDaysIso(baseDate, 0);
  const dueDate = input.proposedDueDate ?? addDaysIso(baseDate, 14);

  const tasks: WorkflowTaskDraft[] = (input.tasks ?? []).map((t, index) => {
    const owner = suggestProposedOwner(t.departmentId);
    const taskId = t.taskId?.trim() || `${workflowId}-t${index + 1}`;
    return {
      taskId,
      workflowId,
      title: t.title.trim(),
      description: t.description?.trim() ?? '',
      departmentId: t.departmentId,
      proposedAssigneeId: owner.proposedAssigneeId,
      proposedAssigneeLabel: t.proposedAssigneeLabel?.trim() || owner.proposedAssigneeLabel,
      priority: t.priority ?? input.priority,
      status: 'draft',
      estimatedEffort: t.estimatedEffort?.trim() || '4h',
      proposedDueDate: t.proposedDueDate ?? dueDate,
      dependencies: t.dependencies ? [...t.dependencies] : [],
      approvalStatus: 'pending_review',
    };
  });

  const milestones: WorkflowMilestone[] =
    tasks.length > 0
      ? [
          {
            milestoneId: `${workflowId}-m1`,
            title: 'Plan Review & Final Sign-off',
            targetDate: dueDate,
            successCriteria: input.successCriteria?.[0] ?? 'All draft tasks reviewed by human lead.',
            linkedTaskIds: tasks.map((t) => t.taskId),
            status: 'planned',
          },
        ]
      : [];

  const dependencies = buildMergedDependencies(tasks, input.dependencies);

  const defaultOwner =
    input.department === 'company'
      ? 'CEO / Executive Office (Proposed)'
      : suggestProposedOwner(input.department).proposedAssigneeLabel;

  const record: WorkflowRecord = {
    workflowId,
    organizationId: input.organizationId,
    divisionId: input.divisionId,
    title: input.title.trim(),
    description: input.description.trim(),
    sourceType: input.sourceType ?? WorkflowSourceType.ManualCeo,
    sourceReference: input.sourceReference ?? 'manual-ceo-instruction',
    objective: input.objective.trim(),
    priority: input.priority,
    department: input.department,
    proposedOwner: input.proposedOwner?.trim() || defaultOwner,
    proposedStartDate: startDate,
    proposedDueDate: dueDate,
    tasks,
    dependencies,
    milestones,
    successCriteria: input.successCriteria
      ? [...input.successCriteria]
      : ['Explicit human review completed before any real-world action.'],
    kpiTargets: [
      {
        key: 'review_completion',
        label: 'Draft Task Review Readiness',
        targetValue: '100%',
        unit: '%',
        isPlanningAssumption: true,
      },
    ],
    risks: input.risks
      ? [...input.risks]
      : ['Planning-only draft; execution remains disabled in Phase 6 DEMO mode.'],
    assumptions: input.assumptions
      ? [...input.assumptions]
      : ['All tasks require manual owner verification outside autonomous AI execution.'],
    status: WorkflowState.Draft,
    approvalStatus: WorkflowApprovalStatus.NotSubmitted,
    approvalHistory: [],
    stateHistory: [
      {
        id: `wh-${crypto.randomUUID().slice(0, 8)}`,
        timestamp: nowIso,
        action: 'workflow.created',
        toState: WorkflowState.Draft,
        actorLabel: input.createdBy,
        note: `Workflow initialized in DRAFT (${input.sourceType ?? WorkflowSourceType.ManualCeo}).`,
      },
    ],
    createdAt: nowIso,
    updatedAt: nowIso,
    createdBy: input.createdBy,
    dataOrigin: 'demo_runtime',
    mode: WORKFLOW_EXECUTION_POLICY.mode,
    executionEnabled: WORKFLOW_EXECUTION_POLICY.executionEnabled,
    executionStatus: WORKFLOW_EXECUTION_POLICY.executionStatus,
    approvalRequired: WORKFLOW_EXECUTION_POLICY.approvalRequired,
  };

  assertSafeInitialWorkflowState(record.status);
  return validateWorkflowRecord(record);
}
